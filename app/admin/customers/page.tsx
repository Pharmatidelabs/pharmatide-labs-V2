
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Users,
  UserCheck,
  Repeat,
  Search,
  Wallet,
  AlertTriangle,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Customers | Pharmatide Labs Admin",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

const PAGE_SIZE = 50;
const BASE_URL = "/admin/customers";
const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const panelClass =
  "min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923]";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#493064] bg-[#302044] px-4 py-2 text-sm font-medium text-purple-200 hover:bg-[#402958]";

const inputClass =
  "min-h-12 w-full rounded-lg border border-[#35303f] bg-[#25212e] px-3 py-3 text-base text-gray-100 focus:border-purple-400 focus:outline-none";

const segments = [
  ["all", "All Customers", "total_customers"],
  ["active", "Active", "active_customers"],
  ["no_purchases", "No Purchases", "customers_without_purchases"],
  ["first_time", "First-Time", "first_time_customers"],
  ["returning", "Returning", "returning_customers"],
  ["members", "Members", "registered_customers"],
  ["guests", "Guests", "guest_customers"],
  ["potential_duplicates", "Potential Duplicates", "potential_duplicate_customers"],
  ["archived", "Archived", "archived_customers"],
  ["reconciled", "Reconciled", "reconciled_customers"],
] as const;

type Segment = (typeof segments)[number][0];

const metricKeys = [
  "total_customers",
  "active_customers",
  "archived_customers",
  "registered_customers",
  "guest_customers",
  "customers_without_purchases",
  "first_time_customers",
  "returning_customers",
  "purchasing_customers",
  "potential_duplicate_customers",
  "total_linked_orders",
  "total_paid_orders",
  "total_customer_spent_cents",
  "total_profile_records",
  "reconciled_customers",
  "potential_duplicate_groups",
  "orders_on_reconciled_profiles",
  "average_customer_spend_cents",
  "average_order_value_cents",
] as const;

type CustomerMetrics = Record<
  (typeof metricKeys)[number],
  number
> & {
  repeat_customer_rate: number;
};

interface Customer {
  id: string;
  first_name: string | null;
  last_name: string | null;
  customer_name: string;
  email: string;
  phone: string | null;
  customer_status: "active" | "archived";
  creation_source: string;
  is_registered: boolean;
  is_reconciled: boolean;
  reconciled_into_customer_id: string | null;
  reconciled_at: string | null;
  reconciled_order_count: number | null;
  potential_duplicate_count: number;
  order_count: number;
  paid_order_count: number;
  total_spent_cents: number;
  average_order_value_cents: number;
  first_paid_at: string | null;
  last_paid_at: string | null;
  last_order_at: string | null;
  created_at: string;
  updated_at: string;
}

interface CustomerResult {
  success: true;
  checked_at: string;
  currency: "USD";
  total_customers: number;
  total_profile_records: number;
  filtered_customers: number;
  limit: number;
  offset: number;
  segment: Segment;
  metrics: CustomerMetrics;
  unlinked_orders: number;
  reconciliation_review_required: boolean;
  customers: Customer[];
}

interface PageProps {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}

