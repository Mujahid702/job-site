import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { renewSubscription } from "@/lib/services/subscription";
import {
  verifyStripeSignature,
  verifyRazorpaySignature,
  sanitizeBillingPlan
} from "@/lib/services/payments/webhookVerification";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const headersList = req.headers;

    // Detect Stripe vs Razorpay
    const stripeSignature = headersList.get("stripe-signature");
    const razorpaySignature = headersList.get("x-razorpay-signature");

    const supabase = await createClient();

    if (stripeSignature) {
      // 1. Enforce Cryptographic Stripe Signature Verification
      const stripeSecret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!stripeSecret) {
        console.error("[Stripe Webhook] STRIPE_WEBHOOK_SECRET is not configured on the server.");
        return NextResponse.json(
          { success: false, error: "Stripe webhook secret is not configured" },
          { status: 500 }
        );
      }

      const verification = verifyStripeSignature(rawBody, stripeSignature, stripeSecret);
      if (!verification.valid) {
        console.warn(`[Stripe Webhook] Signature verification failed: ${verification.reason}`);
        return NextResponse.json(
          { success: false, error: "Invalid stripe signature", reason: verification.reason },
          { status: 400 }
        );
      }

      // 2. Safely parse verified event payload
      let event: any;
      try {
        event = JSON.parse(rawBody);
      } catch (parseErr) {
        return NextResponse.json({ success: false, error: "Malformed JSON payload" }, { status: 400 });
      }

      console.log(`[Stripe Webhook] Verified event: ${event.type}`);
      const dataObject = event.data?.object;

      if (!dataObject) {
        return NextResponse.json({ success: false, error: "Missing event data object" }, { status: 400 });
      }

      // 3. Process completed checkouts and successful invoices
      if (event.type === "checkout.session.completed" || event.type === "invoice.payment_succeeded") {
        const userId = dataObject.client_reference_id || dataObject.metadata?.userId;
        const rawPlan = dataObject.metadata?.planId;
        const planId = sanitizeBillingPlan(rawPlan, "pro");
        const reference = dataObject.subscription || dataObject.id;

        if (userId && typeof userId === "string") {
          console.log(`[Stripe Webhook] Upgrading user ${userId} to plan ${planId}`);
          await renewSubscription(userId, planId, reference, "stripe", supabase);
        } else {
          console.warn("[Stripe Webhook] checkout.session.completed missing valid userId metadata");
        }
      }

      // 4. Process subscription cancellations/deletions
      if (event.type === "customer.subscription.deleted") {
        const reference = dataObject.id;
        if (reference) {
          const { data: subData } = await supabase
            .from("subscriptions")
            .select("user_id")
            .eq("payment_reference", reference)
            .maybeSingle();

          if (subData) {
            console.log(`[Stripe Webhook] Subscription deleted. Downgrading user ${subData.user_id} to Free.`);
            await supabase
              .from("subscriptions")
              .update({
                subscription_plan: "free",
                payment_provider: null,
                payment_reference: null,
                expiry_date: null,
                status: "active"
              })
              .eq("user_id", subData.user_id);
          }
        }
      }

      return NextResponse.json({ received: true });
    }

    if (razorpaySignature) {
      // 1. Enforce Cryptographic Razorpay Signature Verification
      const razorpaySecret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!razorpaySecret) {
        console.error("[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured on the server.");
        return NextResponse.json(
          { success: false, error: "Razorpay webhook secret is not configured" },
          { status: 500 }
        );
      }

      const verification = verifyRazorpaySignature(rawBody, razorpaySignature, razorpaySecret);
      if (!verification.valid) {
        console.warn(`[Razorpay Webhook] Signature verification failed: ${verification.reason}`);
        return NextResponse.json(
          { success: false, error: "Invalid razorpay signature", reason: verification.reason },
          { status: 400 }
        );
      }

      // 2. Safely parse verified event payload
      let event: any;
      try {
        event = JSON.parse(rawBody);
      } catch (parseErr) {
        return NextResponse.json({ success: false, error: "Malformed JSON payload" }, { status: 400 });
      }

      console.log(`[Razorpay Webhook] Verified event: ${event.event}`);
      const payload = event.payload;

      // 3. Process captured payments and paid orders
      if (event.event === "payment.captured" || event.event === "order.paid") {
        const payment = payload?.payment?.entity || payload?.order?.entity;
        const notes = payment?.notes || {};
        const userId = notes.userId;
        const rawPlan = notes.planId;
        const planId = sanitizeBillingPlan(rawPlan, "starter");
        const reference = payment?.order_id || payment?.id;

        if (userId && typeof userId === "string") {
          console.log(`[Razorpay Webhook] Upgrading user ${userId} to plan ${planId}`);
          await renewSubscription(userId, planId, reference, "razorpay", supabase);
        } else {
          console.warn("[Razorpay Webhook] Payment captured missing valid userId in notes");
        }
      }

      // 4. Process subscription cancellations/refunds
      if (event.event === "subscription.cancelled" || event.event === "refund.created") {
        const subscription = payload?.subscription?.entity;
        const reference = subscription?.id || payload?.payment?.entity?.order_id;

        if (reference) {
          const { data: subData } = await supabase
            .from("subscriptions")
            .select("user_id")
            .eq("payment_reference", reference)
            .maybeSingle();

          if (subData) {
            console.log(`[Razorpay Webhook] Downgrading user ${subData.user_id} to Free.`);
            await supabase
              .from("subscriptions")
              .update({
                subscription_plan: "free",
                payment_provider: null,
                payment_reference: null,
                expiry_date: null,
                status: "active"
              })
              .eq("user_id", subData.user_id);
          }
        }
      }

      return NextResponse.json({ received: true });
    }

    return NextResponse.json({ success: false, message: "No signature header detected" }, { status: 400 });
  } catch (err: any) {
    console.error("[Webhook Endpoint Error]:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
