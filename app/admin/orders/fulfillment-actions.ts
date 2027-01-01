
"use server";

import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/supabase/admin-server";
import type { OrderActionState } from "./actions";

// =================================================
// PHARMATIDE LABS
// C007D - SECURE FULFILLMENT SERVER ACTIONS
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const CONTROL_CHARACTER_PATTERN =
  /[\u0000-\u001F\u007F-\u009F]/;

const SHIPPING_CARRIERS = [
  "USPS",
  "UPS",
  "FedEx",
  "DHL",
  "Other",
] as const;

// =================================================
// RESPONSE HELPERS
// =================================================

function errorState(message: string): OrderActionState {
  return {
    status: "error",
    message,
  };
}

function successState(message: string): OrderActionState {
  return {
    status: "success",
    message,
  };
}

function uncertainState(): OrderActionState {
  return errorState(
    "The operation result could not be confirmed. " +
    "Refresh the order and review its fulfillment status " +
    "before trying again."
  );
}

// =================================================
// FORM DATA VALIDATION
// =================================================

function readText(
  formData: FormData,
  name: string
): string {
  const values = formData.getAll(name);

  if (
    values.length !== 1 ||
    typeof values[0] !== "string"
  ) {
    return "";
  }

  return values[0].trim();
}

function readOrderId(
  formData: FormData
): string | null {
  const orderId = readText(formData, "order_id");

  return UUID_PATTERN.test(orderId)
    ? orderId.toLowerCase()
    : null;
}

function readConfirmation(
  formData: FormData,
  name: string
): boolean {
  return readText(formData, name) === "yes";
}

function readCarrier(
  formData: FormData
): string | null {
  const selectedCarrier = readText(
    formData,
    "shipping_carrier"
  );

  const validSelection = SHIPPING_CARRIERS.some(
    (carrier) => carrier === selectedCarrier
  );

  if (!validSelection) {
    return null;
  }

  const carrier =
    selectedCarrier === "Other"
      ? readText(formData, "custom_shipping_carrier")
      : selectedCarrier;

  if (
    carrier.length < 1 ||
    carrier.length > 100 ||
    CONTROL_CHARACTER_PATTERN.test(carrier)
  ) {
    return null;
  }

  return carrier;
}

function readTrackingNumber(
  formData: FormData
): string | null {
  const trackingNumber = readText(
    formData,
    "tracking_number"
  );

  if (
    trackingNumber.length < 1 ||
    trackingNumber.length > 150 ||
    CONTROL_CHARACTER_PATTERN.test(trackingNumber)
  ) {
    return null;
  }

  return trackingNumber;
}

// =================================================
// RPC RESPONSE VALIDATION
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

function isDate(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value))
  );
}

function isSuccessfulOrderResponse(
  value: unknown,
  orderId: string
): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    value.success === true &&
    typeof value.order_id === "string" &&
    value.order_id.toLowerCase() === orderId &&
    typeof value.order_reference === "string" &&
    value.order_reference.trim().length > 0
  );
}

// =================================================
// SAFE DATABASE ERROR MESSAGES
// =================================================

