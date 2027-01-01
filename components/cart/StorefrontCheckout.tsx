
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FormEvent, HTMLInputTypeAttribute } from "react";
import Link from "next/link";
import Image from "next/image";

import {
  ShoppingBag, Truck, MapPin, LockKeyhole,
  RefreshCw, AlertCircle, Loader2,
} from "lucide-react";

import CheckoutTurnstile from "@/components/cart/CheckoutTurnstile";
import { useStorefrontCart } from "@/lib/commerce/storefront-cart";
import { US_STATES, validateCheckoutDetails } from "@/lib/commerce/checkout-validation";

import type {
  CheckoutContact,
  CheckoutShippingAddress,
  FulfillmentMethod,
  CheckoutErrors,
} from "@/lib/commerce/checkout-validation";

import type { StorefrontConfiguration } from "@/lib/commerce/storefront-config";

const ORDER_REFERENCE_PATTERN =
  /^PL-(?:[A-F0-9]{32}|[1-9][0-9]{3,18})$/;

interface CartItem {
  sku: string;
  quantity: number;
}

interface QuoteItem extends CartItem {
  name: string | null;
  slug: string | null;
  image_path: string | null;
  available: boolean;
  unit_price_cents: number | null;
  line_total_cents: number | null;
}

interface CheckoutQuote {
  currency: "USD";
  items: QuoteItem[];
  fulfillment: FulfillmentMethod;
  subtotal_cents: number;
  shipping_cents: number | null;
  discount_cents: number;
  tax_cents: number | null;
  estimated_total_cents: number | null;
  final_total_cents: number | null;
  all_items_available: boolean;
  checkout_enabled: boolean;
}

interface QuoteResult {
  key: string;
  quote: CheckoutQuote | null;
  error: string;
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  type?: HTMLInputTypeAttribute;
  autoComplete?: string;
  inputMode?: "text" | "email" | "tel" | "numeric";
  maxLength: number;
  optional?: boolean;
  error?: string;
}

interface SubmissionAttempt {
  requestId: string;
  fingerprint: string;
}

type SessionStatus = "loading" | "ready" | "error";

const sectionClass =
  "min-w-0 space-y-5 rounded-2xl border border-[#493064] bg-[#171021] p-4 sm:p-6";

const inputClass =
  "min-h-12 w-full min-w-0 rounded-xl border border-[#493064] bg-[#100c17] px-3 py-3 text-base text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-60";

const primaryButton =
  "flex min-h-14 w-full items-center justify-center gap-2 touch-manipulation rounded-xl bg-gradient-to-r from-[#6500ff] to-[#8b12cf] px-4 py-4 text-base font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function subscribeHydration() {
  return () => {};
}

function clientSnapshot() {
  return true;
}

function serverSnapshot() {
  return false;
}

function money(cents: number | null | undefined) {
  return cents == null ? "Not calculated" : formatter.format(cents / 100);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function validMoney(value: unknown): value is number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0;
}

function nullableMoney(value: unknown) {
  return value === null || validMoney(value);
}

function nullableText(value: unknown) {
  return value === null || typeof value === "string";
}

function sortedCart(items: CartItem[]): CartItem[] {
  return items.map(({ sku, quantity }) => ({ sku, quantity }))
    .sort((a, b) => a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0);
}

function validQuoteItem(value: unknown): value is QuoteItem {
  if (!isRecord(value)) return false;

  if (
    typeof value.sku !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(value.sku) ||
    typeof value.quantity !== "number" ||
    !Number.isSafeInteger(value.quantity) ||
    value.quantity < 1 ||
    value.quantity > 99 ||
    !nullableText(value.name) ||
    !nullableText(value.slug) ||
    !nullableText(value.image_path) ||
    typeof value.available !== "boolean" ||
    !nullableMoney(value.unit_price_cents) ||
    !nullableMoney(value.line_total_cents)
  ) {
    return false;
  }

  if (value.available) {
    return validMoney(value.unit_price_cents) &&
      value.unit_price_cents > 0 &&
      validMoney(value.line_total_cents) &&
      value.line_total_cents === value.unit_price_cents * value.quantity;
  }

  return value.unit_price_cents === null && value.line_total_cents === null;
}

