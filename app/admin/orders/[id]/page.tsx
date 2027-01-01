
import type { Metadata } from "next";
import type { ReactNode } from "react";

import Link from "next/link";
import { redirect } from "next/navigation";

import {
  ArrowLeft,
  AlertCircle,
  AlertTriangle,
  ShoppingBag,
  ShieldCheck,
  Package,
  Truck,
  MapPin,
  User,
  CreditCard,
  History,
  Receipt,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";

import OrderProcessingControls from
  "@/components/admin/OrderProcessingControls";

import OrderFulfillmentControls from
  "@/components/admin/OrderFulfillmentControls";

// =================================================
// PHARMATIDE LABS
// C011.6B.2 - PRODUCTION ORDER DETAILS
// =================================================

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Details | Pharmatide Labs Admin",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const TIMEZONE = "America/New_York";

const panelClass =
  "min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923]";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 " +
  "rounded-lg border border-[#493064] bg-[#302044] " +
  "px-4 py-2 text-sm font-medium text-purple-200 " +
  "transition-colors hover:bg-[#402958] " +
  "focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-purple-400";

// =================================================
// TYPES
// =================================================

interface OrderPageProps {
  params: Promise<{ id: string }>;
}

interface CustomerContact {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
}

interface ShippingAddress {
  address1: string;
  address2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: "US";
}

interface AdminOrder {
  id: string;
  order_reference: string;
  currency: "USD";

  order_status: string;
  payment_status: string;
  fulfillment_status: string;

  fulfillment: "shipping" | "pickup";

  customer_contact: CustomerContact;
  shipping_address: ShippingAddress | null;

  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number | null;
  total_cents: number | null;

  payment_verified_at: string | null;
  payment_verified_by: string | null;
  payment_verified_amount_cents: number | null;
  payment_verification_reference: string | null;

  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;

  shipping_carrier: string | null;
  tracking_number: string | null;
  shipped_at: string | null;
  shipped_by: string | null;

  pickup_ready_at: string | null;
  pickup_ready_by: string | null;

  completed_at: string | null;
  completed_by: string | null;

  created_at: string;
  updated_at: string;
}

interface OrderItem {
  id: string;
  product_id: string;
  variant_id: string;
  sku: string;
  product_name: string;
  product_slug: string;
  image_path: string | null;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

interface InventoryDeduction {
  order_reference: string;
  total_units: number;
  deducted_by: string;
  deducted_at: string;
}

interface ReservationLine {
  variant_id: string;
  quantity: number;
  reservation_status: "active" | "consumed" | "released";
  created_at: string;
  expires_at: string;
  closed_at: string | null;
  close_reason: string | null;
}

interface ReservationSummary {
  reservation_lines: number;
  total_units: number;
  active_units: number;
  consumed_units: number;
  released_units: number;
  reserved_at: string | null;
  reservation_expires_at: string | null;
  is_overdue: boolean;
  lines: ReservationLine[];
}

interface OrderDetailsResult {
  success: true;
  checked_at: string;
  order: AdminOrder;
  items: OrderItem[];
  inventory_deduction: InventoryDeduction | null;
  inventory_reservations: ReservationSummary;
}

interface ActivityEvent {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  type: "neutral" | "success" | "danger";
}

// =================================================
// GENERAL VALIDATION
// =================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

function isText(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

function isNullableText(
  value: unknown
): value is string | null {
  return value === null || typeof value === "string";
}

function isCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value))
  );
}

function isNullableDate(
  value: unknown
): value is string | null {
  return value === null || isDate(value);
}

function isNullableUuid(
  value: unknown
): value is string | null {
  return value === null || isUuid(value);
}

function validTextLength(
  value: unknown,
  maxLength: number
): value is string {
  return (
    isText(value) &&
    value.trim().length <= maxLength &&
    !/[\u0000-\u001F\u007F-\u009F]/.test(value)
  );
}

function allNull(values: unknown[]): boolean {
  return values.every((value) => value === null);
}

function allPresent(values: unknown[]): boolean {
  return values.every(
    (value) => value !== null && value !== undefined
  );
}

// =================================================
// CUSTOMER AND ADDRESS VALIDATION
// =================================================

function isCustomer(
  value: unknown
): value is CustomerContact {
  return (
    isRecord(value) &&
    isNullableText(value.first_name) &&
    isNullableText(value.last_name) &&
    isNullableText(value.email) &&
    isNullableText(value.phone)
  );
}

function isAddress(
  value: unknown
): value is ShippingAddress {
  return (
    isRecord(value) &&
    isText(value.address1) &&
    (
      value.address2 === undefined ||
      isNullableText(value.address2)
    ) &&
    isText(value.city) &&
    isText(value.state) &&
    isText(value.postal_code) &&
    value.country === "US"
  );
}

// =================================================
// ORDER VALIDATION
// =================================================

