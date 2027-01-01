
import type { Metadata } from "next";
import type { ReactNode } from "react";

import Link from "next/link";
import { redirect } from "next/navigation";

import {
  ArrowLeft,
  Users,
  UserCheck,
  Wallet,
  ShoppingBag,
  Repeat,
  MapPin,
  Mail,
  MessageSquare,
  StickyNote,
  History,
  ShieldCheck,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";

// =================================================
// PHARMATIDE LABS
// C011.6B.3 - CUSTOMER PROFILE AND ORDER HISTORY
// =================================================

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Customer Profile | Pharmatide Labs Admin",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

const BASE_URL = "/admin/customers";
const ORDER_LIMIT = 25;
const CONSENT_LIMIT = 20;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const panelClass =
  "min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923]";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 " +
  "rounded-lg border border-[#493064] bg-[#302044] " +
  "px-4 py-2 text-sm font-medium text-purple-200 " +
  "hover:bg-[#402958] focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-purple-400";

// =================================================
// TYPES
// =================================================

interface PageProps {
  params: Promise<{ id: string }>;

  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}

interface Customer {
  id: string;
  first_name: string | null;
  last_name: string | null;
  customer_name: string;
  email: string;
  phone: string | null;
  customer_status: "active" | "archived";
  creation_source: string;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
}

interface Membership {
  is_registered: boolean;
  linked_email: string | null;
  verification_method: string | null;
  linked_at: string | null;
}

interface Metrics {
  order_count: number;
  paid_order_count: number;
  pending_order_count: number;
  cancelled_order_count: number;
  refunded_order_count: number;
  completed_order_count: number;
  total_spent_cents: number;
  average_order_value_cents: number;
  first_paid_at: string | null;
  last_paid_at: string | null;
  last_order_at: string | null;

  purchase_segment:
    | "no_purchases"
    | "first_time"
    | "returning";
}

interface CustomerOrder {
  id: string;
  order_reference: string;
  currency: "USD";
  order_status: string;
  payment_status: string;
  fulfillment_status: string;
  fulfillment: "shipping" | "pickup";

  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;

  tax_cents: number | null;
  total_cents: number | null;

  payment_verified_at: string | null;
  created_at: string;
  updated_at: string;
  is_verified_paid: boolean | null;
}

interface SavedAddress {
  id: string;
  address_label: string | null;
  recipient_name: string | null;
  address1: string;
  address2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: "US";
  is_default: boolean;
  address_status: "active" | "archived";
  created_at: string;
  updated_at: string;
}

interface ConsentEvent {
  id: number;
  channel: "email" | "sms";
  destination: string;

  event_type:
    | "requested"
    | "granted"
    | "withdrawn";

  event_source: string;
  disclosure_version: string | null;
  disclosure_text: string | null;
  verification_reference: string | null;
  occurred_at: string;
  recorded_at: string;
}

interface CustomerProfile {
  success: true;
  checked_at: string;
  currency: "USD";

  customer: Customer;
  membership: Membership;
  metrics: Metrics;

  addresses: {
    total_addresses: number;
    active_addresses: number;
    archived_addresses: number;
    records: SavedAddress[];
  };

  order_history: {
    total_orders: number;
    limit: number;
    offset: number;
    orders: CustomerOrder[];
  };

  marketing_consent: {
    effective_status_available: false;
    total_events: number;
    email_events: number;
    sms_events: number;
    limit: number;
    offset: number;
    events: ConsentEvent[];
  };
}

// =================================================
// DATABASE RESPONSE VALIDATION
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

function isCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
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

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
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

// =================================================
// CUSTOMER VALIDATION
// =================================================

function isCustomer(
  value: unknown
): value is Customer {
  return (
    isRecord(value) &&
    isUuid(value.id) &&
    isNullableText(value.first_name) &&
    isNullableText(value.last_name) &&

    typeof value.customer_name === "string" &&

    isText(value.email) &&
    isNullableText(value.phone) &&

    (
      value.customer_status === "active" ||
      value.customer_status === "archived"
    ) &&

    isText(value.creation_source) &&
    isNullableText(value.internal_notes) &&
    isDate(value.created_at) &&
    isDate(value.updated_at)
  );
}

// =================================================
// MEMBERSHIP VALIDATION
// =================================================

function isMembership(
  value: unknown
): value is Membership {
  if (
    !isRecord(value) ||
    typeof value.is_registered !== "boolean"
  ) {
    return false;
  }

  return value.is_registered
    ? (
        isText(value.linked_email) &&
        isText(value.verification_method) &&
        isDate(value.linked_at)
      )
    : (
        value.linked_email === null &&
        value.verification_method === null &&
        value.linked_at === null
      );
}

// =================================================
// PURCHASE METRICS VALIDATION
// =================================================

function isMetrics(
  value: unknown
): value is Metrics {
  if (!isRecord(value)) {
    return false;
  }

  const keys = [
    "order_count",
    "paid_order_count",
    "pending_order_count",
    "cancelled_order_count",
    "refunded_order_count",
    "completed_order_count",
    "total_spent_cents",
    "average_order_value_cents",
  ];

  if (!keys.every((key) => isCount(value[key]))) {
    return false;
  }

  if (
    !isCount(value.order_count) ||
    !isCount(value.paid_order_count)
  ) {
    return false;
  }

  const expectedSegment =
    value.paid_order_count === 0
      ? "no_purchases"
      : value.paid_order_count === 1
        ? "first_time"
        : "returning";

  return (
    value.paid_order_count <= value.order_count &&
    value.purchase_segment === expectedSegment &&
    isNullableDate(value.first_paid_at) &&
    isNullableDate(value.last_paid_at) &&
    isNullableDate(value.last_order_at)
  );
}

// =================================================
// ORDER HISTORY VALIDATION
// =================================================

function isOrder(
  value: unknown
): value is CustomerOrder {
  if (!isRecord(value)) {
    return false;
  }

  if (
    !isUuid(value.id) ||
    !isText(value.order_reference) ||
    value.currency !== "USD" ||

    typeof value.order_status !== "string" ||

    ![
      "pending_review",
      "pending_payment",
      "confirmed",
      "cancelled",
    ].includes(value.order_status) ||

    typeof value.payment_status !== "string" ||

    ![
      "unpaid",
      "paid",
      "failed",
      "refunded",
    ].includes(value.payment_status) ||

    typeof value.fulfillment_status !== "string" ||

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

    !isCount(value.subtotal_cents) ||
    !isCount(value.discount_cents) ||
    !isCount(value.shipping_cents) ||

    value.discount_cents > value.subtotal_cents ||

    !isNullableDate(value.payment_verified_at) ||

    !isDate(value.created_at) ||
    !isDate(value.updated_at) ||

    (
      typeof value.is_verified_paid !== "boolean" &&
      value.is_verified_paid !== null
    )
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

  if (
    value.fulfillment === "pickup" &&
    value.shipping_cents !== 0
  ) {
    return false;
  }

  // Unfinalized order requests have no payable total
  // and no verified payment.

  if (
    value.tax_cents === null ||
    value.total_cents === null
  ) {
    return (
      value.tax_cents === null &&
      value.total_cents === null &&

      value.payment_status === "unpaid" &&

      value.payment_verified_at === null &&
      value.is_verified_paid !== true &&

      (
        (
          value.order_status === "pending_review" &&
          value.fulfillment_status === "unfulfilled"
        ) ||
        (
          value.order_status === "cancelled" &&
          value.fulfillment_status === "cancelled"
        )
      )
    );
  }

  // Finalized orders retain the existing
  // financial consistency checks.

  if (
    value.order_status === "pending_review" ||
    !isCount(value.tax_cents) ||
    !isCount(value.total_cents)
  ) {
    return false;
  }

  const expectedTotal =
    estimatedTotal + value.tax_cents;

  if (
    !Number.isSafeInteger(expectedTotal) ||
    value.total_cents !== expectedTotal
  ) {
    return false;
  }

  if (
    value.is_verified_paid === true &&
    (
      value.order_status !== "confirmed" ||
      value.payment_status !== "paid" ||
      value.payment_verified_at === null ||
      value.total_cents <= 0
    )
  ) {
    return false;
  }

  return true;
}

// =================================================
// SAVED ADDRESS VALIDATION
// =================================================

function isAddress(
  value: unknown
): value is SavedAddress {
  return (
    isRecord(value) &&

    isUuid(value.id) &&

    isNullableText(value.address_label) &&
    isNullableText(value.recipient_name) &&

    isText(value.address1) &&
    isNullableText(value.address2) &&
    isText(value.city) &&
    isText(value.state) &&
    isText(value.postal_code) &&

    value.country === "US" &&

    typeof value.is_default === "boolean" &&

    (
      value.address_status === "active" ||
      value.address_status === "archived"
    ) &&

    (
      !value.is_default ||
      value.address_status === "active"
    ) &&

    isDate(value.created_at) &&
    isDate(value.updated_at)
  );
}

// =================================================
// MARKETING CONSENT VALIDATION
// =================================================

function isConsentEvent(
  value: unknown
): value is ConsentEvent {
  return (
    isRecord(value) &&

    isCount(value.id) &&
    value.id > 0 &&

    (
      value.channel === "email" ||
      value.channel === "sms"
    ) &&

    isText(value.destination) &&

    (
      value.event_type === "requested" ||
      value.event_type === "granted" ||
      value.event_type === "withdrawn"
    ) &&

    isText(value.event_source) &&

    isNullableText(value.disclosure_version) &&
    isNullableText(value.disclosure_text) &&
    isNullableText(value.verification_reference) &&

    isDate(value.occurred_at) &&
    isDate(value.recorded_at)
  );
}

// =================================================
// COMPLETE CUSTOMER PROFILE VALIDATION
// =================================================

function isProfile(
  value: unknown,
  customerId: string,
  orderOffset: number,
  consentOffset: number
): value is CustomerProfile {
  if (
    !isRecord(value) ||
    value.success !== true ||
    value.currency !== "USD" ||

    !isDate(value.checked_at) ||

    !isCustomer(value.customer) ||

    value.customer.id.toLowerCase() !==
      customerId ||

    !isMembership(value.membership) ||
    !isMetrics(value.metrics) ||

    !isRecord(value.addresses) ||
    !isRecord(value.order_history) ||
    !isRecord(value.marketing_consent)
  ) {
    return false;
  }

  const a = value.addresses;
  const o = value.order_history;
  const c = value.marketing_consent;

  if (
    !isCount(a.total_addresses) ||
    !isCount(a.active_addresses) ||
    !isCount(a.archived_addresses) ||

    !Array.isArray(a.records) ||
    !a.records.every(isAddress) ||

    a.records.length !== a.total_addresses ||

    a.active_addresses + a.archived_addresses !==
      a.total_addresses ||

    a.records.filter(
      (address) =>
        address.address_status === "active"
    ).length !== a.active_addresses ||

    a.records.filter(
      (address) => address.is_default
    ).length > 1
  ) {
    return false;
  }

  if (
    !isCount(o.total_orders) ||

    o.total_orders !==
      value.metrics.order_count ||

    o.limit !== ORDER_LIMIT ||
    o.offset !== orderOffset ||

    !Array.isArray(o.orders) ||
    !o.orders.every(isOrder) ||

    o.orders.length !== Math.min(
      ORDER_LIMIT,
      Math.max(
        0,
        o.total_orders - orderOffset
      )
    )
  ) {
    return false;
  }

  return (
    c.effective_status_available === false &&

    isCount(c.total_events) ||
    false
  ) && (
    isCount(c.total_events) &&
    isCount(c.email_events) &&
    isCount(c.sms_events) &&

    c.email_events + c.sms_events ===
      c.total_events &&

    c.limit === CONSENT_LIMIT &&
    c.offset === consentOffset &&

    Array.isArray(c.events) &&
    c.events.every(isConsentEvent) &&

    c.events.length === Math.min(
      CONSENT_LIMIT,
      Math.max(
        0,
        c.total_events - consentOffset
      )
    )
  );
}

// =================================================
// FORMATTING
// =================================================

const currencyFormatter =
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });

function money(cents: number | null) {
  if (cents === null) {
    return "Not finalized";
  }

  return currencyFormatter.format(cents / 100);
}

function count(value: number) {
  return value.toLocaleString("en-US");
}

function date(value: string | null) {
  if (!value) {
    return "Not recorded";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function display(value: string | null) {
  return value?.trim() || "Not recorded";
}

function statusLabel(value: string) {
  const labels: Record<string, string> = {
    active: "Active",
    archived: "Archived",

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

    no_purchases: "No Purchases",
    first_time: "First-Time Buyer",
    returning: "Returning Customer",

    guest_checkout: "Guest Checkout",
    registered_checkout: "Registered Checkout",
    registration: "Registration",
    admin_created: "Admin Created",

    verified_registration: "Verified Registration",
    verified_guest_claim: "Verified Guest Claim",

    requested: "Consent Requested",
    granted: "Consent Grant Recorded",
    withdrawn: "Consent Withdrawn",
  };

  return labels[value] ??
    value.replaceAll("_", " ");
}

function readPage(
  value: string | string[] | undefined
) {
  if (
    typeof value !== "string" ||
    !/^\d{1,7}$/.test(value)
  ) {
    return 1;
  }

  return Math.min(
    100000,
    Math.max(1, Number(value))
  );
}

function profileUrl(
  id: string,
  orderPage = 1,
  consentPage = 1
) {
  const params = new URLSearchParams();

  if (orderPage > 1) {
    params.set("orders", String(orderPage));
  }

  if (consentPage > 1) {
    params.set("consent", String(consentPage));
  }

  const query = params.toString();

  return `${BASE_URL}/${id}${query ? `?${query}` : ""}`;
}

// =================================================
// REUSABLE UI COMPONENTS
// =================================================

function Panel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={panelClass}>

      <div className="flex items-center gap-2 border-b border-[#35303f] px-4 py-4 sm:px-5">

        <span className="shrink-0 text-purple-300">
          {icon}
        </span>

        <h2 className="font-semibold">
          {title}
        </h2>

      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {children}
      </div>

    </section>
  );
}

