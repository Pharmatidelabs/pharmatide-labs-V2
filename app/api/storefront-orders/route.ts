import { NextRequest, NextResponse } from "next/server";
import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";

import {
  CHECKOUT_QUOTE_COOKIE,
  checkoutCookieOptions,
  getCheckoutServiceClient,
} from "@/lib/commerce/checkout-session";

import {
  ORDER_CONFIRMATION_COOKIE,
  hashOrderConfirmationToken,
} from "@/lib/commerce/order-confirmation";

import { validateCheckoutDetails } from "@/lib/commerce/checkout-validation";
import { getStorefrontConfiguration } from "@/lib/commerce/storefront-config";
import { verifyCheckoutTurnstile } from "@/lib/security/turnstile";
import { sendBrevoEmail } from "@/lib/email/brevo"; // <-- ADDED BREVO IMPORT

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STOREFRONT_ORIGIN = "https://pharmatidelabs.com";
const MAX_BODY_BYTES = 24000;
const MAX_PAYLOAD_BYTES = 16000;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const SESSION_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const ORDER_REFERENCE_PATTERN = /^PL-(?:[A-F0-9]{32}|[1-9][0-9]{3,18})$/;

interface CartItem {
  sku: string;
  quantity: number;
}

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
      "Referrer-Policy": "no-referrer",
      ...extraHeaders,
    },
  });
}

function reject(
  message: string,
  code: string,
  status = 400,
  resetSecurity = false
) {
  return respond({
    success: false,
    error: message,
    code,
    reset_security: resetSecurity,
  }, status);
}

function unavailable(resetSecurity = false) {
  return reject(
    "Order submission is temporarily unavailable. Please try again.",
    "CHECKOUT_UNAVAILABLE",
    503,
    resetSecurity
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
}

function getNetworkAddress(request: NextRequest): string | null {
  const rawAddress = request.headers.get("x-vercel-forwarded-for")?.trim();

  if (!rawAddress || rawAddress.length > 64 || rawAddress.includes(",")) {
    return null;
  }

  const version = isIP(rawAddress);
  if (version === 4) return rawAddress;

  if (version === 6) {
    try {
      return new URL(`http://[${rawAddress}]/`).hostname
        .replace(/^\[/, "")
        .replace(/\]$/, "")
        .toLowerCase();
    } catch {
      return null;
    }
  }

  return null;
}

function getSecuritySecret(): string {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) throw new Error("CHECKOUT_SECURITY_UNAVAILABLE");
  return secret;
}

function createSecurityFingerprint(
  scope: "network" | "session",
  value: string
): string {
  const derivedKey = createHmac("sha256", getSecuritySecret())
    .update("pharmatide:checkout-rate-limit:key:v1")
    .digest();

  return createHmac("sha256", derivedKey)
    .update(`pharmatide:checkout:${scope}:v1\0`)
    .update(value)
    .digest("hex");
}

function createRequestConfirmationToken(
  sessionToken: string,
  requestId: string
): string {
  const derivedKey = createHmac("sha256", getSecuritySecret())
    .update("pharmatide:order-request-confirmation:v1")
    .digest();

  return createHmac("sha256", derivedKey)
    .update(sessionToken)
    .update("\0")
    .update(requestId.toLowerCase())
    .digest("base64url");
}

async function readBoundedJson(request: NextRequest): Promise<unknown> {
  if (!request.body) throw new Error("INVALID_BODY");

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });

  let bytes = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      bytes += value.byteLength;

      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new Error("BODY_TOO_LARGE");
      }

      body += decoder.decode(value, { stream: true });
    }

    body += decoder.decode();
    return JSON.parse(body);
  } finally {
    reader.releaseLock();
  }
}

function parseCartItems(value: unknown): CartItem[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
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
    items.push({ sku: item.sku, quantity: item.quantity });
  }

  return items.sort((a, b) =>
    a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0
  );
}

