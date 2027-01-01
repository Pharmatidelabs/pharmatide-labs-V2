
import type { Metadata } from "next";
import type { ReactNode } from "react";

import Link from "next/link";
import { redirect } from "next/navigation";

import {
  ShoppingBag,
  ShieldCheck,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  AlertTriangle,
  Package,
  ArrowRight,
  Search,
  Clock,
  Filter,
  X,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";

// =================================================
// PHARMATIDE LABS
// C011.6B.1 - ADMIN ORDER MANAGEMENT
// =================================================

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Orders | Pharmatide Labs Admin",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

const PAGE_SIZE = 50;
const TIMEZONE = "America/New_York";

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const ORDER_STATUSES = [
  "all",
  "pending_payment",
  "confirmed",
  "cancelled",
] as const;

const PAYMENT_STATUSES = [
  "all",
  "unpaid",
  "paid",
  "failed",
  "refunded",
] as const;

const FULFILLMENT_STATUSES = [
  "all",
  "unfulfilled",
  "processing",
  "shipped",
  "ready_for_pickup",
  "completed",
  "cancelled",
] as const;

type OrderStatus = typeof ORDER_STATUSES[number];
type PaymentStatus = typeof PAYMENT_STATUSES[number];
type FulfillmentStatus = typeof FULFILLMENT_STATUSES[number];

// =================================================
// STYLING
// =================================================

const panelClass =
  "min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923]";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 " +
  "rounded-lg border border-[#493064] bg-[#302044] " +
  "px-4 py-2 text-sm font-medium text-purple-200 " +
  "transition-colors hover:bg-[#402958] " +
  "focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-purple-400";

const inputClass =
  "min-h-12 w-full rounded-lg border border-[#35303f] " +
  "bg-[#25212e] px-3 py-3 text-base text-gray-100 " +
  "placeholder:text-gray-500 focus:border-purple-400 " +
  "focus:outline-none focus:ring-1 focus:ring-purple-400";

const orderLinkClass =
  "break-all font-semibold text-purple-300 " +
  "transition-colors hover:text-purple-100 hover:underline " +
  "focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-purple-400";

// =================================================
// TYPES
// =================================================

interface AdminOrder {
  id: string;
  order_reference: string;
  customer_name: string;
  customer_email: string | null;
  order_status: string;
  payment_status: string;
  fulfillment_status: string;
  fulfillment: "shipping" | "pickup";
  currency: "USD";
  total_cents: number | null;
  created_at: string;
  updated_at: string;
  is_overdue: boolean;
}

interface OrderMetrics {
  total_orders: number;
  pending_payment_orders: number;
  processing_orders: number;
  overdue_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  paid_orders: number;
}

interface OrderFilters {
  search: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  overdueOnly: boolean;
}

interface OrderListResult {
  success: true;
  checked_at: string;
  total_orders: number;
  filtered_orders: number;
  limit: number;
  offset: number;
  metrics: OrderMetrics;
  filters: {
    order_status: string;
    payment_status: string;
    fulfillment_status: string;
    overdue_only: boolean;
  };
  orders: AdminOrder[];
}

interface OrdersPageProps {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}

interface QuickFilter {
  label: string;
  filters: Omit<OrderFilters, "search">;
  count: number;
}

const defaultFilters: OrderFilters = {
  search: "",
  orderStatus: "all",
  paymentStatus: "all",
  fulfillmentStatus: "all",
  overdueOnly: false,
};

// =================================================
// VALIDATION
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

function isDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value))
  );
}

function isAllowed<T extends string>(
  value: unknown,
  allowed: readonly T[]
): value is T {
  return (
    typeof value === "string" &&
    allowed.some((item) => item === value)
  );
}

function readParam(
  value: string | string[] | undefined
): string {
  return typeof value === "string" ? value : "";
}

function readFilters(
  params: Record<string, string | string[] | undefined>
): OrderFilters {
  const orderStatus = readParam(params.order);
  const paymentStatus = readParam(params.payment);
  const fulfillmentStatus = readParam(params.fulfillment);

  return {
    search: readParam(params.q).trim().slice(0, 200),

    orderStatus: isAllowed(orderStatus, ORDER_STATUSES)
      ? orderStatus
      : "all",

    paymentStatus: isAllowed(paymentStatus, PAYMENT_STATUSES)
      ? paymentStatus
      : "all",

    fulfillmentStatus: isAllowed(
      fulfillmentStatus,
      FULFILLMENT_STATUSES
    )
      ? fulfillmentStatus
      : "all",

    overdueOnly: readParam(params.overdue) === "1",
  };
}

