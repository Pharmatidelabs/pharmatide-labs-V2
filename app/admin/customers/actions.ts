
"use server";

import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/supabase/admin-server";

export type CustomerActionState = {
  status: "idle" | "success" | "error";
  message: string;
  updatedAt?: string;
};

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const CONTROL_PATTERN = /[\u0000-\u001F\u007F-\u009F]/;

const TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

const EDITABLE_FIELDS = new Set([
  "first_name",
  "last_name",
  "phone",
  "internal_notes",
  "customer_status",
]);

function errorState(message: string): CustomerActionState {
  return { status: "error", message };
}

function uncertainState(): CustomerActionState {
  return errorState(
    "The update result could not be confirmed. Refresh the customer profile and review the saved information before trying again."
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
}

function readField(formData: FormData, name: string): string | null {
  const values = formData.getAll(name);

  if (values.length !== 1 || typeof values[0] !== "string") {
    return null;
  }

  return values[0].trim();
}

function validTimestamp(value: unknown): value is string {
  return typeof value === "string" &&
    TIMESTAMP_PATTERN.test(value) &&
    Number.isFinite(Date.parse(value));
}

function validOptionalText(value: string, maxLength: number) {
  return value.length <= maxLength &&
    !CONTROL_PATTERN.test(value);
}

function safeCustomerError(error: unknown): CustomerActionState {
  if (!isRecord(error)) return uncertainState();

  if (
    error.code === "42501" ||
    error.message === "OWNER_AUTHORIZATION_REQUIRED"
  ) {
    return errorState(
      "An authorized owner session with MFA verification is required."
    );
  }

  switch (error.message) {
    case "INVALID_CUSTOMER_ID":
      return errorState("The customer identifier is invalid.");

    case "CUSTOMER_NOT_FOUND":
      return errorState("The customer profile could not be found.");

    case "INVALID_CUSTOMER_REVISION":
      return errorState(
        "The profile revision is invalid. Refresh the page before editing."
      );

    case "CUSTOMER_REVISION_CONFLICT":
      return errorState(
        "This customer profile has changed since you opened it. Refresh the profile and review the latest information before saving."
      );

    case "RECONCILED_CUSTOMER_READ_ONLY":
      return errorState(
        "This customer profile has been reconciled and is read-only."
      );

    case "INVALID_CUSTOMER_FIRST_NAME":
      return errorState("Enter a valid first name.");

    case "INVALID_CUSTOMER_LAST_NAME":
      return errorState("Enter a valid last name.");

    case "INVALID_CUSTOMER_PHONE":
      return errorState("Enter a valid phone number.");

    case "CUSTOMER_NOTES_TOO_LONG":
      return errorState("Internal notes cannot exceed 10,000 characters.");

    case "INVALID_CUSTOMER_STATUS":
      return errorState("Select a valid customer status.");

    case "INVALID_CUSTOMER_CHANGE_REASON":
      return errorState("Enter a valid reason of no more than 500 characters.");

    case "CUSTOMER_STATUS_CHANGE_REASON_REQUIRED":
      return errorState(
        "A reason is required when archiving or reactivating a customer."
      );

    case "REGISTERED_CUSTOMER_STATUS_CHANGE_BLOCKED":
      return errorState(
        "Registered customer status changes require the separate membership management workflow."
      );

    case "CUSTOMER_HAS_OPEN_ORDERS":
      return errorState(
        "This customer has open orders and cannot be archived."
      );

    case "CUSTOMER_UPDATE_FAILED":
    default:
      return uncertainState();
  }
}

export async function updateCustomerProfile(
  _previousState: CustomerActionState,
  formData: FormData
): Promise<CustomerActionState> {
  // Require a fresh authorized owner session.

  const session = await getAdminSession().catch(() => null);

  if (
    !session ||
    session.role !== "owner" ||
    !session.mfaVerified
  ) {
    return errorState(
      "An authorized owner session with MFA verification is required."
    );
  }

  // Read exactly one value for each expected field.

  const customerId = readField(formData, "customer_id");
  const expectedUpdatedAt = readField(formData, "expected_updated_at");
  const firstName = readField(formData, "first_name");
  const lastName = readField(formData, "last_name");
  const phone = readField(formData, "phone");
  const internalNotes = readField(formData, "internal_notes");
  const customerStatus = readField(formData, "customer_status");
  const changeReason = readField(formData, "change_reason");

  if (!customerId || !UUID_PATTERN.test(customerId)) {
    return errorState("The customer identifier is invalid.");
  }

  if (!validTimestamp(expectedUpdatedAt)) {
    return errorState(
      "The profile revision is invalid. Refresh the customer profile."
    );
  }

  if (
    firstName === null ||
    lastName === null ||
    phone === null ||
    internalNotes === null ||
    customerStatus === null ||
    changeReason === null
  ) {
    return errorState("The submitted customer form is incomplete.");
  }

  if (!validOptionalText(firstName, 100)) {
    return errorState("Enter a valid first name of up to 100 characters.");
  }

  if (!validOptionalText(lastName, 100)) {
    return errorState("Enter a valid last name of up to 100 characters.");
  }

  if (
    !validOptionalText(phone, 40) ||
    (phone.length > 0 && phone.length < 3)
  ) {
    return errorState("Enter a valid phone number.");
  }

  if (internalNotes.length > 10000) {
    return errorState("Internal notes cannot exceed 10,000 characters.");
  }

  if (internalNotes.includes("\u0000")) {
    return errorState("Internal notes contain an invalid character.");
  }

  if (customerStatus !== "active" && customerStatus !== "archived") {
    return errorState("Select a valid customer status.");
  }

  if (!validOptionalText(changeReason, 500)) {
    return errorState("Enter a valid reason of no more than 500 characters.");
  }

  // Use the original database timestamp without converting
  // it to a JavaScript Date. PostgreSQL supports microseconds.

  const normalizedCustomerId = customerId.toLowerCase();
  let result: unknown;

  try {
    const { data, error } = await session.supabase.rpc(
      "pl_admin_update_customer",
      {
        p_customer_id: normalizedCustomerId,
        p_expected_updated_at: expectedUpdatedAt,
        p_first_name: firstName || null,
        p_last_name: lastName || null,
        p_phone: phone || null,
        p_internal_notes: internalNotes || null,
        p_customer_status: customerStatus,
        p_change_reason: changeReason || null,
      }
    );

    if (error) return safeCustomerError(error);

    result = data;
  } catch {
    return uncertainState();
  }

  // Validate the database response before reporting success.

  if (
    !isRecord(result) ||
    result.success !== true ||
    typeof result.changed !== "boolean" ||
    typeof result.customer_id !== "string" ||
    result.customer_id.toLowerCase() !== normalizedCustomerId ||
    result.customer_status !== customerStatus ||
    !validTimestamp(result.updated_at) ||
    !Array.isArray(result.changed_fields)
  ) {
    return uncertainState();
  }

  const changedFields = result.changed_fields;

  if (
    changedFields.length > 5 ||
    !changedFields.every(
      (field: unknown) =>
        typeof field === "string" &&
        EDITABLE_FIELDS.has(field)
    ) ||
    new Set(changedFields).size !== changedFields.length ||
    result.changed !== (changedFields.length > 0)
  ) {
    return uncertainState();
  }

  const message = result.changed
    ? "Customer profile updated successfully. Changes have been recorded in the customer history."
    : "No changes were necessary. The customer profile is already up to date.";

  // Refresh affected administrative pages.
  // A refresh failure does not undo a successful database update.

  try {
    revalidatePath("/admin");
    revalidatePath("/admin/customers");
    revalidatePath(`/admin/customers/${normalizedCustomerId}`);
  } catch {
    return {
      status: "success",
      message: message + " Refresh the page to see the latest information.",
      updatedAt: result.updated_at,
    };
  }

  return {
    status: "success",
    message,
    updatedAt: result.updated_at,
  };
}