function validQuote(
  value: unknown,
  requestedItems: CartItem[],
  fulfillment: FulfillmentMethod
): value is CheckoutQuote {
  if (
    !isRecord(value) ||
    value.currency !== "USD" ||
    value.fulfillment !== fulfillment ||
    !Array.isArray(value.items) ||
    value.items.length !== requestedItems.length ||
    !value.items.every(validQuoteItem) ||
    !validMoney(value.subtotal_cents) ||
    !validMoney(value.discount_cents) ||
    !nullableMoney(value.shipping_cents) ||
    !nullableMoney(value.tax_cents) ||
    !nullableMoney(value.estimated_total_cents) ||
    !nullableMoney(value.final_total_cents) ||
    typeof value.all_items_available !== "boolean" ||
    typeof value.checkout_enabled !== "boolean"
  ) {
    return false;
  }

  const records = value.items as QuoteItem[];

  if (
    new Set(records.map((item) => item.sku)).size !== records.length ||
    !requestedItems.every((item) => records.some((record) =>
      record.sku === item.sku && record.quantity === item.quantity
    ))
  ) {
    return false;
  }

  const subtotal = records.reduce(
    (sum, item) => sum + (item.line_total_cents ?? 0), 0
  );

  if (
    !Number.isSafeInteger(subtotal) ||
    subtotal !== value.subtotal_cents ||
    value.discount_cents > subtotal
  ) {
    return false;
  }

  const allAvailable =
    records.length > 0 && records.every((item) => item.available);

  if (allAvailable !== value.all_items_available) return false;

  if (!allAvailable) {
    return value.shipping_cents === null &&
      value.estimated_total_cents === null &&
      value.final_total_cents === null;
  }

  if (
    !validMoney(value.shipping_cents) ||
    (fulfillment === "pickup" && value.shipping_cents !== 0)
  ) {
    return false;
  }

  const estimate = subtotal - value.discount_cents + value.shipping_cents;

  if (
    !Number.isSafeInteger(estimate) ||
    estimate !== value.estimated_total_cents
  ) {
    return false;
  }

  if (value.final_total_cents !== null) {
    return validMoney(value.tax_cents) &&
      value.final_total_cents === estimate + value.tax_cents;
  }

  return true;
}

function safeImagePath(value: string | null | undefined): string | null {
  if (!value) return null;

  return (
    /^\/images\/products\/[a-z0-9_-]+\.(webp|png|jpg|jpeg)$/i.test(value) ||
    /^\/api\/catalog-media\/image\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
  ) ? value : null;
}

function CheckoutField({
  id, label, value, placeholder, onChange,
  type = "text", autoComplete, inputMode,
  maxLength, optional = false, error,
}: FieldProps) {
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-gray-300">
        {label}{optional && " (Optional)"}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        required={!optional}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass + (error ? " !border-red-500" : "")}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-red-300">{error}</p>
      )}
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-gray-300">{label}</span>
      <span className="text-right font-medium tabular-nums text-white">
        {value}
      </span>
    </div>
  );
}