function readPage(
  value: string | string[] | undefined
): number {
  const raw = readParam(value);

  if (!/^[1-9][0-9]{0,7}$/.test(raw)) {
    return 1;
  }

  const page = Number(raw);

  return (
    Number.isSafeInteger(page) &&
    page >= 1 &&
    (page - 1) * PAGE_SIZE <= 2147483647
  )
    ? page
    : 1;
}

// =================================================
// ORDER RESPONSE VALIDATION
// =================================================

function isAdminOrder(value: unknown): value is AdminOrder {
  if (!isRecord(value)) {
    return false;
  }

  const validStatus =
    value.order_status === "pending_review" ||
    (
      isAllowed(value.order_status, ORDER_STATUSES) &&
      value.order_status !== "all"
    );

  const unfinalizedOrder =
    value.total_cents === null &&
    value.payment_status === "unpaid" &&
    (
      (
        value.order_status === "pending_review" &&
        value.fulfillment_status === "unfulfilled"
      ) ||
      (
        value.order_status === "cancelled" &&
        value.fulfillment_status === "cancelled"
      )
    );

  const finalizedOrder =
    value.order_status !== "pending_review" &&
    isCount(value.total_cents);

  return (
    typeof value.id === "string" &&
    UUID_PATTERN.test(value.id) &&

    typeof value.order_reference === "string" &&
    value.order_reference.trim().length > 0 &&

    typeof value.customer_name === "string" &&

    (
      value.customer_email === null ||
      typeof value.customer_email === "string"
    ) &&

    validStatus &&

    isAllowed(value.payment_status, PAYMENT_STATUSES) &&
    value.payment_status !== "all" &&

    isAllowed(
      value.fulfillment_status,
      FULFILLMENT_STATUSES
    ) &&
    value.fulfillment_status !== "all" &&

    (
      value.fulfillment === "shipping" ||
      value.fulfillment === "pickup"
    ) &&

    value.currency === "USD" &&

    (unfinalizedOrder || finalizedOrder) &&

    isDate(value.created_at) &&
    isDate(value.updated_at) &&

    typeof value.is_overdue === "boolean" &&

    (
      value.order_status !== "pending_review" ||
      value.is_overdue === false
    )
  );
}

function isMetrics(value: unknown): value is OrderMetrics {
  if (!isRecord(value)) {
    return false;
  }

  if (
    !isCount(value.total_orders) ||
    !isCount(value.pending_payment_orders) ||
    !isCount(value.processing_orders) ||
    !isCount(value.overdue_orders) ||
    !isCount(value.completed_orders) ||
    !isCount(value.cancelled_orders) ||
    !isCount(value.paid_orders)
  ) {
    return false;
  }

  return (
    value.pending_payment_orders <= value.total_orders &&
    value.processing_orders <= value.total_orders &&
    value.overdue_orders <= value.pending_payment_orders &&
    value.completed_orders <= value.total_orders &&
    value.cancelled_orders <= value.total_orders &&
    value.paid_orders <= value.total_orders
  );
}

