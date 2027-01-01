
"use client";

import { useActionState, useState } from "react";

import {
  ShieldCheck,
  CreditCard,
  XCircle,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Package,
  RefreshCw,
} from "lucide-react";

import {
  verifyOrderPayment,
  cancelOrder,
  type OrderActionState,
} from "@/app/admin/orders/actions";


// =================================================
// PHARMATIDE LABS
// C006C - ORDER PROCESSING CONTROLS
// =================================================


// =================================================
// TYPES
// =================================================

interface OrderProcessingControlsProps {
  orderId: string;
  totalCents: number;
  orderStatus: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  orderedUnits: number;
  activeReservedUnits: number;
  reservationIsOverdue: boolean;
}

type ActionMode = "payment" | "cancel";


// =================================================
// CONFIGURATION
// =================================================

const initialState: OrderActionState = {
  status: "idle",
  message: "",
};

const cancellationReasons = [
  "Payment not received",
  "Customer requested cancellation",
  "Duplicate order",
  "Order information could not be verified",
  "Unable to fulfill order",
  "Other",
];

const inputClass =
  "min-h-12 w-full rounded-lg " +
  "border border-[#35303f] " +
  "bg-[#25212e] px-3 py-3 " +
  "text-base text-gray-100 " +
  "placeholder:text-gray-500 " +
  "focus:border-purple-400 " +
  "focus:outline-none " +
  "focus:ring-1 focus:ring-purple-400 " +
  "disabled:cursor-not-allowed " +
  "disabled:opacity-50";

const labelClass =
  "block text-sm font-medium " +
  "text-gray-200";

const tabClass =
  "flex min-h-12 min-w-0 flex-1 " +
  "items-center justify-center gap-2 " +
  "rounded-lg border px-3 py-3 " +
  "text-sm font-medium transition-colors " +
  "focus-visible:outline-none " +
  "focus-visible:ring-2 " +
  "focus-visible:ring-purple-400 " +
  "disabled:cursor-not-allowed " +
  "disabled:opacity-50";


// =================================================
// FORMATTING HELPERS
// =================================================

function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}


// =================================================
// ACTION RESULT MESSAGE
// =================================================

function ActionFeedback({
  state,
}: {
  state: OrderActionState;
}) {
  if (state.status === "idle") {
    return null;
  }

  const success = state.status === "success";

  return (
    <div
      role={success ? "status" : "alert"}
      aria-live={success ? "polite" : "assertive"}
      className={
        "flex items-start gap-3 rounded-lg border p-4 " +
        (
          success
            ? "border-[#24573d] bg-[#123024] text-green-200"
            : "border-[#71303f] bg-[#371c23] text-red-200"
        )
      }
    >
      {success ? (
        <CheckCircle2
          size={20}
          className="shrink-0"
          aria-hidden="true"
        />
      ) : (
        <AlertCircle
          size={20}
          className="shrink-0"
          aria-hidden="true"
        />
      )}

      <p className="min-w-0 break-words text-sm leading-relaxed">
        {state.message}
      </p>
    </div>
  );
}


// =================================================
// MAIN ORDER PROCESSING COMPONENT
// =================================================

