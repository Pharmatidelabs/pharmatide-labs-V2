
import type { Metadata } from "next";

import Link from "next/link";

import {
  Receipt,
  ShoppingBag,
  CheckCircle2,
  Clock,
  Truck,
  MapPin,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import ZellePaymentPanel from
  "@/components/cart/ZellePaymentPanel";

import {
  getOrderConfirmation,
} from "@/lib/commerce/order-confirmation";

import {
  getStorefrontConfiguration,
} from "@/lib/commerce/storefront-config";

// =================================================
// PHARMATIDE LABS
// C011.6D.1 - PRODUCTION ORDER CONFIRMATION
// =================================================

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Confirmation",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  referrer: "no-referrer",
};

const sectionClass =
  "min-w-0 space-y-4 rounded-2xl border " +
  "border-[#493064] bg-[#171021] p-4 sm:p-6";

const buttonClass =
  "flex min-h-14 w-full items-center justify-center " +
  "rounded-xl bg-gradient-to-r from-[#6500ff] " +
  "to-[#8b12cf] px-4 py-4 text-base font-semibold " +
  "!text-white touch-manipulation hover:brightness-110 " +
  "focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-purple-300";

const formatter = new Intl.NumberFormat(
  "en-US",
  {
    style: "currency",
    currency: "USD",
  }
);

// =================================================
// FORMATTING
// =================================================

function money(cents: number) {
  return formatter.format(cents / 100);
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

    unfulfilled: "Not Yet Fulfilled",
    processing: "Processing",
    shipped: "Shipped",
    ready_for_pickup: "Ready for Pickup",
    completed: "Completed",
  };

  return labels[value] ?? "Status Unavailable";
}

function formatOrderDate(value: string) {
  return new Intl.DateTimeFormat(
    "en-US",
    {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/New_York",
    }
  ).format(new Date(value));
}

// =================================================
// PAYMENT CONFIGURATION
// =================================================

function getPaymentRecipient(): string | null {

  if (
    process.env.ZELLE_PAYMENTS_ENABLED !== "true"
  ) {
    return null;
  }

  const email =
    process.env.ZELLE_RECIPIENT_EMAIL?.trim() ?? "";

  const blockedPlaceholders = new Set([
    "info@email",
    "info@email123z.com",
  ]);

  if (
    email.length > 254 ||

    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||

    blockedPlaceholders.has(
      email.toLowerCase()
    )
  ) {
    return null;
  }

  return email;
}

// =================================================
// REUSABLE UI
// =================================================

function TotalRow({
  label,
  cents,
}: {
  label: string;
  cents: number | null;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">

      <span className="text-gray-300">
        {label}
      </span>

      <span className="text-right font-medium tabular-nums text-white">
        {cents === null
          ? "Not finalized"
          : money(cents)}
      </span>

    </div>
  );
}

// =================================================
// ORDER NOT FOUND OR UNAVAILABLE
// =================================================

function ConfirmationUnavailable({
  unavailable,
}: {
  unavailable: boolean;
}) {
  return (
    <main className="min-h-[65vh] bg-[#09070d] px-4 py-8 text-white sm:px-6 sm:py-12">

      <div className="mx-auto max-w-xl">

        <section
          className={`${sectionClass} flex flex-col items-center py-10 text-center`}
        >

          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#21172f]">

            <Receipt
              size={32}
              className="text-purple-400"
              aria-hidden="true"
            />

          </div>

          <h1 className="text-2xl font-bold">
            {unavailable
              ? "Order Details Unavailable"
              : "No Order Found"}
          </h1>

          <p className="text-sm leading-relaxed text-gray-400">

            {unavailable
              ? "Your order details could not be retrieved. Please retry this page before submitting another order."
              : "No order confirmation is associated with this browser."}

          </p>

          {unavailable && (

            <a
              href="/order-confirmation"
              className={buttonClass}
            >
              Try Again
            </a>

          )}

          <Link
            href="/cart"
            className="flex min-h-12 w-full items-center justify-center rounded-xl border border-[#493064] text-sm font-medium text-purple-300"
          >
            Return to Cart
          </Link>

          <Link
            href="/products"
            className="flex min-h-11 items-center text-sm font-medium text-purple-300"
          >
            Continue Shopping
          </Link>

        </section>

      </div>

    </main>
  );
}

// =================================================
// MAIN ORDER CONFIRMATION PAGE
// =================================================