function isAdminOrder(
  value: unknown
): value is AdminOrder {
  if (!isRecord(value)) return false;

  if (
    !isUuid(value.id) ||
    !isText(value.order_reference) ||
    value.currency !== "USD" ||

    !isText(value.order_status) ||
    !isText(value.payment_status) ||
    !isText(value.fulfillment_status) ||

    ![
      "pending_review",
      "pending_payment",
      "confirmed",
      "cancelled",
    ].includes(value.order_status) ||

    ![
      "unpaid",
      "paid",
      "failed",
      "refunded",
    ].includes(value.payment_status) ||

    ![
      "unfulfilled",
      "processing",
      "shipped",
      "ready_for_pickup",
      "completed",
      "cancelled",
    ].includes(value.fulfillment_status) ||

    (
      value.fulfillment !== "shipping" &&
      value.fulfillment !== "pickup"
    ) ||

    !isCustomer(value.customer_contact) ||

    !isCount(value.subtotal_cents) ||
    !isCount(value.discount_cents) ||
    !isCount(value.shipping_cents) ||

    (
      value.tax_cents !== null &&
      !isCount(value.tax_cents)
    ) ||

    (
      value.total_cents !== null &&
      !isCount(value.total_cents)
    ) ||

    !isDate(value.created_at) ||
    !isDate(value.updated_at) ||

    !isNullableDate(value.payment_verified_at) ||
    !isNullableUuid(value.payment_verified_by) ||

    (
      value.payment_verified_amount_cents !== null &&
      !isCount(value.payment_verified_amount_cents)
    ) ||

    !isNullableText(value.payment_verification_reference) ||

    !isNullableDate(value.cancelled_at) ||
    !isNullableUuid(value.cancelled_by) ||
    !isNullableText(value.cancellation_reason) ||

    !isNullableText(value.shipping_carrier) ||
    !isNullableText(value.tracking_number) ||
    !isNullableDate(value.shipped_at) ||
    !isNullableUuid(value.shipped_by) ||

    !isNullableDate(value.pickup_ready_at) ||
    !isNullableUuid(value.pickup_ready_by) ||

    !isNullableDate(value.completed_at) ||
    !isNullableUuid(value.completed_by)
  ) {
    return false;
  }

  if (
    value.subtotal_cents <= 0 ||
    value.discount_cents > value.subtotal_cents
  ) {
    return false;
  }

  const estimatedTotal =
    value.subtotal_cents -
    value.discount_cents +
    value.shipping_cents;

  if (!Number.isSafeInteger(estimatedTotal)) {
    return false;
  }

  // Order requests awaiting manual review may have
  // unfinalized tax and total amounts.

  if (
    value.tax_cents === null ||
    value.total_cents === null
  ) {
    if (
      value.tax_cents !== null ||
      value.total_cents !== null ||
      value.payment_status !== "unpaid" ||

      !(
        (
          value.order_status === "pending_review" &&
          value.fulfillment_status === "unfulfilled"
        ) ||
        (
          value.order_status === "cancelled" &&
          value.fulfillment_status === "cancelled"
        )
      )
    ) {
      return false;
    }
  } else {
    const expectedTotal =
      estimatedTotal + value.tax_cents;

    if (
      value.order_status === "pending_review" ||
      !Number.isSafeInteger(expectedTotal) ||
      expectedTotal !== value.total_cents
    ) {
      return false;
    }
  }

  if (
    value.fulfillment === "shipping" &&
    !isAddress(value.shipping_address)
  ) {
    return false;
  }

  if (
    value.fulfillment === "pickup" &&
    (
      value.shipping_address !== null ||
      value.shipping_cents !== 0
    )
  ) {
    return false;
  }

  return true;
}

// =================================================
// ORDER ITEM VALIDATION
// =================================================

function isOrderItem(
  value: unknown
): value is OrderItem {
  if (!isRecord(value)) return false;

  if (
    !isUuid(value.id) ||
    !isUuid(value.product_id) ||
    !isUuid(value.variant_id) ||

    !isText(value.sku) ||
    !isText(value.product_name) ||
    !isText(value.product_slug) ||
    !isNullableText(value.image_path) ||

    !isCount(value.quantity) ||
    value.quantity < 1 ||
    value.quantity > 99 ||

    !isCount(value.unit_price_cents) ||
    value.unit_price_cents <= 0 ||

    !isCount(value.line_total_cents)
  ) {
    return false;
  }

  const lineTotal =
    value.quantity * value.unit_price_cents;

  return (
    Number.isSafeInteger(lineTotal) &&
    lineTotal === value.line_total_cents
  );
}

// =================================================
// INVENTORY VALIDATION
// =================================================

function isDeduction(
  value: unknown
): value is InventoryDeduction {
  return (
    isRecord(value) &&
    isText(value.order_reference) &&
    isCount(value.total_units) &&
    value.total_units > 0 &&
    isUuid(value.deducted_by) &&
    isDate(value.deducted_at)
  );
}

function isReservationLine(
  value: unknown
): value is ReservationLine {
  if (!isRecord(value)) return false;

  if (
    !isUuid(value.variant_id) ||
    !isCount(value.quantity) ||
    value.quantity < 1 ||
    value.quantity > 99 ||

    (
      value.reservation_status !== "active" &&
      value.reservation_status !== "consumed" &&
      value.reservation_status !== "released"
    ) ||

    !isDate(value.created_at) ||
    !isDate(value.expires_at) ||
    !isNullableDate(value.closed_at) ||
    !isNullableText(value.close_reason)
  ) {
    return false;
  }

  if (
    Date.parse(value.expires_at) <=
    Date.parse(value.created_at)
  ) {
    return false;
  }

  if (value.reservation_status === "active") {
    return (
      value.closed_at === null &&
      value.close_reason === null
    );
  }

  return (
    isDate(value.closed_at) &&
    Date.parse(value.closed_at) >=
      Date.parse(value.created_at) &&
    isText(value.close_reason)
  );
}

function isReservationSummary(
  value: unknown
): value is ReservationSummary {
  if (!isRecord(value)) return false;

  if (
    !isCount(value.reservation_lines) ||
    !isCount(value.total_units) ||
    !isCount(value.active_units) ||
    !isCount(value.consumed_units) ||
    !isCount(value.released_units) ||

    !isNullableDate(value.reserved_at) ||
    !isNullableDate(value.reservation_expires_at) ||

    typeof value.is_overdue !== "boolean" ||
    !Array.isArray(value.lines) ||
    value.lines.length > 100 ||
    !value.lines.every(isReservationLine)
  ) {
    return false;
  }

  const lines: ReservationLine[] = value.lines;

  const seen = new Set<string>();

  let active = 0;
  let consumed = 0;
  let released = 0;

  for (const line of lines) {
    const variantId =
      line.variant_id.toLowerCase();

    if (seen.has(variantId)) return false;

    seen.add(variantId);

    if (line.reservation_status === "active") {
      active += line.quantity;
    }

    if (line.reservation_status === "consumed") {
      consumed += line.quantity;
    }

    if (line.reservation_status === "released") {
      released += line.quantity;
    }
  }

  return (
    value.reservation_lines === lines.length &&
    value.active_units === active &&
    value.consumed_units === consumed &&
    value.released_units === released &&
    value.total_units === active + consumed + released
  );
}

// =================================================
// COMPLETE RPC RESPONSE VALIDATION
// =================================================

