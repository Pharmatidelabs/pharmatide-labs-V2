
"use server";

import { cookies, headers } from "next/headers";
import { getCheckoutServiceClient } from "@/lib/commerce/checkout-session";
import { getStorefrontConfiguration } from "@/lib/commerce/storefront-config";
import {
  ORDER_CONFIRMATION_COOKIE,
  hashOrderConfirmationToken,
} from "@/lib/commerce/order-confirmation";

const REFERENCE_PATTERN =
  /^PL-(?:[A-F0-9]{32}|[1-9][0-9]{3,18})$/;

export type PaymentDeclarationResult = {
  status: "awaiting" | "declared" | "unavailable";
  message: string;
  declaredAt?: string;
};

function unavailable(): PaymentDeclarationResult {
  return {
    status: "unavailable",
    message: "Payment status could not be verified. Please refresh your order before continuing.",
  };
}

function declared(timestamp: string): PaymentDeclarationResult {
  return {
    status: "declared",
    message: "Your payment declaration has been recorded and is awaiting manual verification.",
    declaredAt: timestamp,
  };
}

function validDate(value: unknown): value is string {
  return typeof value === "string" &&
    Number.isFinite(Date.parse(value));
}

async function getPaymentContext(orderReference: string) {
  if (
    typeof orderReference !== "string" ||
    !REFERENCE_PATTERN.test(orderReference)
  ) {
    return null;
  }

  const requestHeaders = await headers();

  if (
    requestHeaders.get("origin") !==
    "https://pharmatidelabs.com"
  ) {
    return null;
  }

  if (process.env.ZELLE_PAYMENTS_ENABLED !== "true") {
    return null;
  }

  const recipient = process.env.ZELLE_RECIPIENT_EMAIL?.trim() ?? "";

  if (
    recipient.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) ||
    ["info@email", "info@email123z.com"].includes(
      recipient.toLowerCase()
    )
  ) {
    return null;
  }

  const configuration = await getStorefrontConfiguration();

  if (configuration?.live_checkout_enabled !== true) {
    return null;
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(ORDER_CONFIRMATION_COOKIE)?.value;

  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return null;
  }

  return {
    supabase: getCheckoutServiceClient(),
    confirmationHash: hashOrderConfirmationToken(token),
  };
}

export async function getPaymentDeclarationStatus(
  orderReference: string
): Promise<PaymentDeclarationResult> {
  try {
    const context = await getPaymentContext(orderReference);

    if (!context) return unavailable();

    const { data, error } = await context.supabase.rpc(
      "pl_get_storefront_order_confirmation",
      {
        p_confirmation_hash: context.confirmationHash,
      }
    );

    if (
      error ||
      !data ||
      data.order_reference !== orderReference ||
      data.order_status !== "pending_payment" ||
      data.payment_status !== "unpaid" ||
      data.fulfillment_status !== "unfulfilled" ||
      !Number.isSafeInteger(data.total_cents) ||
      data.total_cents <= 0
    ) {
      return unavailable();
    }

    if (validDate(data.payment_declared_at)) {
      return declared(data.payment_declared_at);
    }

    if (data.payment_declared_at !== null) {
      return unavailable();
    }

    return {
      status: "awaiting",
      message: "",
    };
  } catch {
    return unavailable();
  }
}

export async function declareOrderPayment(
  orderReference: string
): Promise<PaymentDeclarationResult> {
  try {
    const context = await getPaymentContext(orderReference);

    if (!context) return unavailable();

    const { data, error } = await context.supabase.rpc(
      "pl_declare_order_payment",
      {
        p_confirmation_hash: context.confirmationHash,
        p_order_reference: orderReference,
      }
    );

    if (
      error ||
      !data ||
      data.success !== true ||
      data.order_reference !== orderReference ||
      data.payment_status !== "unpaid" ||
      !validDate(data.payment_declared_at)
    ) {
      return unavailable();
    }

    return declared(data.payment_declared_at);
  } catch {
    return unavailable();
  }
}
