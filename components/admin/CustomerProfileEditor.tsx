
"use client";

import { useActionState, useState } from "react";
import {
  User,
  Save,
  Lock,
  Archive,
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
} from "lucide-react";

import {
  updateCustomerProfile,
} from "@/app/admin/customers/actions";

import type {
  CustomerActionState,
} from "@/app/admin/customers/actions";

interface CustomerProfileEditorProps {
  customerId: string;
  updatedAt: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  phone: string | null;
  internalNotes: string | null;
  customerStatus: "active" | "archived";
  isRegistered: boolean;
  isReconciled: boolean;
  hasOpenOrders: boolean;
}

const initialState: CustomerActionState = {
  status: "idle",
  message: "",
};

const controlPattern = /[\u0000-\u001F\u007F-\u009F]/;

const inputClass =
  "min-h-12 w-full rounded-lg border border-[#35303f] " +
  "bg-[#25212e] px-3 py-3 text-base text-gray-100 " +
  "placeholder:text-gray-500 focus:border-purple-400 " +
  "focus:outline-none focus:ring-1 focus:ring-purple-400 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const labelClass = "block text-sm font-medium text-gray-200";

const primaryButton =
  "flex min-h-12 w-full items-center justify-center gap-2 " +
  "rounded-lg bg-[#7544ce] px-4 py-3 text-sm font-semibold " +
  "text-white transition-colors hover:bg-[#8955df] " +
  "focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-purple-300 disabled:cursor-not-allowed " +
  "disabled:opacity-40";

const secondaryButton =
  "flex min-h-12 w-full items-center justify-center gap-2 " +
  "rounded-lg border border-[#493064] bg-[#302044] " +
  "px-4 py-3 text-sm font-medium text-purple-200 " +
  "hover:bg-[#402958] disabled:opacity-40";

function validText(value: string, maxLength: number) {
  return value.trim().length <= maxLength &&
    !controlPattern.test(value.trim());
}

