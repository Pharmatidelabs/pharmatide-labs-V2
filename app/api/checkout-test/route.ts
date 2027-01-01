
import { NextRequest, NextResponse } from "next/server";

import {
  createHmac,
  randomBytes,
} from "node:crypto";

import { isIP } from "node:net";

import {
  getCheckoutServiceClient,
} from "@/lib/commerce/checkout-session";

import {
  hashOrderConfirmationToken,
} from "@/lib/commerce/order-confirmation";

import {
  validateCheckoutDetails,
} from "@/lib/commerce/checkout-validation";

import {
  getStorefrontConfiguration,
} from "@/lib/commerce/storefront-config";

import {
  verifyCheckoutTurnstile,
} from "@/lib/security/turnstile";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STOREFRONT_ORIGIN =
  "https://pharmatidelabs.com";

const SESSION_COOKIE =
  "__Host-pl_checkout_test_session";

const CONFIRMATION_COOKIE =
  "__Host-pl_test_order_confirmation";

const TOKEN_PATTERN =
  /^[A-Za-z0-9_-]{43}$/;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const SKU_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const MAX_BODY_BYTES = 24000;

const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "strict" as const,
  path: "/",
  maxAge: 60 * 60 * 24,
};

interface CartItem {
  sku: string;
  quantity: number;
}

// ======================================================
// RESPONSE HELPERS
// ======================================================

function respond(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "X-Robots-Tag": "noindex, nofollow",
      ...extraHeaders,
    },
  });
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function testCheckoutEnabled() {
  return (
    process.env.TEST_CHECKOUT_ENABLED === "true"
  );
}

// ======================================================
// SECURITY HELPERS
// ======================================================

function getNetworkAddress(
  request: NextRequest
): string | null {
  const address =
    request.headers
      .get("x-vercel-forwarded-for")
      ?.trim();

  if (!address || !isIP(address)) {
    return null;
  }

  if (isIP(address) === 6) {
    try {
      return new URL(
        `http://[${address}]/`
      ).hostname
        .replace(/^\[/, "")
        .replace(/\]$/, "");
    } catch {
      return null;
    }
  }

  return address;
}

function getSecuritySecret(): string | null {
  const secret =
    process.env.TURNSTILE_SECRET_KEY?.trim();

  return secret || null;
}

function createPurposeHash(
  secret: string,
  purpose: string,
  value: string
) {
  const key = createHmac("sha256", secret)
    .update(`pharmatide:checkout-test:${purpose}:v1`)
    .digest();

  return createHmac("sha256", key)
    .update(value)
    .digest("hex");
}

function createConfirmationToken(
  secret: string,
  sessionToken: string,
  requestId: string
) {
  const key = createHmac("sha256", secret)
    .update("pharmatide:checkout-test-confirmation:v1")
    .digest();

  return createHmac("sha256", key)
    .update(sessionToken)
    .update("\0")
    .update(requestId)
    .digest("base64url");
}

// ======================================================
// BOUNDED REQUEST BODY
// ======================================================

async function readBoundedJson(
  request: NextRequest
): Promise<unknown> {
  if (!request.body) {
    throw new Error("INVALID_BODY");
  }

  const reader = request.body.getReader();

  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });

  let bytes = 0;
  let raw = "";

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) break;

      bytes += value.byteLength;

      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("BODY_TOO_LARGE");
      }

      raw += decoder.decode(value, {
        stream: true,
      });
    }

    raw += decoder.decode();

    return JSON.parse(raw);

  } finally {
    reader.releaseLock();
  }
}

// ======================================================
// VALIDATE CART SELECTION
// ======================================================

function parseItems(
  value: unknown
): CartItem[] | null {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > 100
  ) {
    return null;
  }

  const items: CartItem[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.sku !== "string" ||
      !SKU_PATTERN.test(item.sku) ||
      typeof item.quantity !== "number" ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99 ||
      seen.has(item.sku)
    ) {
      return null;
    }

    seen.add(item.sku);

    items.push({
      sku: item.sku,
      quantity: item.quantity,
    });
  }

  return items.sort((a, b) =>
    a.sku < b.sku ? -1 :
    a.sku > b.sku ? 1 : 0
  );
}

