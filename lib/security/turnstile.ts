
import "server-only";

import { createHash } from "node:crypto";

const VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const VERIFY_TIMEOUT_MS = 8000;

const MAX_TOKEN_LENGTH = 2048;

const ALLOWED_HOSTNAMES = new Set([
  "pharmatidelabs.com",
  "www.pharmatidelabs.com",
]);

export const CHECKOUT_TURNSTILE_ACTION = "checkout";

export type TurnstileVerificationResult =
  | {
      success: true;
      tokenHash: string;
      hostname: string;
      action: string;
      challengeTimestamp: string;
    }
  | {
      success: false;
      code:
        | "TOKEN_REQUIRED"
        | "INVALID_TOKEN"
        | "TOKEN_EXPIRED_OR_USED"
        | "VERIFICATION_UNAVAILABLE"
        | "VERIFICATION_REJECTED";
      message: string;
      status: 400 | 403 | 503;
    };

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function unavailable(): TurnstileVerificationResult {
  return {
    success: false,
    code: "VERIFICATION_UNAVAILABLE",
    message:
      "Security verification is temporarily unavailable. Please try again.",
    status: 503,
  };
}

function rejected(): TurnstileVerificationResult {
  return {
    success: false,
    code: "VERIFICATION_REJECTED",
    message:
      "Security verification was unsuccessful. Please complete a new verification.",
    status: 403,
  };
}

/**
 * Verify a checkout Turnstile token.
 *
 * This module must only execute on the server.
 *
 * A successful result does not independently authorize
 * order creation. The caller must also enforce request
 * rate limits, token consumption, checkout authorization
 * and order idempotency.
 */
export async function verifyCheckoutTurnstile(
  token: unknown
): Promise<TurnstileVerificationResult> {

  // 1. Reject missing or malformed tokens.

  if (
    token === undefined ||
    token === null ||
    token === ""
  ) {
    return {
      success: false,
      code: "TOKEN_REQUIRED",
      message:
        "Please complete the security verification.",
      status: 400,
    };
  }

  if (
    typeof token !== "string" ||
    token.length > MAX_TOKEN_LENGTH ||
    token.trim().length === 0 ||
    /\s|[\u0000-\u001F\u007F-\u009F]/.test(token)
  ) {
    return {
      success: false,
      code: "INVALID_TOKEN",
      message:
        "Security verification is invalid. Please try again.",
      status: 400,
    };
  }

  // 2. Require the private server-side secret.

  const secret =
    process.env.TURNSTILE_SECRET_KEY?.trim();

  if (!secret) {
    return unavailable();
  }

  // 3. Prepare the Cloudflare verification request.
  //
  // Never return or log the secret or raw token.

  const body = new URLSearchParams({
    secret,
    response: token,
  });

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    VERIFY_TIMEOUT_MS
  );

  try {

    // 4. Verify directly with Cloudflare.

    const response = await fetch(VERIFY_URL, {
      method: "POST",

      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded",
        Accept: "application/json",
      },

      body: body.toString(),

      cache: "no-store",

      redirect: "error",

      signal: controller.signal,
    });

    if (!response.ok) {
      return unavailable();
    }

    const result: unknown = await response.json();

    if (
      !isRecord(result) ||
      typeof result.success !== "boolean"
    ) {
      return unavailable();
    }

    // 5. Handle unsuccessful verification.

    if (result.success !== true) {

      const errors = Array.isArray(
        result["error-codes"]
      )
        ? result["error-codes"].filter(
            (value): value is string =>
              typeof value === "string"
          )
        : [];

      if (
        errors.includes("missing-input-secret") ||
        errors.includes("invalid-input-secret") ||
        errors.includes("internal-error") ||
        errors.includes("bad-request")
      ) {
        return unavailable();
      }

      if (errors.includes("timeout-or-duplicate")) {
        return {
          success: false,
          code: "TOKEN_EXPIRED_OR_USED",
          message:
            "Your security verification has expired or was already used. Please complete a new verification.",
          status: 403,
        };
      }

      return rejected();
    }

    // 6. Require the expected production hostname.

    if (typeof result.hostname !== "string") {
      return rejected();
    }

    const hostname =
      result.hostname.toLowerCase();

    if (!ALLOWED_HOSTNAMES.has(hostname)) {
      return rejected();
    }

    // 7. Prevent tokens from other website actions
    // from being accepted for checkout.

    if (
      result.action !== CHECKOUT_TURNSTILE_ACTION
    ) {
      return rejected();
    }

    // 8. Validate the returned challenge timestamp.
    // Cloudflare enforces the token expiration period.

    if (
      typeof result.challenge_ts !== "string" ||
      !Number.isFinite(
        Date.parse(result.challenge_ts)
      )
    ) {
      return rejected();
    }

    // 9. Generate a deterministic token fingerprint
    // for database-level replay protection.
    //
    // Store the hash, never the original token.

    const tokenHash = createHash("sha256")
      .update(token, "utf8")
      .digest("hex");

    return {
      success: true,
      tokenHash,
      hostname,
      action: CHECKOUT_TURNSTILE_ACTION,
      challengeTimestamp: result.challenge_ts,
    };

  } catch {

    // Fail closed if verification cannot be completed.
    // Do not allow checkout to bypass security.

    return unavailable();

  } finally {

    clearTimeout(timeout);

  }
}