export default function StorefrontCheckout({
  configuration,
}: {
  configuration: StorefrontConfiguration | null;
}) {
  const hydrated = useSyncExternalStore(
    subscribeHydration, clientSnapshot, serverSnapshot
  );

  const { items, itemCount, clearCart } = useStorefrontCart();

  const [fulfillment, setFulfillment] = useState<FulfillmentMethod>("shipping");

  const [contact, setContact] = useState<CheckoutContact>({
    email: "", first_name: "", last_name: "", phone: "",
  });

  const [address, setAddress] = useState<CheckoutShippingAddress>({
    address1: "", address2: "", city: "",
    state: "", postal_code: "", country: "US",
  });

  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<QuoteResult | null>(null);

  const [securityToken, setSecurityToken] = useState<{
    key: string;
    token: string;
  } | null>(null);

  const [securityReset, setSecurityReset] = useState(0);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("loading");
  const [sessionRetry, setSessionRetry] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<CheckoutErrors>({});
  const [confirmationUncertain, setConfirmationUncertain] = useState(false);

  const submissionLock = useRef(false);
  const attemptRef = useRef<SubmissionAttempt | null>(null);

  const currentCartKey = JSON.stringify(sortedCart(items));
  const latestCartRef = useRef(currentCartKey);

  useEffect(() => {
    latestCartRef.current = currentCartKey;
  }, [currentCartKey]);

  const hasItems = items.length > 0;
  const configurationAvailable = configuration !== null;

  const requestModeAvailable =
    configuration?.live_checkout_enabled === false &&
    configuration.discounts_enabled === false;

  const selectedFulfillment =
    fulfillment === "pickup" && !configuration?.local_pickup_enabled
      ? "shipping"
      : fulfillment;

  const requestBody = JSON.stringify({
    items: sortedCart(items),
    fulfillment: selectedFulfillment,
  });

  const requestKey = `${retry}:${requestBody}`;

  const quote = hasItems && result?.key === requestKey ? result.quote : null;
  const requestError = hasItems && result?.key === requestKey ? result.error : "";

  const loading = hydrated && hasItems &&
    configurationAvailable && result?.key !== requestKey;

  const cartReady =
    hydrated &&
    hasItems &&
    configurationAvailable &&
    !loading &&
    !requestError &&
    quote?.all_items_available === true &&
    quote.estimated_total_cents !== null &&
    quote.discount_cents === 0;

  const turnstileToken =
    cartReady && securityToken?.key === requestKey
      ? securityToken.token
      : null;

  const detailsLocked = submitting || confirmationUncertain;

  const canCheckout =
    requestModeAvailable &&
    sessionStatus === "ready" &&
    cartReady &&
    accepted &&
    Boolean(turnstileToken) &&
    !submitting;

  useEffect(() => {
    if (!hydrated || !requestModeAvailable || !hasItems) return;

    const controller = new AbortController();

    async function initializeCheckout() {
      try {
        const response = await fetch("/api/storefront-orders", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        const data: unknown = await response.json();

        if (
          !response.ok ||
          !isRecord(data) ||
          data.success !== true ||
          data.order_requests_enabled !== true ||
          data.payment_checkout_enabled !== false
        ) {
          throw new Error("Checkout session unavailable.");
        }

        if (!controller.signal.aborted) setSessionStatus("ready");
      } catch {
        if (!controller.signal.aborted) setSessionStatus("error");
      }
    }

    void initializeCheckout();
    return () => controller.abort();
  }, [hydrated, hasItems, requestModeAvailable, sessionRetry]);

  useEffect(() => {
    if (!hasItems || !configurationAvailable) return;

    const controller = new AbortController();

    async function refreshQuote() {
      try {
        const request = JSON.parse(requestBody) as {
          items: CartItem[];
          fulfillment: FulfillmentMethod;
        };

        const response = await fetch("/api/storefront-cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) throw new Error("Quote unavailable.");

        const data: unknown = await response.json();

        if (!validQuote(data, request.items, request.fulfillment)) {
          throw new Error("Invalid quote.");
        }

        if (!controller.signal.aborted) {
          setResult({ key: requestKey, quote: data, error: "" });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            quote: null,
            error: "Unable to refresh your order summary.",
          });
        }
      }
    }

    void refreshQuote();
    return () => controller.abort();
  }, [requestBody, requestKey, hasItems, configurationAvailable]);

  function handleTokenChange(token: string | null) {
    if (!token) {
      setSecurityToken((current) =>
        current?.key === requestKey ? null : current
      );
      return;
    }

    setSecurityToken({ key: requestKey, token });
  }

  function resetSecurity() {
    setSecurityToken(null);
    setSecurityReset((value) => value + 1);
  }

  function clearFieldError(key: string) {
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function updateContact(field: keyof CheckoutContact, value: string) {
    if (detailsLocked) return;
    setContact((current) => ({ ...current, [field]: value }));
    clearFieldError(`contact.${field}`);
    setSubmissionError("");
  }

  function updateAddress(
    field: Exclude<keyof CheckoutShippingAddress, "country">,
    value: string
  ) {
    if (detailsLocked) return;
    setAddress((current) => ({ ...current, [field]: value }));
    clearFieldError(`shipping_address.${field}`);
    setSubmissionError("");
  }

  function changeFulfillment(method: FulfillmentMethod) {
    if (detailsLocked || method === selectedFulfillment) return;
    setSecurityToken(null);
    setFulfillment(method);
    setFieldErrors({});
    setSubmissionError("");
  }

  function refreshSummary() {
    if (submitting) return;
    setSecurityToken(null);
    setRetry((value) => value + 1);
  }

  function retrySession() {
    if (submitting || confirmationUncertain) return;
    setSessionStatus("loading");
    setSessionRetry((value) => value + 1);
    setSubmissionError("");
    resetSecurity();
  }

  function displayAmount(value: number | null | undefined) {
    if (!hydrated) return "Loading...";
    if (!hasItems) return "$0.00";
    if (loading) return "Updating...";
    return money(value);
  }

  function showFieldErrors(errors: CheckoutErrors) {
    setFieldErrors(errors);
    const firstField = Object.keys(errors)[0];
    if (firstField) document.getElementById(firstField)?.focus();
  }

  async function submitCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      submissionLock.current ||
      !canCheckout ||
      !configuration ||
      !turnstileToken
    ) {
      return;
    }

    setSubmissionError("");
    setFieldErrors({});

    const validation = validateCheckoutDetails({
      contact,
      fulfillment: selectedFulfillment,
      shipping_address: selectedFulfillment === "shipping" ? address : null,
    }, {
      localPickupEnabled: configuration.local_pickup_enabled,
    });

    if (!validation.success) {
      showFieldErrors(validation.errors);
      setSubmissionError("Please correct the highlighted checkout fields.");
      return;
    }

    const orderPayload = {
      items: sortedCart(items),
      contact: validation.data.contact,
      fulfillment: validation.data.fulfillment,
      shipping_address: validation.data.shipping_address,
      accept_nonbinding_request: true,
    };

    const fingerprint = JSON.stringify(orderPayload);

    if (
      confirmationUncertain &&
      attemptRef.current?.fingerprint !== fingerprint
    ) {
      setSubmissionError(
        "The previous submission has not been confirmed. Restore the original cart before retrying."
      );
      return;
    }

    if (!attemptRef.current || attemptRef.current.fingerprint !== fingerprint) {
      attemptRef.current = {
        requestId: crypto.randomUUID(),
        fingerprint,
      };
    }

    const requestId = attemptRef.current.requestId;
    const submittedCartKey = JSON.stringify(orderPayload.items);

    submissionLock.current = true;
    setSubmitting(true);

    let navigating = false;

    try {
      const response = await fetch("/api/storefront-orders", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_id: requestId,
          ...orderPayload,
          turnstile_token: turnstileToken,
        }),
      });

      const data: unknown = await response.json();

      if (response.status >= 500) {
        setConfirmationUncertain(true);
        setSubmissionError(
          "Your submission could not be confirmed. Complete a new security verification and retry without changing your order details."
        );
        resetSecurity();
        return;
      }

      if (!response.ok) {
        const errorData = isRecord(data) ? data : {};

        if (isRecord(errorData.field_errors)) {
          const errors: CheckoutErrors = {};

          for (const [key, value] of Object.entries(errorData.field_errors)) {
            if (typeof value === "string" && value.length <= 500) {
              errors[key] = value;
            }
          }

          setFieldErrors(errors);
        }

        setSubmissionError(
          typeof errorData.error === "string" && errorData.error.length <= 500
            ? errorData.error
            : "Unable to submit your order. Please review your information and try again."
        );

        if (
          errorData.code === "CHECKOUT_SESSION_REQUIRED" &&
          !confirmationUncertain
        ) {
          setSessionStatus("error");
        }

        resetSecurity();
        return;
      }

      if (
        !isRecord(data) ||
        data.success !== true ||
        typeof data.order_reference !== "string" ||
        !ORDER_REFERENCE_PATTERN.test(data.order_reference) ||
        (
          data.order_status !== "pending_review" &&
          data.order_status !== "cancelled"
        ) ||
        data.payment_required !== false ||
        data.redirect_to !== "/order-confirmation"
      ) {
        setConfirmationUncertain(true);
        setSubmissionError(
          "Your order confirmation could not be verified. Please retry using the same checkout information."
        );
        resetSecurity();
        return;
      }

      if (
        data.order_status === "pending_review" &&
        latestCartRef.current === submittedCartKey
      ) {
        try {
          clearCart();
        } catch {
          // Local storage failure must not interrupt confirmation.
        }
      }

      window.location.assign("/order-confirmation");
      navigating = true;

    } catch {
      setConfirmationUncertain(true);
      setSubmissionError(
        "The order response could not be received. Complete a new security verification and retry with the same checkout information."
      );
      resetSecurity();
    } finally {
      if (!navigating) {
        submissionLock.current = false;
        setSubmitting(false);
      }
    }
  }

  const displayedTotal =
    quote?.final_total_cents ?? quote?.estimated_total_cents;

  const finalTotalAvailable = quote?.final_total_cents != null;
  const floridaOrder = selectedFulfillment === "pickup" || address.state === "FL";

  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <aside className="min-w-0 lg:order-2 lg:sticky lg:top-6">
        <section className={sectionClass}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Order Summary</h2>
            {!detailsLocked && (
              <Link href="/cart" className="inline-flex min-h-11 items-center text-sm font-medium text-purple-300">
                Edit Cart
              </Link>
            )}
          </div>

          <p className="text-sm text-gray-400">
            {hydrated
              ? `${itemCount} ${itemCount === 1 ? "item" : "items"}`
              : "Loading cart..."}
          </p>

          {hydrated && !hasItems ? (
            <div className="flex flex-col items-center gap-3 border-y border-[#493064] py-6 text-center">
              <ShoppingBag size={36} className="text-purple-400" aria-hidden="true" />
              <p className="text-sm text-gray-400">Your cart is empty.</p>
              <Link href="/products" className="inline-flex min-h-11 items-center text-sm font-semibold text-purple-300">
                Browse Products
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const record = quote?.items.find((entry) => entry.sku === item.sku);
                const imagePath = safeImagePath(record?.image_path);

                return (
                  <article key={item.sku} className="flex min-w-0 items-start gap-3 border-b border-[#493064] pb-3">
                    <div className="relative flex h-16 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#21172f]">
                      {imagePath ? (
                        <Image
                          src={imagePath}
                          alt={record?.name ?? "Product"}
                          fill
                          sizes="56px"
                          unoptimized={imagePath.startsWith("/api/catalog-media/")}
                          className="object-contain p-1"
                        />
                      ) : (
                        <ShoppingBag size={23} className="text-purple-400" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold">
                        {record?.name ?? item.sku}
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        Quantity: {item.quantity}
                      </p>
                      {!loading && !record?.available && (
                        <p className="mt-1 text-xs text-amber-300">
                          Availability not confirmed
                        </p>
                      )}
                    </div>

                    <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                      {loading ? "..." : record?.line_total_cents != null
                        ? money(record.line_total_cents)
                        : "Unavailable"}
                    </span>
                  </article>
                );
              })}
            </div>
          )}

          {!configurationAvailable && (
            <p role="alert" className="text-sm text-red-300">
              Commerce configuration unavailable.
            </p>
          )}

          {requestError && (
            <div role="alert" className="space-y-2 rounded-xl border border-red-900 p-3">
              <p className="text-sm text-red-300">{requestError}</p>
              <button type="button" disabled={submitting} onClick={refreshSummary}
                className="flex min-h-11 items-center gap-2 text-sm font-semibold text-purple-300">
                <RefreshCw size={16} aria-hidden="true" />
                Refresh Summary
              </button>
            </div>
          )}

          {quote && !quote.all_items_available && (
            <p className="text-sm leading-relaxed text-amber-200">
              Remove unavailable items or adjust their quantities.
            </p>
          )}

          {configuration?.free_shipping_enabled &&
            configuration.free_shipping_threshold_cents !== null && (
              <p className="text-sm text-purple-300">
                Free shipping on qualifying orders of{" "}
                {money(configuration.free_shipping_threshold_cents)} or more.
              </p>
            )}

          <div aria-live="polite" className="space-y-4">
            <TotalRow
              label={quote && !quote.all_items_available ? "Available Items Subtotal" : "Subtotal"}
              value={displayAmount(quote?.subtotal_cents)}
            />
            <TotalRow label="Shipping" value={displayAmount(quote?.shipping_cents)} />

            {(quote?.discount_cents ?? 0) > 0 && (
              <TotalRow label="Discounts" value={"-" + money(quote?.discount_cents)} />
            )}

            <TotalRow
              label="Sales Tax"
              value={quote?.tax_cents != null ? money(quote.tax_cents) : "Pending review"}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#493064] pt-4">
              <div>
                <p className="font-bold">
                  {finalTotalAvailable ? "Order Total" : "Estimated Total"}
                </p>
                {!finalTotalAvailable && (
                  <p className="mt-1 text-xs text-gray-400">
                    No additional tax added to this estimate.
                  </p>
                )}
              </div>
              <p className="text-2xl font-bold tabular-nums text-purple-300">
                {displayAmount(displayedTotal)}
              </p>
            </div>

            {floridaOrder && (
              <p className="text-xs leading-relaxed text-gray-400">
                Florida product pricing includes applicable product sales tax.
                Final tax accounting and delivery charges are subject to review.
              </p>
            )}
          </div>

          <button type="button" disabled={loading || !hasItems || submitting}
            onClick={refreshSummary}
            className="flex min-h-11 items-center gap-2 text-sm font-medium text-purple-300 disabled:opacity-40">
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Refresh Order Summary
          </button>
        </section>
      </aside>

      <form method="post" autoComplete="on" noValidate
        onSubmit={submitCheckout} className="min-w-0 lg:order-1">

        <fieldset disabled={!hydrated || !hasItems} className="min-w-0 space-y-5">
          <legend className="sr-only">Guest Checkout</legend>

          <fieldset disabled={detailsLocked} className={sectionClass}>
            <legend className="sr-only">Contact Information</legend>
            <h2 className="text-xl font-bold">Contact Information</h2>

            <CheckoutField
              id="contact.email"
              label="Email Address"
              value={contact.email}
              placeholder="you@example.com"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={254}
              error={fieldErrors["contact.email"]}
              onChange={(value) => updateContact("email", value)}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <CheckoutField
                id="contact.first_name"
                label="First Name"
                value={contact.first_name}
                placeholder="First name"
                autoComplete="given-name"
                maxLength={100}
                error={fieldErrors["contact.first_name"]}
                onChange={(value) => updateContact("first_name", value)}
              />
              <CheckoutField
                id="contact.last_name"
                label="Last Name"
                value={contact.last_name}
                placeholder="Last name"
                autoComplete="family-name"
                maxLength={100}
                error={fieldErrors["contact.last_name"]}
                onChange={(value) => updateContact("last_name", value)}
              />
            </div>

            <CheckoutField
              id="contact.phone"
              label="Phone Number"
              value={contact.phone}
              placeholder="Phone number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={40}
              error={fieldErrors["contact.phone"]}
              onChange={(value) => updateContact("phone", value)}
            />
          </fieldset>

          <fieldset disabled={detailsLocked} className={sectionClass}>
            <legend className="sr-only">Fulfillment Method</legend>
            <h2 className="text-xl font-bold">Fulfillment Method</h2>

            <div className="min-w-0 space-y-3">
              <label className={
                "flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border p-3 " +
                (selectedFulfillment === "shipping"
                  ? "border-purple-600 bg-[#21172f]"
                  : "border-[#493064]")
              }>
                <input type="radio" name="fulfillment" value="shipping"
                  checked={selectedFulfillment === "shipping"}
                  onChange={() => changeFulfillment("shipping")}
                  className="h-5 w-5 shrink-0 accent-purple-500" />
                <Truck size={22} className="shrink-0 text-purple-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Shipping</p>
                  <p className="text-xs text-gray-400">Standard delivery</p>
                </div>
                <span className="shrink-0 text-sm font-semibold">
                  {configuration ? money(
                    selectedFulfillment === "shipping" && quote?.shipping_cents != null
                      ? quote.shipping_cents
                      : configuration.shipping_base_cents
                  ) : "Unavailable"}
                </span>
              </label>

              <label className={
                "flex min-h-16 items-center gap-3 rounded-xl border p-3 " +
                (selectedFulfillment === "pickup"
                  ? "border-purple-600 bg-[#21172f]"
                  : "border-[#493064]")
              }>
                <input type="radio" name="fulfillment" value="pickup"
                  disabled={!configuration?.local_pickup_enabled}
                  checked={selectedFulfillment === "pickup"}
                  onChange={() => changeFulfillment("pickup")}
                  className="h-5 w-5 shrink-0 accent-purple-500" />
                <MapPin size={22} className="shrink-0 text-purple-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Local Pickup</p>
                  <p className="text-xs text-gray-400">
                    {configuration?.local_pickup_enabled
                      ? "Broward County, Florida"
                      : "Currently unavailable"}
                  </p>
                </div>
                <span className="text-right text-xs font-semibold">
                  {configuration?.local_pickup_enabled ? "Free" : "Unavailable"}
                </span>
              </label>
            </div>

            {fieldErrors.fulfillment && (
              <p role="alert" className="text-xs text-red-300">{fieldErrors.fulfillment}</p>
            )}

            {selectedFulfillment === "pickup" && (
              <p className="text-xs leading-relaxed text-gray-400">
                Pickup location and instructions will be confirmed separately.
              </p>
            )}
          </fieldset>

          {selectedFulfillment === "shipping" && (
            <fieldset disabled={detailsLocked} className={sectionClass}>
              <legend className="sr-only">Shipping Address</legend>
              <h2 className="text-xl font-bold">Shipping Address</h2>

              <CheckoutField
                id="shipping_address.address1"
                label="Street Address"
                value={address.address1}
                placeholder="Street address"
                autoComplete="shipping address-line1"
                maxLength={200}
                error={fieldErrors["shipping_address.address1"]}
                onChange={(value) => updateAddress("address1", value)}
              />
              <CheckoutField
                id="shipping_address.address2"
                label="Apartment / Suite"
                value={address.address2}
                placeholder="Apartment, suite or unit"
                autoComplete="shipping address-line2"
                maxLength={200}
                optional
                error={fieldErrors["shipping_address.address2"]}
                onChange={(value) => updateAddress("address2", value)}
              />
              <CheckoutField
                id="shipping_address.city"
                label="City"
                value={address.city}
                placeholder="City"
                autoComplete="shipping address-level2"
                maxLength={100}
                error={fieldErrors["shipping_address.city"]}
                onChange={(value) => updateAddress("city", value)}
              />

              <div className="grid gap-3 min-[380px]:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <label htmlFor="shipping_address.state"
                    className="block text-sm font-medium text-gray-300">
                    State
                  </label>
                  <select
                    id="shipping_address.state"
                    value={address.state}
                    autoComplete="shipping address-level1"
                    required
                    aria-invalid={Boolean(fieldErrors["shipping_address.state"])}
                    aria-describedby={fieldErrors["shipping_address.state"]
                      ? "shipping-state-error" : undefined}
                    onChange={(event) => updateAddress("state", event.target.value)}
                    className={inputClass + (fieldErrors["shipping_address.state"] ? " !border-red-500" : "")}
                  >
                    <option value="">Select state</option>
                    {US_STATES.map((state) => (
                      <option key={state.code} value={state.code}>{state.name}</option>
                    ))}
                  </select>

                  {fieldErrors["shipping_address.state"] && (
                    <p id="shipping-state-error" className="text-xs text-red-300">
                      {fieldErrors["shipping_address.state"]}
                    </p>
                  )}
                </div>

                <CheckoutField
                  id="shipping_address.postal_code"
                  label="ZIP Code"
                  value={address.postal_code}
                  placeholder="ZIP code"
                  inputMode="numeric"
                  autoComplete="shipping postal-code"
                  maxLength={10}
                  error={fieldErrors["shipping_address.postal_code"]}
                  onChange={(value) => updateAddress("postal_code", value)}
                />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-300">Country</p>
                <div className={inputClass}>United States</div>
              </div>
            </fieldset>
          )}

          <section className={sectionClass}>
            <div className="flex items-center gap-3">
              <LockKeyhole size={22} className="text-purple-400" aria-hidden="true" />
              <h2 className="text-xl font-bold">Payment</h2>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#493064] bg-[#100c17] p-4">
              <div>
                <p className="text-sm font-semibold">
                  {finalTotalAvailable ? "Order Total" : "Estimated Total"}
                </p>
                <p className="mt-1 text-xs text-gray-400">No payment collected now</p>
              </div>
              <p className="text-2xl font-bold tabular-nums text-purple-300">
                {displayAmount(displayedTotal)}
              </p>
            </div>

            {!requestModeAvailable ? (
              <div id="checkout-availability" role="alert"
                className="rounded-lg border border-[#493064] bg-[#100c17] p-3">
                <p className="text-sm font-semibold text-gray-200">
                  Checkout is currently unavailable.
                </p>
              </div>
            ) : (
              <div id="checkout-availability"
                className="space-y-2 rounded-lg border border-[#493064] bg-[#100c17] p-3">
                <p className="text-sm font-semibold text-gray-200">
                  Manual Order Review
                </p>
                <p className="text-xs leading-relaxed text-gray-400">
                  Submit your order request for review. Availability and final
                  charges are subject to confirmation. No payment is required
                  at this time.
                </p>
              </div>
            )}

            {requestModeAvailable && (
              <label className="flex min-h-12 cursor-pointer items-start gap-3">
                <input type="checkbox" checked={accepted} disabled={detailsLocked}
                  onChange={(event) => setAccepted(event.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-purple-600" />
                <span className="text-xs leading-relaxed text-gray-300">
                  I understand that this is an unpaid order request subject
                  to manual review and confirmation.
                </span>
              </label>
            )}

            {requestModeAvailable && sessionStatus === "loading" && (
              <div role="status" className="flex items-center gap-2 text-xs text-gray-400">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Preparing secure checkout...
              </div>
            )}

            {requestModeAvailable && sessionStatus === "error" && (
              <div role="alert" className="space-y-2 rounded-lg border border-red-900 p-3">
                <p className="text-sm text-red-300">
                  Unable to initialize your checkout session.
                </p>
                {!confirmationUncertain && (
                  <button type="button" onClick={retrySession} disabled={submitting}
                    className="flex min-h-11 items-center gap-2 text-sm font-semibold text-purple-300">
                    <RefreshCw size={16} aria-hidden="true" />
                    Retry Checkout Session
                  </button>
                )}
              </div>
            )}

            {submissionError && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-900 bg-[#26151e] p-3">
                <AlertCircle size={19} className="shrink-0 text-red-300" aria-hidden="true" />
                <p className="text-sm leading-relaxed text-red-200">{submissionError}</p>
              </div>
            )}

            {confirmationUncertain && (
              <p className="text-xs leading-relaxed text-amber-200">
                Keep this page open and retry using the same checkout information.
                Your original request reference will be reused to avoid duplicate orders.
              </p>
            )}

            <div className="space-y-3">
              {cartReady && requestModeAvailable && (
                <CheckoutTurnstile
                  key={requestKey}
                  onTokenChange={handleTokenChange}
                  resetKey={securityReset}
                />
              )}

              <button type="submit" disabled={!canCheckout}
                aria-busy={submitting}
                aria-describedby="checkout-availability"
                className={primaryButton}>
                {submitting ? (
                  <>
                    <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                    Submitting Order...
                  </>
                ) : "Checkout"}
              </button>
            </div>

            <div className="flex items-center justify-center gap-2">
              <LockKeyhole size={14} className="shrink-0 text-purple-300" aria-hidden="true" />
              <p className="text-xs text-gray-400">Secure checkout</p>
            </div>
          </section>
        </fieldset>
      </form>
    </div>
  );
}
