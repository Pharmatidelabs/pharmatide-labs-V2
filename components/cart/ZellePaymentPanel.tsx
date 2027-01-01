
"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Clock,
  Loader2,
  AlertCircle,
} from "lucide-react";

import {
  declareOrderPayment,
  getPaymentDeclarationStatus,
} from "@/app/order-confirmation/payment-actions";

import type {
  PaymentDeclarationResult,
} from "@/app/order-confirmation/payment-actions";

interface PaymentPanelProps {
  orderReference: string;
  totalCents: number;
  recipientEmail: string;
}

const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function CopyField({
  label,
  value,
  copyValue,
}: {
  label: string;
  value: string;
  copyValue?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copyValue ?? value);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <p className="text-xs font-medium uppercase tracking-wider text-purple-200">
        {label}
      </p>

      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-[#493064] bg-[#171021] p-3">
        <p className="min-w-0 flex-1 select-all break-all font-mono text-sm font-medium text-white">
          {value}
        </p>

        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ${label}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#493064] bg-[#302044] px-3 text-xs font-medium text-purple-200"
        >
          {copied ? (
            <>
              <Check size={15} aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy size={15} aria-hidden="true" />
              Copy
            </>
          )}
        </button>
      </div>

      {copyFailed && (
        <p role="status" className="text-xs text-amber-200">
          Select and copy the value manually.
        </p>
      )}
    </div>
  );
}

export default function ZellePaymentPanel({
  orderReference,
  totalCents,
  recipientEmail,
}: PaymentPanelProps) {
  const [payment, setPayment] =
    useState<PaymentDeclarationResult | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const submissionLock = useRef(false);

  useEffect(() => {
    let active = true;

    getPaymentDeclarationStatus(orderReference)
      .then((result) => {
        if (active) setPayment(result);
      })
      .catch(() => {
        if (active) {
          setPayment({
            status: "unavailable",
            message: "Unable to retrieve payment status.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [orderReference]);

  async function handlePaymentDeclaration() {
    if (
      submissionLock.current ||
      payment?.status !== "awaiting"
    ) {
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);

    try {
      const result = await declareOrderPayment(orderReference);
      setPayment(result);
    } catch {
      setPayment({
        status: "unavailable",
        message: "Your declaration could not be confirmed. Refresh your order to check its status.",
      });
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-[#493064] bg-[#171021] p-4 sm:p-6">

      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-purple-300">
          Accepted Payment Method
        </p>

        <h2 className="text-2xl font-bold text-white">
          Zelle
        </h2>
      </header>

      {!payment ? (
        <div role="status" className="flex items-center gap-2 text-sm text-gray-400">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          Checking payment status...
        </div>

      ) : payment.status === "declared" ? (

        <div role="status" className="space-y-4 rounded-xl border border-[#685025] bg-[#352a16] p-4">

          <div className="flex items-center gap-3">
            <Clock size={24} className="shrink-0 text-amber-300" aria-hidden="true" />
            <h3 className="font-semibold text-amber-200">
              Awaiting Payment Verification
            </h3>
          </div>

          <p className="text-sm leading-relaxed text-amber-100">
            Your payment declaration has been recorded.
            Your order will be processed after payment
            has been received and manually verified.
          </p>

          <CopyField
            label="Order Reference"
            value={orderReference}
          />

          {payment.declaredAt && (
            <p className="text-xs text-gray-300">
              Recorded:{" "}
              {new Date(payment.declaredAt).toLocaleString(
                "en-US",
                { timeZone: "America/New_York" }
              )} ET
            </p>
          )}

          <p className="text-xs font-medium text-amber-200">
            Do not send another payment. Save a screenshot
            of your order for your records.
          </p>

        </div>

      ) : payment.status === "unavailable" ? (

        <div role="alert" className="space-y-3 rounded-xl border border-[#685025] bg-[#352a16] p-4">

          <div className="flex items-start gap-2">
            <AlertCircle size={20} className="shrink-0 text-amber-300" aria-hidden="true" />

            <p className="text-sm text-amber-200">
              {payment.message}
            </p>
          </div>

          <p className="text-xs text-amber-100">
            Do not send another payment if you have already paid.
          </p>

          <a
            href="/order-confirmation"
            className="flex min-h-12 items-center justify-center rounded-xl border border-purple-500 px-4 text-sm font-semibold text-purple-200"
          >
            Refresh Order Status
          </a>

        </div>

      ) : (

        <div className="min-w-0 space-y-5 rounded-2xl border border-[#493064] bg-[#100c17] p-4 sm:p-6">

          <h3 className="text-lg font-bold text-white">
            Complete Your Payment
          </h3>

          <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-gray-200">
            <li>
              Open Zelle through your participating bank or credit union.
            </li>
            <li>
              Verify the recipient matches the authorized
              Pharmatide Labs business account.
            </li>
            <li>
              Send the exact order amount and include your
              order number in the payment memo.
            </li>
            <li>
              Return to this page and click I Sent Payment
              after completing your payment.
            </li>
          </ol>

          <CopyField
            label="Zelle Email"
            value={recipientEmail}
          />

          <CopyField
            label="Exact Amount"
            value={formatter.format(totalCents / 100)}
            copyValue={(totalCents / 100).toFixed(2)}
          />

          <CopyField
            label="Payment Memo"
            value={orderReference}
          />

          <button
            type="button"
            disabled={submitting}
            onClick={handlePaymentDeclaration}
            aria-busy={submitting}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6500ff] to-[#8b12cf] px-4 py-4 text-base font-semibold text-white hover:brightness-110 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 size={19} className="animate-spin" aria-hidden="true" />
                Recording Payment Declaration...
              </>
            ) : (
              "I Sent Payment"
            )}
          </button>

          <p className="text-center text-xs leading-relaxed text-gray-400">
            Clicking I Sent Payment does not verify receipt
            of funds. All payments are manually verified
            before fulfillment.
          </p>

        </div>
      )}
    </section>
  );
}