export default function OrderProcessingControls({
  orderId,
  totalCents,
  orderStatus,
  paymentStatus,
  fulfillmentStatus,
  orderedUnits,
  activeReservedUnits,
  reservationIsOverdue,
}: OrderProcessingControlsProps) {


  // ===============================================
  // 1. SERVER ACTION STATE
  // ===============================================

  const [
    paymentState,
    paymentAction,
    paymentPending,
  ] = useActionState(
    verifyOrderPayment,
    initialState
  );

  const [
    cancellationState,
    cancellationAction,
    cancellationPending,
  ] = useActionState(
    cancelOrder,
    initialState
  );


  // ===============================================
  // 2. LOCAL FORM STATE
  // ===============================================

  const [mode, setMode] =
    useState<ActionMode>(
      paymentStatus === "failed"
        ? "cancel"
        : "payment"
    );

  const [receivedAmount, setReceivedAmount] =
    useState("");

  const [paymentReference, setPaymentReference] =
    useState("");

  const [paymentConfirmed, setPaymentConfirmed] =
    useState(false);

  const [cancellationReason, setCancellationReason] =
    useState("");

  const [cancellationNotes, setCancellationNotes] =
    useState("");

  const [cancellationConfirmed, setCancellationConfirmed] =
    useState(false);


  // ===============================================
  // 3. DETERMINE ORDER ELIGIBILITY
  // ===============================================

  const pending =
    paymentPending || cancellationPending;

  const operationCompleted =
    paymentState.status === "success" ||
    cancellationState.status === "success";

  const pendingOrder =
    orderStatus === "pending_payment" &&
    fulfillmentStatus === "unfulfilled";

  const validInventory =
    Number.isSafeInteger(orderedUnits) &&
    Number.isSafeInteger(activeReservedUnits) &&
    orderedUnits > 0 &&
    activeReservedUnits === orderedUnits;

  const validOrderTotal =
    Number.isSafeInteger(totalCents) &&
    totalCents > 0;

  const canVerifyPayment =
    pendingOrder &&
    paymentStatus === "unpaid" &&
    validInventory &&
    validOrderTotal;

  const canCancelOrder =
    pendingOrder &&
    (
      paymentStatus === "unpaid" ||
      paymentStatus === "failed"
    ) &&
    validInventory;


  // ===============================================
  // 4. PREPARE PAYMENT VALIDATION
  // ===============================================

  const validAmountFormat =
    /^\d{1,14}(?:\.\d{1,2})?$/.test(
      receivedAmount.trim()
    );

  const paymentAmountCents = (() => {
    if (!validAmountFormat) {
      return null;
    }

    const [
      dollars,
      fraction = "",
    ] = receivedAmount.trim().split(".");

    const cents = Number(
      dollars + fraction.padEnd(2, "0")
    );

    return Number.isSafeInteger(cents)
      ? cents
      : null;
  })();

  const amountMatches =
    paymentAmountCents !== null &&
    paymentAmountCents === totalCents;

  const validPaymentReference =
    paymentReference.trim().length >= 1 &&
    paymentReference.trim().length <= 250 &&
    !/[\u0000-\u001F\u007F-\u009F]/.test(
      paymentReference
    );

  const canSubmitPayment =
    canVerifyPayment &&
    amountMatches &&
    validPaymentReference &&
    paymentConfirmed &&
    !pending &&
    !operationCompleted;


  // ===============================================
  // 5. PREPARE CANCELLATION REASON
  // ===============================================

  const combinedCancellationReason =
    cancellationReason === "Other"
      ? cancellationNotes.trim()
      : [
          cancellationReason,
          cancellationNotes.trim(),
        ]
          .filter(Boolean)
          .join(": ");

  const validCancellationReason =
    cancellationReasons.includes(
      cancellationReason
    ) &&
    combinedCancellationReason.length >= 1 &&
    combinedCancellationReason.length <= 1000 &&
    (
      cancellationReason !== "Other" ||
      cancellationNotes.trim().length > 0
    );

  const canSubmitCancellation =
    canCancelOrder &&
    validCancellationReason &&
    cancellationConfirmed &&
    !pending &&
    !operationCompleted;


  // ===============================================
  // 6. SUCCESSFUL TRANSACTION STATE
  // ===============================================

  if (operationCompleted) {
    const completedState =
      paymentState.status === "success"
        ? paymentState
        : cancellationState;

    return (
      <section className="min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923]">
        <div className="flex items-center gap-2 border-b border-[#35303f] px-4 py-4 sm:px-5">
          <ShieldCheck
            size={19}
            className="text-green-300"
            aria-hidden="true"
          />

          <h2 className="font-semibold text-gray-100">
            Order Actions
          </h2>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <ActionFeedback state={completedState} />

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-[#493064] bg-[#302044] px-4 py-3 text-sm font-medium text-purple-200 hover:bg-[#402958]"
          >
            <RefreshCw
              size={17}
              aria-hidden="true"
            />

            Refresh Order
          </button>
        </div>
      </section>
    );
  }


  // ===============================================
  // 7. DO NOT SHOW PROCESSING FOR CLOSED ORDERS
  // ===============================================

  if (!pendingOrder) {
    return null;
  }


  // ===============================================
  // 8. INVENTORY CONSISTENCY WARNING
  // ===============================================

  if (!validInventory) {
    return (
      <section
        role="alert"
        className="flex items-start gap-3 rounded-xl border border-[#685025] bg-[#352a16] p-4"
      >
        <AlertTriangle
          size={22}
          className="shrink-0 text-amber-300"
          aria-hidden="true"
        />

        <div className="min-w-0 space-y-2">
          <h2 className="font-semibold text-amber-200">
            Inventory Review Required
          </h2>

          <p className="text-sm leading-relaxed text-amber-100">
            The active inventory reservations do
            not match the quantities ordered.
            Payment approval and cancellation
            are unavailable until the inventory
            records have been reviewed.
          </p>

          <p className="text-xs text-amber-200">
            Ordered units: {orderedUnits}
            {" · "}
            Reserved units: {activeReservedUnits}
          </p>
        </div>
      </section>
    );
  }

  if (!canVerifyPayment && !canCancelOrder) {
    return null;
  }


  // ===============================================
  // 9. RENDER AVAILABLE ORDER ACTIONS
  // ===============================================

  const activeMode: ActionMode =
    mode === "payment" && !canVerifyPayment
      ? "cancel"
      : mode;

  return (
    <section className="min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923] text-gray-100">


      {/* =========================================
          COMPONENT HEADER
      ========================================== */}

      <div className="flex items-center gap-2 border-b border-[#35303f] px-4 py-4 sm:px-5">
        <ShieldCheck
          size={19}
          className="text-purple-300"
          aria-hidden="true"
        />

        <h2 className="font-semibold">
          Order Actions
        </h2>
      </div>


      <div className="space-y-5 p-4 sm:p-5">


        {/* =======================================
            ORDER SUMMARY
        ======================================== */}

        <div className="rounded-lg border border-[#35303f] bg-[#141218] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-gray-400">
                Order Total
              </p>

              <p className="mt-1 text-2xl font-bold tabular-nums text-purple-200">
                {formatMoney(totalCents)}
              </p>
            </div>

            <div className="text-right">
              <p className="text-xs text-gray-400">
                Payment Status
              </p>

              <p className="mt-1 text-sm font-medium text-amber-300">
                {paymentStatus === "failed"
                  ? "Failed"
                  : "Unpaid"}
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 border-t border-[#35303f] pt-3 text-xs text-gray-300">
            <Package
              size={16}
              className="shrink-0 text-purple-300"
              aria-hidden="true"
            />

            {activeReservedUnits} inventory units reserved
          </div>
        </div>


        {/* =======================================
            OVERDUE RESERVATION WARNING
        ======================================== */}

        {reservationIsOverdue && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-lg border border-[#685025] bg-[#352a16] p-3"
          >
            <AlertTriangle
              size={19}
              className="shrink-0 text-amber-300"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="text-sm font-medium text-amber-200">
                Overdue Inventory Reservation
              </p>

              <p className="text-xs leading-relaxed text-amber-100">
                Review the actual payment status.
                Inventory remains reserved until
                the order is processed or cancelled.
              </p>
            </div>
          </div>
        )}


        {/* =======================================
            ACTION SELECTOR
        ======================================== */}

        <div
          role="group"
          aria-label="Select order action"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {canVerifyPayment && (
            <button
              type="button"
              disabled={pending}
              aria-pressed={activeMode === "payment"}
              onClick={() => setMode("payment")}
              className={
                tabClass + " " +
                (
                  activeMode === "payment"
                    ? "border-[#7544ce] bg-[#302044] text-purple-100"
                    : "border-[#35303f] bg-[#25212e] text-gray-300 hover:bg-[#302044]"
                )
              }
            >
              <CreditCard
                size={17}
                className="shrink-0"
                aria-hidden="true"
              />

              Verify Payment
            </button>
          )}

          {canCancelOrder && (
            <button
              type="button"
              disabled={pending}
              aria-pressed={activeMode === "cancel"}
              onClick={() => setMode("cancel")}
              className={
                tabClass + " " +
                (
                  activeMode === "cancel"
                    ? "border-[#a13c50] bg-[#371c23] text-red-200"
                    : "border-[#35303f] bg-[#25212e] text-gray-300 hover:bg-[#371c23]"
                )
              }
            >
              <XCircle
                size={17}
                className="shrink-0"
                aria-hidden="true"
              />

              Cancel Order
            </button>
          )}
        </div>


        {/* =======================================
            PAYMENT VERIFICATION FORM
        ======================================== */}

        {activeMode === "payment" &&
          canVerifyPayment && (

          <form
            action={paymentAction}
            className="space-y-5"
          >
            <input
              type="hidden"
              name="order_id"
              value={orderId}
            />

            <fieldset
              disabled={pending}
              className="min-w-0 space-y-4"
            >
              <legend className="sr-only">
                Verify customer payment
              </legend>


              {/* RECEIVED PAYMENT AMOUNT */}

              <div className="space-y-2">
                <label
                  htmlFor="order-received-amount"
                  className={labelClass}
                >
                  Actual Amount Received ($)
                </label>

                <input
                  id="order-received-amount"
                  name="received_amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={17}
                  required
                  placeholder="0.00"
                  value={receivedAmount}
                  onChange={(event) => {
                    setReceivedAmount(
                      event.target.value
                    );

                    setPaymentConfirmed(false);
                  }}
                  className={inputClass}
                />

                <p className="text-xs leading-relaxed text-gray-400">
                  Enter the actual amount received
                  in the business payment account.
                </p>

                {receivedAmount.trim() !== "" && (
                  <p
                    role="status"
                    className={
                      "text-xs font-medium " +
                      (
                        amountMatches
                          ? "text-green-300"
                          : "text-amber-300"
                      )
                    }
                  >
                    {amountMatches
                      ? "Received amount matches order total."
                      : `Required amount: ${formatMoney(totalCents)}.`}
                  </p>
                )}
              </div>


              {/* PAYMENT TRANSACTION REFERENCE */}

              <div className="space-y-2">
                <label
                  htmlFor="order-payment-reference"
                  className={labelClass}
                >
                  Payment Transaction Reference
                </label>

                <input
                  id="order-payment-reference"
                  name="payment_reference"
                  type="text"
                  autoComplete="off"
                  maxLength={250}
                  required
                  placeholder="Enter transaction reference"
                  value={paymentReference}
                  onChange={(event) => {
                    setPaymentReference(
                      event.target.value
                    );

                    setPaymentConfirmed(false);
                  }}
                  className={inputClass}
                />

                <p className="text-xs leading-relaxed text-gray-400">
                  Use the actual reference from the
                  received payment. Do not enter bank
                  account numbers or login credentials.
                </p>
              </div>


              {/* OWNER PAYMENT CONFIRMATION */}

              <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-[#493064] bg-[#211331] p-3">
                <input
                  type="checkbox"
                  name="confirm_payment_received"
                  value="yes"
                  required
                  checked={paymentConfirmed}
                  onChange={(event) =>
                    setPaymentConfirmed(
                      event.target.checked
                    )
                  }
                  className="mt-0.5 h-5 w-5 shrink-0 accent-purple-600"
                />

                <span className="text-sm leading-relaxed text-purple-100">
                  I have independently verified
                  receipt of the complete customer
                  payment.
                </span>
              </label>


              {/* INVENTORY CONSEQUENCE */}

              <div className="rounded-lg border border-[#35303f] bg-[#141218] p-3">
                <p className="text-xs leading-relaxed text-gray-300">
                  Approving this order will mark it
                  paid and processing, deduct
                  {" "}
                  <strong className="text-purple-200">
                    {activeReservedUnits} inventory units
                  </strong>
                  {" "}
                  and consume its active inventory
                  reservations.
                </p>
              </div>

            </fieldset>


            <ActionFeedback state={paymentState} />


            {/* PROCESS PAYMENT BUTTON */}

            <button
              type="submit"
              disabled={!canSubmitPayment}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#7544ce] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#8955df] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {paymentPending ? (
                <Loader2
                  size={19}
                  className="shrink-0 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <ShieldCheck
                  size={19}
                  className="shrink-0"
                  aria-hidden="true"
                />
              )}

              {paymentPending
                ? "Processing Order..."
                : "Verify Payment & Process Order"}
            </button>

          </form>
        )}


        {/* =======================================
            ORDER CANCELLATION FORM
        ======================================== */}

        {activeMode === "cancel" &&
          canCancelOrder && (

          <form
            action={cancellationAction}
            className="space-y-5"
          >
            <input
              type="hidden"
              name="order_id"
              value={orderId}
            />

            <input
              type="hidden"
              name="cancellation_reason"
              value={combinedCancellationReason}
            />

            <fieldset
              disabled={pending}
              className="min-w-0 space-y-4"
            >
              <legend className="sr-only">
                Cancel unpaid customer order
              </legend>


              {/* CANCELLATION REASON */}

              <div className="space-y-2">
                <label
                  htmlFor="order-cancellation-reason"
                  className={labelClass}
                >
                  Cancellation Reason
                </label>

                <select
                  id="order-cancellation-reason"
                  required
                  value={cancellationReason}
                  onChange={(event) => {
                    setCancellationReason(
                      event.target.value
                    );

                    setCancellationConfirmed(false);
                  }}
                  className={inputClass}
                >
                  <option value="">
                    Select a reason
                  </option>

                  {cancellationReasons.map(
                    (reason) => (
                      <option
                        key={reason}
                        value={reason}
                      >
                        {reason}
                      </option>
                    )
                  )}
                </select>
              </div>


              {/* ADDITIONAL CANCELLATION DETAILS */}

              <div className="space-y-2">
                <label
                  htmlFor="order-cancellation-notes"
                  className={labelClass}
                >
                  {cancellationReason === "Other"
                    ? "Cancellation Details (Required)"
                    : "Additional Details (Optional)"}
                </label>

                <textarea
                  id="order-cancellation-notes"
                  rows={4}
                  maxLength={900}
                  required={
                    cancellationReason === "Other"
                  }
                  value={cancellationNotes}
                  onChange={(event) => {
                    setCancellationNotes(
                      event.target.value
                    );

                    setCancellationConfirmed(false);
                  }}
                  placeholder="Enter additional cancellation information..."
                  className={
                    inputClass +
                    " min-h-[110px] resize-y"
                  }
                />

                <p className="text-right text-xs tabular-nums text-gray-400">
                  {cancellationNotes.length}/900
                </p>
              </div>


              {/* OWNER CANCELLATION CONFIRMATION */}

              <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-[#71303f] bg-[#371c23] p-3">
                <input
                  type="checkbox"
                  name="confirm_no_payment"
                  value="yes"
                  required
                  checked={cancellationConfirmed}
                  onChange={(event) =>
                    setCancellationConfirmed(
                      event.target.checked
                    )
                  }
                  className="mt-0.5 h-5 w-5 shrink-0 accent-red-600"
                />

                <span className="text-sm leading-relaxed text-red-100">
                  I have checked the payment account
                  and confirmed that no received
                  customer payment requires
                  reconciliation.
                </span>
              </label>


              {/* CANCELLATION CONSEQUENCE */}

              <div className="flex items-start gap-3 rounded-lg border border-[#71303f] bg-[#371c23] p-3">
                <AlertTriangle
                  size={19}
                  className="shrink-0 text-red-300"
                  aria-hidden="true"
                />

                <div className="space-y-2">
                  <p className="text-sm font-medium text-red-200">
                    This cancellation is permanent
                    through the current order workflow.
                  </p>

                  <p className="text-xs leading-relaxed text-red-100">
                    {activeReservedUnits} reserved units
                    will be returned to availability.
                    Physical inventory will remain
                    unchanged. The order record and
                    its history will be retained.
                  </p>
                </div>
              </div>

            </fieldset>


            <ActionFeedback
              state={cancellationState}
            />


            {/* CONFIRM CANCELLATION BUTTON */}

            <button
              type="submit"
              disabled={!canSubmitCancellation}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#9b293e] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#b2374f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {cancellationPending ? (
                <Loader2
                  size={19}
                  className="shrink-0 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  size={19}
                  className="shrink-0"
                  aria-hidden="true"
                />
              )}

              {cancellationPending
                ? "Cancelling Order..."
                : "Confirm Cancellation"}
            </button>

          </form>
        )}


        {/* =======================================
            SECURITY NOTICE
        ======================================== */}

        <div className="flex items-start gap-2 border-t border-[#35303f] pt-4">
          <ShieldCheck
            size={16}
            className="shrink-0 text-green-300"
            aria-hidden="true"
          />

          <p className="text-xs leading-relaxed text-gray-400">
            Order actions require an authorized
            owner session with MFA verification.
            Transactions are validated and recorded
            securely on the server.
          </p>
        </div>

      </div>

    </section>
  );
}
