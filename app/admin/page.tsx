
import type { Metadata } from "next";

import { redirect } from "next/navigation";

import {
  DollarSign,
  ShoppingBag,
  MousePointerClick,
  Eye,
  Users,
  Percent,
  Wallet,
  TrendingUp,
  ShoppingCart,
  CreditCard,
  CalendarDays,
  ShieldCheck,
  BarChart3,
  Globe,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";

import ExistingProductManagement from "@/components/admin/ExistingProductManagement";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Business Dashboard",
  robots: {
    index: false,
    follow: false,
  },
};


// =================================================
// TYPES
// =================================================

interface DashboardQuery {
  from?: string | string[];
  to?: string | string[];
  cost?: string | string[];
  inventory?: string | string[];
  removal?: string | string[];
}

interface DashboardProps {
  searchParams: Promise<DashboardQuery>;
}


// =================================================
// CONFIGURATION
// =================================================

const TIMEZONE = "America/New_York";

const panelClass =
  "min-w-0 rounded-xl " +
  "border border-[#35303f] " +
  "bg-[#1c1923] p-4 sm:p-5";

const inputClass =
  "min-h-11 w-full min-w-0 " +
  "rounded-lg border border-[#35303f] " +
  "bg-[#25212e] px-3 py-2 " +
  "text-sm text-gray-100";


// =================================================
// TRAFFIC SOURCE REPORTING ORDER
// =================================================

const trafficSources = [
  "Facebook",
  "Instagram",
  "Google Organic",
  "Google Ads",
  "YouTube",
  "TikTok",
  "AI Search Referrals",
  "Email",
  "SMS",
  "Direct",
  "Other / Unknown",
];


// =================================================
// BUSINESS PERFORMANCE METRICS
// =================================================

const primaryMetrics = [
  {
    label: "Revenue",
    icon: DollarSign,
    description: "Verified payments",
  },
  {
    label: "Orders",
    icon: ShoppingBag,
    description: "Actual customer orders",
  },
  {
    label: "Store Sessions",
    icon: Users,
    description: "Storefront visits",
  },
  {
    label: "Conversion Rate",
    icon: Percent,
    description: "Converted sessions",
  },
];

const secondaryMetrics = [
  {
    label: "Page Views",
    icon: Eye,
    description: "Recorded page views",
  },
  {
    label: "Website Clicks",
    icon: MousePointerClick,
    description: "Recorded click interactions",
  },
  {
    label: "Average Order Value",
    icon: Wallet,
    description: "Revenue per qualifying order",
  },
  {
    label: "Gross Profit",
    icon: TrendingUp,
    description: "Net merchandise revenue less costs",
  },
  {
    label: "Profit Margin",
    icon: Percent,
    description: "Gross profit percentage",
  },
  {
    label: "Add to Carts",
    icon: ShoppingCart,
    description: "Recorded cart additions",
  },
  {
    label: "Checkouts Initiated",
    icon: CreditCard,
    description: "Recorded checkout events",
  },
  {
    label: "Unique Visitors",
    icon: Globe,
    description: "Estimated distinct tracked visitors",
  },
];


// =================================================
// BUSINESS CALENDAR
// =================================================

function getLocalDate(): string {
  const parts = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(new Date());

  const year = parts.find(
    (part) => part.type === "year"
  )?.value;

  const month = parts.find(
    (part) => part.type === "month"
  )?.value;

  const day = parts.find(
    (part) => part.type === "day"
  )?.value;

  return `${year}-${month}-${day}`;
}