function Field({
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

      <div className="break-words text-sm leading-relaxed text-gray-100">
        {children}
      </div>

    </div>
  );
}

function Status({
  value,
}: {
  value: string;
}) {
  let color =
    "border-[#494451] bg-[#292630] text-gray-300";

  if (
    [
      "active",
      "confirmed",
      "paid",
      "completed",
      "returning",
    ].includes(value)
  ) {
    color =
      "border-[#24573d] bg-[#123024] text-green-300";

  } else if (
    [
      "pending_review",
      "pending_payment",
      "unpaid",
      "requested",
    ].includes(value)
  ) {
    color =
      "border-[#685025] bg-[#352a16] text-amber-200";

  } else if (
    [
      "cancelled",
      "failed",
      "withdrawn",
    ].includes(value)
  ) {
    color =
      "border-[#71303f] bg-[#371c23] text-red-200";

  } else if (
    [
      "processing",
      "shipped",
      "ready_for_pickup",
      "first_time",
    ].includes(value)
  ) {
    color =
      "border-[#493064] bg-[#302044] text-purple-200";
  }

  return (
    <span
      className={
        "inline-flex max-w-full rounded-md border " +
        "px-2.5 py-1 text-xs font-medium " +
        color
      }
    >
      {statusLabel(value)}
    </span>
  );
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className={`${panelClass} space-y-2 p-3 sm:p-5`}>

      <div className="text-purple-300">
        {icon}
      </div>

      <p className="text-xs text-gray-400 sm:text-sm">
        {label}
      </p>

      <p className="break-words text-lg font-bold tabular-nums sm:text-2xl">
        {value}
      </p>

    </div>
  );
}