function isOrderListResult(
  value: unknown,
  offset: number,
  filters: OrderFilters
): value is OrderListResult {
  if (
    !isRecord(value) ||
    value.success !== true ||
    !isDate(value.checked_at) ||
    !isCount(value.total_orders) ||
    !isCount(value.filtered_orders) ||
    value.filtered_orders > value.total_orders ||
    value.limit !== PAGE_SIZE ||
    value.offset !== offset ||
    !isMetrics(value.metrics) ||
    value.metrics.total_orders !== value.total_orders ||
    !isRecord(value.filters) ||
    !Array.isArray(value.orders) ||
    value.orders.length > PAGE_SIZE ||
    !value.orders.every(isAdminOrder)
  ) {
    return false;
  }

  if (
    value.filters.order_status !== filters.orderStatus ||
    value.filters.payment_status !== filters.paymentStatus ||
    value.filters.fulfillment_status !== filters.fulfillmentStatus ||
    value.filters.overdue_only !== filters.overdueOnly
  ) {
    return false;
  }

  const expectedLength = Math.min(
    PAGE_SIZE,
    Math.max(0, value.filtered_orders - offset)
  );

  if (value.orders.length !== expectedLength) {
    return false;
  }

  const seen = new Set<string>();

  for (const order of value.orders as AdminOrder[]) {
    const id = order.id.toLowerCase();

    if (seen.has(id)) {
      return false;
    }

    seen.add(id);

    if (
      filters.orderStatus !== "all" &&
      order.order_status !== filters.orderStatus
    ) {
      return false;
    }

    if (
      filters.paymentStatus !== "all" &&
      order.payment_status !== filters.paymentStatus
    ) {
      return false;
    }

    if (
      filters.fulfillmentStatus !== "all" &&
      order.fulfillment_status !== filters.fulfillmentStatus
    ) {
      return false;
    }

    if (filters.overdueOnly && !order.is_overdue) {
      return false;
    }
  }

  return true;
}

// =================================================
// URL AND PAGINATION
// =================================================