// RESPONSE VALIDATION

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function isNullableText(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isDate(value: unknown): value is string {
  return typeof value === "string" &&
    Number.isFinite(Date.parse(value));
}

function isNullableDate(value: unknown): value is string | null {
  return value === null || isDate(value);
}

function isSegment(value: unknown): value is Segment {
  return segments.some(([segment]) => segment === value);
}

function isMetrics(value: unknown): value is CustomerMetrics {
  if (!isRecord(value)) return false;

  if (!metricKeys.every((key) => isCount(value[key]))) {
    return false;
  }

  return typeof value.repeat_customer_rate === "number" &&
    Number.isFinite(value.repeat_customer_rate) &&
    value.repeat_customer_rate >= 0 &&
    value.repeat_customer_rate <= 100;
}

function isCustomer(value: unknown): value is Customer {
  if (!isRecord(value)) return false;

  if (
    !isUuid(value.id) ||
    !isNullableText(value.first_name) ||
    !isNullableText(value.last_name) ||
    typeof value.customer_name !== "string" ||
    typeof value.email !== "string" ||
    value.email.trim().length === 0 ||
    !isNullableText(value.phone) ||
    (value.customer_status !== "active" &&
      value.customer_status !== "archived") ||
    typeof value.creation_source !== "string" ||
    typeof value.is_registered !== "boolean" ||
    typeof value.is_reconciled !== "boolean" ||
    (value.reconciled_into_customer_id !== null &&
      !isUuid(value.reconciled_into_customer_id)) ||
    !isNullableDate(value.reconciled_at) ||
    (value.reconciled_order_count !== null &&
      !isCount(value.reconciled_order_count)) ||
    !isCount(value.potential_duplicate_count) ||
    !isCount(value.order_count) ||
    !isCount(value.paid_order_count) ||
    !isCount(value.total_spent_cents) ||
    !isCount(value.average_order_value_cents) ||
    !isNullableDate(value.first_paid_at) ||
    !isNullableDate(value.last_paid_at) ||
    !isNullableDate(value.last_order_at) ||
    !isDate(value.created_at) ||
    !isDate(value.updated_at)
  ) {
    return false;
  }

  return value.paid_order_count <= value.order_count;
}

function isCustomerResult(
  value: unknown,
  expectedSegment: Segment,
  expectedOffset: number
): value is CustomerResult {
  if (
    !isRecord(value) ||
    value.success !== true ||
    !isDate(value.checked_at) ||
    value.currency !== "USD" ||
    !isCount(value.total_customers) ||
    !isCount(value.total_profile_records) ||
    !isCount(value.filtered_customers) ||
    value.limit !== PAGE_SIZE ||
    value.offset !== expectedOffset ||
    value.segment !== expectedSegment ||
    !isMetrics(value.metrics) ||
    !isCount(value.unlinked_orders) ||
    typeof value.reconciliation_review_required !== "boolean" ||
    !Array.isArray(value.customers) ||
    value.customers.length > PAGE_SIZE ||
    !value.customers.every(isCustomer)
  ) {
    return false;
  }

  const m = value.metrics;

  return (
    value.total_customers === m.total_customers &&
    value.total_profile_records === m.total_profile_records &&
    m.total_customers + m.reconciled_customers === m.total_profile_records &&
    m.active_customers + m.archived_customers === m.total_customers &&
    m.registered_customers + m.guest_customers === m.total_customers &&
    m.customers_without_purchases + m.purchasing_customers === m.total_customers &&
    m.first_time_customers + m.returning_customers === m.purchasing_customers &&
    value.filtered_customers <= (
      expectedSegment === "reconciled"
        ? m.reconciled_customers
        : m.total_customers
    ) &&
    value.reconciliation_review_required ===
      (m.orders_on_reconciled_profiles > 0) &&
    value.customers.length === Math.min(
      PAGE_SIZE,
      Math.max(0, value.filtered_customers - expectedOffset)
    )
  );
}

// FORMATTING AND NAVIGATION

function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

function formatCount(value: number) {
  return value.toLocaleString("en-US");
}

function formatDate(value: string | null) {
  if (!value) return "Not recorded";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
  }).format(new Date(value));
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getText(value: string | string[] | undefined) {
  return typeof value === "string" ? value.trim() : "";
}

function customerUrl(
  search: string,
  segment: Segment,
  page = 1
) {
  const params = new URLSearchParams();

  if (search) params.set("q", search);
  if (segment !== "all") params.set("segment", segment);
  if (page > 1) params.set("page", String(page));

  const query = params.toString();

  return query ? `${BASE_URL}?${query}` : BASE_URL;
}

function purchaseLabel(customer: Customer) {
  if (customer.is_reconciled) return "Reconciled";
  if (customer.paid_order_count >= 2) return "Returning";
  if (customer.paid_order_count === 1) return "First-Time";
  return "No Purchases";
}

function customerDisplayName(customer: Customer) {
  return customer.customer_name.trim() || "Unnamed Customer";
}

// REUSABLE INTERFACE COMPONENTS

