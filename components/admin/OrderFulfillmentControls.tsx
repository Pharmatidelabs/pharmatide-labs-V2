
"use client";

import { useActionState, useState } from "react";
import {
  Truck,
  MapPin,
  PackageCheck,
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from "lucide-react";

import {
  markOrderShipped,
  markOrderPickupReady,
  completeOrder,
} from "@/app/admin/orders/fulfillment-actions";

import type {
  OrderActionState,
} from "@/app/admin/orders/actions";

// =================================================
// PHARMATIDE LABS
// C007E - ORDER FULFILLMENT CONTROLS
// =================================================

interface OrderFulfillmentControlsProps {
  orderId: string;
  orderStatus: string;
  paymentStatus: string;
  fulfillment: "shipping" | "pickup";
  fulfillmentStatus: string;
  reviewRequired: boolean;

  shippingCarrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  shippedBy: string | null;

  pickupReadyAt: string | null;
  pickupReadyBy: string | null;

  completedAt: string | null;
  completedBy: string | null;
}

type FulfillmentStage =
  | "shipping"
  | "pickup"
  | "complete";

const initialState: OrderActionState = {
  status: "idle",
  message: "",
};

const carriers = [
  "USPS",
  "UPS",
  "FedEx",
  "DHL",
  "Other",
];

const controlCharacterPattern =
  /[\u0000-\u001F\u007F-\u009F]/;

const inputClass =
  "min-h-12 w-full rounded-lg border " +
  "border-[#35303f] bg-[#25212e] px-3 py-3 " +
  "text-base text-gray-100 placeholder:text-gray-500 " +
  "focus:border-purple-400 focus:outline-none " +
  "focus:ring-1 focus:ring-purple-400 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const labelClass =
  "block text-sm font-medium text-gray-200";

const buttonClass =
  "flex min-h-12 w-full items-center justify-center " +
  "gap-2 rounded-lg bg-[#7544ce] px-4 py-3 " +
  "text-sm font-semibold text-white transition-colors " +
  "hover:bg-[#8955df] focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-purple-300 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

// =================================================
// FORMATTING AND VALIDATION
// =================================================

function formatDate(value: string | null) {
  if (!value) {
    return "Not recorded";
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatStatus(status: string) {
  const labels: Record<string, string> = {
    unfulfilled: "Unfulfilled",
    processing: "Processing",
    shipped: "Shipped",
    ready_for_pickup: "Ready for Pickup",
    completed: "Completed",
    cancelled: "Cancelled",
  };

  return labels[status] ?? "Unknown Status";
}

function validText(
  value: string | null,
  maxLength: number
): boolean {
  if (value === null) {
    return false;
  }

  const trimmed = value.trim();

  return (
    trimmed.length >= 1 &&
    trimmed.length <= maxLength &&
    !controlCharacterPattern.test(trimmed)
  );
}

function validDate(value: string | null): boolean {
  return (
    value !== null &&
    Number.isFinite(Date.parse(value))
  );
}

function validUuid(value: string | null): boolean {
  return (
    value !== null &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
  );
}

// =================================================
// REUSABLE DETAIL FIELD
// =================================================

function DetailField({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium text-gray-400">
        {label}
      </p>

      <p className="select-text break-all text-sm leading-relaxed text-gray-100">
        {value?.trim() || "Not recorded"}
      </p>
    </div>
  );
}

// =================================================
// ACTION FEEDBACK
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
// FULFILLMENT ACTION FORM
// =================================================

function FulfillmentActionForm({
  orderId,
  stage,
  fulfillment,
}: {
  orderId: string;
  stage: FulfillmentStage;
  fulfillment: "shipping" | "pickup";
}) {
  const selectedAction =
    stage === "shipping"
      ? markOrderShipped
      : stage === "pickup"
        ? markOrderPickupReady
        : completeOrder;

  const [state, formAction, pending] =
    useActionState(selectedAction, initialState);

  const [carrier, setCarrier] = useState("");
  const [customCarrier, setCustomCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const operationCompleted =
    state.status === "success";

  const validCarrier =
    carriers.includes(carrier) &&
    (
      carrier !== "Other" ||
      validText(customCarrier, 100)
    );

  const validTracking =
    validText(trackingNumber, 150);

  const canSubmit =
    confirmed &&
    !pending &&
    !operationCompleted &&
    (
      stage !== "shipping" ||
      (validCarrier && validTracking)
    );

  const confirmationName =
    stage === "shipping"
      ? "confirm_order_shipped"
      : stage === "pickup"
        ? "confirm_pickup_ready"
        : "confirm_fulfillment_completed";

  const confirmationText =
    stage === "shipping"
      ? "I confirm that the complete order has been shipped and the tracking information is correct."
      : stage === "pickup"
        ? "I confirm that the complete order is prepared and ready for customer collection."
        : fulfillment === "shipping"
          ? "I have confirmed that the customer received the complete order."
          : "I confirm that the customer collected the complete order.";

  const actionLabel =
    stage === "shipping"
      ? "Mark as Shipped"
      : stage === "pickup"
        ? "Mark Ready for Pickup"
        : "Mark Order Completed";

  const ActionIcon =
    stage === "shipping"
      ? Truck
      : stage === "pickup"
        ? MapPin
        : PackageCheck;

  if (operationCompleted) {
    return (
      <div className="space-y-4">
        <ActionFeedback state={state} />

        <button
          type="button"
          onClick={() => window.location.reload()}
          className={buttonClass}
        >
          <RefreshCw size={17} aria-hidden="true" />
          Refresh Order
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input
        type="hidden"
        name="order_id"
        value={orderId}
      />

      <fieldset
        disabled={pending || operationCompleted}
        className="min-w-0 space-y-4"
      >
        <legend className="sr-only">
          {actionLabel}
        </legend>

        {/* SHIPPING INFORMATION */}

        {stage === "shipping" && (
          <>
            <div className="space-y-2">
              <label
                htmlFor="fulfillment-carrier"
                className={labelClass}
              >
                Shipping Carrier
              </label>

              <select
                id="fulfillment-carrier"
                name="shipping_carrier"
                required
                value={carrier}
                onChange={(event) => {
                  setCarrier(event.target.value);
                  setCustomCarrier("");
                  setConfirmed(false);
                }}
                className={inputClass}
              >
                <option value="">
                  Select shipping carrier
                </option>

                {carriers.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            {carrier === "Other" && (
              <div className="space-y-2">
                <label
                  htmlFor="custom-shipping-carrier"
                  className={labelClass}
                >
                  Carrier Name
                </label>

                <input
                  id="custom-shipping-carrier"
                  name="custom_shipping_carrier"
                  type="text"
                  maxLength={100}
                  autoComplete="off"
                  required
                  value={customCarrier}
                  onChange={(event) => {
                    setCustomCarrier(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="Enter shipping provider"
                  className={inputClass}
                />
              </div>
            )}

            <div className="space-y-2">
              <label
                htmlFor="fulfillment-tracking"
                className={labelClass}
              >
                Tracking Number
              </label>

              <input
                id="fulfillment-tracking"
                name="tracking_number"
                type="text"
                maxLength={150}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={trackingNumber}
                onChange={(event) => {
                  setTrackingNumber(event.target.value);
                  setConfirmed(false);
                }}
                placeholder="Enter package tracking number"
                className={inputClass}
              />

              <p className="text-xs leading-relaxed text-gray-400">
                Enter the actual tracking number provided
                by the shipping carrier.
              </p>
            </div>
          </>
        )}

        {/* PICKUP PREPARATION */}

        {stage === "pickup" && (
          <div className="flex items-start gap-3 rounded-lg border border-[#493064] bg-[#302044] p-3">
            <MapPin
              size={20}
              className="shrink-0 text-purple-300"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="text-sm font-semibold text-purple-100">
                Prepare Local Pickup
              </p>

              <p className="text-xs leading-relaxed text-gray-300">
                Confirm the order is prepared before
                marking it ready for collection.
                Pickup instructions must be arranged
                separately until configured.
              </p>
            </div>
          </div>
        )}

        {/* COMPLETION NOTICE */}

        {stage === "complete" && (
          <div className="flex items-start gap-3 rounded-lg border border-[#493064] bg-[#302044] p-3">
            <PackageCheck
              size={20}
              className="shrink-0 text-purple-300"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="text-sm font-semibold text-purple-100">
                Confirm Fulfillment Completion
              </p>

              <p className="text-xs leading-relaxed text-gray-300">
                {fulfillment === "shipping"
                  ? "Confirm delivery before completing this order."
                  : "Confirm customer collection before completing this order."}
              </p>
            </div>
          </div>
        )}

        {/* EXPLICIT OWNER CONFIRMATION */}

        <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-[#493064] bg-[#211331] p-3">
          <input
            type="checkbox"
            name={confirmationName}
            value="yes"
            required
            checked={confirmed}
            onChange={(event) =>
              setConfirmed(event.target.checked)
            }
            className="mt-0.5 h-5 w-5 shrink-0 accent-purple-600"
          />

          <span className="text-sm leading-relaxed text-purple-100">
            {confirmationText}
          </span>
        </label>

        {/* INVENTORY PROTECTION NOTICE */}

        <p className="rounded-lg border border-[#35303f] bg-[#141218] p-3 text-xs leading-relaxed text-gray-400">
          This action updates fulfillment records only.
          No additional physical inventory will be deducted.
        </p>
      </fieldset>

      <ActionFeedback state={state} />

      <button
        type="submit"
        disabled={!canSubmit}
        aria-busy={pending}
        className={buttonClass}
      >
        {pending ? (
          <Loader2
            size={19}
            className="shrink-0 animate-spin"
            aria-hidden="true"
          />
        ) : (
          <ActionIcon
            size={19}
            className="shrink-0"
            aria-hidden="true"
          />
        )}

        {pending ? "Saving Fulfillment..." : actionLabel}
      </button>
    </form>
  );
}

// =================================================
// MAIN FULFILLMENT COMPONENT
// =================================================

export default function OrderFulfillmentControls({
  orderId,
  orderStatus,
  paymentStatus,
  fulfillment,
  fulfillmentStatus,
  reviewRequired,
  shippingCarrier,
  trackingNumber,
  shippedAt,
  shippedBy,
  pickupReadyAt,
  pickupReadyBy,
  completedAt,
  completedBy,
}: OrderFulfillmentControlsProps) {
  const paidOrder =
    orderStatus === "confirmed" &&
    paymentStatus === "paid";

  const shippingFields = [
    shippingCarrier,
    trackingNumber,
    shippedAt,
    shippedBy,
  ];

  const pickupFields = [
    pickupReadyAt,
    pickupReadyBy,
  ];

  const completionFields = [
    completedAt,
    completedBy,
  ];

  const shippingAbsent =
    shippingFields.every((field) => field === null);

  const pickupAbsent =
    pickupFields.every((field) => field === null);

  const completionAbsent =
    completionFields.every((field) => field === null);

  const hasHistory =
    !shippingAbsent ||
    !pickupAbsent ||
    !completionAbsent;

  const shippingRecorded =
    fulfillment === "shipping" &&
    validText(shippingCarrier, 100) &&
    validText(trackingNumber, 150) &&
    validDate(shippedAt) &&
    validUuid(shippedBy) &&
    pickupAbsent;

  const pickupRecorded =
    fulfillment === "pickup" &&
    validDate(pickupReadyAt) &&
    validUuid(pickupReadyBy) &&
    shippingAbsent;

  const completionRecorded =
    validDate(completedAt) &&
    validUuid(completedBy);

  const fulfillmentDate =
    fulfillment === "shipping"
      ? shippedAt
      : pickupReadyAt;

  const completionChronologyValid =
    completionRecorded &&
    completedAt !== null &&
    fulfillmentDate !== null &&
    Date.parse(completedAt) >= Date.parse(fulfillmentDate);

  // Determine whether the current fulfillment
  // state matches the recorded metadata.

  let metadataValid = false;

  switch (fulfillmentStatus) {
    case "processing":
      metadataValid =
        shippingAbsent &&
        pickupAbsent &&
        completionAbsent;
      break;

    case "shipped":
      metadataValid =
        shippingRecorded &&
        completionAbsent;
      break;

    case "ready_for_pickup":
      metadataValid =
        pickupRecorded &&
        completionAbsent;
      break;

    case "completed":
      metadataValid =
        (shippingRecorded || pickupRecorded) &&
        completionChronologyValid;
      break;

    case "unfulfilled":
    case "cancelled":
      metadataValid = !hasHistory;
      break;
  }

  const requiresReview =
    reviewRequired ||
    !metadataValid ||
    (
      paidOrder &&
      (
        fulfillmentStatus === "unfulfilled" ||
        fulfillmentStatus === "cancelled"
      )
    );

  let stage: FulfillmentStage | null = null;

  if (paidOrder && !requiresReview) {
    if (fulfillmentStatus === "processing") {
      stage =
        fulfillment === "shipping"
          ? "shipping"
          : "pickup";
    } else if (
      fulfillmentStatus === "shipped" &&
      shippingRecorded
    ) {
      stage = "complete";
    } else if (
      fulfillmentStatus === "ready_for_pickup" &&
      pickupRecorded
    ) {
      stage = "complete";
    }
  }

  // Hide this panel for ordinary unpaid orders
  // that have no fulfillment activity.

  if (
    !paidOrder &&
    !hasHistory &&
    !requiresReview
  ) {
    return null;
  }

  const completed =
    fulfillmentStatus === "completed" &&
    completionRecorded &&
    metadataValid;

  const HeaderIcon =
    fulfillment === "shipping"
      ? Truck
      : MapPin;

  return (
    <section className="min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923] text-gray-100">
      <div className="flex items-center gap-2 border-b border-[#35303f] px-4 py-4 sm:px-5">
        <HeaderIcon
          size={20}
          className="shrink-0 text-purple-300"
          aria-hidden="true"
        />

        <h2 className="font-semibold">
          Manage Fulfillment
        </h2>
      </div>

      <div className="space-y-5 p-4 sm:p-5">

        {/* CURRENT FULFILLMENT STATUS */}

        <div className="space-y-3 rounded-lg border border-[#35303f] bg-[#141218] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-400">
              Delivery Method
            </span>

            <span className="text-sm font-medium">
              {fulfillment === "shipping"
                ? "Shipping"
                : "Local Pickup"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-400">
              Fulfillment Status
            </span>

            <span className={
              "rounded-md border px-2.5 py-1 text-xs font-medium " +
              (
                completed
                  ? "border-[#24573d] bg-[#123024] text-green-300"
                  : "border-[#493064] bg-[#302044] text-purple-200"
              )
            }>
              {formatStatus(fulfillmentStatus)}
            </span>
          </div>
        </div>

        {/* FULFILLMENT CONSISTENCY WARNING */}

        {requiresReview && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-[#685025] bg-[#352a16] p-4"
          >
            <AlertTriangle
              size={21}
              className="shrink-0 text-amber-300"
              aria-hidden="true"
            />

            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-200">
                Fulfillment Review Required
              </p>

              <p className="text-xs leading-relaxed text-amber-100">
                The recorded order, payment, inventory
                or fulfillment information requires
                review. Fulfillment actions are disabled.
              </p>
            </div>
          </div>
        )}

        {/* RECORDED SHIPPING INFORMATION */}

        {!shippingAbsent && (
          <div className="space-y-4 rounded-lg border border-[#35303f] bg-[#141218] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-purple-200">
              <Truck size={17} aria-hidden="true" />
              Shipment Information
            </div>

            <DetailField
              label="Shipping Carrier"
              value={shippingCarrier}
            />

            <DetailField
              label="Tracking Number"
              value={trackingNumber}
            />

            <DetailField
              label="Shipment Recorded At"
              value={formatDate(shippedAt)}
            />

            <DetailField
              label="Shipped By · Administrator ID"
              value={shippedBy}
            />
          </div>
        )}

        {/* RECORDED LOCAL PICKUP INFORMATION */}

        {!pickupAbsent && (
          <div className="space-y-4 rounded-lg border border-[#35303f] bg-[#141218] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-purple-200">
              <MapPin size={17} aria-hidden="true" />
              Local Pickup Information
            </div>

            <DetailField
              label="Ready for Pickup At"
              value={formatDate(pickupReadyAt)}
            />

            <DetailField
              label="Prepared By · Administrator ID"
              value={pickupReadyBy}
            />
          </div>
        )}

        {/* RECORDED COMPLETION INFORMATION */}

        {!completionAbsent && (
          <div className={
            "space-y-4 rounded-lg border p-4 " +
            (
              completed && !requiresReview
                ? "border-[#24573d] bg-[#123024]"
                : "border-[#35303f] bg-[#141218]"
            )
          }>
            <div className="flex items-center gap-2 text-sm font-semibold text-green-200">
              <CheckCircle2 size={18} aria-hidden="true" />

              {completed && !requiresReview
                ? "Fulfillment Complete"
                : "Recorded Completion Information"}
            </div>

            <DetailField
              label="Completed At"
              value={formatDate(completedAt)}
            />

            <DetailField
              label="Completed By · Administrator ID"
              value={completedBy}
            />

            <p className="text-xs leading-relaxed text-gray-300">
              Completion is recorded through the owner
              confirmation process. It is not an
              independent carrier delivery verification.
            </p>
          </div>
        )}

        {/* ACTIVE FULFILLMENT ACTION */}

        {stage !== null && (
          <FulfillmentActionForm
            key={`${orderId}:${stage}`}
            orderId={orderId}
            stage={stage}
            fulfillment={fulfillment}
          />
        )}

        {/* SECURITY NOTICE */}

        <div className="flex items-start gap-2 border-t border-[#35303f] pt-4">
          <ShieldCheck
            size={17}
            className="shrink-0 text-green-300"
            aria-hidden="true"
          />

          <p className="text-xs leading-relaxed text-gray-400">
            Fulfillment changes require authorized owner
            access and MFA verification. All changes
            are validated by the server and recorded
            in the order history.
          </p>
        </div>
      </div>
    </section>
  );
}