export default async function OrderConfirmationPage() {

  const result =
    await getOrderConfirmation();

  if (result.status !== "found") {
    return (
      <ConfirmationUnavailable
        unavailable={
          result.status === "unavailable"
        }
      />
    );
  }

  const { order } = result;

  // ===============================================
  // ORDER STATUS
  // ===============================================

  const awaitingReview =
    order.order_status === "pending_review";

  const cancelled =
    order.order_status === "cancelled";

  const confirmed =
    order.order_status === "confirmed" &&
    order.payment_status === "paid";

  const refunded =
    order.payment_status === "refunded";

  const unfinalized =
    order.total_cents === null;

  const estimatedTotal =
    order.subtotal_cents -
    order.discount_cents +
    order.shipping_cents;

  const displayedTotal =
    order.total_cents ?? estimatedTotal;

  const awaitingPayment =
    order.order_status === "pending_payment" &&

    order.payment_status === "unpaid" &&

    order.fulfillment_status === "unfulfilled" &&

    order.total_cents !== null &&

    order.total_cents > 0;

  const configuration =
    awaitingPayment
      ? await getStorefrontConfiguration()
      : null;

  const recipientEmail =
    awaitingPayment &&
    configuration?.live_checkout_enabled === true
      ? getPaymentRecipient()
      : null;

  // ===============================================
  // CUSTOMER-FACING MESSAGES
  // ===============================================

  const title = cancelled
    ? "Order Cancelled"
    : refunded
      ? "Payment Refunded"
      : confirmed
        ? "Order Confirmed"
        : awaitingReview
          ? "Order Request Received"
          : recipientEmail
            ? "Complete Your Payment"
            : "Order Details";

  const message = cancelled
    ? "This order has been cancelled."
    : refunded
      ? "Payment for this order has been refunded."
      : confirmed
        ? "Your payment has been verified."
        : awaitingReview
          ? "Your order request has been received and is awaiting manual review."
          : recipientEmail
            ? "Complete your payment using the instructions below."
            : "Review the current status of your order below.";

  const totalLabel =
    unfinalized
      ? "Estimated Order Total"
      : "Order Total";

  const itemCount =
    order.items.reduce(
      (sum, item) =>
        sum + item.quantity,
      0
    );

  return (
    <main className="min-h-screen bg-[#09070d] px-4 py-6 text-white sm:px-6 sm:py-12">

      <div className="mx-auto max-w-[1100px] space-y-5">

        {/* ORDER CONFIRMATION HEADER */}

        <section className={`${sectionClass} text-center`}>

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#21172f]">

            {cancelled || refunded ? (

              <AlertCircle
                size={28}
                className="text-amber-300"
                aria-hidden="true"
              />

            ) : confirmed ? (

              <CheckCircle2
                size={28}
                className="text-green-400"
                aria-hidden="true"
              />

            ) : (

              <Clock
                size={28}
                className="text-purple-400"
                aria-hidden="true"
              />

            )}

          </div>

          <h1 className="text-2xl font-bold sm:text-3xl">
            {title}
          </h1>

          <p className="text-sm leading-relaxed text-gray-400">
            {message}
          </p>

          <div className="grid gap-3 sm:grid-cols-2">

            <div className="min-w-0 rounded-xl border border-[#493064] bg-[#100c17] p-4">

              <p className="mb-2 text-xs text-gray-400">
                Order Reference
              </p>

              <p className="select-all break-all text-sm font-bold text-purple-300">
                {order.order_reference}
              </p>

            </div>

            <div className="rounded-xl border border-[#493064] bg-[#100c17] p-4">

              <p className="mb-2 text-xs text-gray-400">
                {totalLabel}
              </p>

              <p className="text-2xl font-bold tabular-nums text-purple-300">
                {money(displayedTotal)}
              </p>

              {unfinalized && (
                <p className="mt-1 text-xs text-gray-400">
                  Not a payment request
                </p>
              )}

            </div>

          </div>

          <p className="text-xs text-gray-400">
            {formatOrderDate(order.created_at)}
            {" "}ET
          </p>

        </section>

        {/* PAYMENT SECTION */}

        {awaitingReview ? (

          <section className={sectionClass}>

            <div className="flex items-start gap-3">

              <Clock
                size={22}
                className="shrink-0 text-amber-300"
                aria-hidden="true"
              />

              <div className="space-y-2">

                <h2 className="font-semibold">
                  Awaiting Manual Review
                </h2>

                <p className="text-sm leading-relaxed text-gray-300">

                  Your order request has been recorded.
                  Product availability, delivery and
                  applicable charges remain subject
                  to confirmation.

                </p>

                <p className="text-sm font-medium text-amber-200">
                  No payment is required at this time.
                </p>

              </div>

            </div>

          </section>

        ) : recipientEmail !== null &&
            order.total_cents !== null ? (

          <ZellePaymentPanel
            key={order.order_reference}
            orderReference={order.order_reference}
            totalCents={order.total_cents}
            recipientEmail={recipientEmail}
          />

        ) : awaitingPayment ? (

          <section className={sectionClass}>

            <div className="flex items-start gap-3">

              <AlertCircle
                size={22}
                className="shrink-0 text-amber-300"
                aria-hidden="true"
              />

              <div className="space-y-2">

                <h2 className="font-semibold">
                  Payment Currently Unavailable
                </h2>

                <p className="text-sm leading-relaxed text-gray-400">

                  Payment instructions are not currently
                  available. Please do not send payment.

                </p>

              </div>

            </div>

          </section>

        ) : null}

        {/* ORDER STATUS */}

        <section className={sectionClass}>

          <h2 className="text-xl font-bold">
            Order Status
          </h2>

          <div className="grid gap-3 sm:grid-cols-3">

            {[
              {
                label: "Order",
                value: order.order_status,
              },
              {
                label: "Payment",
                value: order.payment_status,
              },
              {
                label: "Fulfillment",
                value: order.fulfillment_status,
              },
            ].map((status) => (

              <div
                key={status.label}
                className="min-w-0 rounded-xl border border-[#493064] bg-[#100c17] p-3"
              >

                <p className="text-xs text-gray-400">
                  {status.label}
                </p>

                <p className="mt-1 break-words text-sm font-semibold text-purple-200">
                  {formatStatus(status.value)}
                </p>

              </div>

            ))}

          </div>

        </section>

        {/* ORDER ITEMS AND TOTALS */}

        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">

          <section className={sectionClass}>

            <div className="flex flex-wrap items-center justify-between gap-2">

              <h2 className="text-xl font-bold">
                Order Items
              </h2>

              <p className="text-xs text-gray-400">
                {itemCount}{" "}
                {itemCount === 1 ? "item" : "items"}
              </p>

            </div>

            {order.items.map((item) => (

              <article
                key={item.sku}
                className="flex min-w-0 items-start gap-3 border-b border-[#493064] pb-3 last:border-b-0"
              >

                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#21172f]">

                  <ShoppingBag
                    size={23}
                    className="text-purple-400"
                    aria-hidden="true"
                  />

                </div>

                <div className="min-w-0 flex-1">

                  <p className="break-words text-sm font-semibold">
                    {item.name}
                  </p>

                  <p className="mt-1 break-all text-xs text-gray-400">
                    {item.sku}
                  </p>

                  <p className="mt-1 text-xs text-gray-400">
                    {item.quantity} ×{" "}
                    {money(item.unit_price_cents)}
                  </p>

                </div>

                <p className="shrink-0 text-sm font-semibold tabular-nums">
                  {money(item.line_total_cents)}
                </p>

              </article>

            ))}

            {/* DELIVERY METHOD */}

            <div className="flex items-center gap-3 border-t border-[#493064] pt-4">

              {order.fulfillment === "shipping" ? (

                <Truck
                  size={22}
                  className="shrink-0 text-purple-400"
                  aria-hidden="true"
                />

              ) : (

                <MapPin
                  size={22}
                  className="shrink-0 text-purple-400"
                  aria-hidden="true"
                />

              )}

              <div className="min-w-0">

                <p className="text-sm font-semibold">
                  {order.fulfillment === "shipping"
                    ? "Shipping"
                    : "Local Pickup"}
                </p>

                <p className="text-xs text-gray-400">

                  {order.fulfillment === "pickup" &&
                  awaitingReview

                    ? "Broward County, Florida. Pickup details subject to confirmation."

                    : formatStatus(
                        order.fulfillment_status
                      )}

                </p>

              </div>

            </div>

          </section>

          {/* ORDER SUMMARY */}

          <aside className="min-w-0 space-y-5">

            <section className={sectionClass}>

              <h2 className="text-xl font-bold">
                Order Summary
              </h2>

              <TotalRow
                label="Subtotal"
                cents={order.subtotal_cents}
              />

              <TotalRow
                label="Shipping"
                cents={order.shipping_cents}
              />

              {order.discount_cents > 0 && (

                <TotalRow
                  label="Discounts"
                  cents={-order.discount_cents}
                />

              )}

              <TotalRow
                label="Sales Tax Accounting"
                cents={order.tax_cents}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#493064] pt-4">

                <p className="font-bold">
                  {totalLabel}
                </p>

                <p className="text-2xl font-bold tabular-nums text-purple-300">
                  {money(displayedTotal)}
                </p>

              </div>

              {unfinalized && (

                <p className="text-xs leading-relaxed text-gray-400">

                  The estimated total reflects the
                  recorded product prices and delivery
                  charges. No additional sales tax has
                  been added to this request. Final
                  charges and applicable tax accounting
                  are subject to review.

                </p>

              )}

            </section>

            {/* CUSTOMER RECORD REMINDER */}

            <div className="rounded-xl border border-[#493064] bg-[#171021] p-4 text-center">

              <p className="text-sm font-semibold text-purple-200">
                Save Your Order Details
              </p>

              <p className="mt-2 text-xs leading-relaxed text-gray-400">

                Take a screenshot of your order
                information and reference number
                for your records.

              </p>

            </div>

            <Link
              href="/products"
              className={buttonClass}
            >
              Continue Shopping
            </Link>

            <div className="flex items-center justify-center gap-2 text-xs text-gray-400">

              <ShieldCheck
                size={15}
                aria-hidden="true"
              />

              Private order confirmation

            </div>

          </aside>

        </div>

      </div>

    </main>
  );
}