function Pagination({
  label,
  page,
  totalPages,
  previous,
  next,
}: {
  label: string;
  page: number;
  totalPages: number;
  previous: string | null;
  next: string | null;
}) {
  return (
    <nav
      aria-label={`${label} pagination`}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[#35303f] pt-4"
    >

      <p className="text-xs text-gray-400">
        Page {count(page)} of {count(totalPages)}
      </p>

      <div className="flex items-center gap-2">

        {previous ? (

          <Link
            href={previous}
            prefetch={false}
            className={buttonClass}
            aria-label={`Previous ${label} page`}
          >
            <ChevronLeft
              size={17}
              aria-hidden="true"
            />
          </Link>

        ) : (

          <span
            className={`${buttonClass} opacity-40`}
            aria-disabled="true"
          >
            <ChevronLeft
              size={17}
              aria-hidden="true"
            />
          </span>

        )}

        {next ? (

          <Link
            href={next}
            prefetch={false}
            className={buttonClass}
            aria-label={`Next ${label} page`}
          >
            <ChevronRight
              size={17}
              aria-hidden="true"
            />
          </Link>

        ) : (

          <span
            className={`${buttonClass} opacity-40`}
            aria-disabled="true"
          >
            <ChevronRight
              size={17}
              aria-hidden="true"
            />
          </span>

        )}

      </div>

    </nav>
  );
}

// =================================================
// CUSTOMER ORDER HISTORY CARD
// =================================================

function CustomerOrderCard({
  order,
}: {
  order: CustomerOrder;
}) {
  const unfinalized =
    order.total_cents === null;

  const estimatedTotal =
    order.subtotal_cents -
    order.discount_cents +
    order.shipping_cents;

  return (
    <article className="space-y-3 rounded-lg border border-[#35303f] bg-[#141218] p-4">

      <div className="flex flex-wrap items-start justify-between gap-3">

        <div className="min-w-0 space-y-1">

          <Link
            href={`/admin/orders/${order.id}`}
            prefetch={false}
            className="break-all text-sm font-semibold text-purple-200 hover:underline"
          >
            {order.order_reference}
          </Link>

          <p className="text-xs text-gray-400">
            {date(order.created_at)}
          </p>

        </div>

        <div className="space-y-1 text-right">

          <p className="font-bold tabular-nums text-purple-200">
            {money(
              order.total_cents ?? estimatedTotal
            )}
          </p>

          {unfinalized && (
            <p className="text-xs text-gray-400">
              Estimated total
            </p>
          )}

        </div>

      </div>

      <div className="flex flex-wrap gap-2">

        <Status value={order.order_status} />

        <Status value={order.payment_status} />

        <Status value={order.fulfillment_status} />

      </div>

      {order.order_status === "pending_review" && (

        <div className="rounded-lg border border-[#685025] bg-[#352a16] p-3">

          <p className="text-xs font-medium text-amber-200">
            Awaiting Manual Review
          </p>

          <p className="mt-1 text-xs leading-relaxed text-amber-100">
            Order request recorded. Payment has not
            been requested or verified.
          </p>

        </div>

      )}

      <p className="text-xs text-gray-400">

        {order.fulfillment === "shipping"
          ? "Shipping"
          : "Local Pickup"}

        {" · "}

        {order.is_verified_paid === true
          ? "Verified paid order"
          : "Not included in verified spending"}

      </p>

      <Link
        href={`/admin/orders/${order.id}`}
        prefetch={false}
        className={`${buttonClass} w-full sm:w-auto`}
      >

        View Order

        <ChevronRight
          size={16}
          aria-hidden="true"
        />

      </Link>

    </article>
  );
}

// =================================================
// ERROR STATES
// =================================================

function CustomerUnavailable({
  missing,
}: {
  missing: boolean;
}) {
  return (
    <main className="min-w-0 space-y-5 bg-[#09070d] p-4 text-gray-100 sm:p-8">

      <Link
        href={BASE_URL}
        prefetch={false}
        className={buttonClass}
      >

        <ArrowLeft
          size={17}
          aria-hidden="true"
        />

        Back to Customers

      </Link>

      <section
        role="alert"
        className={`${panelClass} max-w-2xl space-y-3 p-5`}
      >

        <div className="flex items-center gap-3">

          <AlertCircle
            size={24}
            className="shrink-0 text-amber-300"
            aria-hidden="true"
          />

          <h1 className="text-xl font-semibold">

            {missing
              ? "Customer not found"
              : "Customer details unavailable"}

          </h1>

        </div>

        <p className="text-sm text-gray-400">

          {missing
            ? "The requested customer profile could not be found."
            : "Customer information could not be retrieved or verified. Return to Customers and try again."}

        </p>

      </section>

    </main>
  );
}

// =================================================
// MAIN CUSTOMER PROFILE PAGE
// =================================================

export default async function AdminCustomerProfilePage({
  params,
  searchParams,
}: PageProps) {

  // Require authenticated owner with verified MFA.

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

  if (!isUuid(id)) {
    return <CustomerUnavailable missing />;
  }

  const customerId = id.toLowerCase();

  const query = await searchParams;

  const orderPage =
    readPage(query.orders);

  const consentPage =
    readPage(query.consent);

  const orderOffset =
    (orderPage - 1) * ORDER_LIMIT;

  const consentOffset =
    (consentPage - 1) * CONSENT_LIMIT;

  let result: unknown = null;

  try {

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_customer",
        {
          p_customer_id: customerId,
          p_order_limit: ORDER_LIMIT,
          p_order_offset: orderOffset,
          p_consent_limit: CONSENT_LIMIT,
          p_consent_offset: consentOffset,
        }
      );

    if (!error) {
      result = data;
    }

  } catch {
    result = null;
  }

  if (
    isRecord(result) &&
    result.success === false &&
    result.error === "CUSTOMER_NOT_FOUND"
  ) {
    return <CustomerUnavailable missing />;
  }

  if (
    !isProfile(
      result,
      customerId,
      orderOffset,
      consentOffset
    )
  ) {
    return <CustomerUnavailable missing={false} />;
  }

  const customer = result.customer;
  const membership = result.membership;
  const metrics = result.metrics;
  const addresses = result.addresses;
  const orders = result.order_history;
  const consent = result.marketing_consent;

  const totalOrderPages = Math.max(
    1,
    Math.ceil(
      orders.total_orders / ORDER_LIMIT
    )
  );

  const totalConsentPages = Math.max(
    1,
    Math.ceil(
      consent.total_events / CONSENT_LIMIT
    )
  );

  if (
    orderPage > totalOrderPages ||
    consentPage > totalConsentPages
  ) {
    redirect(
      profileUrl(
        customerId,
        Math.min(orderPage, totalOrderPages),
        Math.min(consentPage, totalConsentPages)
      )
    );
  }

  const customerName =
    customer.customer_name.trim() ||
    "Unnamed Customer";

  return (
    <main className="min-w-0 bg-[#09070d] text-gray-100">

      <div className="mx-auto max-w-[1500px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">

        {/* NAVIGATION */}

        <div className="flex flex-wrap items-center justify-between gap-3">

          <Link
            href={BASE_URL}
            prefetch={false}
            className={buttonClass}
          >

            <ArrowLeft
              size={17}
              aria-hidden="true"
            />

            Back to Customers

          </Link>

          <a
            href={profileUrl(
              customerId,
              orderPage,
              consentPage
            )}
            className={buttonClass}
          >

            <RefreshCw
              size={16}
              aria-hidden="true"
            />

            Refresh Profile

          </a>

        </div>

        {/* CUSTOMER HEADER */}

        <header className="space-y-3">

          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-400">

            <Users
              size={16}
              aria-hidden="true"
            />

            Customer Profile

          </p>

          <div className="flex items-start gap-3">

            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#302044] text-purple-300 sm:h-14 sm:w-14">

              <Users
                size={25}
                aria-hidden="true"
              />

            </div>

            <div className="min-w-0 space-y-2">

              <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">
                {customerName}
              </h1>

              <p className="break-all text-sm text-gray-400">
                {customer.email}
              </p>

              <div className="flex flex-wrap gap-2">

                <Status
                  value={customer.customer_status}
                />

                <Status
                  value={metrics.purchase_segment}
                />

                <span className="rounded-md border border-[#493064] bg-[#302044] px-2.5 py-1 text-xs text-purple-200">

                  {membership.is_registered
                    ? "Registered Member"
                    : "Guest Customer"}

                </span>

              </div>

            </div>

          </div>

          <p className="flex items-center gap-2 text-xs text-green-300">

            <ShieldCheck
              size={15}
              aria-hidden="true"
            />

            Owner access · MFA verified

          </p>

        </header>

        {/* PURCHASE ANALYTICS */}

        <section
          aria-label="Customer purchase analytics"
          className="grid grid-cols-2 gap-3 xl:grid-cols-4"
        >

          <MetricCard
            label="Total Verified Spending"
            value={money(metrics.total_spent_cents)}
            icon={
              <Wallet
                size={21}
                aria-hidden="true"
              />
            }
          />

          <MetricCard
            label="Paid Orders"
            value={count(metrics.paid_order_count)}
            icon={
              <ShoppingBag
                size={21}
                aria-hidden="true"
              />
            }
          />

          <MetricCard
            label="Average Order Value"
            value={money(
              metrics.average_order_value_cents
            )}
            icon={
              <Wallet
                size={21}
                aria-hidden="true"
              />
            }
          />

          <MetricCard
            label="Purchase Segment"
            value={statusLabel(
              metrics.purchase_segment
            )}
            icon={
              <Repeat
                size={21}
                aria-hidden="true"
              />
            }
          />

        </section>

        <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">

          {/* PRIMARY PROFILE CONTENT */}

          <div className="min-w-0 space-y-5">

            {/* PURCHASE OVERVIEW */}

            <Panel
              title="Purchase Overview"
              icon={
                <Wallet
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">

                {[
                  [
                    "Total Orders",
                    metrics.order_count,
                  ],
                  [
                    "Paid Orders",
                    metrics.paid_order_count,
                  ],
                  [
                    "Pending Payment",
                    metrics.pending_order_count,
                  ],
                  [
                    "Completed Orders",
                    metrics.completed_order_count,
                  ],
                  [
                    "Cancelled Orders",
                    metrics.cancelled_order_count,
                  ],
                  [
                    "Refunded Orders",
                    metrics.refunded_order_count,
                  ],
                ].map(([label, value]) => (

                  <div
                    key={label}
                    className="rounded-lg border border-[#35303f] bg-[#141218] p-3"
                  >

                    <p className="text-xs text-gray-400">
                      {label}
                    </p>

                    <p className="mt-1 text-xl font-bold tabular-nums">
                      {count(Number(value))}
                    </p>

                  </div>

                ))}

              </div>

              <div className="grid gap-4 border-t border-[#35303f] pt-4 sm:grid-cols-2">

                <Field label="First Verified Purchase">
                  {date(metrics.first_paid_at)}
                </Field>

                <Field label="Last Verified Purchase">
                  {date(metrics.last_paid_at)}
                </Field>

                <Field label="Most Recent Order">
                  {date(metrics.last_order_at)}
                </Field>

              </div>

              <p className="text-xs leading-relaxed text-gray-400">
                Spending includes shipping and tax.
                Only linked orders with recorded verified
                payment contribute to purchase metrics.
                Unpaid requests and currently refunded
                orders are excluded from verified spending.
              </p>

            </Panel>

            {/* ORDER HISTORY */}

            <Panel
              title="Order History"
              icon={
                <ShoppingBag
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <p className="text-xs text-gray-400">
                {count(orders.total_orders)} linked orders
              </p>

              {orders.orders.length === 0 ? (

                <div className="rounded-lg border border-[#35303f] bg-[#141218] p-6 text-center">

                  <ShoppingBag
                    size={27}
                    className="mx-auto text-purple-300"
                    aria-hidden="true"
                  />

                  <p className="mt-3 text-sm font-medium">
                    No orders recorded
                  </p>

                  <p className="mt-1 text-xs text-gray-400">
                    Linked orders will appear here.
                  </p>

                </div>

              ) : (

                <div className="space-y-3">

                  {orders.orders.map((order) => (

                    <CustomerOrderCard
                      key={order.id}
                      order={order}
                    />

                  ))}

                </div>

              )}

              <Pagination

                label="order history"

                page={orderPage}

                totalPages={totalOrderPages}

                previous={
                  orderPage > 1
                    ? profileUrl(
                        customerId,
                        orderPage - 1,
                        consentPage
                      )
                    : null
                }

                next={
                  orderPage < totalOrderPages &&
                  orderPage < 100000
                    ? profileUrl(
                        customerId,
                        orderPage + 1,
                        consentPage
                      )
                    : null
                }

              />

            </Panel>

            {/* MARKETING PREFERENCES */}

            <Panel
              title="Marketing Preferences"
              icon={
                <Mail
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <div className="grid gap-3 sm:grid-cols-2">

                {[
                  {
                    label: "Email Marketing",
                    total: consent.email_events,
                    Icon: Mail,
                  },
                  {
                    label: "SMS Marketing",
                    total: consent.sms_events,
                    Icon: MessageSquare,
                  },
                ].map(({ label, total, Icon }) => (

                  <div
                    key={label}
                    className="space-y-3 rounded-lg border border-[#35303f] bg-[#141218] p-4"
                  >

                    <div className="flex items-center gap-2">

                      <Icon
                        size={19}
                        className="text-purple-300"
                        aria-hidden="true"
                      />

                      <p className="text-sm font-semibold">
                        {label}
                      </p>

                    </div>

                    <p className="text-xs text-gray-400">
                      {count(total)} recorded consent events
                    </p>

                    <p className="text-xs font-medium text-amber-200">
                      Effective subscription status not available
                    </p>

                  </div>

                ))}

              </div>

              <div className="rounded-lg border border-[#685025] bg-[#352a16] p-3 text-xs leading-relaxed text-amber-200">

                Recorded consent events do not establish
                current marketing eligibility.
                Destination-level withdrawals and subscription
                verification must be enforced before marketing
                is enabled.

              </div>

              <h3 className="text-sm font-semibold">
                Consent History
              </h3>

              {consent.events.length === 0 ? (

                <p className="rounded-lg border border-[#35303f] bg-[#141218] p-4 text-sm text-gray-400">
                  No consent events recorded for this profile.
                </p>

              ) : (

                <div className="space-y-3">

                  {consent.events.map((event) => (

                    <article
                      key={event.id}
                      className="space-y-3 rounded-lg border border-[#35303f] bg-[#141218] p-4"
                    >

                      <div className="flex flex-wrap items-center justify-between gap-2">

                        <p className="text-sm font-medium">

                          {event.channel === "email"
                            ? "Email"
                            : "SMS"}

                        </p>

                        <Status
                          value={event.event_type}
                        />

                      </div>

                      <Field label="Destination">

                        <span className="break-all">
                          {event.destination}
                        </span>

                      </Field>

                      <Field label="Event Source">
                        {statusLabel(event.event_source)}
                      </Field>

                      <Field label="Occurred At">
                        {date(event.occurred_at)}
                      </Field>

                      <details className="rounded-lg border border-[#35303f] p-3">

                        <summary className="cursor-pointer text-sm font-medium text-purple-200">
                          Consent Evidence
                        </summary>

                        <div className="mt-3 space-y-3">

                          <Field label="Disclosure Version">

                            {display(
                              event.disclosure_version
                            )}

                          </Field>

                          <Field label="Recorded Disclosure">

                            <p className="whitespace-pre-wrap break-words">

                              {display(
                                event.disclosure_text
                              )}

                            </p>

                          </Field>

                          <Field label="Verification Reference">

                            <span className="break-all">

                              {display(
                                event.verification_reference
                              )}

                            </span>

                          </Field>

                          <Field label="Recorded At">
                            {date(event.recorded_at)}
                          </Field>

                        </div>

                      </details>

                    </article>

                  ))}

                </div>

              )}

              <Pagination

                label="consent history"

                page={consentPage}

                totalPages={totalConsentPages}

                previous={
                  consentPage > 1
                    ? profileUrl(
                        customerId,
                        orderPage,
                        consentPage - 1
                      )
                    : null
                }

                next={
                  consentPage < totalConsentPages &&
                  consentPage < 100000
                    ? profileUrl(
                        customerId,
                        orderPage,
                        consentPage + 1
                      )
                    : null
                }

              />

            </Panel>

            {/* PRIVATE ADMINISTRATIVE NOTES */}

            <Panel
              title="Internal Notes"
              icon={
                <StickyNote
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <p className="whitespace-pre-wrap break-words rounded-lg border border-[#35303f] bg-[#141218] p-4 text-sm leading-relaxed">

                {customer.internal_notes?.trim() ||
                  "No internal notes recorded."}

              </p>

              <p className="text-xs text-gray-400">
                Private administrative information.
                Editing will be connected separately.
              </p>

            </Panel>

          </div>

          {/* CUSTOMER INFORMATION SIDEBAR */}

          <div className="min-w-0 space-y-5">

            {/* CONTACT INFORMATION */}

            <Panel
              title="Contact Information"
              icon={
                <Users
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <Field label="First Name">
                {display(customer.first_name)}
              </Field>

              <Field label="Last Name">
                {display(customer.last_name)}
              </Field>

              <Field label="Email Address">

                <span className="select-text break-all">
                  {customer.email}
                </span>

              </Field>

              <Field label="Phone Number">

                <span className="select-text">
                  {display(customer.phone)}
                </span>

              </Field>

              <Field label="Customer Status">

                <Status
                  value={customer.customer_status}
                />

              </Field>

            </Panel>

            {/* MEMBERSHIP */}

            <Panel
              title="Membership"
              icon={
                <UserCheck
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <div className="rounded-lg border border-[#493064] bg-[#302044] p-3">

                <p className="text-sm font-semibold text-purple-200">

                  {membership.is_registered
                    ? "Registered Member"
                    : "Guest Customer"}

                </p>

              </div>

              {membership.is_registered ? (

                <>

                  <Field label="Email Recorded at Account Association">

                    <span className="break-all">
                      {display(membership.linked_email)}
                    </span>

                  </Field>

                  <Field label="Association Method">

                    {statusLabel(
                      membership.verification_method ??
                      "not_recorded"
                    )}

                  </Field>

                  <Field label="Account Linked At">
                    {date(membership.linked_at)}
                  </Field>

                  <p className="text-xs leading-relaxed text-gray-400">
                    A recorded account association does not
                    independently establish current account
                    access.
                  </p>

                </>

              ) : (

                <p className="text-xs leading-relaxed text-gray-400">
                  No authentication account is linked
                  to this customer profile.
                </p>

              )}

            </Panel>

            {/* SAVED SHIPPING ADDRESSES */}

            <Panel
              title="Saved Addresses"
              icon={
                <MapPin
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <p className="text-xs text-gray-400">

                {count(addresses.active_addresses)}
                {" active · "}
                {count(addresses.archived_addresses)}
                {" archived"}

              </p>

              {addresses.records.length === 0 ? (

                <div className="rounded-lg border border-[#35303f] bg-[#141218] p-4 text-sm text-gray-400">

                  No saved shipping addresses.

                </div>

              ) : (

                addresses.records.map((address) => (

                  <article
                    key={address.id}
                    className="space-y-3 rounded-lg border border-[#35303f] bg-[#141218] p-4"
                  >

                    <div className="flex flex-wrap items-center justify-between gap-2">

                      <p className="break-words text-sm font-semibold">

                        {address.address_label ||
                          (
                            address.is_default
                              ? "Default Shipping Address"
                              : "Shipping Address"
                          )}

                      </p>

                      <Status
                        value={address.address_status}
                      />

                    </div>

                    {address.is_default && (

                      <p className="text-xs font-medium text-purple-300">
                        Default address
                      </p>

                    )}

                    <address className="space-y-1 break-words text-sm not-italic leading-relaxed">

                      {address.recipient_name && (
                        <p>
                          {address.recipient_name}
                        </p>
                      )}

                      <p>{address.address1}</p>

                      {address.address2 && (
                        <p>{address.address2}</p>
                      )}

                      <p>

                        {address.city}, {address.state}
                        {" "}
                        {address.postal_code}

                      </p>

                      <p>United States</p>

                    </address>

                    <p className="text-xs text-gray-400">
                      Updated: {date(address.updated_at)}
                    </p>

                  </article>

                ))

              )}

              <p className="text-xs leading-relaxed text-gray-400">
                Saved addresses are separate from original
                shipping information recorded on orders.
              </p>

            </Panel>

            {/* CUSTOMER RECORD INFORMATION */}

            <Panel
              title="Customer Record"
              icon={
                <History
                  size={19}
                  aria-hidden="true"
                />
              }
            >

              <Field label="Customer ID">

                <span className="select-text break-all text-xs">
                  {customer.id}
                </span>

              </Field>

              <Field label="Creation Method">
                {statusLabel(customer.creation_source)}
              </Field>

              <Field label="Customer Since">
                {date(customer.created_at)}
              </Field>

              <Field label="Last Profile Update">
                {date(customer.updated_at)}
              </Field>

            </Panel>

          </div>

        </div>

        <p className="text-center text-xs leading-relaxed text-gray-500">

          Last retrieved: {date(result.checked_at)}
          {" · "}
          All timestamps displayed in Eastern Time.

        </p>

      </div>

    </main>
  );
}