function isOrderDetailsResult(
  value: unknown,
  expectedOrderId: string
): value is OrderDetailsResult {
  if (
    !isRecord(value) ||
    value.success !== true ||
    !isDate(value.checked_at) ||
    !isAdminOrder(value.order) ||

    value.order.id.toLowerCase() !== expectedOrderId ||

    !Array.isArray(value.items) ||
    value.items.length < 1 ||
    value.items.length > 100 ||
    !value.items.every(isOrderItem) ||

    (
      value.inventory_deduction !== null &&
      !isDeduction(value.inventory_deduction)
    ) ||

    !isReservationSummary(value.inventory_reservations)
  ) {
    return false;
  }

  const items: OrderItem[] = value.items;

  const itemIds = new Set<string>();
  const variants = new Set<string>();

  let subtotal = 0;
  let units = 0;

  for (const item of items) {
    const itemId = item.id.toLowerCase();

    const variantId =
      item.variant_id.toLowerCase();

    if (
      itemIds.has(itemId) ||
      variants.has(variantId)
    ) {
      return false;
    }

    itemIds.add(itemId);
    variants.add(variantId);

    subtotal += item.line_total_cents;
    units += item.quantity;

    if (!Number.isSafeInteger(subtotal)) {
      return false;
    }
  }

  if (subtotal !== value.order.subtotal_cents) {
    return false;
  }

  if (
    value.inventory_deduction !== null &&
    (
      value.inventory_deduction.order_reference !==
        value.order.order_reference ||

      value.inventory_deduction.total_units !== units
    )
  ) {
    return false;
  }

  return true;
}

// =================================================
// PAYMENT AND CANCELLATION CONSISTENCY
// =================================================

function paymentMetadataValid(
  order: AdminOrder
): boolean {
  const fields = [
    order.payment_verified_at,
    order.payment_verified_by,
    order.payment_verified_amount_cents,
    order.payment_verification_reference,
  ];

  if (
    order.payment_status === "unpaid" ||
    order.payment_status === "failed"
  ) {
    return allNull(fields);
  }

  if (
    order.payment_status === "paid" ||
    order.payment_status === "refunded"
  ) {
    return (
      allPresent(fields) &&
      order.total_cents !== null &&
      order.payment_verified_amount_cents !== null &&
      order.payment_verified_amount_cents > 0 &&

      order.payment_verified_amount_cents ===
        order.total_cents &&

      validTextLength(
        order.payment_verification_reference,
        250
      ) &&

      order.payment_verified_at !== null &&

      Date.parse(order.payment_verified_at) >=
        Date.parse(order.created_at)
    );
  }

  return false;
}

function cancellationMetadataValid(
  order: AdminOrder
): boolean {
  const fields = [
    order.cancelled_at,
    order.cancelled_by,
    order.cancellation_reason,
  ];

  if (order.order_status !== "cancelled") {
    return allNull(fields);
  }

  return (
    allPresent(fields) &&
    order.fulfillment_status === "cancelled" &&
    isText(order.cancellation_reason) &&
    order.cancellation_reason.trim().length <= 1000 &&
    order.cancelled_at !== null &&

    Date.parse(order.cancelled_at) >=
      Date.parse(order.created_at)
  );
}

// =================================================
// FULFILLMENT CONSISTENCY
// =================================================

function fulfillmentMetadataValid(
  order: AdminOrder
): boolean {
  const shippingFields = [
    order.shipping_carrier,
    order.tracking_number,
    order.shipped_at,
    order.shipped_by,
  ];

  const pickupFields = [
    order.pickup_ready_at,
    order.pickup_ready_by,
  ];

  const completionFields = [
    order.completed_at,
    order.completed_by,
  ];

  const shippingAbsent =
    allNull(shippingFields);

  const pickupAbsent =
    allNull(pickupFields);

  const completionAbsent =
    allNull(completionFields);

  const noFulfillmentHistory =
    shippingAbsent &&
    pickupAbsent &&
    completionAbsent;

  const verifiedAt =
    order.payment_verified_at !== null
      ? Date.parse(order.payment_verified_at)
      : null;

  const createdAt =
    Date.parse(order.created_at);

  const shippingRecorded =
    order.fulfillment === "shipping" &&
    allPresent(shippingFields) &&
    pickupAbsent &&

    validTextLength(order.shipping_carrier, 100) &&
    validTextLength(order.tracking_number, 150) &&

    order.shipped_at !== null &&
    verifiedAt !== null &&

    Date.parse(order.shipped_at) >= verifiedAt &&
    Date.parse(order.shipped_at) >= createdAt;

  const pickupRecorded =
    order.fulfillment === "pickup" &&
    allPresent(pickupFields) &&
    shippingAbsent &&

    order.pickup_ready_at !== null &&
    verifiedAt !== null &&

    Date.parse(order.pickup_ready_at) >= verifiedAt &&
    Date.parse(order.pickup_ready_at) >= createdAt;

  const fulfillmentRecordedAt =
    order.fulfillment === "shipping"
      ? order.shipped_at
      : order.pickup_ready_at;

  const completionRecorded =
    allPresent(completionFields) &&
    order.completed_at !== null &&
    fulfillmentRecordedAt !== null &&

    Date.parse(order.completed_at) >=
      Date.parse(fulfillmentRecordedAt);

  switch (order.fulfillment_status) {
    case "unfulfilled":
      return (
        (
          (
            order.order_status === "pending_review" &&
            order.payment_status === "unpaid"
          ) ||
          (
            order.order_status === "pending_payment" &&
            (
              order.payment_status === "unpaid" ||
              order.payment_status === "failed"
            )
          )
        ) &&
        noFulfillmentHistory
      );

    case "cancelled":
      return (
        order.order_status === "cancelled" &&
        (
          order.payment_status === "unpaid" ||
          order.payment_status === "failed"
        ) &&
        noFulfillmentHistory
      );

    case "processing":
      return (
        order.order_status === "confirmed" &&
        order.payment_status === "paid" &&
        noFulfillmentHistory
      );

    case "shipped":
      return (
        order.order_status === "confirmed" &&
        order.payment_status === "paid" &&
        shippingRecorded &&
        completionAbsent
      );

    case "ready_for_pickup":
      return (
        order.order_status === "confirmed" &&
        order.payment_status === "paid" &&
        pickupRecorded &&
        completionAbsent
      );

    case "completed":
      return (
        order.order_status === "confirmed" &&
        order.payment_status === "paid" &&
        (shippingRecorded || pickupRecorded) &&
        completionRecorded
      );

    default:
      return false;
  }
}

// =================================================
// FORMATTING
// =================================================

const currencyFormatter = new Intl.NumberFormat(
  "en-US",
  {
    style: "currency",
    currency: "USD",
  }
);

function formatMoney(cents: number | null) {
  if (cents === null) {
    return "Not finalized";
  }

  return currencyFormatter.format(cents / 100);
}