export default function CustomerProfileEditor({
  customerId,
  updatedAt,
  firstName,
  lastName,
  email,
  phone,
  internalNotes,
  customerStatus,
  isRegistered,
  isReconciled,
  hasOpenOrders,
}: CustomerProfileEditorProps) {
  const [state, formAction, pending] = useActionState(
    updateCustomerProfile,
    initialState
  );

  // Preserve the exact original PostgreSQL revision.
  const [original] = useState(() => ({
    customerId,
    updatedAt,
    firstName: firstName ?? "",
    lastName: lastName ?? "",
    phone: phone ?? "",
    internalNotes: internalNotes ?? "",
    customerStatus,
  }));

  const [draftFirstName, setFirstName] = useState(original.firstName);
  const [draftLastName, setLastName] = useState(original.lastName);
  const [draftPhone, setPhone] = useState(original.phone);
  const [draftNotes, setNotes] = useState(original.internalNotes);

  const [draftStatus, setStatus] = useState<"active" | "archived">(
    original.customerStatus
  );

  const [changeReason, setChangeReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const statusChanged = draftStatus !== original.customerStatus;

  const staleProfile =
    customerId !== original.customerId ||
    updatedAt !== original.updatedAt;

  const saved = state.status === "success";

  const statusLocked =
    isRegistered || isReconciled;

  const archiveBlocked =
    draftStatus === "archived" &&
    statusChanged &&
    hasOpenOrders;

  const statusChangeBlocked =
    statusChanged && (statusLocked || archiveBlocked);

  const hasChanges =
    draftFirstName.trim() !== original.firstName.trim() ||
    draftLastName.trim() !== original.lastName.trim() ||
    draftPhone.trim() !== original.phone.trim() ||
    draftNotes.trim() !== original.internalNotes.trim() ||
    statusChanged;

  const fieldsValid =
    validText(draftFirstName, 100) &&
    validText(draftLastName, 100) &&
    validText(draftPhone, 40) &&
    (
      draftPhone.trim().length === 0 ||
      draftPhone.trim().length >= 3
    ) &&
    draftNotes.length <= 10000 &&
    !draftNotes.includes("\u0000") &&
    validText(changeReason, 500);

  const statusConfirmationValid =
    !statusChanged ||
    (
      changeReason.trim().length > 0 &&
      confirmed &&
      !statusChangeBlocked
    );

  const canSave =
    !pending &&
    !saved &&
    !staleProfile &&
    !isReconciled &&
    hasChanges &&
    fieldsValid &&
    statusConfirmationValid;

  function resetDraft() {
    setFirstName(original.firstName);
    setLastName(original.lastName);
    setPhone(original.phone);
    setNotes(original.internalNotes);
    setStatus(original.customerStatus);
    setChangeReason("");
    setConfirmed(false);
  }

  return (
    <section className="min-w-0 rounded-xl border border-[#35303f] bg-[#1c1923] text-gray-100">
      <header className="flex items-center gap-2 border-b border-[#35303f] px-4 py-4 sm:px-5">
        <User
          size={20}
          className="shrink-0 text-purple-300"
          aria-hidden="true"
        />
        <h2 className="font-semibold">Edit Customer</h2>
      </header>

      <div className="space-y-5 p-4 sm:p-5">

        {/* ACTION FEEDBACK */}

        {state.status !== "idle" && (
          <div
            role={saved ? "status" : "alert"}
            className={
              "flex items-start gap-3 rounded-lg border p-4 " +
              (saved
                ? "border-[#24573d] bg-[#123024] text-green-200"
                : "border-[#71303f] bg-[#371c23] text-red-200")
            }
          >
            {saved ? (
              <CheckCircle2 size={20} className="shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle size={20} className="shrink-0" aria-hidden="true" />
            )}
            <p className="text-sm leading-relaxed">
              {state.message}
            </p>
          </div>
        )}

        {/* REFRESH AFTER SAVING */}

        {saved ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={primaryButton}
          >
            <RefreshCw size={17} aria-hidden="true" />
            Refresh Customer Profile
          </button>
        ) : isReconciled ? (

          /* RECONCILED PROFILE PROTECTION */

          <div className="flex items-start gap-3 rounded-lg border border-[#35303f] bg-[#141218] p-4">
            <Lock size={20} className="shrink-0 text-purple-300" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                Reconciled Profile
              </p>
              <p className="text-xs leading-relaxed text-gray-400">
                This customer profile has been consolidated into
                another profile. Original records are retained,
                but editing is unavailable.
              </p>
            </div>
          </div>
        ) : staleProfile ? (

          /* OUTDATED PROFILE PROTECTION */

          <div className="space-y-4">
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-[#685025] bg-[#352a16] p-4 text-amber-200">
              <AlertTriangle size={20} className="shrink-0" aria-hidden="true" />
              <p className="text-sm leading-relaxed">
                This customer profile has changed since the form
                was opened. Refresh and review the latest
                information before editing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={secondaryButton}
            >
              <RefreshCw size={17} aria-hidden="true" />
              Refresh Profile
            </button>
          </div>
        ) : (

          /* CUSTOMER EDITING FORM */

          <form action={formAction} className="space-y-5">
            <input
              type="hidden"
              name="customer_id"
              value={original.customerId}
            />
            <input
              type="hidden"
              name="expected_updated_at"
              value={original.updatedAt}
            />
            <input
              type="hidden"
              name="customer_status"
              value={draftStatus}
            />
            <input
              type="hidden"
              name="change_reason"
              value={statusChanged ? changeReason.trim() : ""}
            />

            <fieldset disabled={pending} className="min-w-0 space-y-5">
              <legend className="sr-only">
                Customer profile information
              </legend>

              {/* CONTACT INFORMATION */}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="customer-edit-first-name" className={labelClass}>
                    First Name
                  </label>
                  <input
                    id="customer-edit-first-name"
                    name="first_name"
                    type="text"
                    maxLength={100}
                    autoComplete="off"
                    value={draftFirstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="customer-edit-last-name" className={labelClass}>
                    Last Name
                  </label>
                  <input
                    id="customer-edit-last-name"
                    name="last_name"
                    type="text"
                    maxLength={100}
                    autoComplete="off"
                    value={draftLastName}
                    onChange={(event) => setLastName(event.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* PROTECTED EMAIL ADDRESS */}

              <div className="space-y-2">
                <label htmlFor="customer-edit-email" className={labelClass}>
                  Email Address
                </label>
                <input
                  id="customer-edit-email"
                  type="email"
                  value={email}
                  readOnly
                  className={`${inputClass} cursor-default`}
                />
                <p className="flex items-start gap-2 text-xs leading-relaxed text-gray-400">
                  <Lock size={14} className="shrink-0" aria-hidden="true" />
                  Email changes require a separate identity verification process.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="customer-edit-phone" className={labelClass}>
                  Phone Number
                </label>
                <input
                  id="customer-edit-phone"
                  name="phone"
                  type="tel"
                  maxLength={40}
                  autoComplete="off"
                  value={draftPhone}
                  onChange={(event) => setPhone(event.target.value)}
                  className={inputClass}
                />
                <p className="text-xs leading-relaxed text-gray-400">
                  Changing a phone number does not grant or transfer SMS marketing consent.
                </p>
              </div>

              {/* PRIVATE INTERNAL NOTES */}

              <div className="space-y-2 border-t border-[#35303f] pt-5">
                <label htmlFor="customer-edit-notes" className={labelClass}>
                  Internal Notes
                </label>
                <textarea
                  id="customer-edit-notes"
                  name="internal_notes"
                  rows={5}
                  maxLength={10000}
                  value={draftNotes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Enter private customer service notes..."
                  className={`${inputClass} min-h-32 resize-y`}
                />
                <div className="flex flex-wrap justify-between gap-2 text-xs text-gray-400">
                  <span>Private administrative information</span>
                  <span>{draftNotes.length.toLocaleString("en-US")} / 10,000</span>
                </div>
                <p className="text-xs leading-relaxed text-gray-400">
                  Do not enter passwords, payment credentials or unnecessary sensitive personal information.
                </p>
              </div>

              {/* CUSTOMER STATUS */}

              <div className="space-y-3 border-t border-[#35303f] pt-5">
                <label htmlFor="customer-edit-status" className={labelClass}>
                  Customer Status
                </label>
                <select
                  id="customer-edit-status"
                  value={draftStatus}
                  disabled={statusLocked || pending}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value !== "active" && value !== "archived") return;
                    setStatus(value);
                    setChangeReason("");
                    setConfirmed(false);
                  }}
                  className={inputClass}
                >
                  <option value="active">Active</option>
                  <option
                    value="archived"
                    disabled={hasOpenOrders && original.customerStatus !== "archived"}
                  >
                    Archived
                  </option>
                </select>

                {isRegistered && (
                  <p className="flex items-start gap-2 text-xs leading-relaxed text-gray-400">
                    <Lock size={14} className="shrink-0" aria-hidden="true" />
                    Registered customer status changes require
                    the separate membership management workflow.
                  </p>
                )}

                {hasOpenOrders && !isRegistered && (
                  <p className="flex items-start gap-2 text-xs leading-relaxed text-amber-200">
                    <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
                    Customers with open orders cannot be archived.
                  </p>
                )}

                {/* STATUS CHANGE CONFIRMATION */}

                {statusChanged && (
                  <div className="space-y-4 rounded-lg border border-[#685025] bg-[#352a16] p-4">
                    <div className="flex items-start gap-3">
                      {draftStatus === "archived" ? (
                        <Archive size={20} className="shrink-0 text-amber-300" aria-hidden="true" />
                      ) : (
                        <User size={20} className="shrink-0 text-amber-300" aria-hidden="true" />
                      )}
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-amber-200">
                          {draftStatus === "archived"
                            ? "Archive Customer"
                            : "Reactivate Customer"}
                        </p>
                        <p className="text-xs leading-relaxed text-amber-100">
                          {draftStatus === "archived"
                            ? "The profile will be archived. Historical orders and customer records will be retained."
                            : "The profile will return to active status. Existing purchase history will be retained."}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="customer-edit-reason" className={labelClass}>
                        Reason for Status Change
                      </label>
                      <input
                        id="customer-edit-reason"
                        type="text"
                        required
                        maxLength={500}
                        value={changeReason}
                        onChange={(event) => {
                          setChangeReason(event.target.value);
                          setConfirmed(false);
                        }}
                        placeholder="Enter the reason for this change"
                        className={inputClass}
                      />
                    </div>

                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        required
                        checked={confirmed}
                        onChange={(event) => setConfirmed(event.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-purple-600"
                      />
                      <span className="text-sm leading-relaxed text-amber-100">
                        I confirm this customer status change.
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </fieldset>

            {/* FORM VALIDATION */}

            {!fieldsValid && (
              <p role="alert" className="text-xs text-red-300">
                Review the entered information and field length requirements.
              </p>
            )}

            {/* UNSAVED CHANGES INDICATOR */}

            <div aria-live="polite" className="text-xs">
              {hasChanges ? (
                <p className="text-amber-300">Unsaved changes</p>
              ) : (
                <p className="text-gray-400">No unsaved changes</p>
              )}
            </div>

            {/* SAVE AND RESET CONTROLS */}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={!hasChanges || pending}
                onClick={resetDraft}
                className={secondaryButton}
              >
                <RotateCcw size={17} aria-hidden="true" />
                Reset Changes
              </button>

              <button
                type="submit"
                disabled={!canSave}
                aria-busy={pending}
                className={primaryButton}
              >
                {pending ? (
                  <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Save size={18} aria-hidden="true" />
                )}
                {pending ? "Saving Customer..." : "Save Customer"}
              </button>
            </div>

            {state.status === "error" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => window.location.reload()}
                className="text-sm font-medium text-purple-300 hover:underline"
              >
                Refresh latest customer information
              </button>
            )}
          </form>
        )}

        {/* SECURITY NOTICE */}

        <div className="flex items-start gap-2 border-t border-[#35303f] pt-4">
          <ShieldCheck size={17} className="shrink-0 text-green-300" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-gray-400">
            Customer changes require authorized owner access
            and MFA verification. Successful edits are recorded
            in the private customer change history.
            Historical order information and marketing consent
            are not modified by this form.
          </p>
        </div>
      </div>
    </section>
  );
}