function databaseErrorResponse(error: unknown) {
  const code = isRecord(error) && typeof error.message === "string"
    ? error.message
    : "";

  switch (code) {
    case "ORDER_REQUEST_CONFLICT":
      return reject(
        "Your checkout information has changed. Please refresh your checkout before trying again.",
        code, 409, true
      );

    case "QUOTE_NOT_FOUND":
      return reject("Your checkout quote could not be found.", code, 409, true);

    case "QUOTE_EXPIRED":
      return reject(
        "Your checkout quote has expired. Please refresh your order summary.",
        code, 409, true
      );

    case "QUOTE_PAYLOAD_CHANGED":
    case "QUOTE_CHANGED":
      return reject(
        "Your checkout information or pricing has changed. Please review your order summary.",
        "QUOTE_CHANGED", 409, true
      );

    case "ITEM_UNAVAILABLE":
      return reject(
        "One or more selected products are unavailable.",
        code, 409, true
      );

    case "INSUFFICIENT_INVENTORY":
    case "ORDER_INVENTORY_RESERVATION_FAILED":
      return reject(
        "Available inventory has changed. Please review your cart.",
        "INVENTORY_UNAVAILABLE", 409, true
      );

    case "PICKUP_UNAVAILABLE":
      return reject("Local pickup is currently unavailable.", code, 409, true);

    case "CHECKOUT_SECURITY_TOKEN_EXPIRED":
    case "CHECKOUT_SECURITY_TOKEN_ALREADY_USED":
    case "CHECKOUT_SECURITY_VERIFICATION_REQUIRED":
    case "CHECKOUT_SECURITY_TOKEN_REDEMPTION_FAILED":
      return reject(
        "Please complete a new security verification.",
        "SECURITY_VERIFICATION_REQUIRED", 403, true
      );

    case "INVALID_CUSTOMER_CONTACT":
    case "INVALID_SHIPPING_ADDRESS":
    case "INVALID_PICKUP_ADDRESS":
      return reject(
        "Please check your contact and delivery information.",
        "INVALID_CUSTOMER_DETAILS", 400, true
      );

    case "INVALID_ORDER_REQUEST":
    case "INVALID_ORDER_ITEMS":
    case "INVALID_ORDER_ITEM":
    case "DUPLICATE_ORDER_ITEM":
    case "INVALID_QUOTE":
    case "INVALID_CHECKOUT_SECURITY_TOKEN":
      return reject(
        "Your checkout request is invalid. Please review your cart.",
        "INVALID_CHECKOUT_REQUEST", 400, true
      );

    case "CHECKOUT_UNAVAILABLE":
    case "ORDER_REQUEST_UNAVAILABLE":
    case "COMMERCE_UNAVAILABLE":
    case "CATALOG_UNAVAILABLE":
    case "DISCOUNT_CONFIGURATION_UNSUPPORTED":
      return unavailable(true);

    default:
      return reject(
        "Your order could not be confirmed. Please retry using the same checkout session and complete a new security verification.",
        "ORDER_CONFIRMATION_UNAVAILABLE", 503, true
      );
  }
}

