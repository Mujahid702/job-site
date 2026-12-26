import { createClient } from "./supabase/server";
import crypto from "crypto";

/**
 * lib/developer-auth.ts
 * Public developer API authentication checker.
 * Validates request Bearer token against SHA-256 hashed developer_api_keys.
 */

export interface DeveloperAuthResult {
  authorized: boolean;
  userId: string | null;
  errorMsg: string | null;
}

/**
 * Generates a standard SHA-256 hex hash of an API key for secure at-rest storage.
 */
export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key.trim()).digest("hex");
}

/**
 * Checks request headers and verifies the associated API Key matches in database via SHA-256 hash.
 */
export async function verifyDeveloperKey(request: Request): Promise<DeveloperAuthResult> {
  try {
    const authHeader = request.headers.get("authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return {
        authorized: false,
        userId: null,
        errorMsg: "Missing or malformed Authorization header. Must be Bearer <key>."
      };
    }

    const apiKey = authHeader.replace("Bearer ", "").trim();
    if (!apiKey) {
      return {
        authorized: false,
        userId: null,
        errorMsg: "Empty API key provided."
      };
    }

    const hashedKey = hashApiKey(apiKey);
    const supabase = await createClient();

    // Match against SHA-256 key_hash or api_key columns
    const { data: keyRecord, error } = await supabase
      .from("developer_api_keys")
      .select("user_id")
      .or(`key_hash.eq.${hashedKey},api_key.eq.${hashedKey},api_key.eq.${apiKey}`)
      .maybeSingle();

    if (error || !keyRecord) {
      return {
        authorized: false,
        userId: null,
        errorMsg: "Invalid or expired Developer API Key."
      };
    }

    return {
      authorized: true,
      userId: keyRecord.user_id,
      errorMsg: null
    };
  } catch (err: any) {
    return {
      authorized: false,
      userId: null,
      errorMsg: err?.message || "Internal server error during authorization verification."
    };
  }
}