function formatDate(value: string | null) {
  if (value === null) {
    return "Not recorded";
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function displayText(value: string | null) {
  return value?.trim() || "Not recorded";
}

function formatStatus(value: string) {
  const labels: Record<string, string> = {
    pending_review: "Awaiting Manual Review",
    pending_payment: "Pending Payment",
    confirmed: "Confirmed",
    cancelled: "Cancelled",

    unpaid: "Unpaid",
    paid: "Paid",
    failed: "Failed",
    refunded: "Refunded",

    unfulfilled: "Unfulfilled",
    processing: "Processing",
    shipped: "Shipped",
    ready_for_pickup: "Ready for Pickup",
    completed: "Completed",

    shipping: "Shipping",
    pickup: "Local Pickup",

    active: "Reserved",
    consumed: "Consumed",
    released: "Released",
  };

  return labels[value] ?? "Unknown Status";
}

// =================================================
// REUSABLE UI COMPONENTS
// =================================================

function StatusBadge({
  status,
}: {
  status: string;
}) {
  let color =
    "border-[#494451] bg-[#292630] text-gray-300";

  switch (status) {
    case "confirmed":
    case "paid":
    case "completed":
    case "consumed":
      color =
        "border-[#24573d] bg-[#123024] text-green-300";
      break;

    case "pending_review":
    case "pending_payment":
    case "unpaid":
    case "active":
      color =
        "border-[#685025] bg-[#352a16] text-amber-300";
      break;

    case "processing":
    case "shipped":
    case "ready_for_pickup":
      color =
        "border-[#493064] bg-[#302044] text-purple-200";
      break;

    case "cancelled":
    case "failed":
      color =
        "border-[#71303f] bg-[#371c23] text-red-300";
      break;

    case "refunded":
    case "released":
      color =
        "border-[#35536c] bg-[#192d40] text-blue-300";
      break;
  }

  return (
    <span
      className={
        "inline-flex max-w-full rounded-md border " +
        "px-2.5 py-1 text-xs font-medium " +
        color
      }
    >
      {formatStatus(status)}
    </span>
  );
}

function DetailField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium text-gray-400">
        {label}
      </p>

      <div className="break-words text-sm text-gray-100">
        {children}
      </div>
    </div>
  );
}

function Panel({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={panelClass}>
      <div className="flex items-center gap-2 border-b border-[#35303f] px-4 py-4 sm:px-5">

        <span className="shrink-0 text-purple-300">
          {icon}
        </span>

        <h2 className="font-semibold text-gray-100">
          {title}
        </h2>

      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {children}
      </div>
    </section>
  );
}

function SummaryRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-gray-400">
        {label}
      </span>

      <span className="text-right font-medium tabular-nums text-gray-100">
        {value}
      </span>
    </div>
  );
}

function InventoryMetric({
  label,
  value,
  color = "text-gray-100",
}: {
  label: string;
  value: number;
  color?: string;
}) {
  return (
    <div className="rounded-lg border border-[#35303f] bg-[#141218] p-3">
      <p className="text-xs text-gray-400">
        {label}
      </p>

      <p
        className={
          "mt-1 text-2xl font-bold tabular-nums " +
          color
        }
      >
        {value}
      </p>
    </div>
  );
}

// =================================================
// ORDER ACTIVITY TIMELINE
// =================================================

function buildActivity(
  order: AdminOrder,
  reservations: ReservationSummary,
  deduction: InventoryDeduction | null
): ActivityEvent[] {
  const events: ActivityEvent[] = [
    {
      id: "created",

      title:
        order.total_cents === null
          ? "Order Request Submitted"
          : "Order Submitted",

      description:
        order.total_cents === null
          ? "Customer order request recorded for manual review."
          : "Customer order recorded.",

      timestamp: order.created_at,
      type: "neutral",
    },
  ];

  if (reservations.reserved_at !== null) {
    events.push({
      id: "reserved",
      title: "Inventory Reserved",

      description:
        `${reservations.total_units} units reserved for this order.`,

      timestamp: reservations.reserved_at,
      type: "neutral",
    });
  }

  if (order.payment_verified_at !== null) {
    events.push({
      id: "payment",
      title: "Payment Verification Recorded",

      description:
        order.payment_verified_amount_cents !== null
          ? `${formatMoney(order.payment_verified_amount_cents)} recorded as verified by the owner.`
          : "Payment verification record requires review.",

      timestamp: order.payment_verified_at,
      type: "success",
    });
  }

  if (deduction !== null) {
    events.push({
      id: "deducted",
      title: "Inventory Deducted",

      description:
        `${deduction.total_units} physical inventory units deducted.`,

      timestamp: deduction.deducted_at,
      type: "success",
    });
  }

  if (order.shipped_at !== null) {
    events.push({
      id: "shipped",
      title: "Shipment Recorded",

      description:
        `Carrier: ${displayText(order.shipping_carrier)}. ` +
        `Tracking: ${displayText(order.tracking_number)}.`,

      timestamp: order.shipped_at,
      type: "neutral",
    });
  }

  if (order.pickup_ready_at !== null) {
    events.push({
      id: "pickup-ready",
      title: "Ready for Local Pickup",

      description:
        "Owner recorded that the order is ready for collection.",

      timestamp: order.pickup_ready_at,
      type: "neutral",
    });
  }

  if (order.completed_at !== null) {
    events.push({
      id: "completed",
      title: "Completion Recorded",

      description:
        order.fulfillment === "shipping"
          ? "Owner recorded fulfillment completion."
          : "Owner recorded customer collection.",

      timestamp: order.completed_at,
      type: "success",
    });
  }

  if (order.cancelled_at !== null) {
    events.push({
      id: "cancelled",
      title: "Order Cancelled",

      description:
        order.cancellation_reason ||
        "Cancellation recorded.",

      timestamp: order.cancelled_at,
      type: "danger",
    });
  }

  const releasedDates = reservations.lines
    .filter(
      (line) => line.reservation_status === "released"
    )
    .map((line) => line.closed_at)
    .filter((date): date is string => date !== null)
    .sort((a, b) => Date.parse(b) - Date.parse(a));

  if (releasedDates.length > 0) {
    events.push({
      id: "released",
      title: "Inventory Released",

      description:
        `${reservations.released_units} reserved units returned to availability.`,

      timestamp: releasedDates[0],
      type: "neutral",
    });
  }

  return events.sort(
    (a, b) =>
      Date.parse(a.timestamp) - Date.parse(b.timestamp)
  );
}