function confirmationResponse(
  body: Record<string, unknown>,
  token: string
) {
  const response = respond(body);

  response.cookies.set(ORDER_CONFIRMATION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}

export async function GET(request: NextRequest) {
  const fetchSite = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");

  if (
    fetchSite === "cross-site" ||
    fetchSite === "same-site" ||
    (origin && origin !== STOREFRONT_ORIGIN)
  ) {
    return reject("Request origin rejected.", "INVALID_ORIGIN", 403);
  }

  try {
    const configuration = await getStorefrontConfiguration();
    if (!configuration) return unavailable();

    if (configuration.live_checkout_enabled !== false) {
      return respond({
        success: true,
        order_requests_enabled: false,
        payment_checkout_enabled: true,
      });
    }

    const current = request.cookies.get(CHECKOUT_QUOTE_COOKIE)?.value;

    const response = respond({
      success: true,
      order_requests_enabled: true,
      payment_checkout_enabled: false,
    });

    if (!current || !SESSION_PATTERN.test(current)) {
      response.cookies.set(
        CHECKOUT_QUOTE_COOKIE,
        randomBytes(32).toString("base64url"),
        checkoutCookieOptions
      );
    }

    return response;
  } catch {
    return unavailable();
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== STOREFRONT_ORIGIN) {
    return reject("Request origin rejected.", "INVALID_ORIGIN", 403);
  }

  const contentType = request.headers.get("content-type")
    ?.split(";")[0].trim().toLowerCase();

  if (contentType !== "application/json") {
    return reject("Invalid request format.", "INVALID_CONTENT_TYPE", 415);
  }

  const sessionToken = request.cookies.get(CHECKOUT_QUOTE_COOKIE)?.value;

  if (!sessionToken || !SESSION_PATTERN.test(sessionToken)) {
    return reject(
      "Your checkout session is missing or expired. Please refresh checkout.",
      "CHECKOUT_SESSION_REQUIRED", 409
    );
  }

  const networkAddress = getNetworkAddress(request);
  if (!networkAddress) return unavailable();

  let securityConsumed = false;

  try {
    const supabase = getCheckoutServiceClient();

    const { data: rateResult, error: rateError } = await supabase.rpc(
      "pl_check_checkout_rate_limit", {
        p_network_hash: createSecurityFingerprint("network", networkAddress),
        p_session_hash: createSecurityFingerprint("session", sessionToken),
      }
    );

    if (
      rateError ||
      !isRecord(rateResult) ||
      typeof rateResult.allowed !== "boolean" ||
      typeof rateResult.retry_after_seconds !== "number" ||
      !Number.isSafeInteger(rateResult.retry_after_seconds)
    ) {
      return unavailable();
    }

    if (!rateResult.allowed) {
      const retryAfter = rateResult.retry_after_seconds;
      if (retryAfter < 1 || retryAfter > 600) return unavailable();

      return respond({
        success: false,
        error: "Too many checkout attempts. Please wait before trying again.",
        code: "CHECKOUT_RATE_LIMITED",
        retry_after_seconds: retryAfter,
        reset_security: true,
      }, 429, {
        "Retry-After": String(retryAfter),
      });
    }

    if (rateResult.retry_after_seconds !== 0) return unavailable();

    let body: unknown;

    try {
      body = await readBoundedJson(request);
    } catch (error) {
      const tooLarge = error instanceof Error &&
        error.message === "BODY_TOO_LARGE";

      return reject(
        tooLarge ? "Request too large." : "Invalid checkout request.",
        tooLarge ? "REQUEST_TOO_LARGE" : "INVALID_CHECKOUT_REQUEST",
        tooLarge ? 413 : 400
      );
    }

    if (!isRecord(body)) {
      return reject("Invalid checkout information.", "INVALID_CHECKOUT_REQUEST");
    }

    const hasRequestId = Object.prototype.hasOwnProperty.call(body, "request_id");
    const hasQuoteId = Object.prototype.hasOwnProperty.call(body, "quote_id");

    if (hasRequestId === hasQuoteId) {
      return reject("Invalid checkout submission.", "INVALID_CHECKOUT_REQUEST");
    }

    if (
      typeof body.turnstile_token !== "string" ||
      body.turnstile_token.length < 1 ||
      body.turnstile_token.length > 2048 ||
      /\s|[\u0000-\u001F\u007F-\u009F]/.test(body.turnstile_token)
    ) {
      return reject(
        "Please complete security verification.",
        "SECURITY_VERIFICATION_REQUIRED", 400, true
      );
    }

    // Existing unpaid order request submission.
    if (hasRequestId) {
      if (
        typeof body.request_id !== "string" ||
        !UUID_PATTERN.test(body.request_id)
      ) {
        return reject(
          "Invalid checkout request reference.",
          "INVALID_CHECKOUT_REQUEST"
        );
      }

      const requestId = body.request_id.toLowerCase();

      if (body.accept_nonbinding_request !== true) {
        return reject(
          "Please acknowledge that your order request is subject to manual review.",
          "ORDER_REQUEST_ACKNOWLEDGEMENT_REQUIRED"
        );
      }

      const items = parseCartItems(body.items);
      if (!items) return reject("Please review your cart contents.", "INVALID_CART");

      const configuration = await getStorefrontConfiguration();

      if (
        !configuration ||
        configuration.live_checkout_enabled !== false ||
        configuration.discounts_enabled !== false
      ) {
        return unavailable();
      }

      const validation = validateCheckoutDetails({
        contact: body.contact,
        fulfillment: body.fulfillment,
        shipping_address: body.shipping_address,
      }, {
        localPickupEnabled: configuration.local_pickup_enabled,
      });

      if (!validation.success) {
        return respond({
          success: false,
          error: "Please correct the highlighted checkout fields.",
          code: "INVALID_CUSTOMER_DETAILS",
          field_errors: validation.errors,
          reset_security: false,
        }, 400);
      }

      const verification = await verifyCheckoutTurnstile(body.turnstile_token);

      if (!verification.success) {
        return reject(
          verification.message,
          verification.code,
          verification.status,
          true
        );
      }

      securityConsumed = true;

      const confirmationToken = createRequestConfirmationToken(
        sessionToken, requestId
      );

      const confirmationHash = hashOrderConfirmationToken(confirmationToken);

      const { data, error } = await supabase.rpc(
        "pl_submit_storefront_order_request", {
          p_request_id: requestId,
          p_confirmation_hash: confirmationHash,
          p_items: items,
          p_contact: validation.data.contact,
          p_shipping_address: validation.data.shipping_address,
          p_fulfillment: validation.data.fulfillment,
          p_token_hash: verification.tokenHash,
          p_challenge_at: verification.challengeTimestamp,
        }
      );

      if (error) return databaseErrorResponse(error);

      if (
        !isRecord(data) ||
        data.success !== true ||
        typeof data.order_reference !== "string" ||
        !ORDER_REFERENCE_PATTERN.test(data.order_reference) ||
        (
          data.order_status !== "pending_review" &&
          data.order_status !== "cancelled"
        )
      ) {
        return reject(
          "Unable to retrieve your order confirmation. Please retry using the same checkout session.",
          "ORDER_CONFIRMATION_UNAVAILABLE", 503, true
        );
      }

      // >>> ADDED: BREVO EMAIL FOR ORDER REQUEST <<<
      if (data.order_status === "pending_review") {
        const zelleEmail = process.env.ZELLE_RECIPIENT_EMAIL;
        const contactEmail = validation.data.contact.email;
        const contactFirstName = validation.data.contact.first_name;
        
        if (zelleEmail && contactEmail && contactFirstName) {
          await sendBrevoEmail({
            toEmail: contactEmail,
            toName: contactFirstName,
            subject: `Order Received: ${data.order_reference} (Pending Manual Review)`,
            htmlContent: `
              <div style="font-family: sans-serif; color: #ffffff; background-color: #09070d; padding: 24px; border-radius: 8px;">
                <h2 style="color: #d8b4fe; margin-top: 0;">Thank you for your order, ${contactFirstName}!</h2>
                <p>Your order <strong>${data.order_reference}</strong> has been successfully created and is pending manual review.</p>
                <p>Our team will review your order details shortly. If Zelle payment is required, you will receive a separate email with exact payment instructions, or you can check your order status page.</p>
                <p>We appreciate your patience and will notify you once your order is confirmed.</p>
              </div>
            `,
          }).catch(err => console.error("Brevo email failed (order request):", err));
        }
      }
      // >>> END ADDED BLOCK <<<

      return confirmationResponse({
        success: true,
        order_reference: data.order_reference,
        order_status: data.order_status,
        payment_required: false,
        redirect_to: "/order-confirmation",
      }, confirmationToken);
    }

    // Existing trusted commercial quote submission.
    const quoteId = body.quote_id;
    const payload = body.payload;

    if (
      typeof quoteId !== "string" ||
      !UUID_PATTERN.test(quoteId) ||
      !isRecord(payload)
    ) {
      return reject("Invalid checkout quote.", "INVALID_QUOTE");
    }

    if (Buffer.byteLength(JSON.stringify(payload), "utf8") > MAX_PAYLOAD_BYTES) {
      return reject(
        "Checkout information is too large.",
        "REQUEST_TOO_LARGE", 413
      );
    }

    const configuration = await getStorefrontConfiguration();

    if (!configuration || configuration.live_checkout_enabled !== true) {
      return unavailable();
    }

    const verification = await verifyCheckoutTurnstile(body.turnstile_token);

    if (!verification.success) {
      return reject(
        verification.message,
        verification.code,
        verification.status,
        true
      );
    }

    securityConsumed = true;

    const { data, error } = await supabase.rpc(
      "pl_submit_secure_storefront_order_quote", {
        p_quote_id: quoteId,
        p_confirmation_hash: hashOrderConfirmationToken(sessionToken),
        p_payload: payload,
        p_token_hash: verification.tokenHash,
        p_challenge_at: verification.challengeTimestamp,
      }
    );

    if (error) return databaseErrorResponse(error);

    if (
      !isRecord(data) ||
      typeof data.order_reference !== "string" ||
      !ORDER_REFERENCE_PATTERN.test(data.order_reference)
    ) {
      return reject(
        "Order confirmation is temporarily unavailable. Please retry using the same checkout session.",
        "ORDER_CONFIRMATION_UNAVAILABLE", 503, true
      );
    }

    // >>> ADDED: BREVO EMAIL FOR TRUSTED QUOTE SUBMISSION <<<
    const zelleEmail = process.env.ZELLE_RECIPIENT_EMAIL;
    const payloadRecord = isRecord(payload) ? payload : {};
    const contact = isRecord(payloadRecord.contact) ? payloadRecord.contact : {};
    const contactEmail = typeof contact.email === "string" ? contact.email : "";
    const contactFirstName = typeof contact.first_name === "string" ? contact.first_name : "";
    const subtotalCents = typeof payloadRecord.subtotal_cents === "number" ? payloadRecord.subtotal_cents : 0;
    const shippingCents = typeof payloadRecord.shipping_cents === "number" ? payloadRecord.shipping_cents : 0;

    if (zelleEmail && contactEmail && contactFirstName) {
      const totalAmount = ((subtotalCents + shippingCents) / 100).toFixed(2);

      await sendBrevoEmail({
        toEmail: contactEmail,
        toName: contactFirstName,
        subject: `Action Required: Complete Your Zelle Payment for Order ${data.order_reference}`,
        htmlContent: `
          <div style="font-family: sans-serif; color: #ffffff; background-color: #09070d; padding: 24px; border-radius: 8px;">
            <h2 style="color: #d8b4fe; margin-top: 0;">Thank you for your order, ${contactFirstName}!</h2>
            <p>Your order <strong>${data.order_reference}</strong> has been successfully created.</p>
            <p>To complete your purchase, please send the exact amount via Zelle:</p>
            <ul style="background-color: #171021; padding: 16px; border-radius: 8px; border: 1px solid #493064; list-style-type: none;">
              <li style="margin-bottom: 8px;"><strong>Zelle Email:</strong> ${zelleEmail}</li>
              <li style="margin-bottom: 8px;"><strong>Exact Amount:</strong> $${totalAmount}</li>
              <li><strong>Payment Memo:</strong> ${data.order_reference} <em style="color: #fbbf24;">(Required for verification)</em></li>
            </ul>
            <p>After sending, please return to your order confirmation page and click <strong>"I Sent Payment"</strong> so we can manually verify and process your order.</p>
