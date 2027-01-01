
"use server";

import { revalidatePath } from "next/cache";

import { getAdminSession } from
  "@/lib/supabase/admin-server";


// =================================================
// PHARMATIDE LABS
// C006B - ADMINISTRATIVE ORDER ACTIONS
// =================================================


// =================================================
// ACTION RESPONSE TYPE
// =================================================

export type OrderActionState = {
  status: "idle" | "success" | "error";
  message: string;
};


// =================================================
// VALIDATION CONFIGURATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;


// =================================================
// RESPONSE HELPERS
// =================================================

function errorState(
  message: string
): OrderActionState {

  return {
    status: "error",
    message,
  };

}

function successState(
  message: string
): OrderActionState {

  return {
    status: "success",
    message,
  };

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

  const orderId =
    readText(formData, "order_id");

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


// =================================================
// EXACT MONETARY CONVERSION
//
// Converts decimal dollar amounts to integer cents
// without floating-point multiplication.
// =================================================

function parseAmountCents(
  value: string
): number | null {

  if (

    !/^\d{1,14}(?:\.\d{1,2})?$/.test(value)

  ) {

    return null;

  }

  const [
    dollars,
    fraction = "",
  ] = value.split(".");

  const centsText =

    dollars + fraction.padEnd(2, "0");

  const cents = Number(centsText);

  if (

    !Number.isSafeInteger(cents) ||

    cents <= 0

  ) {

    return null;

  }

  return cents;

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

function isSuccessfulOrderResponse(
  value: unknown,
  orderId: string
): value is Record<string, unknown> {

  return (

    isRecord(value) &&

    value.success === true &&

    typeof value.order_id === "string" &&

    value.order_id.toLowerCase() === orderId

  );

}


// =================================================
// SAFE DATABASE ERROR MESSAGES
//
// Never return raw database errors, SQL details,
// customer information or credentials to the UI.
// =================================================

function getSafeOrderError(
  error: unknown
): string {

  if (!isRecord(error)) {

    return (
      "The operation could not be confirmed. " +
      "Refresh the order before trying again."
    );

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


  if (code === "23505") {

    return (
      "A duplicate transaction record was detected. " +
      "Refresh the order and check the payment reference."
    );

  }


  switch (message) {

    case "OWNER_AUTHORIZATION_REQUIRED":
    case "OWNER_PAYMENT_AUTHORIZATION_REQUIRED":

      return (
        "An authorized owner session with " +
        "MFA verification is required."
      );


    case "ORDER_NOT_FOUND":

      return "The requested order could not be found.";


    case "INVALID_ORDER_ID":

      return "The order identifier is invalid.";


    case "PAYMENT_AMOUNT_MISMATCH":

      return (
        "The verified amount received must " +
        "match the complete order total."
      );


    case "INVALID_RECEIVED_PAYMENT_AMOUNT":

      return "Enter a valid payment amount.";


    case "INVALID_PAYMENT_REFERENCE":

      return (
        "Enter a valid payment transaction reference."
      );


    case "PAYMENT_REFERENCE_ALREADY_USED":

      return (
        "This payment transaction reference " +
        "has already been recorded for another order."
      );


    case "PAYMENT_ALREADY_VERIFIED_OR_INCONSISTENT":

      return (
        "Payment has already been verified or the " +
        "order requires reconciliation. Refresh the order."
      );


    case "INVALID_ORDER_PROCESSING_STATUS":
    case "INVALID_PAID_ORDER_TRANSITION":

      return (
        "This order is no longer eligible " +
        "for payment approval."
      );


    case "VERIFIED_PAYMENT_REQUIRES_RECONCILIATION":

      return (
        "This order has a recorded payment and " +
        "requires a separate reconciliation procedure."
      );


    case "INVALID_ORDER_CANCELLATION_STATUS":
    case "ORDER_ALREADY_CANCELLED_OR_INCONSISTENT":

      return (
        "This order cannot be cancelled in " +
        "its current state. Refresh the order."
      );


    case "CANCELLATION_REASON_REQUIRED":
    case "RESERVATION_RELEASE_REASON_REQUIRED":

      return "A cancellation reason is required.";


    case "INVALID_ORDER_ITEMS":
    case "INVALID_ORDER_INVENTORY_ITEMS":
    case "ORDER_RESERVATION_COUNT_MISMATCH":
    case "ORDER_RESERVATION_MISMATCH":
    case "INVENTORY_RESERVATION_MISMATCH":
    case "INSUFFICIENT_OR_INCONSISTENT_INVENTORY":
    case "INSUFFICIENT_AVAILABLE_INVENTORY":
    case "RESERVATION_CONSUMPTION_CONFLICT":
    case "RESERVATION_RELEASE_CONFLICT":
    case "RELEASED_INVENTORY_QUANTITY_MISMATCH":
    case "ORDER_RESERVATIONS_NOT_RELEASED":
    case "ORDER_RESERVATIONS_NOT_CONSUMED":
    case "UNCONSUMED_ORDER_RESERVATIONS":
    case "INVALID_ORDER_RELEASE_STATUS":

      return (
        "An inventory consistency issue prevented " +
        "this operation. Review the order and inventory " +
        "before attempting it again."
      );


    case "INVENTORY_ALREADY_DEDUCTED":
    case "ORDER_INVENTORY_ALREADY_DEDUCTED":
    case "PROCESSED_INVENTORY_CANNOT_BE_RELEASED":

      return (
        "Inventory has already been processed " +
        "for this order. Review its transaction history."
      );


    case "INVENTORY_DEDUCTION_NOT_CONFIRMED":

      return (
        "Inventory deduction could not be confirmed. " +
        "Refresh the order and review its inventory history."
      );


    default:

      return (
        "The operation could not be confirmed. " +
        "Refresh the order before trying again."
      );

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
// REFRESH AFFECTED ADMINISTRATIVE PAGES
// =================================================

function refreshOrderPages(
  orderId: string
): boolean {

  try {

    revalidatePath("/admin");

    revalidatePath("/admin/orders");

    revalidatePath(
      `/admin/orders/${orderId}`
    );

    revalidatePath("/admin/products");

    revalidatePath("/admin/audit");

    return true;

  } catch {

    // A refresh failure must not incorrectly report
    // that a committed database operation failed.

    return false;

  }

}


// =================================================
// ACTION 1
// VERIFY PAYMENT AND PROCESS ORDER
// =================================================

export async function verifyOrderPayment(

  _previousState: OrderActionState,

  formData: FormData

): Promise<OrderActionState> {


  // ===============================================
  // 1. OWNER AUTHORIZATION
  // ===============================================

  const session =
    await requireOwnerSession();

  if (!session) {

    return errorState(

      "An authorized owner session with " +
      "MFA verification is required."

    );

  }


  // ===============================================
  // 2. VALIDATE ORDER IDENTIFIER
  // ===============================================

  const orderId =
    readOrderId(formData);

  if (!orderId) {

    return errorState(
      "The order identifier is invalid."
    );

  }


  // ===============================================
  // 3. VALIDATE RECEIVED PAYMENT AMOUNT
  // ===============================================

  const amountText = readText(

    formData,

    "received_amount"

  );

  const amountCents =
    parseAmountCents(amountText);

  if (amountCents === null) {

    return errorState(

      "Enter a valid received payment amount " +
      "with no more than two decimal places."

    );

  }


  // ===============================================
  // 4. VALIDATE PAYMENT REFERENCE
  // ===============================================

  const paymentReference = readText(

    formData,

    "payment_reference"

  );

  if (

    paymentReference.length < 1 ||

    paymentReference.length > 250 ||

    /[\u0000-\u001F\u007F-\u009F]/.test(
      paymentReference
    )

  ) {

    return errorState(

      "Enter a valid payment transaction reference."

    );

  }


  // ===============================================
  // 5. REQUIRE EXPLICIT PAYMENT CONFIRMATION
  // ===============================================

  if (

    !readConfirmation(

      formData,

      "confirm_payment_received"

    )

  ) {

    return errorState(

      "Confirm that you independently verified " +
      "receipt of the complete payment."

    );

  }


  // ===============================================
  // 6. EXECUTE EXISTING SECURE DATABASE FUNCTION
  //
  // The RPC validates the order total and status.
  // The existing trigger handles inventory deduction.
  // ===============================================

  try {

    const { data, error } =

      await session.supabase.rpc(

        "pl_admin_verify_order_payment",

        {

          p_order_id: orderId,

          p_received_amount_cents: amountCents,

          p_payment_reference: paymentReference,

        }

      );


    if (error) {

      return errorState(
        getSafeOrderError(error)
      );

    }


    // =============================================
    // 7. VERIFY RETURNED ORDER STATE
    // =============================================

    if (

      !isSuccessfulOrderResponse(
        data,
        orderId
      ) ||

      data.order_status !== "confirmed" ||

      data.payment_status !== "paid" ||

      data.inventory_deducted !== true ||

      typeof data.already_processed !== "boolean"

    ) {

      return errorState(

        "The processing result could not be confirmed. " +
        "Refresh the order before trying again."

      );

    }


    // =============================================
    // 8. REFRESH ADMINISTRATIVE PAGES
    // =============================================

    const refreshed =
      refreshOrderPages(orderId);

    const message = data.already_processed

      ? "Payment was already verified. No additional inventory was deducted."

      : "Payment verified successfully. The order has been processed and inventory deducted.";


    return successState(

      refreshed

        ? message

        : message + " Refresh the page to see the updated order."

    );

  } catch {

    return errorState(

      "The processing result could not be confirmed. " +
      "Refresh the order before trying again."

    );

  }

}


// =================================================
// ACTION 2
// DENY OR CANCEL UNPAID ORDER
// =================================================

export async function cancelOrder(

  _previousState: OrderActionState,

  formData: FormData

): Promise<OrderActionState> {


  // ===============================================
  // 1. OWNER AUTHORIZATION
  // ===============================================

  const session =
    await requireOwnerSession();

  if (!session) {

    return errorState(

      "An authorized owner session with " +
      "MFA verification is required."

    );

  }


  // ===============================================
  // 2. VALIDATE ORDER IDENTIFIER
  // ===============================================

  const orderId =
    readOrderId(formData);

  if (!orderId) {

    return errorState(
      "The order identifier is invalid."
    );

  }


  // ===============================================
  // 3. VALIDATE CANCELLATION REASON
  // ===============================================

  const reason = readText(

    formData,

    "cancellation_reason"

  );

  if (

    reason.length < 1 ||

    reason.length > 1000

  ) {

    return errorState(

      "Enter a cancellation reason between " +
      "1 and 1,000 characters."

    );

  }


  // ===============================================
  // 4. REQUIRE EXPLICIT CANCELLATION CONFIRMATION
  // ===============================================

  if (

    !readConfirmation(

      formData,

      "confirm_no_payment"

    )

  ) {

    return errorState(

      "Confirm that no received customer payment " +
      "requires reconciliation before cancelling."

    );

  }


  // ===============================================
  // 5. EXECUTE EXISTING SECURE CANCELLATION FUNCTION
  //
  // The database function releases inventory.
  // No physical inventory deduction occurs.
  // ===============================================

  try {

    const { data, error } =

      await session.supabase.rpc(

        "pl_admin_cancel_order",

        {

          p_order_id: orderId,

          p_reason: reason,

        }

      );


    if (error) {

      return errorState(
        getSafeOrderError(error)
      );

    }


    // =============================================
    // 6. VERIFY RETURNED CANCELLATION RESULT
    // =============================================

    if (

      !isSuccessfulOrderResponse(
        data,
        orderId
      ) ||

      data.order_status !== "cancelled" ||

      data.fulfillment_status !== "cancelled" ||

      (
        data.payment_status !== "unpaid" &&
        data.payment_status !== "failed"
      ) ||

      typeof data.already_cancelled !== "boolean" ||

      typeof data.released_units !== "number" ||

      !Number.isSafeInteger(data.released_units) ||

      data.released_units <= 0 ||

      typeof data.newly_released_units !== "number" ||

      data.newly_released_units !== (

        data.already_cancelled
          ? 0
          : data.released_units

      )

    ) {

      return errorState(

        "The cancellation result could not be confirmed. " +
        "Refresh the order before trying again."

      );

    }


    // =============================================
    // 7. REFRESH ADMINISTRATIVE PAGES
    // =============================================

    const refreshed =
      refreshOrderPages(orderId);

    const message = data.already_cancelled

      ? "This order was already cancelled. No additional inventory was released."

      : "Order cancelled successfully. " +
        `${data.released_units} reserved inventory ` +
        "unit(s) released.";


    return successState(

      refreshed

        ? message

        : message + " Refresh the page to see the updated order."

    );

  } catch {

    return errorState(

      "The cancellation result could not be confirmed. " +
      "Refresh the order before trying again."

    );

  }

}