function OrderActivity({
  events,
}: {
  events: ActivityEvent[];
}) {
  return (
    <Panel
      icon={<History size={19} aria-hidden="true" />}
      title="Order Activity"
    >
      <ol>
        {events.map((event, index) => {
          const last =
            index === events.length - 1;

          const color =
            event.type === "success"
              ? "border-[#24573d] bg-[#123024] text-green-300"
              : event.type === "danger"
                ? "border-[#71303f] bg-[#371c23] text-red-300"
                : "border-[#493064] bg-[#302044] text-purple-300";

          return (
            <li
              key={event.id}
              className="relative flex items-start gap-3"
            >
              {!last && (
                <span
                  className="absolute bottom-0 left-[15px] top-8 w-px bg-[#35303f]"
                  aria-hidden="true"
                />
              )}

              <div
                className={
                  "relative z-10 flex h-8 w-8 shrink-0 " +
                  "items-center justify-center rounded-full border " +
                  color
                }
              >
                {event.type === "success" ? (
                  <CheckCircle2
                    size={16}
                    aria-hidden="true"
                  />
                ) : event.type === "danger" ? (
                  <XCircle
                    size={16}
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    size={15}
                    aria-hidden="true"
                  />
                )}
              </div>

              <div
                className={
                  "min-w-0 flex-1 space-y-1 " +
                  (last ? "" : "pb-6")
                }
              >
                <p className="text-sm font-semibold text-gray-100">
                  {event.title}
                </p>

                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-gray-400">
                  {event.description}
                </p>

                <p className="text-xs text-gray-500">
                  {formatDate(event.timestamp)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

// =================================================
// ERROR AND NOT FOUND STATES
// =================================================

function OrderUnavailable({
  missing,
}: {
  missing: boolean;
}) {
  return (
    <main className="min-w-0 bg-[#09070d] px-4 py-6 text-gray-100 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">

        <Link
          href="/admin/orders"
          prefetch={false}
          className={buttonClass}
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Back to Orders
        </Link>

        <section
          role="alert"
          className={`${panelClass} space-y-4 p-5`}
        >
          <div className="flex items-center gap-3">

            <AlertCircle
              size={24}
              className="shrink-0 text-amber-300"
              aria-hidden="true"
            />

            <h1 className="text-xl font-semibold">
              {missing
                ? "Order not found"
                : "Order details unavailable"}
            </h1>

          </div>

          <p className="text-sm leading-relaxed text-gray-400">
            {missing
              ? "The requested order could not be found."
              : "The order information could not be verified. Please return to Orders and try again."}
          </p>

        </section>
      </div>
    </main>
  );
}

// =================================================
// MAIN ADMIN ORDER DETAILS PAGE
// =================================================

export default async function AdminOrderDetailsPage({
  params,
}: OrderPageProps) {
  const session = await getAdminSession();

  if (!session) {
    redirect("/admin/login");
  }

  if (
    session.role !== "owner" ||
    !session.mfaVerified
  ) {
    redirect("/admin");
  }

  const { id } = await params;

  if (!UUID_PATTERN.test(id)) {
    return <OrderUnavailable missing={true} />;
  }

  const orderId = id.toLowerCase();

  let result: unknown;

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_order",
        {
          p_order_id: orderId,
        }
      );

    if (error) {
      return <OrderUnavailable missing={false} />;
    }

    result = data;

  } catch {
    return <OrderUnavailable missing={false} />;
  }

  if (
    isRecord(result) &&
    result.success === false &&
    result.error === "ORDER_NOT_FOUND"
  ) {
    return <OrderUnavailable missing={true} />;
  }

  if (!isOrderDetailsResult(result, orderId)) {
    return <OrderUnavailable missing={false} />;
  }

  const order = result.order;
  const items = result.items;

  const deduction =
    result.inventory_deduction;

  const reservations =
    result.inventory_reservations;

  const customer =
    order.customer_contact;

  const address =
    order.shipping_address;

  const customerName = [
    customer.first_name,
    customer.last_name,
  ].filter(Boolean).join(" ").trim();

  const orderedUnits = items.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const estimatedTotal =
    order.subtotal_cents -
    order.discount_cents +
    order.shipping_cents;

  const unfinalizedOrder =
    order.total_cents === null;

  const awaitingManualReview =
    order.order_status === "pending_review";

  const itemsByVariant =
    new Map<string, OrderItem>(
      items.map((item) => [
        item.variant_id.toLowerCase(),
        item,
      ] as const)
    );

  // =================================================
  // VERIFY ORDER-LINKED INVENTORY CONSISTENCY
  // =================================================

  const reservationLinesMatch =
    reservations.lines.length === items.length &&
    reservations.lines.every((line) => {
      const item = itemsByVariant.get(
        line.variant_id.toLowerCase()
      );

      return (
        item !== undefined &&
        item.quantity === line.quantity
      );
    });

  const pendingPaymentOrder =
    order.order_status === "pending_payment" &&
    order.fulfillment_status === "unfulfilled" &&
    (
      order.payment_status === "unpaid" ||
      order.payment_status === "failed"
    );

  const pendingInventoryMismatch =
    pendingPaymentOrder &&
    (
      !reservationLinesMatch ||
      reservations.active_units !== orderedUnits ||
      reservations.consumed_units !== 0 ||
      reservations.released_units !== 0 ||
      deduction !== null
    );

  const paidInventoryMismatch =
    order.payment_status === "paid" &&
    (
      deduction === null ||
      order.payment_verified_by === null ||

      deduction?.deducted_by !==
        order.payment_verified_by ||

      !reservationLinesMatch ||
      reservations.active_units !== 0 ||
      reservations.consumed_units !== orderedUnits ||
      reservations.released_units !== 0
    );

  const cancelledInventoryMismatch =
    !unfinalizedOrder &&
    order.order_status === "cancelled" &&
    (
      order.payment_status === "unpaid" ||
      order.payment_status === "failed"
    ) &&
    (
      !reservationLinesMatch ||
      reservations.active_units !== 0 ||
      reservations.released_units !== orderedUnits ||
      reservations.consumed_units !== 0 ||
      deduction !== null
    );

  // Unfinalized order requests do not reserve or
  // deduct inventory.

  const requestInventoryMismatch =
    unfinalizedOrder &&
    (
      reservations.reservation_lines !== 0 ||
      reservations.total_units !== 0 ||
      reservations.active_units !== 0 ||
      reservations.consumed_units !== 0 ||
      reservations.released_units !== 0 ||
      reservations.reserved_at !== null ||
      reservations.reservation_expires_at !== null ||
      reservations.is_overdue ||
      deduction !== null
    );

  const reviewReasons: string[] = [];

  if (!paymentMetadataValid(order)) {
    reviewReasons.push(
      "Payment verification records require review."
    );
  }

  if (!cancellationMetadataValid(order)) {
    reviewReasons.push(
      "Cancellation records require review."
    );
  }

  if (
    pendingInventoryMismatch ||
    paidInventoryMismatch ||
    cancelledInventoryMismatch ||
    requestInventoryMismatch
  ) {
    reviewReasons.push(
      "Order-linked inventory records are inconsistent."
    );
  }

  if (!fulfillmentMetadataValid(order)) {
    reviewReasons.push(
      "Fulfillment status or recorded timestamps require review."
    );
  }

  if (order.payment_status === "refunded") {
    reviewReasons.push(
      "Refunded orders require a separate reconciliation workflow."
    );
  }

  const reconciliationRequired =
    reviewReasons.length > 0;

  const reviewRequired =
    reconciliationRequired ||
    unfinalizedOrder ||
    awaitingManualReview;

  const activity = buildActivity(
    order,
    reservations,
    deduction
  );

  // =================================================
  // RENDER ORDER DETAILS
  // =================================================

  return (
    <main className="min-w-0 bg-[#09070d] text-gray-100">

      <div className="mx-auto w-full max-w-[1500px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">

        {/* PAGE NAVIGATION */}

        <div className="flex flex-wrap items-center justify-between gap-3">

          <Link
            href="/admin/orders"
            prefetch={false}
            className={buttonClass}
          >
            <ArrowLeft size={17} aria-hidden="true" />
            Back to Orders
          </Link>

          <a
            href={`/admin/orders/${order.id}`}
            className={buttonClass}
          >
            Refresh Order
          </a>

        </div>

        {/* PAGE HEADER */}

        <header className="space-y-3">

          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-400">
            <ShoppingBag size={16} aria-hidden="true" />
            Order Details
          </div>

          <div className="flex flex-wrap items-center gap-3">

            <h1 className="break-all text-2xl font-bold tracking-tight sm:text-3xl">
              {order.order_reference}
            </h1>

            <StatusBadge status={order.order_status} />

          </div>

          <p className="text-sm text-gray-400">
            Submitted {formatDate(order.created_at)}
          </p>

          <div className="flex items-center gap-2 text-xs text-green-300">
            <ShieldCheck size={15} aria-hidden="true" />
            Owner access · MFA verified
          </div>

        </header>

        {/* MANUAL REVIEW STATUS */}

        {awaitingManualReview && (
          <section
            role="status"
            className="flex items-start gap-3 rounded-xl border border-[#685025] bg-[#352a16] p-4"
          >
            <Clock
              size={22}
              className="shrink-0 text-amber-300"
              aria-hidden="true"
            />

            <div className="min-w-0 space-y-2">

              <h2 className="font-semibold text-amber-200">
                Awaiting Manual Review
              </h2>

              <p className="text-sm leading-relaxed text-amber-100">
                The customer has submitted an order request.
                Customer information, product selections and
                delivery details have been recorded.
              </p>

              <p className="text-xs leading-relaxed text-amber-100">
                Payment has not been requested or verified.
                No inventory has been reserved or deducted.
              </p>

            </div>
          </section>
        )}

        {/* RECONCILIATION WARNING */}

        {reconciliationRequired && (
          <section
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[#685025] bg-[#352a16] p-4"
          >
            <AlertTriangle
              size={22}
              className="shrink-0 text-amber-300"
              aria-hidden="true"
            />

            <div className="min-w-0 space-y-3">

              <h2 className="font-semibold text-amber-200">
                Order Reconciliation Required
              </h2>

              <p className="text-sm leading-relaxed text-amber-100">
                Administrative actions are unavailable
                until the recorded information has
                been reviewed.
              </p>

              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-amber-100">
                {reviewReasons.map((reason) => (
                  <li key={reason}>
                    {reason}
                  </li>
                ))}
              </ul>

            </div>
          </section>
        )}

        {/* STATUS SUMMARY */}

        <section
          className={`${panelClass} grid grid-cols-1 gap-4 p-4 sm:grid-cols-3 sm:p-5`}
        >
          <DetailField label="Order Status">
            <StatusBadge status={order.order_status} />
          </DetailField>

          <DetailField label="Payment Status">
            <StatusBadge status={order.payment_status} />
          </DetailField>

          <DetailField label="Fulfillment Status">
            <StatusBadge status={order.fulfillment_status} />
          </DetailField>
        </section>

        {/* RESPONSIVE CONTENT */}

        <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">

          {/* PRIMARY ORDER MANAGEMENT */}

          <div className="min-w-0 space-y-5">

            {/* ORDER ITEMS */}

            <Panel
              icon={<Package size={19} aria-hidden="true" />}
              title="Order Items"
            >
              <p className="text-xs text-gray-400">
                {items.length} product lines · {orderedUnits} total units
              </p>

              <div className="divide-y divide-[#35303f]">

                {items.map((item) => (
                  <article
                    key={item.id}
                    className="flex items-start gap-3 py-4 first:pt-0 last:pb-0"
                  >

                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#493064] bg-[#302044] text-purple-300">

                      <Package
                        size={23}
                        aria-hidden="true"
                      />

                    </div>

                    <div className="min-w-0 flex-1 space-y-2">

                      <p className="break-words text-sm font-semibold text-gray-100">
                        {item.product_name}
                      </p>

                      <p className="break-all text-xs text-gray-400">
                        SKU: {item.sku}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">

                        <p className="text-gray-400">
                          {item.quantity} ×{" "}
                          {formatMoney(item.unit_price_cents)}
                        </p>

                        <p className="font-semibold tabular-nums">
                          {formatMoney(item.line_total_cents)}
                        </p>

                      </div>

                    </div>

                  </article>
                ))}

              </div>
            </Panel>

            {/* ORDER FINANCIAL SUMMARY */}

            <Panel
              icon={<Receipt size={19} aria-hidden="true" />}
              title="Order Summary"
            >
              <SummaryRow
                label="Subtotal"
                value={formatMoney(order.subtotal_cents)}
              />

              <SummaryRow
                label="Discount"
                value={
                  order.discount_cents > 0
                    ? "-" + formatMoney(order.discount_cents)
                    : formatMoney(0)
                }
              />

              <SummaryRow
                label="Shipping"
                value={formatMoney(order.shipping_cents)}
              />

              <SummaryRow
                label="Sales Tax"
                value={formatMoney(order.tax_cents)}
              />

              <div className="border-t border-[#35303f] pt-4">

                <div className="flex flex-wrap items-center justify-between gap-3">

                  <span className="font-semibold">
                    {unfinalizedOrder
                      ? "Estimated Order Total"
                      : "Order Total"}
                  </span>

                  <span className="text-2xl font-bold tabular-nums text-purple-200">
                    {formatMoney(
                      order.total_cents ?? estimatedTotal
                    )}
                  </span>

                </div>

                {unfinalizedOrder && (
                  <p className="mt-2 text-xs leading-relaxed text-gray-400">
                    Based on recorded product prices,
                    discounts and delivery charges.
                    Final tax accounting and payable
                    amount are not yet finalized.
                  </p>
                )}

                <p className="mt-2 text-right text-xs text-gray-400">
                  Currency: USD
                </p>

              </div>
            </Panel>

            {/* PAYMENT INFORMATION */}

            <Panel
              icon={<CreditCard size={19} aria-hidden="true" />}
              title="Payment Information"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">

                <span className="text-sm text-gray-400">
                  Payment Status
                </span>

                <StatusBadge status={order.payment_status} />

              </div>

              <SummaryRow
                label={
                  unfinalizedOrder
                    ? "Final Payable Amount"
                    : "Order Amount"
                }
                value={formatMoney(order.total_cents)}
              />

              {order.payment_verified_at !== null ? (

                <>
                  <div className="rounded-lg border border-[#24573d] bg-[#123024] p-3">

                    <p className="text-sm font-semibold text-green-200">
                      Payment Verification Recorded
                    </p>

                    <p className="mt-1 text-xs leading-relaxed text-green-100">
                      Payment verification was recorded
                      through the owner approval process.
                    </p>

                  </div>

                  <DetailField label="Verified Amount Received">

                    <span className="text-xl font-bold tabular-nums text-green-300">
                      {formatMoney(
                        order.payment_verified_amount_cents
                      )}
                    </span>

                  </DetailField>

                  <DetailField label="Payment Transaction Reference">
                    <span className="break-all">
                      {displayText(
                        order.payment_verification_reference
                      )}
                    </span>
                  </DetailField>

                  <DetailField label="Payment Verified At">
                    {formatDate(order.payment_verified_at)}
                  </DetailField>

                  <DetailField label="Verified By · Administrator ID">

                    <span className="break-all text-xs">
                      {displayText(order.payment_verified_by)}
                    </span>

                  </DetailField>
                </>

              ) : (

                <div className="rounded-lg border border-[#685025] bg-[#352a16] p-3">

                  <p className="text-sm font-medium text-amber-200">
                    {awaitingManualReview
                      ? "Awaiting Manual Review"
                      : "No payment verification recorded."}
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-amber-100">
                    {unfinalizedOrder
                      ? "This order request does not yet have a finalized payable amount."
                      : "Payment must be independently verified before an eligible order can be processed."}
                  </p>

                </div>

              )}
            </Panel>

            {/* PAYMENT AND CANCELLATION ACTIONS */}

            {!reviewRequired &&
              order.total_cents !== null && (

                <OrderProcessingControls
                  key={order.id}
                  orderId={order.id}
                  totalCents={order.total_cents}
                  orderStatus={order.order_status}
                  paymentStatus={order.payment_status}
                  fulfillmentStatus={order.fulfillment_status}
                  orderedUnits={orderedUnits}
                  activeReservedUnits={reservations.active_units}
                  reservationIsOverdue={reservations.is_overdue}
                />

              )}

            {/* FULFILLMENT MANAGEMENT */}

            {!unfinalizedOrder && (

              <OrderFulfillmentControls
                key={`${order.id}:fulfillment`}
                orderId={order.id}
                orderStatus={order.order_status}
                paymentStatus={order.payment_status}
                fulfillment={order.fulfillment}
                fulfillmentStatus={order.fulfillment_status}
                reviewRequired={reviewRequired}
                shippingCarrier={order.shipping_carrier}
                trackingNumber={order.tracking_number}
                shippedAt={order.shipped_at}
                shippedBy={order.shipped_by}
                pickupReadyAt={order.pickup_ready_at}
                pickupReadyBy={order.pickup_ready_by}
                completedAt={order.completed_at}
                completedBy={order.completed_by}
              />

            )}

            {/* CANCELLATION HISTORY */}

            {order.order_status === "cancelled" && (

              <Panel
                icon={<XCircle size={19} aria-hidden="true" />}
                title="Cancellation History"
              >
                <StatusBadge status="cancelled" />

                <DetailField label="Cancellation Reason">

                  <p className="whitespace-pre-wrap break-words leading-relaxed">
                    {displayText(order.cancellation_reason)}
                  </p>

                </DetailField>

                <DetailField label="Cancelled At">
                  {formatDate(order.cancelled_at)}
                </DetailField>

                <DetailField label="Cancelled By · Administrator ID">

                  <span className="break-all text-xs">
                    {displayText(order.cancelled_by)}
                  </span>

                </DetailField>

                <DetailField label="Released Inventory Units">
                  {reservations.released_units}
                </DetailField>

                <p className="text-xs leading-relaxed text-gray-400">
                  Cancellation does not establish that
                  a refund was issued. The original
                  order record is retained.
                </p>

              </Panel>

            )}

            {/* COMPLETE ACTIVITY TIMELINE */}

            <OrderActivity events={activity} />

          </div>

          {/* CUSTOMER AND INVENTORY SIDEBAR */}

          <div className="min-w-0 space-y-5">

            {/* CUSTOMER */}

            <Panel
              icon={<User size={19} aria-hidden="true" />}
              title="Customer"
            >
              <DetailField label="Full Name">
                {customerName || "Not provided"}
              </DetailField>

              <DetailField label="Email Address">
                {displayText(customer.email)}
              </DetailField>

              <DetailField label="Phone Number">
                {displayText(customer.phone)}
              </DetailField>

            </Panel>

            {/* DELIVERY DETAILS */}

            <Panel
              icon={
                order.fulfillment === "shipping"
                  ? <Truck size={19} aria-hidden="true" />
                  : <MapPin size={19} aria-hidden="true" />
              }
              title="Delivery"
            >
              <DetailField label="Delivery Method">
                {formatStatus(order.fulfillment)}
              </DetailField>

              <DetailField label="Fulfillment Status">
                <StatusBadge
                  status={order.fulfillment_status}
                />
              </DetailField>

              {order.fulfillment === "shipping" &&
                address && (

                  <DetailField label="Shipping Address">

                    <address className="space-y-1 not-italic leading-relaxed">

                      {customerName && (
                        <p>{customerName}</p>
                      )}

                      <p>{address.address1}</p>

                      {address.address2 && (
                        <p>{address.address2}</p>
                      )}

                      <p>
                        {address.city}, {address.state}{" "}
                        {address.postal_code}
                      </p>

                      <p>United States</p>

                    </address>

                  </DetailField>

                )}

              {order.fulfillment === "pickup" && (

                <div className="rounded-lg border border-[#493064] bg-[#302044] p-3">

                  <p className="text-sm text-purple-200">
                    Customer selected local pickup.
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-gray-300">
                    No shipping address required.
                    Pickup location and instructions
                    must be confirmed separately.
                  </p>

                </div>

              )}
            </Panel>

            {/* INVENTORY SUMMARY */}

            <Panel
              icon={<Package size={19} aria-hidden="true" />}
              title="Inventory"
            >

              <div className="grid grid-cols-2 gap-2">

                <InventoryMetric
                  label="Ordered Units"
                  value={orderedUnits}
                />

                <InventoryMetric
                  label="Reserved Units"
                  value={reservations.active_units}
                  color="text-amber-300"
                />

                <InventoryMetric
                  label="Deducted Units"
                  value={deduction?.total_units ?? 0}
                  color="text-green-300"
                />

                <InventoryMetric
                  label="Released Units"
                  value={reservations.released_units}
                  color="text-blue-300"
                />

              </div>

              {awaitingManualReview &&
                !requestInventoryMismatch && (

                  <p className="rounded-lg border border-[#35303f] bg-[#141218] p-3 text-xs leading-relaxed text-gray-400">
                    Inventory is unchanged while this
                    order request awaits review.
                  </p>

                )}

              {reservations.is_overdue && (

                <div className="flex items-start gap-2 rounded-lg border border-[#685025] bg-[#352a16] p-3">

                  <Clock
                    size={18}
                    className="shrink-0 text-amber-300"
                    aria-hidden="true"
                  />

                  <div className="space-y-1">

                    <p className="text-sm font-medium text-amber-200">
                      Overdue Reservation
                    </p>

                    <p className="text-xs leading-relaxed text-amber-100">
                      Owner review is required.
                      Inventory remains reserved.
                    </p>

                  </div>

                </div>

              )}

              <DetailField label="Inventory Reserved At">
                {formatDate(reservations.reserved_at)}
              </DetailField>

              {reservations.active_units > 0 && (

                <DetailField label="Reservation Review Deadline">
                  {formatDate(
                    reservations.reservation_expires_at
                  )}
                </DetailField>

              )}

              {/* RESERVATION DETAILS */}

              <div className="border-t border-[#35303f] pt-4">

                <p className="mb-3 text-sm font-medium text-gray-200">
                  Reservation Details
                </p>

                {reservations.lines.length === 0 ? (

                  <p className="text-xs text-gray-400">
                    No reservation records.
                  </p>

                ) : (

                  <div className="space-y-3">

                    {reservations.lines.map((line) => {
                      const item = itemsByVariant.get(
                        line.variant_id.toLowerCase()
                      );

                      return (
                        <div
                          key={line.variant_id}
                          className="space-y-2 rounded-lg border border-[#35303f] bg-[#141218] p-3"
                        >

                          <p className="break-words text-sm font-medium">
                            {item?.product_name ||
                              "Unknown product variant"}
                          </p>

                          {item && (

                            <p className="break-all text-xs text-gray-400">
                              SKU: {item.sku}
                            </p>

                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2">

                            <span className="text-xs text-gray-300">
                              {line.quantity} units
                            </span>

                            <StatusBadge
                              status={line.reservation_status}
                            />

                          </div>

                          <p className="text-xs text-gray-400">
                            Reserved: {formatDate(line.created_at)}
                          </p>

                          {line.reservation_status === "active" && (

                            <p className="text-xs text-gray-400">
                              Review deadline:{" "}
                              {formatDate(line.expires_at)}
                            </p>

                          )}

                          {line.closed_at && (

                            <p className="text-xs text-gray-400">
                              Closed: {formatDate(line.closed_at)}
                            </p>

                          )}

                          {line.close_reason && (

                            <p className="whitespace-pre-wrap break-words text-xs text-gray-400">
                              {line.close_reason}
                            </p>

                          )}

                        </div>
                      );
                    })}

                  </div>

                )}
              </div>

              {/* INVENTORY DEDUCTION LEDGER */}

              <div className="space-y-3 border-t border-[#35303f] pt-4">

                <DetailField label="Inventory Deduction">

                  {deduction ? (

                    <span className="text-green-300">
                      Recorded
                    </span>

                  ) : (

                    <span className="text-gray-400">
                      No deduction recorded
                    </span>

                  )}

                </DetailField>

                {deduction && (

                  <>

                    <DetailField label="Deduction Date">
                      {formatDate(deduction.deducted_at)}
                    </DetailField>

                    <DetailField label="Deducted By · Administrator ID">

                      <span className="break-all text-xs">
                        {deduction.deducted_by}
                      </span>

                    </DetailField>

                  </>

                )}

              </div>
            </Panel>

            {/* ORDER RECORD */}

            <Panel
              icon={<History size={19} aria-hidden="true" />}
              title="Order Record"
            >
              <DetailField label="Order Created">
                {formatDate(order.created_at)}
              </DetailField>

              <DetailField label="Last Recorded Update">
                {formatDate(order.updated_at)}
              </DetailField>

              <DetailField label="Order Information Retrieved">
                {formatDate(result.checked_at)}
              </DetailField>

              <DetailField label="Internal Order ID">
                <span className="break-all text-xs">
                  {order.id}
                </span>
              </DetailField>

            </Panel>

          </div>
        </div>

        <p className="text-center text-xs text-gray-500">
          All order timestamps are displayed in Eastern Time.
        </p>

      </div>
    </main>
  );
}