function getSafeFulfillmentError(
  error: unknown
): string {
  if (!isRecord(error)) {
    return uncertainState().message;
  }

  const message =
    typeof error.message === "string"
      ? error.message
      : "";

  const code =
    typeof error.code === "string"
      ? error.code
      : "";

  if (code === "42501") {
    return (
      "An authorized owner session with " +
      "MFA verification is required."
    );
  }

  switch (message) {
    case "OWNER_AUTHORIZATION_REQUIRED":
      return (
        "An authorized owner session with " +
        "MFA verification is required."
      );

    case "INVALID_ORDER_ID":
      return "The order identifier is invalid.";

    case "ORDER_NOT_FOUND":
      return "The requested order could not be found.";

    case "ORDER_PAYMENT_NOT_VERIFIED":
      return (
        "This order does not have a valid verified " +
        "payment record and cannot be fulfilled."
      );

    case "INVALID_ORDER_ITEMS":
    case "INVENTORY_DEDUCTION_NOT_CONFIRMED":
    case "ORDER_RESERVATION_COUNT_MISMATCH":
    case "ORDER_RESERVATION_MISMATCH":
      return (
        "An inventory consistency issue prevented " +
        "fulfillment. Review the order and inventory " +
        "transaction history before proceeding."
      );

    case "INVALID_SHIPPING_CARRIER":
      return "Enter a valid shipping carrier.";

    case "INVALID_TRACKING_NUMBER":
      return "Enter a valid package tracking number.";

    case "ORDER_IS_NOT_SHIPPING":
      return "This order is not a shipping order.";

    case "ORDER_IS_NOT_LOCAL_PICKUP":
      return "This order is not a local pickup order.";

    case "SHIPMENT_ALREADY_RECORDED":
      return (
        "Shipment information has already been recorded. " +
        "Refresh the order and review the existing " +
        "carrier and tracking number."
      );

    case "INVALID_SHIPPING_ORDER_STATUS":
      return (
        "This order cannot be marked shipped in its " +
        "current fulfillment status."
      );

    case "INVALID_PICKUP_ORDER_STATUS":
      return (
        "This order cannot be marked ready for pickup " +
        "in its current fulfillment status."
      );

    case "PICKUP_RECORD_INCONSISTENT":
      return (
        "The existing pickup record requires review " +
        "before further fulfillment changes."
      );

    case "ORDER_NOT_SHIPPED":
      return (
        "The shipping order must be marked shipped " +
        "before it can be completed."
      );

    case "ORDER_NOT_READY_FOR_PICKUP":
      return (
        "The local pickup order must be marked ready " +
        "for pickup before it can be completed."
      );

    case "INVALID_FULFILLMENT_METHOD":
      return "The order fulfillment method is invalid.";

    case "COMPLETION_RECORD_INCONSISTENT":
      return (
        "The existing completion record requires " +
        "administrative review."
      );

    case "SHIPMENT_UPDATE_FAILED":
    case "PICKUP_UPDATE_FAILED":
    case "ORDER_COMPLETION_FAILED":
      return uncertainState().message;

    default:
      return uncertainState().message;
  }
}

// =================================================
// REQUIRE AUTHORIZED OWNER SESSION
// =================================================

async function requireOwnerSession() {
  try {
    const session = await getAdminSession();

    if (
      !session ||
      session.role !== "owner" ||
      !session.mfaVerified
    ) {
      return null;
    }

    return session;
  } catch {
    return null;
  }
}

// =================================================
// REFRESH AFFECTED ADMIN PAGES
// =================================================

function refreshFulfillmentPages(
  orderId: string
): boolean {
  try {
    revalidatePath("/admin");
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);

    return true;
  } catch {
    return false;
  }
}

function fulfillmentSuccess(
  orderId: string,
  message: string
): OrderActionState {
  const refreshed = refreshFulfillmentPages(orderId);

  return successState(
    refreshed
      ? message
      : message + " Refresh the page to see the updated order."
  );
}

// =================================================
// ACTION 1 - MARK ORDER SHIPPED
// =================================================

