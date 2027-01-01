
import "server-only";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";

export const ORDER_CONFIRMATION_COOKIE =
  process.env.NODE_ENV === "production"
    ? "__Host-pl_order_confirmation"
    : "pl_order_confirmation";

const ORDER_REFERENCE_PATTERN =
  /^PL-(?:[A-F0-9]{32}|[1-9][0-9]{3,18})$/;

export interface ConfirmationItem {
  sku: string;
  name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface OrderConfirmation {
  order_reference: string;
  order_status: "pending_review" | "pending_payment" | "confirmed" | "cancelled";
  payment_status: "unpaid" | "paid" | "failed" | "refunded";
  fulfillment_status:
    | "unfulfilled"
    | "processing"
    | "shipped"
    | "ready_for_pickup"
    | "completed"
    | "cancelled";
  fulfillment: "shipping" | "pickup";
  currency: "USD";
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number | null;
  total_cents: number | null;
  created_at: string;
  items: ConfirmationItem[];
}

type ConfirmationResult =
  | { status: "found"; order: OrderConfirmation }
  | { status: "missing" }
  | { status: "unavailable" };

function validMoney(value: unknown): value is number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
}

function validConfirmation(value: unknown): value is OrderConfirmation {
  if (!isRecord(value)) return false;

  const order = value as Partial<OrderConfirmation>;

  if (
    typeof order.order_reference !== "string" ||
    !ORDER_REFERENCE_PATTERN.test(order.order_reference) ||
    order.currency !== "USD" ||
    !["shipping", "pickup"].includes(order.fulfillment ?? "") ||
    !["pending_review", "pending_payment", "confirmed", "cancelled"]
      .includes(order.order_status ?? "") ||
    !["unpaid", "paid", "failed", "refunded"]
      .includes(order.payment_status ?? "") ||
    ![
      "unfulfilled", "processing", "shipped",
      "ready_for_pickup", "completed", "cancelled",
    ].includes(order.fulfillment_status ?? "") ||
    !validMoney(order.subtotal_cents) ||
    order.subtotal_cents <= 0 ||
    !validMoney(order.discount_cents) ||
    !validMoney(order.shipping_cents) ||
    typeof order.created_at !== "string" ||
    !Number.isFinite(Date.parse(order.created_at)) ||
    !Array.isArray(order.items) ||
    order.items.length < 1 ||
    order.items.length > 100
  ) {
    return false;
  }

  if (
    order.discount_cents > order.subtotal_cents ||
    (order.fulfillment === "pickup" && order.shipping_cents !== 0)
  ) {
    return false;
  }

  const estimatedTotal =
    order.subtotal_cents - order.discount_cents + order.shipping_cents;

  if (!Number.isSafeInteger(estimatedTotal) || estimatedTotal < 0) {
    return false;
  }

  if (order.tax_cents === null || order.total_cents === null) {
    if (
      order.tax_cents !== null ||
      order.total_cents !== null ||
      order.payment_status !== "unpaid" ||
      !(
        (
          order.order_status === "pending_review" &&
          order.fulfillment_status === "unfulfilled"
        ) ||
        (
          order.order_status === "cancelled" &&
          order.fulfillment_status === "cancelled"
        )
      )
    ) {
      return false;
    }
  } else {
    if (
      order.order_status === "pending_review" ||
      !validMoney(order.tax_cents) ||
      !validMoney(order.total_cents)
    ) {
      return false;
    }

    const finalTotal = estimatedTotal + order.tax_cents;

    if (
      !Number.isSafeInteger(finalTotal) ||
      order.total_cents !== finalTotal
    ) {
      return false;
    }
  }

  let subtotal = 0;
  const seenSkus = new Set<string>();

  for (const item of order.items) {
    if (
      !item ||
      typeof item.sku !== "string" ||
      !item.sku.trim() ||
      seenSkus.has(item.sku) ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99 ||
      !validMoney(item.unit_price_cents) ||
      item.unit_price_cents <= 0 ||
      !validMoney(item.line_total_cents) ||
      !Number.isSafeInteger(item.unit_price_cents * item.quantity) ||
      item.line_total_cents !== item.unit_price_cents * item.quantity
    ) {
      return false;
    }

    seenSkus.add(item.sku);
    subtotal += item.line_total_cents;

    if (!Number.isSafeInteger(subtotal)) return false;
  }

  return subtotal === order.subtotal_cents;
}

export function hashOrderConfirmationToken(token: string): string {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Invalid confirmation token.");
  }

  return createHash("sha256")
    .update("pharmatide:order-confirmation:v1\0")
    .update(token)
    .digest("hex");
}

export async function getOrderConfirmation(): Promise<ConfirmationResult> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ORDER_CONFIRMATION_COOKIE)?.value;

    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return { status: "missing" };
    }

    const url =
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL;

    const key =
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) return { status: "unavailable" };

    const supabase = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: (input, init) => fetch(input, {
          ...init,
          cache: "no-store",
        }),
      },
    });

    const { data, error } = await supabase.rpc(
      "pl_get_storefront_order_confirmation", {
        p_confirmation_hash: hashOrderConfirmationToken(token),
      }
    );

    if (error) return { status: "unavailable" };
    if (!data) return { status: "missing" };
    if (!validConfirmation(data)) return { status: "unavailable" };

    return { status: "found", order: data };
  } catch {
    return { status: "unavailable" };
  }
}
