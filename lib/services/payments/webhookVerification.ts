import crypto from "crypto";

export interface SignatureVerificationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates Stripe webhook signatures with HMAC SHA-256 and replay tolerance window.
 * Adheres to Stripe's v1 signature specification:
 * Header: t=timestamp,v1=signature[,v1=signature2...]
 * Signed payload: "${timestamp}.${rawBody}"
 */
export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
  toleranceSec = 300
): SignatureVerificationResult {
  if (!signatureHeader) {
    return { valid: false, reason: "Missing stripe-signature header" };
  }
  if (!secret) {
    return { valid: false, reason: "STRIPE_WEBHOOK_SECRET is not configured" };
  }

  // Parse t=timestamp and v1=signature(s)
  const items = signatureHeader.split(",");
  let timestamp: string | null = null;
  const signatures: string[] = [];

  for (const item of items) {
    const [key, value] = item.trim().split("=");
    if (key === "t") {
      timestamp = value;
    } else if (key === "v1" && value) {
      signatures.push(value);
    }
  }

  if (!timestamp || signatures.length === 0) {
    return { valid: false, reason: "Malformed stripe-signature header: missing timestamp or v1 signature" };
  }

  // Replay attack prevention: verify timestamp freshness
  const eventTime = parseInt(timestamp, 10);
  const now = Math.floor(Date.now() / 1000);
  if (isNaN(eventTime) || Math.abs(now - eventTime) > toleranceSec) {
    return {
      valid: false,
      reason: `Timestamp outside tolerance window (${toleranceSec}s): event=${eventTime}, now=${now}`
    };
  }

  // Compute expected HMAC SHA-256
  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(signedPayload, "utf8")
    .digest("hex");

  const expectedBuffer = Buffer.from(expectedSignature, "utf8");

  // Constant-time comparison against all received v1 signatures (supports secret rotation)
  for (const sig of signatures) {
    const sigBuffer = Buffer.from(sig, "utf8");
    if (expectedBuffer.length === sigBuffer.length && crypto.timingSafeEqual(expectedBuffer, sigBuffer)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Signature mismatch" };
}

/**
 * Validates Razorpay webhook signatures using constant-time HMAC SHA-256 comparison.
 */
export function verifyRazorpaySignature(
  rawBody: string,
  signature: string | null | undefined,
  secret: string | null | undefined
): SignatureVerificationResult {
  if (!signature) {
    return { valid: false, reason: "Missing x-razorpay-signature header" };
  }
  if (!secret) {
    return { valid: false, reason: "RAZORPAY_WEBHOOK_SECRET is not configured" };
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const expectedBuffer = Buffer.from(expectedSignature, "utf8");
  const actualBuffer = Buffer.from(signature, "utf8");

  if (expectedBuffer.length !== actualBuffer.length) {
    return { valid: false, reason: "Signature length mismatch" };
  }

  if (!crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
    return { valid: false, reason: "Signature mismatch" };
  }

  return { valid: true };
}

/**
 * Allowed subscription tiers recognized by BuggedBrain billing.
 * Unrecognized or malicious plan inputs ('admin', 'super_admin', etc.) are sanitized to 'pro'.
 */
export const ALLOWED_BILLING_PLANS = new Set(["starter", "pro", "ultimate", "free"]);

export function sanitizeBillingPlan(planId: string | null | undefined, defaultPlan = "pro"): string {
  const normalized = (planId || defaultPlan).toLowerCase().trim();
  if (ALLOWED_BILLING_PLANS.has(normalized)) {
    return normalized;
  }
  return defaultPlan;
}