export async function markOrderShipped(
  _previousState: OrderActionState,
  formData: FormData
): Promise<OrderActionState> {
  const session = await requireOwnerSession();

  if (!session) {
    return errorState(
      "An authorized owner session with " +
      "MFA verification is required."
    );
  }

  const orderId = readOrderId(formData);

  if (!orderId) {
    return errorState(
      "The order identifier is invalid."
    );
  }

  const carrier = readCarrier(formData);

  if (!carrier) {
    return errorState(
      "Select a valid shipping carrier or enter " +
      "the name of the actual shipping provider."
    );
  }

  const trackingNumber = readTrackingNumber(formData);

  if (!trackingNumber) {
    return errorState(
      "Enter a valid tracking number supplied " +
      "by the shipping carrier."
    );
  }

  if (
    !readConfirmation(
      formData,
      "confirm_order_shipped"
    )
  ) {
    return errorState(
      "Confirm that the order has actually been shipped."
    );
  }

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_mark_order_shipped",
        {
          p_order_id: orderId,
          p_shipping_carrier: carrier,
          p_tracking_number: trackingNumber,
        }
      );

    if (error) {
      return errorState(
        getSafeFulfillmentError(error)
      );
    }

    if (
      !isSuccessfulOrderResponse(data, orderId) ||
      typeof data.already_shipped !== "boolean" ||
      (
        data.fulfillment_status !== "shipped" &&
        data.fulfillment_status !== "completed"
      ) ||
      (
        data.already_shipped === false &&
        data.fulfillment_status !== "shipped"
      ) ||
      data.shipping_carrier !== carrier ||
      data.tracking_number !== trackingNumber ||
      !isDate(data.shipped_at)
    ) {
      return uncertainState();
    }

    const message = data.already_shipped
      ? "Shipment was already recorded. " +
        "The original shipment information has been preserved."
      : "Order marked shipped successfully. " +
        "Carrier and tracking information have been recorded.";

    return fulfillmentSuccess(orderId, message);

  } catch {
    return uncertainState();
  }
}

// =================================================
// ACTION 2 - MARK ORDER READY FOR LOCAL PICKUP
// =================================================

export async function markOrderPickupReady(
  _previousState: OrderActionState,
  formData: FormData
): Promise<OrderActionState> {
  const session = await requireOwnerSession();

  if (!session) {
    return errorState(
      "An authorized owner session with " +
      "MFA verification is required."
    );
  }

  const orderId = readOrderId(formData);

  if (!orderId) {
    return errorState(
      "The order identifier is invalid."
    );
  }

  if (
    !readConfirmation(
      formData,
      "confirm_pickup_ready"
    )
  ) {
    return errorState(
      "Confirm that the order is prepared and " +
      "ready for customer collection."
    );
  }

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_mark_order_pickup_ready",
        {
          p_order_id: orderId,
        }
      );

    if (error) {
      return errorState(
        getSafeFulfillmentError(error)
      );
    }

    if (
      !isSuccessfulOrderResponse(data, orderId) ||
      typeof data.already_ready !== "boolean" ||
      (
        data.fulfillment_status !== "ready_for_pickup" &&
        data.fulfillment_status !== "completed"
      ) ||
      (
        data.already_ready === false &&
        data.fulfillment_status !== "ready_for_pickup"
      ) ||
      !isDate(data.pickup_ready_at)
    ) {
      return uncertainState();
    }

    const message = data.already_ready
      ? "Pickup preparation was already recorded. " +
        "The original timestamp has been preserved."
      : "Order successfully marked ready for local pickup.";

    return fulfillmentSuccess(orderId, message);

  } catch {
    return uncertainState();
  }
}

// =================================================
// ACTION 3 - COMPLETE ORDER
// =================================================

export async function completeOrder(
  _previousState: OrderActionState,
  formData: FormData
): Promise<OrderActionState> {
  const session = await requireOwnerSession();

  if (!session) {
    return errorState(
      "An authorized owner session with " +
      "MFA verification is required."
    );
  }

  const orderId = readOrderId(formData);

  if (!orderId) {
    return errorState(
      "The order identifier is invalid."
    );
  }

  if (
    !readConfirmation(
      formData,
      "confirm_fulfillment_completed"
    )
  ) {
    return errorState(
      "Confirm that the customer received or " +
      "collected the complete order."
    );
  }

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_complete_order",
        {
          p_order_id: orderId,
        }
      );

    if (error) {
      return errorState(
        getSafeFulfillmentError(error)
      );
    }

    if (
      !isSuccessfulOrderResponse(data, orderId) ||
      typeof data.already_completed !== "boolean" ||
      data.fulfillment_status !== "completed" ||
      !isDate(data.completed_at)
    ) {
      return uncertainState();
    }

    const message = data.already_completed
      ? "This order was already completed. " +
        "The original completion record has been preserved."
      : "Order successfully marked completed.";

    return fulfillmentSuccess(orderId, message);

  } catch {
    return uncertainState();
  }
}