function buildOrdersHref(
  filters: OrderFilters,
  page = 1
): string {
  const params = new URLSearchParams();

  if (filters.search) {
    params.set("q", filters.search);
  }

  if (filters.orderStatus !== "all") {
    params.set("order", filters.orderStatus);
  }

  if (filters.paymentStatus !== "all") {
    params.set("payment", filters.paymentStatus);
  }

  if (filters.fulfillmentStatus !== "all") {
    params.set("fulfillment", filters.fulfillmentStatus);
  }

  if (filters.overdueOnly) {
    params.set("overdue", "1");
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();

  return query
    ? `/admin/orders?${query}`
    : "/admin/orders";
}

function getOrderHref(orderId: string): string {
  return `/admin/orders/${encodeURIComponent(orderId)}`;
}

function hasActiveFilters(filters: OrderFilters): boolean {
  return (
    filters.search !== "" ||
    filters.orderStatus !== "all" ||
    filters.paymentStatus !== "all" ||
    filters.fulfillmentStatus !== "all" ||
    filters.overdueOnly
  );
}

function matchesQuickFilter(
  current: OrderFilters,
  preset: Omit<OrderFilters, "search">
): boolean {
  return (
    current.orderStatus === preset.orderStatus &&
    current.paymentStatus === preset.paymentStatus &&
    current.fulfillmentStatus === preset.fulfillmentStatus &&
    current.overdueOnly === preset.overdueOnly
  );
}

// =================================================
// FORMATTING
// =================================================

function formatMoney(cents: number | null) {
  if (cents === null) {
    return "Not finalized";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function formatCount(value: number) {
  return value.toLocaleString("en-US");
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatStatus(value: string) {
  const labels: Record<string, string> = {
    all: "All",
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
  };

  return labels[value] ?? "Unknown";
}

// =================================================
// STATUS COMPONENTS
// =================================================

function StatusBadge({
  status,
}: {
  status: string;
}) {
  let color =
    "border-[#494451] bg-[#292630] text-gray-300";

  switch (status) {
    case "paid":
    case "confirmed":
    case "completed":
      color =
        "border-[#24573d] bg-[#123024] text-green-300";
      break;

    case "pending_review":
    case "pending_payment":
    case "unpaid":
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
      color =
        "border-[#35536c] bg-[#192d40] text-blue-300";
      break;
  }

  return (
    <span
      className={
        "inline-flex max-w-full rounded-md border " +
        "px-2 py-1 text-xs font-medium " +
        color
      }
    >
      {formatStatus(status)}
    </span>
  );
}

function OverdueBadge() {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#685025] bg-[#352a16] px-2 py-1 text-xs font-medium text-amber-300">
      <AlertTriangle
        size={13}
        className="shrink-0"
        aria-hidden="true"
      />
      Overdue
    </span>
  );
}

function OrderField({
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

      {children}
    </div>
  );
}

// =================================================
// METRIC CARD
// =================================================

function MetricCard({
  label,
  value,
  icon,
  href,
  warning = false,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  href: string;
  warning?: boolean;
}) {
  const highlighted = warning && value > 0;

  return (
    <Link
      href={href}
      prefetch={false}
      className={
        panelClass +
        " block p-4 transition-colors sm:p-5 " +
        "hover:border-purple-500 focus-visible:outline-none " +
        "focus-visible:ring-2 focus-visible:ring-purple-400"
      }
    >
      <div className="flex items-center justify-between gap-2">

        <div
          className={
            "flex h-10 w-10 shrink-0 items-center " +
            "justify-center rounded-lg border " +
            (
              highlighted
                ? "border-[#685025] bg-[#352a16] text-amber-300"
                : "border-[#493064] bg-[#302044] text-purple-300"
            )
          }
        >
          {icon}
        </div>

        <ChevronRight
          size={16}
          className="shrink-0 text-gray-500"
          aria-hidden="true"
        />

      </div>

      <p className="mt-4 text-xs font-medium text-gray-400 sm:text-sm">
        {label}
      </p>

      <p
        className={
          "mt-1 text-2xl font-bold tabular-nums sm:text-3xl " +
          (highlighted ? "text-amber-300" : "text-gray-100")
        }
      >
        {formatCount(value)}
      </p>
    </Link>
  );
}

// =================================================
// ORDER SEARCH AND FILTERS
// =================================================

function OrderFilterForm({
  filters,
}: {
  filters: OrderFilters;
}) {
  const selectFields = [
    {
      id: "order-status",
      name: "order",
      label: "Order Status",
      value: filters.orderStatus,
      options: ORDER_STATUSES,
      allLabel: "All Order Statuses",
    },
    {
      id: "payment-status",
      name: "payment",
      label: "Payment Status",
      value: filters.paymentStatus,
      options: PAYMENT_STATUSES,
      allLabel: "All Payment Statuses",
    },
    {
      id: "fulfillment-status",
      name: "fulfillment",
      label: "Fulfillment Status",
      value: filters.fulfillmentStatus,
      options: FULFILLMENT_STATUSES,
      allLabel: "All Fulfillment Statuses",
    },
  ];

  return (
    <form
      action="/admin/orders"
      method="get"
      className="space-y-4"
    >
      <div className="space-y-2">

        <label
          htmlFor="order-search"
          className="text-sm font-medium text-gray-200"
        >
          Search Orders
        </label>

        <div className="relative">

          <Search
            size={19}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            aria-hidden="true"
          />

          <input
            id="order-search"
            name="q"
            type="search"
            autoComplete="off"
            defaultValue={filters.search}
            maxLength={200}
            placeholder="Order reference, name, email or phone"
            className={inputClass + " pl-10"}
          />

        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

        {selectFields.map((field) => (
          <div key={field.id} className="min-w-0 space-y-2">

            <label
              htmlFor={field.id}
              className="text-xs font-medium text-gray-400"
            >
              {field.label}
            </label>

            <select
              id={field.id}
              name={field.name}
              defaultValue={field.value}
              className={inputClass}
            >
              {field.options.map((status) => (
                <option key={status} value={status}>
                  {status === "all"
                    ? field.allLabel
                    : formatStatus(status)}
                </option>
              ))}
            </select>

          </div>
        ))}

      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="overdue"
          value="1"
          defaultChecked={filters.overdueOnly}
          className="h-5 w-5 shrink-0 accent-purple-600"
        />

        <span className="text-sm text-gray-300">
          Overdue inventory reservations only
        </span>
      </label>

      <div className="flex flex-col gap-2 sm:flex-row">

        <button
          type="submit"
          className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#7544ce] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#8955df] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
        >
          <Filter size={17} aria-hidden="true" />
          Search &amp; Apply Filters
        </button>

        {hasActiveFilters(filters) && (
          <Link
            href="/admin/orders"
            prefetch={false}
            className={buttonClass}
          >
            <X size={16} aria-hidden="true" />
            Clear All Filters
          </Link>
        )}

      </div>
    </form>
  );
}

// =================================================
// QUICK FILTERS
// =================================================

function getQuickFilters(
  metrics: OrderMetrics
): QuickFilter[] {
  const base: Omit<OrderFilters, "search"> = {
    orderStatus: "all",
    paymentStatus: "all",
    fulfillmentStatus: "all",
    overdueOnly: false,
  };

  return [
    {
      label: "All",
      filters: { ...base },
      count: metrics.total_orders,
    },
    {
      label: "Pending Payment",
      filters: {
        ...base,
        orderStatus: "pending_payment",
        fulfillmentStatus: "unfulfilled",
      },
      count: metrics.pending_payment_orders,
    },
    {
      label: "Processing",
      filters: {
        ...base,
        orderStatus: "confirmed",
        paymentStatus: "paid",
        fulfillmentStatus: "processing",
      },
      count: metrics.processing_orders,
    },
    {
      label: "Overdue",
      filters: {
        ...base,
        overdueOnly: true,
      },
      count: metrics.overdue_orders,
    },
    {
      label: "Paid",
      filters: {
        ...base,
        paymentStatus: "paid",
      },
      count: metrics.paid_orders,
    },
    {
      label: "Completed",
      filters: {
        ...base,
        fulfillmentStatus: "completed",
      },
      count: metrics.completed_orders,
    },
    {
      label: "Cancelled",
      filters: {
        ...base,
        orderStatus: "cancelled",
      },
      count: metrics.cancelled_orders,
    },
  ];
}

// =================================================
// MOBILE ORDER CARD
// =================================================

function MobileOrderCard({
  order,
}: {
  order: AdminOrder;
}) {
  return (
    <article className="space-y-4 p-4">

      <div className="flex flex-wrap items-start justify-between gap-3">

        <div className="min-w-0 flex-1">

          <Link
            href={getOrderHref(order.id)}
            prefetch={false}
            className={`text-sm ${orderLinkClass}`}
          >
            {order.order_reference}
          </Link>

          <p className="mt-1 text-xs text-gray-400">
            {formatDate(order.created_at)}
          </p>

          {order.is_overdue && (
            <div className="mt-2">
              <OverdueBadge />
            </div>
          )}

        </div>

        <p
          className={
            "shrink-0 font-bold tabular-nums " +
            (
              order.total_cents === null
                ? "text-xs text-gray-400"
                : "text-lg"
            )
          }
        >
          {formatMoney(order.total_cents)}
        </p>

      </div>

      <div className="space-y-1">

        <p className="break-words font-medium">
          {order.customer_name || "Customer"}
        </p>

        <p className="break-all text-xs text-gray-400">
          {order.customer_email || "Email unavailable"}
        </p>

      </div>

      <div className="grid grid-cols-2 gap-4">

        <OrderField label="Order Status">
          <StatusBadge status={order.order_status} />
        </OrderField>

        <OrderField label="Payment">
          <StatusBadge status={order.payment_status} />
        </OrderField>

        <OrderField label="Fulfillment">
          <StatusBadge status={order.fulfillment_status} />
        </OrderField>

        <OrderField label="Delivery">
          <p className="text-sm text-gray-200">
            {formatStatus(order.fulfillment)}
          </p>
        </OrderField>

      </div>

      <Link
        href={getOrderHref(order.id)}
        prefetch={false}
        aria-label={`View order ${order.order_reference}`}
        className={`${buttonClass} w-full`}
      >
        View Order
        <ArrowRight size={16} aria-hidden="true" />
      </Link>

    </article>
  );
}

// =================================================
// DESKTOP ORDER ROW
// =================================================

function DesktopOrderRow({
  order,
}: {
  order: AdminOrder;
}) {
  return (
    <tr
      className={
        "transition-colors hover:bg-[#25212e] " +
        (order.is_overdue ? "bg-[#241e18]" : "")
      }
    >

      <td className="max-w-[220px] px-4 py-4 align-top">

        <Link
          href={getOrderHref(order.id)}
          prefetch={false}
          className={orderLinkClass}
        >
          {order.order_reference}
        </Link>

        <p className="mt-1 text-xs text-gray-400">
          {formatDate(order.created_at)}
        </p>

        {order.is_overdue && (
          <div className="mt-2">
            <OverdueBadge />
          </div>
        )}

      </td>

      <td className="max-w-[200px] px-4 py-4 align-top">

        <p className="break-words font-medium">
          {order.customer_name || "Customer"}
        </p>

        <p className="mt-1 break-all text-xs text-gray-400">
          {order.customer_email || "Email unavailable"}
        </p>

      </td>

      <td className="px-4 py-4 align-top">
        <StatusBadge status={order.order_status} />
      </td>

      <td className="px-4 py-4 align-top">
        <StatusBadge status={order.payment_status} />
      </td>

      <td className="px-4 py-4 align-top">
        <StatusBadge status={order.fulfillment_status} />
      </td>

      <td className="px-4 py-4 align-top text-gray-300">
        {formatStatus(order.fulfillment)}
      </td>

      <td
        className={
          "whitespace-nowrap px-4 py-4 text-right align-top " +
          "font-semibold tabular-nums " +
          (
            order.total_cents === null
              ? "text-xs text-gray-400"
              : ""
          )
        }
      >
        {formatMoney(order.total_cents)}
      </td>

      <td className="px-3 py-3 align-top">

        <Link
          href={getOrderHref(order.id)}
          prefetch={false}
          aria-label={`View order ${order.order_reference}`}
          title="View Order"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#493064] bg-[#302044] text-purple-300 transition-colors hover:bg-[#402958] hover:text-purple-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
        >
          <ChevronRight size={19} aria-hidden="true" />
        </Link>

      </td>

    </tr>
  );
}

// =================================================
// MAIN ADMIN ORDERS PAGE
// =================================================

export default async function AdminOrdersPage({
  searchParams,
}: OrdersPageProps) {

  // Require authenticated owner and verified MFA.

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

  // Validate search and pagination.

  const params = await searchParams;
  const filters = readFilters(params);
  const page = readPage(params.page);
  const offset = (page - 1) * PAGE_SIZE;

  // Retrieve existing production orders.

  let result: OrderListResult | null = null;

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_list_orders",
        {
          p_limit: PAGE_SIZE,
          p_offset: offset,
          p_search: filters.search,
          p_order_status: filters.orderStatus,
          p_payment_status: filters.paymentStatus,
          p_fulfillment_status: filters.fulfillmentStatus,
          p_overdue_only: filters.overdueOnly,
        }
      );

    if (
      !error &&
      isOrderListResult(data, offset, filters)
    ) {
      result = data;
    }

  } catch {
    result = null;
  }

  if (
    result &&
    page > 1 &&
    offset >= result.filtered_orders
  ) {
    redirect(buildOrdersHref(filters));
  }

  const totalPages = result
    ? Math.max(
        1,
        Math.ceil(result.filtered_orders / PAGE_SIZE)
      )
    : 1;

  const quickFilters = result
    ? getQuickFilters(result.metrics)
    : [];

  return (
    <main className="min-w-0 bg-[#09070d] text-gray-100">

      <div className="mx-auto w-full max-w-[1600px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">

        {/* PAGE HEADER */}

        <header className="flex flex-wrap items-start justify-between gap-4">

          <div className="min-w-0 space-y-2">

            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-400">
              <ShoppingBag size={16} aria-hidden="true" />
              Order Management
            </div>

            <h1 className="text-3xl font-bold tracking-tight">
              Orders
            </h1>

            <p className="text-sm text-gray-400">
              Review and manage customer orders.
            </p>

            <div className="flex items-center gap-2 text-xs text-green-300">
              <ShieldCheck size={15} aria-hidden="true" />
              Owner access · MFA verified
            </div>

          </div>

          <a
            href={buildOrdersHref(filters, page)}
            className={buttonClass}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </a>

        </header>

        {/* ERROR STATE */}

        {!result ? (

          <section role="alert" className={`${panelClass} p-5`}>

            <div className="flex items-start gap-3">

              <AlertCircle
                size={22}
                className="shrink-0 text-red-300"
                aria-hidden="true"
              />

              <div className="min-w-0 space-y-3">

                <h2 className="font-semibold text-red-200">
                  Unable to retrieve orders
                </h2>

                <p className="text-sm leading-relaxed text-gray-400">
                  Please refresh the page and try again.
                  If the problem persists, verify your
                  administrative session.
                </p>

                <a
                  href={buildOrdersHref(filters, page)}
                  className={buttonClass}
                >
                  Try Again
                </a>

              </div>

            </div>

          </section>

        ) : (

          <>

            {/* STORE-WIDE METRICS */}

            <section aria-label="Store-wide order metrics">

              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">

                <MetricCard
                  label="Total Orders"
                  value={result.metrics.total_orders}
                  icon={
                    <ShoppingBag size={21} aria-hidden="true" />
                  }
                  href="/admin/orders"
                />

                <MetricCard
                  label="Pending Payment"
                  value={result.metrics.pending_payment_orders}
                  icon={
                    <Clock size={21} aria-hidden="true" />
                  }
                  href={buildOrdersHref({
                    ...defaultFilters,
                    orderStatus: "pending_payment",
                    fulfillmentStatus: "unfulfilled",
                  })}
                  warning
                />

                <MetricCard
                  label="Processing"
                  value={result.metrics.processing_orders}
                  icon={
                    <Package size={21} aria-hidden="true" />
                  }
                  href={buildOrdersHref({
                    ...defaultFilters,
                    orderStatus: "confirmed",
                    paymentStatus: "paid",
                    fulfillmentStatus: "processing",
                  })}
                />

                <MetricCard
                  label="Overdue Reservations"
                  value={result.metrics.overdue_orders}
                  icon={
                    <AlertTriangle size={21} aria-hidden="true" />
                  }
                  href={buildOrdersHref({
                    ...defaultFilters,
                    overdueOnly: true,
                  })}
                  warning
                />

              </div>

              <p className="mt-2 text-xs text-gray-500">
                Store-wide totals · All time
              </p>

            </section>

            {/* OVERDUE INVENTORY NOTICE */}

            {result.metrics.overdue_orders > 0 && (

              <section
                role="status"
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#685025] bg-[#352a16] p-4"
              >

                <div className="flex min-w-0 flex-1 items-start gap-3">

                  <AlertTriangle
                    size={22}
                    className="shrink-0 text-amber-300"
                    aria-hidden="true"
                  />

                  <div className="min-w-0 space-y-1">

                    <h2 className="font-semibold text-amber-200">

                      {formatCount(result.metrics.overdue_orders)}
                      {" overdue "}
                      {result.metrics.overdue_orders === 1
                        ? "order requires review"
                        : "orders require review"}

                    </h2>

                    <p className="text-sm leading-relaxed text-amber-100">
                      Inventory remains reserved.
                      Verify actual payment status before
                      processing or cancelling these orders.
                    </p>

                  </div>

                </div>

                <Link
                  href={buildOrdersHref({
                    ...defaultFilters,
                    overdueOnly: true,
                  })}
                  prefetch={false}
                  className={buttonClass}
                >
                  Review Orders
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>

              </section>
            )}

            {/* ORDER DIRECTORY */}

            <section className={panelClass}>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#35303f] p-4 sm:p-5">

                <div className="space-y-1">

                  <h2 className="font-semibold">
                    All Orders
                  </h2>

                  <p className="text-xs text-gray-400">
                    {formatCount(result.filtered_orders)}
                    {" matching "}
                    {result.filtered_orders === 1
                      ? "order"
                      : "orders"}
                  </p>

                </div>

                <span className="text-xs text-gray-400">
                  Newest first
                </span>

              </div>

              {/* QUICK FILTERS */}

              <nav
                aria-label="Quick order filters"
                className="flex gap-2 overflow-x-auto border-b border-[#35303f] p-3 sm:p-4"
              >

                {quickFilters.map((preset) => {
                  const active = matchesQuickFilter(
                    filters,
                    preset.filters
                  );

                  return (
                    <Link
                      key={preset.label}
                      href={buildOrdersHref({
                        ...preset.filters,
                        search: filters.search,
                      })}
                      prefetch={false}
                      aria-current={active ? "page" : undefined}
                      className={
                        "inline-flex min-h-11 shrink-0 items-center " +
                        "gap-2 whitespace-nowrap rounded-lg border " +
                        "px-3 py-2 text-sm font-medium transition-colors " +
                        (
                          active
                            ? "border-[#7544ce] bg-[#302044] text-purple-100"
                            : "border-[#35303f] bg-[#25212e] text-gray-300 hover:bg-[#302044]"
                        )
                      }
                    >

                      {preset.label}

                      <span
                        className={
                          "rounded-md px-1.5 py-0.5 text-xs tabular-nums " +
                          (
                            active
                              ? "bg-[#493064] text-purple-100"
                              : "bg-[#141218] text-gray-400"
                          )
                        }
                      >
                        {formatCount(preset.count)}
                      </span>

                    </Link>
                  );
                })}

              </nav>

              {/* ADVANCED FILTERS */}

              <div className="border-b border-[#35303f] p-4 sm:p-5">

                <OrderFilterForm
                  key={buildOrdersHref(filters)}
                  filters={filters}
                />

              </div>

              {/* EMPTY STATE */}

              {result.orders.length === 0 ? (

                <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 px-5 py-10 text-center">

                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#493064] bg-[#302044] text-purple-300">

                    {result.total_orders === 0 ? (
                      <Package size={30} aria-hidden="true" />
                    ) : (
                      <Search size={30} aria-hidden="true" />
                    )}

                  </div>

                  <h3 className="text-lg font-semibold">
                    {result.total_orders === 0
                      ? "No orders yet"
                      : "No matching orders"}
                  </h3>

                  <p className="max-w-sm text-sm leading-relaxed text-gray-400">
                    {result.total_orders === 0
                      ? "Customer orders will appear here once they have been submitted."
                      : "Try changing your search or clearing the selected filters."}
                  </p>

                  {hasActiveFilters(filters) && (
                    <Link
                      href="/admin/orders"
                      prefetch={false}
                      className={buttonClass}
                    >
                      Clear Filters
                    </Link>
                  )}

                </div>

              ) : (

                <>

                  {/* MOBILE ORDER CARDS */}

                  <div className="divide-y divide-[#35303f] xl:hidden">

                    {result.orders.map((order) => (
                      <MobileOrderCard
                        key={order.id}
                        order={order}
                      />
                    ))}

                  </div>

                  {/* DESKTOP ORDER TABLE */}

                  <div className="hidden overflow-x-auto xl:block">

                    <table className="w-full text-left text-sm">

                      <thead className="border-b border-[#35303f] bg-[#25212e] text-xs text-gray-400">

                        <tr>

                          {[
                            "Order",
                            "Customer",
                            "Status",
                            "Payment",
                            "Fulfillment",
                            "Delivery",
                          ].map((heading) => (

                            <th
                              key={heading}
                              scope="col"
                              className="px-4 py-3 font-semibold"
                            >
                              {heading}
                            </th>

                          ))}

                          <th
                            scope="col"
                            className="px-4 py-3 text-right font-semibold"
                          >
                            Total
                          </th>

                          <th scope="col" className="px-3 py-3">
                            <span className="sr-only">
                              View Order
                            </span>
                          </th>

                        </tr>

                      </thead>

                      <tbody className="divide-y divide-[#35303f]">

                        {result.orders.map((order) => (
                          <DesktopOrderRow
                            key={order.id}
                            order={order}
                          />
                        ))}

                      </tbody>

                    </table>

                  </div>

                </>

              )}

              {/* PAGINATION */}

              {result.filtered_orders > 0 && (

                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#35303f] p-4">

                  <p className="text-xs text-gray-400">

                    Showing {formatCount(offset + 1)}
                    {" to "}
                    {formatCount(offset + result.orders.length)}
                    {" of "}
                    {formatCount(result.filtered_orders)}
                    {" matching orders"}

                  </p>

                  <nav
                    aria-label="Order pagination"
                    className="flex flex-wrap items-center gap-2"
                  >

                    {page > 1 && (

                      <Link
                        href={buildOrdersHref(filters, page - 1)}
                        prefetch={false}
                        className={buttonClass}
                      >
                        <ChevronLeft size={16} aria-hidden="true" />
                        Previous
                      </Link>

                    )}

                    <span className="px-2 text-xs text-gray-400">
                      Page {page} of {totalPages}
                    </span>

                    {page < totalPages && (

                      <Link
                        href={buildOrdersHref(filters, page + 1)}
                        prefetch={false}
                        className={buttonClass}
                      >
                        Next
                        <ChevronRight size={16} aria-hidden="true" />
                      </Link>

                    )}

                  </nav>

                </footer>

              )}

            </section>

            {/* LAST REFRESH */}

            <p className="text-center text-xs text-gray-500">

              Last checked: {formatDate(result.checked_at)}
              {" · "}
              All timestamps are displayed in Eastern Time.

            </p>

          </>

        )}

      </div>

    </main>
  );
}