function isDate(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(
    `${value}T00:00:00.000Z`
  );

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function shiftDate(
  value: string,
  days: number
): string {
  const date = new Date(
    `${value}T00:00:00.000Z`
  );

  date.setUTCDate(
    date.getUTCDate() + days
  );

  return date.toISOString().slice(0, 10);
}

function formatDate(
  value: string
): string {
  return new Intl.DateTimeFormat(
    "en-US",
    {
      dateStyle: "medium",
      timeZone: "UTC",
    }
  ).format(
    new Date(`${value}T00:00:00.000Z`)
  );
}

function rangeHref(
  from: string,
  to: string
): string {
  const params = new URLSearchParams({
    from,
    to,
  });

  return `/admin?${params.toString()}`;
}


// =================================================
// EXISTING PRODUCT ACTION COMPATIBILITY
// =================================================

function getProductFeedback(
  query: DashboardQuery
): string {
  const allowed: Record<
    "cost" | "inventory" | "removal",
    readonly string[]
  > = {
    cost: [
      "saved",
      "invalid",
      "error",
    ],
    inventory: [
      "saved",
      "invalid",
      "conflict",
      "reserved",
      "error",
    ],
    removal: [
      "removed",
      "invalid",
      "error",
    ],
  };

  const params = new URLSearchParams();

  for (const key of [
    "cost",
    "inventory",
    "removal",
  ] as const) {
    const value = query[key];

    if (
      typeof value === "string" &&
      allowed[key].includes(value)
    ) {
      params.set(key, value);
    }
  }

  return params.toString();
}


// =================================================
// KPI CARD
// =================================================

function MetricCard({
  metric,
}: {
  metric: (typeof primaryMetrics)[number];
}) {
  const Icon = metric.icon;

  return (
    <article className={panelClass}>

      <div className="flex items-start justify-between gap-3">

        <p className="text-xs font-medium text-gray-400 sm:text-sm">
          {metric.label}
        </p>

        <Icon
          size={20}
          className="shrink-0 text-purple-400"
          aria-hidden="true"
        />

      </div>

      <p className="mt-4 text-3xl font-semibold tracking-tight text-gray-100">

        <span aria-label="Data unavailable">
          —
        </span>

      </p>

      <p className="mt-2 text-xs leading-relaxed text-gray-400">
        {metric.description}
      </p>

    </article>
  );
}


// =================================================
// REPORTING GRAPH EMPTY STATE
// =================================================

function ReportChart({
  title,
  from,
  to,
}: {
  title: string;
  from: string;
  to: string;
}) {
  return (
    <article className={panelClass}>

      <div className="flex items-center justify-between gap-3">

        <h2 className="font-semibold text-gray-100">
          {title}
        </h2>

        <BarChart3
          size={19}
          className="text-purple-400"
          aria-hidden="true"
        />

      </div>

      <div className="relative mt-5 h-52 overflow-hidden rounded-lg border border-[#35303f] bg-[#141218]">

        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col justify-evenly px-4"
        >

          {[0, 1, 2, 3, 4].map((line) => (
            <div
              key={line}
              className="border-t border-dashed border-[#35303f]"
            />
          ))}

        </div>

        <div className="relative flex h-full items-center justify-center px-4">

          <p className="max-w-xs rounded-lg bg-[#141218] p-3 text-center text-sm text-gray-400">
            Historical reporting data
            is not connected.
          </p>

        </div>

      </div>

      <div className="mt-3 flex justify-between gap-2 text-xs text-gray-400">

        <span>{formatDate(from)}</span>

        <span>{formatDate(to)}</span>

      </div>

    </article>
  );
}


// =================================================
// MAIN BUSINESS DASHBOARD
// =================================================

export default async function AdminPage({
  searchParams,
}: DashboardProps) {

  const session = await getAdminSession();

  // Authentication

  if (!session) {
    redirect("/admin/login");
  }

  // Preserve existing MFA workflow

  if (!session.mfaVerified) {
    return (
      <ExistingProductManagement
        searchParams={searchParams}
      />
    );
  }

  const query = await searchParams;

  // Preserve existing product save redirects

  if (session.role === "owner") {
    const feedback =
      getProductFeedback(query);

    if (feedback) {
      redirect(
        `/admin/products?${feedback}#product-costs`
      );
    }
  }


  // ===============================================
  // REPORTING DATE RANGE
  // ===============================================

  const today = getLocalDate();

  const hasRange =
    query.from !== undefined ||
    query.to !== undefined;

  const validRange =
    isDate(query.from) &&
    isDate(query.to) &&
    query.from <= query.to &&
    query.to <= today;

  const from = validRange
    ? query.from as string
    : today;

  const to = validRange
    ? query.to as string
    : today;

  const monthStart =
    `${today.slice(0, 7)}-01`;

  const previousMonthEnd =
    shiftDate(monthStart, -1);

  const previousMonthStart =
    `${previousMonthEnd.slice(0, 7)}-01`;

  const presets = [
    {
      label: "Today",
      from: today,
      to: today,
    },
    {
      label: "Yesterday",
      from: shiftDate(today, -1),
      to: shiftDate(today, -1),
    },
    {
      label: "Last 7 Days",
      from: shiftDate(today, -6),
      to: today,
    },
    {
      label: "Last 30 Days",
      from: shiftDate(today, -29),
      to: today,
    },
    {
      label: "Last 90 Days",
      from: shiftDate(today, -89),
      to: today,
    },
    {
      label: "This Month",
      from: monthStart,
      to: today,
    },
    {
      label: "Last Month",
      from: previousMonthStart,
      to: previousMonthEnd,
    },
  ];


  // ===============================================
  // DASHBOARD INTERFACE
  // ===============================================

  return (
    <main className="min-h-screen px-4 py-6 text-gray-100 sm:px-6 lg:px-8">

      <div className="mx-auto max-w-7xl space-y-6">

        {/* DASHBOARD HEADER */}

        <header className="space-y-2">

          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Pharmatide Labs Administration
          </p>

          <h1 className="text-3xl font-bold">
            Dashboard
          </h1>

          <p className="text-sm text-gray-400">
            Store performance, sales and traffic.
          </p>

          <div className="flex items-center gap-2 text-xs text-green-400">

            <ShieldCheck
              size={15}
              aria-hidden="true"
            />

            Secure administrative session

          </div>

        </header>


        {/* DATE RANGE SELECTOR */}

        <section className={panelClass}>

          <div className="mb-4 flex items-center gap-2">

            <CalendarDays
              size={20}
              className="text-purple-400"
              aria-hidden="true"
            />

            <h2 className="font-semibold">
              Reporting Period
            </h2>

          </div>

          <div className="mb-4 flex flex-wrap gap-2">

            {presets.map((preset) => {

              const active =
                preset.from === from &&
                preset.to === to;

              return (
                <a
                  key={preset.label}
                  href={rangeHref(
                    preset.from,
                    preset.to
                  )}
                  aria-current={
                    active ? "true" : undefined
                  }
                  className={
                    "rounded-lg border px-3 py-2.5 " +
                    "text-xs font-medium transition-colors " +
                    (
                      active
                        ? "border-purple-600 bg-[#302044] text-purple-200"
                        : "border-[#35303f] bg-[#25212e] text-gray-300 hover:border-purple-600"
                    )
                  }
                >
                  {preset.label}
                </a>
              );
            })}

          </div>


          {/* CUSTOM DATE RANGE */}

          <form
            key={`${from}-${to}`}
            action="/admin"
            method="get"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]"
          >

            <label className="min-w-0 space-y-2">

              <span className="block text-xs text-gray-400">
                Start Date
              </span>

              <input
                type="date"
                name="from"
                defaultValue={from}
                max={today}
                required
                className={inputClass}
              />

            </label>

            <label className="min-w-0 space-y-2">

              <span className="block text-xs text-gray-400">
                End Date
              </span>

              <input
                type="date"
                name="to"
                defaultValue={to}
                max={today}
                required
                className={inputClass}
              />

            </label>

            <div className="flex items-end">

              <button
                type="submit"
                className="min-h-11 w-full rounded-lg bg-[#7544ce] px-5 py-2 text-sm font-semibold text-white hover:bg-[#8755df]"
              >
                Apply Dates
              </button>

            </div>

          </form>

          {hasRange && !validRange && (
            <p
              role="alert"
              className="mt-3 text-sm text-amber-300"
            >
              Invalid date range. Select a start
              date on or before the end date.
              Future dates are not available.
            </p>
          )}

          <div className="mt-4 space-y-1">

            <p className="text-sm text-gray-200">
              {formatDate(from)}
              {" to "}
              {formatDate(to)}
            </p>

            <p className="text-xs text-gray-400">
              Eastern Time · {TIMEZONE}
            </p>

          </div>

        </section>


        {/* PRIMARY PERFORMANCE KPIS */}

        <section className="space-y-3">

          <h2 className="text-lg font-semibold">
            Business Performance
          </h2>

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">

            {primaryMetrics.map((metric) => (
              <MetricCard
                key={metric.label}
                metric={metric}
              />
            ))}

          </div>

        </section>


        {/* SALES AND TRAFFIC GRAPHS */}

        <section className="grid min-w-0 gap-4 xl:grid-cols-2">

          <ReportChart
            title="Revenue Over Time"
            from={from}
            to={to}
          />

          <ReportChart
            title="Website Traffic Over Time"
            from={from}
            to={to}
          />

        </section>


        {/* SECONDARY PERFORMANCE KPIS */}

        <section className="space-y-3">

          <h2 className="text-lg font-semibold">
            Store Analytics
          </h2>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

            {secondaryMetrics.map((metric) => (
              <MetricCard
                key={metric.label}
                metric={metric}
              />
            ))}

          </div>

          <p className="text-xs leading-relaxed text-gray-400">
            Sales and traffic reporting are not
            connected to verified data sources.
            Unavailable figures are not treated
            as zero.
          </p>

        </section>


        {/* REVENUE BY TRAFFIC SOURCE */}

        <section className={panelClass}>

          <div className="mb-4 flex items-center justify-between gap-3">

            <h2 className="font-semibold">
              Revenue by Traffic Source
            </h2>

            <Globe
              size={20}
              className="text-purple-400"
              aria-hidden="true"
            />

          </div>

          <div className="overflow-x-auto">

            <table className="w-full min-w-[480px] text-left text-sm">

              <thead>

                <tr className="border-b border-[#35303f] text-xs text-gray-400">

                  <th className="px-3 py-3 font-medium">
                    Traffic Source
                  </th>

                  <th className="px-3 py-3 text-right font-medium">
                    Sessions
                  </th>

                  <th className="px-3 py-3 text-right font-medium">
                    Orders
                  </th>

                  <th className="px-3 py-3 text-right font-medium">
                    Revenue
                  </th>

                </tr>

              </thead>

              <tbody>

                {trafficSources.map((source) => (
                  <tr
                    key={source}
                    className="border-b border-[#35303f] last:border-b-0"
                  >

                    <td className="px-3 py-3 text-gray-200">
                      {source}
                    </td>

                    <td className="px-3 py-3 text-right text-gray-400">
                      —
                    </td>

                    <td className="px-3 py-3 text-right text-gray-400">
                      —
                    </td>

                    <td className="px-3 py-3 text-right text-gray-400">
                      —
                    </td>

                  </tr>
                ))}

              </tbody>

            </table>

          </div>

          <p className="mt-4 text-xs leading-relaxed text-gray-400">
            Order-level marketing attribution
            is not connected. Traffic sources,
            including SMS and email campaigns,
            will be associated with qualifying
            customer orders when attribution
            data is available.
          </p>

        </section>


        {/* RECENT ORDERS */}

        <section className={panelClass}>

          <div className="mb-4 flex items-center justify-between gap-3">

            <h2 className="font-semibold">
              Recent Orders
            </h2>

            <ShoppingBag
              size={20}
              className="text-purple-400"
              aria-hidden="true"
            />

          </div>

          <div className="overflow-x-auto">

            <table className="w-full min-w-[580px] text-left text-sm">

              <thead>

                <tr className="border-b border-[#35303f] text-xs text-gray-400">

                  <th className="px-3 py-3 font-medium">
                    Order
                  </th>

                  <th className="px-3 py-3 font-medium">
                    Date
                  </th>

                  <th className="px-3 py-3 font-medium">
                    Traffic Source
                  </th>

                  <th className="px-3 py-3 font-medium">
                    Payment
                  </th>

                  <th className="px-3 py-3 text-right font-medium">
                    Amount
                  </th>

                </tr>

              </thead>

              <tbody>

                <tr>

                  <td
                    colSpan={5}
                    className="px-3 py-12 text-center text-sm text-gray-400"
                  >
                    Verified order reporting
                    is not connected.
                  </td>

                </tr>

              </tbody>

            </table>

          </div>

        </section>


        {/* REPORTING TIMEZONE */}

        <footer className="border-t border-[#35303f] py-4 text-xs leading-relaxed text-gray-400">
          Reporting timezone: America/New_York.
          Test orders and sandbox transactions
          must be excluded from production
          performance reporting.
        </footer>

      </div>

    </main>
  );
}