function CustomerBadges({ customer }: { customer: Customer }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className="rounded-md border border-[#493064] bg-[#302044] px-2 py-1 text-xs text-purple-200">
        {customer.is_registered ? "Member" : "Guest"}
      </span>

      <span className={
        "rounded-md border px-2 py-1 text-xs " +
        (
          customer.is_reconciled
            ? "border-[#494451] bg-[#292630] text-gray-300"
            : customer.paid_order_count > 0
              ? "border-[#24573d] bg-[#123024] text-green-300"
              : "border-[#494451] bg-[#292630] text-gray-300"
        )
      }>
        {purchaseLabel(customer)}
      </span>

      {customer.customer_status === "archived" && (
        <span className="rounded-md border border-[#494451] bg-[#292630] px-2 py-1 text-xs text-gray-300">
          Archived
        </span>
      )}

      {customer.potential_duplicate_count > 0 && (
        <span className="rounded-md border border-[#685025] bg-[#352a16] px-2 py-1 text-xs text-amber-200">
          {customer.potential_duplicate_count} potential {customer.potential_duplicate_count === 1 ? "match" : "matches"}
        </span>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  description,
  icon: Icon,
  href,
}: {
  label: string;
  value: string;
  description: string;
  icon: typeof Users;
  href?: string;
}) {
  const content = (
    <>
      <Icon size={21} className="text-purple-300" aria-hidden="true" />
      <p className="mt-3 text-xs font-medium text-gray-400 sm:text-sm">
        {label}
      </p>
      <p className="mt-1 break-words text-xl font-bold tabular-nums sm:text-2xl">
        {value}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-gray-400">
        {description}
      </p>
    </>
  );

  const className = `${panelClass} block p-3 sm:p-5`;

  return href ? (
    <Link
      href={href}
      prefetch={false}
      className={`${className} hover:border-purple-500`}
    >
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

function CustomerLink({ customer }: { customer: Customer }) {
  return (
    <Link
      href={`${BASE_URL}/${customer.id}`}
      prefetch={false}
      className="break-words font-semibold text-purple-200 hover:text-white hover:underline"
    >
      {customerDisplayName(customer)}
    </Link>
  );
}

function MobileCustomerCard({ customer }: { customer: Customer }) {
  return (
    <article className="space-y-4 border-b border-[#35303f] p-4 last:border-b-0">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#302044] text-purple-300">
          <Users size={20} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <CustomerLink customer={customer} />
          <p className="break-all text-xs text-gray-400">{customer.email}</p>
          {customer.phone && (
            <p className="break-words text-xs text-gray-400">{customer.phone}</p>
          )}
        </div>
      </div>

      <CustomerBadges customer={customer} />

      <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#35303f] bg-[#141218] p-3">
        <div>
          <p className="text-xs text-gray-400">Paid Orders</p>
          <p className="mt-1 font-semibold">{formatCount(customer.paid_order_count)}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Total Spending</p>
          <p className="mt-1 break-words font-semibold text-purple-200">
            {formatMoney(customer.total_spent_cents)}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Last Purchase</p>
          <p className="mt-1 text-sm">{formatDate(customer.last_paid_at)}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Customer Since</p>
          <p className="mt-1 text-sm">{formatDate(customer.created_at)}</p>
        </div>
      </div>

      <Link
        href={`${BASE_URL}/${customer.id}`}
        prefetch={false}
        className={`${buttonClass} w-full`}
      >
        View Customer
        <ChevronRight size={17} aria-hidden="true" />
      </Link>
    </article>
  );
}

// MAIN CUSTOMERS PAGE

export default async function AdminCustomersPage({
  searchParams,
}: PageProps) {
  const session = await getAdminSession();

  if (!session) redirect("/admin/login");

  if (session.role !== "owner" || !session.mfaVerified) {
    redirect("/admin");
  }

  const params = await searchParams;
  const search = getText(params.q).slice(0, 254);
  const rawSegment = getText(params.segment);
  const segment: Segment = isSegment(rawSegment) ? rawSegment : "all";

  const rawPage = getText(params.page);
  const parsedPage = /^\d{1,7}$/.test(rawPage) ? Number(rawPage) : 1;
  const page = Math.min(Math.max(1, parsedPage), 100000);
  const offset = (page - 1) * PAGE_SIZE;

  let result: unknown = null;

  try {
    const { data, error } = await session.supabase.rpc(
      "pl_admin_list_customers",
      {
        p_limit: PAGE_SIZE,
        p_offset: offset,
        p_search: search,
        p_segment: segment,
      }
    );

    if (!error) result = data;
  } catch {
    result = null;
  }

  if (!isCustomerResult(result, segment, offset)) {
    return (
      <main className="min-w-0 bg-[#09070d] p-4 text-gray-100 sm:p-8">
        <section role="alert" className={`${panelClass} max-w-2xl space-y-4 p-5`}>
          <div className="flex items-center gap-3">
            <AlertCircle size={23} className="text-amber-300" aria-hidden="true" />
            <h1 className="text-xl font-semibold">Customers unavailable</h1>
          </div>
          <p className="text-sm text-gray-400">
            Customer records could not be retrieved or verified.
            No customer information has been changed.
          </p>
          <Link href={BASE_URL} prefetch={false} className={buttonClass}>
            <RefreshCw size={16} aria-hidden="true" />
            Try Again
          </Link>
        </section>
      </main>
    );
  }

  const metrics = result.metrics;
  const customers = result.customers;
  const totalPages = Math.max(
    1,
    Math.ceil(result.filtered_customers / PAGE_SIZE)
  );

  if (page > totalPages) {
    redirect(customerUrl(search, segment, totalPages));
  }

  const firstRecord = customers.length > 0 ? offset + 1 : 0;
  const lastRecord = offset + customers.length;

  return (
    <main className="min-w-0 bg-[#09070d] text-gray-100">
      <div className="mx-auto max-w-[1600px] space-y-6 px-3 py-5 sm:px-6 sm:py-8">

        {/* PAGE HEADER */}

        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-400">
              <Users size={17} aria-hidden="true" />
              Customer Management
            </div>
            <h1 className="text-3xl font-bold tracking-tight">
              Customers
            </h1>
            <p className="text-sm text-gray-400">
              Manage customer relationships and purchase history.
            </p>
            <p className="flex items-center gap-2 text-xs text-green-300">
              <ShieldCheck size={15} aria-hidden="true" />
              Owner access · MFA verified
            </p>
          </div>

          <a
            href={customerUrl(search, segment, page)}
            className={buttonClass}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </a>
        </header>

        {/* PRIMARY CUSTOMER METRICS */}

        <section
          aria-label="Customer metrics"
          className="grid grid-cols-2 gap-3 xl:grid-cols-4"
        >
          <MetricCard
            icon={Users}
            label="Total Customers"
            value={formatCount(metrics.total_customers)}
            description="Excludes reconciled duplicate profiles"
            href={BASE_URL}
          />
          <MetricCard
            icon={Repeat}
            label="Returning Customers"
            value={formatCount(metrics.returning_customers)}
            description="Two or more verified paid orders"
            href={customerUrl("", "returning")}
          />
          <MetricCard
            icon={UserCheck}
            label="Registered Members"
            value={formatCount(metrics.registered_customers)}
            description="Customers with linked accounts"
            href={customerUrl("", "members")}
          />
          <MetricCard
            icon={Users}
            label="Potential Duplicates"
            value={formatCount(metrics.potential_duplicate_customers)}
            description={`${formatCount(metrics.potential_duplicate_groups)} potential matching groups`}
            href={customerUrl("", "potential_duplicates")}
          />
        </section>

        {/* SPENDING AND RETENTION */}

        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MetricCard
            icon={Wallet}
            label="Customer Spending"
            value={formatMoney(metrics.total_customer_spent_cents)}
            description="Verified paid totals including shipping and tax"
          />
          <MetricCard
            icon={Wallet}
            label="Average Customer Spend"
            value={formatMoney(metrics.average_customer_spend_cents)}
            description="Purchasing customers only"
          />
          <MetricCard
            icon={ShoppingBag}
            label="Average Order Value"
            value={formatMoney(metrics.average_order_value_cents)}
            description={`${formatCount(metrics.total_paid_orders)} verified paid orders`}
          />
          <MetricCard
            icon={Repeat}
            label="Repeat Customer Rate"
            value={`${metrics.repeat_customer_rate.toFixed(2)}%`}
            description="Returning customers divided by purchasing customers"
          />
        </section>

        {/* DATA CONSISTENCY WARNINGS */}

        {(result.unlinked_orders > 0 ||
          result.reconciliation_review_required) && (
          <section
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[#685025] bg-[#352a16] p-4"
          >
            <AlertTriangle size={22} className="shrink-0 text-amber-300" aria-hidden="true" />
            <div className="min-w-0 space-y-2">
              <h2 className="font-semibold text-amber-200">
                Customer Reconciliation Required
              </h2>
              {result.unlinked_orders > 0 && (
                <p className="text-sm text-amber-100">
                  {formatCount(result.unlinked_orders)} orders are not linked to customer profiles.
                </p>
              )}
              {result.reconciliation_review_required && (
                <p className="text-sm text-amber-100">
                  {formatCount(metrics.orders_on_reconciled_profiles)} orders remain associated with reconciled profiles.
                </p>
              )}
              <p className="text-xs text-amber-100">
                Spending and retention metrics may be incomplete until these records are reviewed.
              </p>
            </div>
          </section>
        )}

        {/* CUSTOMER LISTING */}

        <section className={panelClass}>
          <div className="space-y-4 border-b border-[#35303f] p-4 sm:p-5">
            <div>
              <h2 className="text-lg font-semibold">Customer Directory</h2>
              <p className="mt-1 text-xs text-gray-400">
                {formatCount(metrics.total_profile_records)} stored profiles · {formatCount(metrics.reconciled_customers)} reconciled
              </p>
            </div>

            {/* SEARCH AND SEGMENT FILTER */}

            <form
              method="GET"
              action={BASE_URL}
              className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,220px)_auto]"
            >
              <div className="min-w-0 space-y-1.5">
                <label htmlFor="customer-search" className="text-xs font-medium text-gray-300">
                  Search Customers
                </label>
                <div className="relative">
                  <Search
                    size={18}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />
                  <input
                    id="customer-search"
                    name="q"
                    type="search"
                    maxLength={254}
                    defaultValue={search}
                    autoComplete="off"
                    placeholder="Name, email, phone or ID"
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-1.5">
                <label htmlFor="customer-segment" className="text-xs font-medium text-gray-300">
                  Customer Segment
                </label>
                <select
                  id="customer-segment"
                  name="segment"
                  defaultValue={segment}
                  className={inputClass}
                >
                  {segments.map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="min-h-12 self-end rounded-lg bg-[#7544ce] px-5 py-3 text-sm font-semibold text-white hover:bg-[#8755df]"
              >
                Search
              </button>
            </form>

            {/* QUICK FILTERS */}

            <nav aria-label="Customer segments" className="flex flex-wrap gap-2">
              {segments.map(([key, label, metric]) => {
                const selected = segment === key;

                return (
                  <Link
                    key={key}
                    href={customerUrl(search, key)}
                    prefetch={false}
                    aria-current={selected ? "page" : undefined}
                    className={
                      "inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium " +
                      (
                        selected
                          ? "border-purple-500 bg-[#302044] text-purple-200"
                          : "border-[#35303f] bg-[#141218] text-gray-300 hover:border-purple-500"
                      )
                    }
                  >
                    {label}
                    <span className="tabular-nums text-gray-400">
                      {formatCount(metrics[metric])}
                    </span>
                  </Link>
                );
              })}
            </nav>

            {(search || segment !== "all") && (
              <div>
                <Link href={BASE_URL} prefetch={false} className="text-sm font-medium text-purple-300 hover:underline">
                  Clear filters
                </Link>
              </div>
            )}

            {segment === "potential_duplicates" && (
              <p className="rounded-lg border border-[#685025] bg-[#352a16] p-3 text-xs leading-relaxed text-amber-200">
                Matching email addresses identify potential duplicates only.
                Customer identity must be independently verified before reconciliation.
              </p>
            )}
          </div>

          {/* EMPTY STATE */}

          {customers.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-16 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#302044] text-purple-300">
                <Users size={30} aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-lg font-semibold">
                {metrics.total_profile_records === 0
                  ? "No customers yet"
                  : "No matching customers"}
              </h3>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-400">
                {metrics.total_profile_records === 0
                  ? "Customer profiles will appear here when the customer creation workflow is connected and receives valid customer records."
                  : "No customer profiles match the current search or segment."}
              </p>
              {(search || segment !== "all") && (
                <Link
                  href={BASE_URL}
                  prefetch={false}
                  className={`${buttonClass} mt-4`}
                >
                  Clear Filters
                </Link>
              )}
            </div>
          ) : (
            <>
              {/* MOBILE AND TABLET CUSTOMER CARDS */}

              <div className="xl:hidden">
                {customers.map((customer) => (
                  <MobileCustomerCard key={customer.id} customer={customer} />
                ))}
              </div>

              {/* DESKTOP CUSTOMER TABLE */}

              <div className="hidden overflow-x-auto xl:block">
                <table className="w-full min-w-[1000px] text-left text-sm">
                  <thead className="border-b border-[#35303f] bg-[#141218] text-xs text-gray-400">
                    <tr>
                      <th scope="col" className="px-5 py-4">Customer</th>
                      <th scope="col" className="px-4 py-4">Status</th>
                      <th scope="col" className="px-4 py-4 text-right">Paid Orders</th>
                      <th scope="col" className="px-4 py-4 text-right">Total Spending</th>
                      <th scope="col" className="px-4 py-4">Last Purchase</th>
                      <th scope="col" className="px-4 py-4">Customer Since</th>
                      <th scope="col" className="px-4 py-4">
                        <span className="sr-only">View customer</span>
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#35303f]">
                    {customers.map((customer) => (
                      <tr key={customer.id} className="hover:bg-[#25212e]">
                        <td className="max-w-[280px] space-y-1 px-5 py-4">
                          <CustomerLink customer={customer} />
                          <p className="break-all text-xs text-gray-400">
                            {customer.email}
                          </p>
                          {customer.phone && (
                            <p className="break-words text-xs text-gray-400">
                              {customer.phone}
                            </p>
                          )}
                        </td>
                        <td className="max-w-[240px] px-4 py-4">
                          <CustomerBadges customer={customer} />
                        </td>
                        <td className="px-4 py-4 text-right tabular-nums">
                          {formatCount(customer.paid_order_count)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums text-purple-200">
                          {formatMoney(customer.total_spent_cents)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-gray-300">
                          {formatDate(customer.last_paid_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-gray-300">
                          {formatDate(customer.created_at)}
                        </td>
                        <td className="px-4 py-4">
                          <Link
                            href={`${BASE_URL}/${customer.id}`}
                            prefetch={false}
                            aria-label={`View ${customerDisplayName(customer)}`}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#493064] bg-[#302044] text-purple-200 hover:bg-[#402958]"
                          >
                            <ChevronRight size={19} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* PAGINATION */}

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#35303f] p-4 sm:p-5">
            <p className="text-xs text-gray-400">
              {formatCount(firstRecord)}–{formatCount(lastRecord)} of {formatCount(result.filtered_customers)} customers
            </p>

            <nav aria-label="Customer pagination" className="flex items-center gap-2">
              {page > 1 ? (
                <Link
                  href={customerUrl(search, segment, page - 1)}
                  prefetch={false}
                  className={buttonClass}
                  aria-label="Previous customer page"
                >
                  <ChevronLeft size={17} aria-hidden="true" />
                </Link>
              ) : (
                <span className={`${buttonClass} opacity-40`} aria-disabled="true">
                  <ChevronLeft size={17} aria-hidden="true" />
                </span>
              )}

              <span className="px-2 text-xs text-gray-300">
                Page {formatCount(page)} of {formatCount(totalPages)}
              </span>

              {page < totalPages && page < 100000 ? (
                <Link
                  href={customerUrl(search, segment, page + 1)}
                  prefetch={false}
                  className={buttonClass}
                  aria-label="Next customer page"
                >
                  <ChevronRight size={17} aria-hidden="true" />
                </Link>
              ) : (
                <span className={`${buttonClass} opacity-40`} aria-disabled="true">
                  <ChevronRight size={17} aria-hidden="true" />
                </span>
              )}
            </nav>
          </footer>
        </section>

        {/* ANALYTICS DEFINITIONS */}

        <section className={`${panelClass} space-y-2 p-4`}>
          <h2 className="text-sm font-semibold">About Customer Analytics</h2>
          <p className="text-xs leading-relaxed text-gray-400">
            Metrics cover all recorded non-reconciled customer profiles and are independent of the selected directory filter.
            Spending reflects linked orders with recorded verified payment and includes shipping and tax.
            Currently refunded orders are excluded.
          </p>
          <p className="text-xs leading-relaxed text-gray-400">
            Potential duplicate profiles may affect customer counts and retention rates until independently verified and reconciled.
            Marketing subscriptions are not inferred from purchases or account registration.
          </p>
          <p className="text-xs text-gray-400">
            Last retrieved: {formatDateTime(result.checked_at)} · Eastern Time
          </p>
        </section>
      </div>
    </main>
  );
}
