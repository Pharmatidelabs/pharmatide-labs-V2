
"use client";

import { useActionState } from "react";
import { Archive, Trash2, Clock, Settings } from "lucide-react";

type ActionState = {
  message: string;
};

type ManagementAction = (
  previous: ActionState,
  formData: FormData
) => Promise<ActionState>;

interface Props {
  orderReference: string;
  paymentStatus: string;
  paymentDeclaredAt: string | null;
  archivedAt: string | null;
  canDelete: boolean;
  manageOrderAction: ManagementAction;
}

const inputClass =
  "min-h-11 w-full rounded-lg border border-[#35303f] bg-[#25212e] px-3 py-2 text-base text-gray-100 focus:outline-none focus:ring-2 focus:ring-purple-400";

function ManagementForm({
  operation,
  orderReference,
  manageOrderAction,
}: {
  operation: "archive" | "delete";
  orderReference: string;
  manageOrderAction: ManagementAction;
}) {
  const [state, action, pending] = useActionState(
    manageOrderAction,
    { message: "" }
  );

  const deleting = operation === "delete";

  return (
    <form
      action={action}
      className="space-y-3 rounded-lg border border-[#35303f] bg-[#141218] p-4"
    >
      <input type="hidden" name="operation" value={operation} />

      <h3 className="flex items-center gap-2 font-semibold">
        {deleting ? (
          <Trash2 size={18} className="text-red-400" />
        ) : (
          <Archive size={18} className="text-purple-300" />
        )}
        {deleting ? "Permanently Delete Order" : "Cancel & Archive"}
      </h3>

      <p className="text-xs leading-relaxed text-gray-400">
        {deleting
          ? "Permanently removes this unpaid order and its items. The customer profile is retained. This action cannot be undone."
          : "Cancels this unpaid order and releases any reserved inventory while retaining its history."}
      </p>

      <fieldset disabled={pending} className="space-y-3">
        {deleting ? (
          <label className="block space-y-2">
            <span className="text-sm text-gray-300">
              Enter {orderReference} to confirm deletion
            </span>
            <input
              name="confirm_reference"
              type="text"
              required
              autoComplete="off"
              maxLength={100}
              placeholder={orderReference}
              className={inputClass}
            />
          </label>
        ) : (
          <label className="block space-y-2">
            <span className="text-sm text-gray-300">
              Cancellation reason
            </span>
            <textarea
              name="reason"
              required
              maxLength={1000}
              rows={3}
              defaultValue="Customer never sent payment."
              className={inputClass}
            />
          </label>
        )}

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="confirm_no_payment"
            value="yes"
            required
            className="mt-1 h-5 w-5 shrink-0 accent-purple-600"
          />
          <span className="text-sm leading-relaxed text-gray-300">
            I have checked the payment account and confirmed
            that no payment was received.
          </span>
        </label>

        {state.message && (
          <p
            role="alert"
            className="rounded-lg border border-red-900 bg-[#371c23] p-3 text-sm text-red-200"
          >
            {state.message}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className={
            "min-h-12 w-full rounded-lg px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 " +
            (deleting
              ? "bg-red-800 hover:bg-red-700"
              : "bg-[#7544ce] hover:bg-[#8955df]")
          }
        >
          {pending
            ? "Please wait..."
            : deleting
              ? "Permanently Delete Order"
              : "Cancel & Archive Order"}
        </button>
      </fieldset>
    </form>
  );
}

export default function OrderManagementPanel({
  orderReference,
  paymentStatus,
  paymentDeclaredAt,
  archivedAt,
  canDelete,
  manageOrderAction,
}: Props) {
  const awaitingVerification =
    paymentStatus === "unpaid" && paymentDeclaredAt !== null;

  return (
    <section className="space-y-4 rounded-xl border border-[#35303f] bg-[#1c1923] p-4 text-gray-100">

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <Settings size={19} className="text-purple-300" />
          Order Management
        </h2>

        <span className="break-all text-xs text-gray-400">
          {orderReference}
        </span>
      </div>

      {archivedAt !== null && (
        <p className="rounded-lg border border-[#35303f] bg-[#141218] p-3 text-sm text-gray-300">
          This order has been archived.
        </p>
      )}

      {awaitingVerification ? (
        <div className="space-y-2 rounded-lg border border-[#685025] bg-[#352a16] p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-200">
            <Clock size={17} />
            Awaiting Payment Verification
          </p>

          <p className="text-xs text-amber-100">
            Customer declared payment on{" "}
            {new Date(paymentDeclaredAt).toLocaleString("en-US", {
              timeZone: "America/New_York",
            })} ET.
            Receipt of funds has not been verified.
          </p>
        </div>
      ) : (
        <p className="text-sm text-gray-400">
          {paymentStatus === "paid"
            ? "Payment verified."
            : paymentStatus === "refunded"
              ? "Payment refunded."
              : paymentDeclaredAt
                ? "Payment declaration recorded."
                : "No customer payment declaration recorded."}
        </p>
      )}

      {canDelete ? (
        <details className="rounded-lg border border-[#35303f]">
          <summary className="cursor-pointer p-3 text-sm font-medium text-gray-200">
            Manage Unpaid Order
          </summary>

          <div className="grid gap-3 p-3 pt-0 lg:grid-cols-2">
            {archivedAt === null && (
              <ManagementForm
                operation="archive"
                orderReference={orderReference}
                manageOrderAction={manageOrderAction}
              />
            )}

            <ManagementForm
              operation="delete"
              orderReference={orderReference}
              manageOrderAction={manageOrderAction}
            />
          </div>
        </details>
      ) : (
        <p className="text-xs text-gray-400">
          This order is not eligible for permanent deletion.
        </p>
      )}
    </section>
  );
}
