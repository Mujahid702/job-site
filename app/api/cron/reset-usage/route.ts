import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBillingPeriod } from "@/lib/services/subscription";
import crypto from "crypto";

export const dynamic = "force-dynamic";

/**
 * Cron endpoint: Resets feature usage counters for users whose billing period has rolled over.
 *
 * For each active subscription, computes the current billing period using getBillingPeriod().
 * If the user has feature_usage rows whose `current_month` does NOT match the current period,
 * those stale rows are left as historical records and new rows are NOT pre-created (they are
 * lazy-initialized by incrementUsage() when the user next uses a feature).
 *
 * The net effect: old-period usage rows stop counting toward limits because canUseFeature()
 * looks up usage by the current period's `periodStartStr`. No destructive DELETE is performed.
 *
 * This endpoint is idempotent — running it multiple times has no adverse effect.
 *
 * Schedule: Daily at 00:05 UTC (via vercel.json cron).
 * Auth: Bearer $CRON_SECRET (constant-time comparison).
 */

const BATCH_SIZE = 500;

// ─── Authentication ──────────────────────────────────────────────────────────

function verifyCronAuth(req: Request): { authorized: boolean; status: number; message: string } {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  const isProduction =
    process.env.NODE_ENV === "production" ||
    process.env.NEXT_PUBLIC_APP_ENV === "prod" ||
    process.env.VERCEL_ENV === "production";

  // In production, CRON_SECRET must be configured
  if (isProduction && !cronSecret) {
    console.error("[Cron Reset Usage] CRON_SECRET is not configured in production.");
    return { authorized: false, status: 500, message: "Server misconfiguration" };
  }

  // Authenticate via constant-time comparison
  if (cronSecret) {
    const expected = `Bearer ${cronSecret}`;
    const actual = authHeader || "";

    // Pad to equal length for timingSafeEqual (required by Node crypto)
    const maxLen = Math.max(expected.length, actual.length);
    const expectedBuf = Buffer.alloc(maxLen);
    const actualBuf = Buffer.alloc(maxLen);
    Buffer.from(expected, "utf8").copy(expectedBuf);
    Buffer.from(actual, "utf8").copy(actualBuf);

    const lengthMatch = expected.length === actual.length;
    const contentMatch = crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!lengthMatch || !contentMatch) {
      return { authorized: false, status: 401, message: "Unauthorized" };
    }
  } else if (isProduction) {
    return { authorized: false, status: 401, message: "Unauthorized" };
  }
  // In development without CRON_SECRET, allow unauthenticated access for testing

  return { authorized: true, status: 200, message: "OK" };
}

// ─── Main Handler ────────────────────────────────────────────────────────────

export async function GET(req: Request) {
  // 1. Authenticate before any work
  const auth = verifyCronAuth(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, message: auth.message },
      { status: auth.status }
    );
  }

  try {
    // 2. Use service-role client to bypass RLS (this job touches all users)
    const supabase = createAdminClient();
    const now = new Date();
    const results = {
      totalSubscriptions: 0,
      usageRowsReset: 0,
      skippedLifetime: 0,
      errors: 0,
    };

    // 3. Paginate through active subscriptions
    let hasMore = true;
    let offset = 0;

    while (hasMore) {
      const { data: subs, error: subsError } = await supabase
        .from("subscriptions")
        .select("user_id, subscription_plan, billing_cycle, purchase_date, expiry_date, status")
        .eq("status", "active")
        .range(offset, offset + BATCH_SIZE - 1);

      if (subsError) {
        console.error("[Cron Reset Usage] Failed to fetch subscriptions batch:", subsError.message);
        return NextResponse.json(
          { success: false, message: "Internal error processing subscriptions" },
          { status: 500 }
        );
      }

      if (!subs || subs.length === 0) {
        hasMore = false;
        break;
      }

      // 4. Process each subscription in this batch
      for (const sub of subs) {
        results.totalSubscriptions++;

        // Skip lifetime subscriptions — they never reset
        if (sub.billing_cycle === "lifetime") {
          results.skippedLifetime++;
          continue;
        }

        try {
          const { periodStart, periodEnd } = getBillingPeriod(
            sub.purchase_date,
            sub.billing_cycle
          );
          const currentPeriodKey = periodStart.toISOString().substring(0, 10); // 'YYYY-MM-DD'
          const resetDate = periodEnd.toISOString();

          // 5. Find stale feature_usage rows for this user that belong to a PREVIOUS period.
          //    We reset usage_count to 0 for rows from old periods so they don't block
          //    the user if canUseFeature() ever does a fallback lookup.
          //    We also update current_month and reset_date to the new period.
          const { data: staleRows, error: staleError } = await supabase
            .from("feature_usage")
            .select("id, current_month")
            .eq("user_id", sub.user_id)
            .neq("current_month", currentPeriodKey);

          if (staleError) {
            console.error(
              `[Cron Reset Usage] Error fetching stale usage for user ${sub.user_id}:`,
              staleError.message
            );
            results.errors++;
            continue;
          }

          if (!staleRows || staleRows.length === 0) {
            // No stale rows — user's usage is already current or has none yet
            continue;
          }

          // 6. Reset stale rows: update them to the new period with zero usage.
          //    This uses upsert-like semantics — if the user already has a row for
          //    the current period (created by incrementUsage), we don't touch it.
          //    We only reset rows from OLD periods.
          const staleIds = staleRows.map((r: { id: string }) => r.id);

          const { error: resetError, count: resetCount } = await supabase
            .from("feature_usage")
            .update({
              usage_count: 0,
              current_month: currentPeriodKey,
              reset_date: resetDate,
              updated_at: now.toISOString(),
            })
            .in("id", staleIds);

          if (resetError) {
            console.error(
              `[Cron Reset Usage] Error resetting usage for user ${sub.user_id}:`,
              resetError.message
            );
            results.errors++;
            continue;
          }

          results.usageRowsReset += resetCount ?? staleIds.length;
        } catch (userErr: unknown) {
          const message = userErr instanceof Error ? userErr.message : String(userErr);
          console.error(
            `[Cron Reset Usage] Exception processing user ${sub.user_id}:`,
            message
          );
          results.errors++;
        }
      }

      // Move to next batch
      if (subs.length < BATCH_SIZE) {
        hasMore = false;
      } else {
        offset += BATCH_SIZE;
      }
    }

    // 7. Also update monthly_reset_date on user_subscriptions (legacy table) if it exists
    try {
      const nextMonth = new Date(now);
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      nextMonth.setDate(1);
      nextMonth.setHours(0, 0, 0, 0);

      await supabase
        .from("user_subscriptions")
        .update({
          monthly_reset_date: nextMonth.toISOString(),
          updated_at: now.toISOString(),
        })
        .lt("monthly_reset_date", now.toISOString());
    } catch {
      // Legacy table may not exist — non-fatal
    }

    console.log("[Cron Reset Usage] Completed:", JSON.stringify(results));

    return NextResponse.json({
      success: results.errors === 0,
      message: results.errors > 0
        ? `Completed with ${results.errors} errors out of ${results.totalSubscriptions} subscriptions`
        : `Successfully processed ${results.totalSubscriptions} subscriptions`,
      stats: {
        totalSubscriptions: results.totalSubscriptions,
        usageRowsReset: results.usageRowsReset,
        skippedLifetime: results.skippedLifetime,
        errors: results.errors,
      },
      timestamp: now.toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Cron Reset Usage] Unhandled error:", message);
    return NextResponse.json(
      { success: false, message: "Internal server error" },
      { status: 500 }
    );
  }
}
