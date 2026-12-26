import { NextResponse } from "next/server";
import { resetMissions } from "@/lib/db/missions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/auth";
import crypto from "crypto";

export const dynamic = "force-dynamic";

/**
 * Missions reset endpoint — resets daily or weekly mission progress for all users.
 *
 * Authorization: Either a valid Bearer $CRON_SECRET header (for automated cron calls)
 * or an authenticated admin user session.
 *
 * Query params:
 *   - type: 'daily' | 'weekly' (required)
 *
 * Supports both GET (for Vercel Cron, which only sends GET) and POST (for manual
 * admin invocations or external schedulers).
 *
 * Schedules (via vercel.json):
 *   - Daily reset:  GET /api/missions/reset?type=daily  → 00:00 UTC every day
 *   - Weekly reset: GET /api/missions/reset?type=weekly → 00:00 UTC every Monday
 *
 * The resetMissions() function sets progress=0, completed=false, claimed=false
 * for all user_missions rows matching the specified mission_type. This is
 * idempotent — running it multiple times on the same day has no adverse effect
 * since progress is already 0.
 */

// ─── CRON_SECRET verification ────────────────────────────────────────────────

function verifyCronSecret(authHeader: string | null): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;

  const expected = `Bearer ${cronSecret}`;
  const actual = authHeader || "";

  const maxLen = Math.max(expected.length, actual.length);
  const expectedBuf = Buffer.alloc(maxLen);
  const actualBuf = Buffer.alloc(maxLen);
  Buffer.from(expected, "utf8").copy(expectedBuf);
  Buffer.from(actual, "utf8").copy(actualBuf);

  const lengthMatch = expected.length === actual.length;
  const contentMatch = crypto.timingSafeEqual(expectedBuf, actualBuf);

  return lengthMatch && contentMatch;
}

// ─── Shared handler logic ────────────────────────────────────────────────────

async function handleReset(request: Request) {
  try {
    const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");

    // 1. Try CRON_SECRET first (for automated invocations)
    let isAuthorized = verifyCronSecret(authHeader);

    // 2. Fall back to admin session check
    if (!isAuthorized) {
      try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user && (await isAdmin(user))) {
          isAuthorized = true;
        }
      } catch {
        // Session check failed — not authorized via session
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // 3. Validate query parameter
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") as "daily" | "weekly";

    if (!type || (type !== "daily" && type !== "weekly")) {
      return NextResponse.json(
        { error: "Invalid type parameter. Specify 'daily' or 'weekly'." },
        { status: 400 }
      );
    }

    // 4. Use admin client for the actual reset (bypasses RLS to update all users)
    const adminDb = createAdminClient();
    const result = await resetMissions(type, adminDb);

    if (!result.success) {
      console.error(`[Missions Reset] Failed to reset ${type} missions`);
      return NextResponse.json(
        { error: `Failed to reset ${type} missions` },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { message: `Successfully reset all ${type} user missions.` },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Missions Reset] Unhandled error:", message);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// GET handler — used by Vercel Cron (which only sends GET requests)
export async function GET(request: Request) {
  return handleReset(request);
}

// POST handler — preserved for manual admin invocations
export async function POST(request: Request) {
  return handleReset(request);
}