// ======================================================
// INITIALIZE TEST CHECKOUT SESSION
//
// This request does not create an order.
// ======================================================

export async function GET(
  request: NextRequest
) {
  if (!testCheckoutEnabled()) {
    return respond({
      enabled: false,
      test_mode: true,
    });
  }

  const fetchSite =
    request.headers.get("sec-fetch-site");

  if (fetchSite === "cross-site") {
    return respond({
      error: "Request origin rejected.",
    }, 403);
  }

  const current =
    request.cookies.get(SESSION_COOKIE)?.value;

  const response = respond({
    enabled: true,
    test_mode: true,
  });

  if (!current || !TOKEN_PATTERN.test(current)) {
    response.cookies.set(
      SESSION_COOKIE,
      randomBytes(32).toString("base64url"),
      cookieOptions
    );
  }

  return response;
}

// ======================================================
// SECURE TEST ORDER SUBMISSION
// ======================================================

export async function POST(
  request: NextRequest
) {
  // 1. Require explicitly enabled test checkout.

  if (!testCheckoutEnabled()) {
    return respond({
      error: "Checkout testing is unavailable.",
    }, 503);
  }

  // 2. Reject cross-origin requests.

  if (
    request.headers.get("origin") !==
      STOREFRONT_ORIGIN
  ) {
    return respond({
      error: "Request origin rejected.",
    }, 403);
  }

  const contentType =
    request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    return respond({
      error: "Invalid request format.",
    }, 415);
  }

  // 3. Require a protected browser session.

  const sessionToken =
    request.cookies.get(SESSION_COOKIE)?.value;

  if (
    !sessionToken ||
    !TOKEN_PATTERN.test(sessionToken)
  ) {
    return respond({
      error: "Checkout session expired. Please refresh.",
    }, 409);
  }

  const networkAddress =
    getNetworkAddress(request);

  const secret = getSecuritySecret();

  if (!networkAddress || !secret) {
    return respond({
      error: "Checkout security is unavailable.",
    }, 503);
  }

  try {
    const supabase =
      getCheckoutServiceClient();

    // 4. Rate limit before CAPTCHA validation
    // or expensive order processing.
    //
    // Reuses the existing checkout rate limiter.

    const networkHash = createPurposeHash(
      secret,
      "network",
      networkAddress
    );

    const sessionHash = createPurposeHash(
      secret,
      "session",
      sessionToken
    );

    const {
      data: rate,
      error: rateError,
    } = await supabase.rpc(
      "pl_check_checkout_rate_limit",
      {
        p_network_hash: networkHash,
        p_session_hash: sessionHash,
      }
    );

    if (
      rateError ||
      !isRecord(rate) ||
      typeof rate.allowed !== "boolean"
    ) {
      return respond({
        error: "Checkout security is unavailable.",
      }, 503);
    }

    if (!rate.allowed) {
      const retryAfter =
        typeof rate.retry_after_seconds === "number" &&
        Number.isFinite(rate.retry_after_seconds)
          ? Math.min(
              600,
              Math.max(
                1,
                Math.ceil(rate.retry_after_seconds)
              )
            )
          : 600;

      return respond(
        {
          error:
            "Too many checkout attempts. Please try again later.",
        },
        429,
        {
          "Retry-After": String(retryAfter),
        }
      );
    }

    // 5. Read the bounded checkout request.

    let body: unknown;

    try {
      body = await readBoundedJson(request);
    } catch (error) {
      const tooLarge =
        error instanceof Error &&
        error.message === "BODY_TOO_LARGE";

      return respond(
        {
          error: tooLarge
            ? "Request too large."
            : "Invalid checkout information.",
        },
        tooLarge ? 413 : 400
      );
    }

    if (!isRecord(body)) {
      return respond({
        error: "Invalid checkout information.",
      }, 400);
    }

    const requestId =
      typeof body.request_id === "string"
        ? body.request_id.toLowerCase()
        : "";

    if (!UUID_PATTERN.test(requestId)) {
      return respond({
        error: "Invalid checkout request.",
      }, 400);
    }

    const items = parseItems(body.items);

    if (!items) {
      return respond({
        error: "Invalid cart contents.",
      }, 400);
    }

    if (
      typeof body.turnstile_token !== "string" ||
      body.turnstile_token.length < 1 ||
      body.turnstile_token.length > 2048
    ) {
      return respond({
        error: "Complete security verification.",
      }, 400);
    }

    // 6. Confirm test mode and fulfillment settings.

    const configuration =
      await getStorefrontConfiguration();

    if (
      !configuration ||
      configuration.live_checkout_enabled !== false
    ) {
      return respond({
        error: "Checkout testing is unavailable.",
      }, 503);
    }

    // Validate contact and address details.
    // These details are not stored by test checkout.

    const validation = validateCheckoutDetails(
      {
        contact: body.contact,
        fulfillment: body.fulfillment,
        shipping_address: body.shipping_address,
      },
      {
        localPickupEnabled:
          configuration.local_pickup_enabled,
      }
    );

    if (!validation.success) {
      return respond({
        error: "Please correct your checkout details.",
        field_errors: validation.errors,
      }, 400);
    }

    // 7. Mandatory server-side CAPTCHA verification.
    //
    // No order is created before this succeeds.

    const verification =
      await verifyCheckoutTurnstile(
        body.turnstile_token
      );

    if (!verification.success) {
      return respond({
        error: verification.message,
        reset_security: true,
      }, verification.status);
    }

    // 8. Derive the same confirmation token
    // for retries of the same checkout request.

    const confirmationToken =
      createConfirmationToken(
        secret,
        sessionToken,
        requestId
      );

    const confirmationHash =
      hashOrderConfirmationToken(
        confirmationToken
      );

    // 9. Create the isolated test order.
    //
    // The database determines prices and shipping,
    // checks inventory availability, rejects reused
    // tokens and prevents duplicate request IDs.

    const {
      data,
      error,
    } = await supabase.rpc(
      "pl_create_checkout_test_order",
      {
        p_request_id: requestId,

        p_confirmation_hash:
          confirmationHash,

        p_items: items,

        p_fulfillment:
          validation.data.fulfillment,

        p_token_hash:
          verification.tokenHash,

        p_challenge_at:
          verification.challengeTimestamp,
      }
    );

    if (error) {
      const messages: Record<string, string> = {
        ITEM_UNAVAILABLE:
          "One or more products are unavailable.",

        INSUFFICIENT_INVENTORY:
          "The requested quantity is unavailable.",

        PICKUP_UNAVAILABLE:
          "Local pickup is currently unavailable.",

        TEST_CHECKOUT_REQUEST_CONFLICT:
          "Your checkout request has changed. Please refresh.",

        TEST_SECURITY_VERIFICATION_REQUIRED:
          "Please complete a new security verification.",

        TEST_CHECKOUT_UNAVAILABLE:
          "Checkout testing is unavailable.",
      };

      const message = messages[error.message];

      return respond(
        {
          error: message ??
            "Unable to complete test checkout. Please retry.",
          reset_security: true,
        },
        message ? 409 : 503
      );
    }

    // 10. Validate the database response.

    const expectedReference =
      "TEST-" +
      requestId.replace(/-/g, "").toUpperCase();

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.test_mode !== true ||
      !isRecord(data.order) ||
      data.order.order_reference !== expectedReference
    ) {
      return respond({
        error: "Unable to retrieve test order confirmation.",
        reset_security: true,
      }, 503);
    }

    // 11. Set the private confirmation cookie.
    //
    // Never expose the confirmation secret in JSON.

    const response = respond({
      success: true,
      test_mode: true,
      order_reference: expectedReference,
      redirect_to: "/order-confirmation",
    });

    response.cookies.set(
      CONFIRMATION_COOKIE,
      confirmationToken,
      cookieOptions
    );

    return response;

  } catch {
    return respond({
      error: "Checkout is temporarily unavailable.",
      reset_security: true,
    }, 503);
  }
}
