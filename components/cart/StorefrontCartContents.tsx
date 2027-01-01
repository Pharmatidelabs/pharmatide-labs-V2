
"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

import {
  ShoppingBag,
  Minus,
  Plus,
  Trash2,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import { useStorefrontCart } from "@/lib/commerce/storefront-cart";

type AvailabilityReason =
  | "not_eligible"
  | "inventory_unknown"
  | "out_of_stock"
  | "quantity_exceeds_stock"
  | null;

interface CartSelection {
  sku: string;
  quantity: number;
}

interface ResolvedItem {
  sku: string;
  quantity: number;
  available: boolean;
  name: string | null;
  slug: string | null;
  image_path: string | null;
  unit_price_cents: number | null;
  line_total_cents: number | null;
  max_cart_quantity: number;
  availability_reason: AvailabilityReason;
}

interface CartQuote {
  currency: "USD";
  items: ResolvedItem[];
  subtotal_cents: number;
  shipping_cents: number | null;
  discount_cents: number;
  tax_cents: null;
  estimated_total_cents: number | null;
  final_total_cents: null;
  all_items_available: boolean;
  checkout_enabled: false;
}

interface QuoteState {
  key: string;
  quote: CartQuote | null;
  error: string;
}

const MAX_CART_QUANTITY = 99;

const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function money(cents: number) {
  return formatter.format(cents / 100);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function validMoney(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function nullableMoney(value: unknown): value is number | null {
  return value === null || validMoney(value);
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function safeImage(value: unknown): value is string {
  if (typeof value !== "string") return false;

  return (
    /^\/images\/products\/[a-z0-9_-]+\.(webp|png|jpg|jpeg)$/i.test(value) ||
    /^\/api\/catalog-media\/image\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
  );
}

function validQuote(
  value: unknown,
  selections: CartSelection[]
): value is CartQuote {
  if (!isObject(value)) return false;

  const quote = value;

  if (
    quote.currency !== "USD" ||
    !Array.isArray(quote.items) ||
    quote.items.length !== selections.length ||
    !validMoney(quote.subtotal_cents) ||
    !nullableMoney(quote.shipping_cents) ||
    !validMoney(quote.discount_cents) ||
    !nullableMoney(quote.estimated_total_cents) ||
    quote.tax_cents !== null ||
    quote.final_total_cents !== null ||
    quote.checkout_enabled !== false ||
    typeof quote.all_items_available !== "boolean" ||
    quote.discount_cents > quote.subtotal_cents
  ) {
    return false;
  }

  const selected = new Map(
    selections.map((item) => [item.sku, item.quantity] as const)
  );

  const seen = new Set<string>();
  let subtotal = 0;
  let allAvailable = quote.items.length > 0;

  for (const item of quote.items) {
    if (
      !isObject(item) ||
      typeof item.sku !== "string" ||
      seen.has(item.sku) ||
      !selected.has(item.sku) ||
      typeof item.quantity !== "number" ||
      item.quantity !== selected.get(item.sku) ||
      typeof item.available !== "boolean" ||
      !nullableString(item.name) ||
      !nullableString(item.slug) ||
      !nullableString(item.image_path) ||
      !validMoney(item.max_cart_quantity) ||
      item.max_cart_quantity > MAX_CART_QUANTITY
    ) {
      return false;
    }

    if (
      item.slug !== null &&
      !/^[a-z0-9][a-z0-9-]*$/.test(item.slug)
    ) {
      return false;
    }

    if (item.image_path !== null && !safeImage(item.image_path)) {
      return false;
    }

    seen.add(item.sku);

    if (item.available) {
      if (
        item.availability_reason !== null ||
        item.quantity > item.max_cart_quantity ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        typeof item.slug !== "string" ||
        !validMoney(item.unit_price_cents) ||
        item.unit_price_cents === 0 ||
        !validMoney(item.line_total_cents) ||
        item.line_total_cents !==
          item.unit_price_cents * item.quantity
      ) {
        return false;
      }

      subtotal += item.line_total_cents;

      if (!Number.isSafeInteger(subtotal)) return false;
    } else {
      allAvailable = false;

      if (
        item.unit_price_cents !== null ||
        item.line_total_cents !== null
      ) {
        return false;
      }

      switch (item.availability_reason) {
        case "not_eligible":
        case "inventory_unknown":
        case "out_of_stock":
          if (item.max_cart_quantity !== 0) return false;
          break;

        case "quantity_exceeds_stock":
          if (
            item.max_cart_quantity < 1 ||
            item.quantity <= item.max_cart_quantity
          ) {
            return false;
          }
          break;

        default:
          return false;
      }
    }
  }

  if (
    subtotal !== quote.subtotal_cents ||
    allAvailable !== quote.all_items_available
  ) {
    return false;
  }

  if (quote.items.length === 0) {
    return (
      quote.shipping_cents === 0 &&
      quote.estimated_total_cents === 0
    );
  }

  if (allAvailable) {
    if (quote.shipping_cents === null) return false;

    const expected =
      subtotal - quote.discount_cents + quote.shipping_cents;

    if (
      !Number.isSafeInteger(expected) ||
      quote.estimated_total_cents !== expected
    ) {
      return false;
    }
  } else if (
    quote.shipping_cents !== null ||
    quote.estimated_total_cents !== null
  ) {
    return false;
  }

  return true;
}

function availabilityMessage(product: ResolvedItem): string | null {
  switch (product.availability_reason) {
    case "not_eligible":
      return "Currently unavailable.";

    case "inventory_unknown":
      return "Stock could not be confirmed.";

    case "out_of_stock":
      return "Out of stock.";

    case "quantity_exceeds_stock":
      return (
        `Only ${product.max_cart_quantity} ` +
        `unit${product.max_cart_quantity === 1 ? "" : "s"} available.`
      );

    default:
      return null;
  }
}

const quantityButton =
  "flex h-11 w-11 shrink-0 items-center justify-center " +
  "text-purple-300 hover:bg-purple-500/10 " +
  "focus-visible:ring-2 focus-visible:ring-purple-400 disabled:opacity-30";

function CartProductImage({
  path,
  name,
}: {
  path: string | null | undefined;
  name: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="relative flex h-[80px] w-[68px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#21172f] sm:h-24 sm:w-20">
      {safeImage(path) && !failed ? (
        <Image
          src={path}
          alt={name}
          fill
          sizes="80px"
          unoptimized={path.startsWith("/api/catalog-media/")}
          onError={() => setFailed(true)}
          className="object-contain p-1"
        />
      ) : (
        <ShoppingBag
          size={26}
          className="text-purple-400"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

function SummaryRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-gray-400">{label}</span>
      <span className="text-right font-medium tabular-nums text-white">
        {value}
      </span>
    </div>
  );
}

export default function StorefrontCartContents() {
  const {
    items,
    updateQuantity,
    removeItem,
    clearCart,
  } = useStorefrontCart();

  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<QuoteState | null>(null);

  const requestBody = JSON.stringify({
    items,
    fulfillment: "shipping",
  });

  const requestKey = `${retry}:${requestBody}`;
  const hasItems = items.length > 0;

  const quote =
    result?.key === requestKey ? result.quote : null;

  const requestError =
    result?.key === requestKey ? result.error : "";

  const loading = hasItems && result?.key !== requestKey;

  useEffect(() => {
    if (!hasItems) return;

    const controller = new AbortController();

    async function loadQuote() {
      try {
        const response = await fetch("/api/storefront-cart", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: requestBody,
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Cart information unavailable.");
        }

        const data: unknown = await response.json();
        const requestedItems =
          JSON.parse(requestBody).items as CartSelection[];

        if (!validQuote(data, requestedItems)) {
          throw new Error("Invalid cart information.");
        }

        if (!controller.signal.aborted) {
          setResult({
            key: requestKey,
            quote: data,
            error: "",
          });
        }
      } catch {
        if (controller.signal.aborted) return;

        setResult({
          key: requestKey,
          quote: null,
          error: "Cart information could not be refreshed.",
        });
      }
    }

    void loadQuote();

    return () => controller.abort();
  }, [requestBody, requestKey, hasItems]);

  useEffect(() => {
    if (!hasItems) return;

    function refreshOnReturn() {
      if (document.visibilityState === "visible") {
        setRetry((value) => value + 1);
      }
    }

    document.addEventListener("visibilitychange", refreshOnReturn);

    return () => {
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [hasItems]);

  function changeQuantity(sku: string, quantity: number) {
    setError("");

    const current = items.find((item) => item.sku === sku);

    if (
      !current ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_CART_QUANTITY
    ) {
      setError("Invalid product quantity.");
      return;
    }

    if (quantity > current.quantity) {
      const resolved = quote?.items.find((item) => item.sku === sku);

      if (
        loading ||
        !resolved?.available ||
        quantity > resolved.max_cart_quantity
      ) {
        setError("The requested quantity is unavailable.");
        return;
      }
    }

    try {
      updateQuantity(sku, quantity);
      setRetry((value) => value + 1);
    } catch {
      setError("Unable to update your cart.");
    }
  }

  function remove(sku: string) {
    setError("");

    try {
      removeItem(sku);
      setRetry((value) => value + 1);
    } catch {
      setError("Unable to remove this item.");
    }
  }

  function handleClearCart() {
    setError("");

    try {
      clearCart();
      setRetry((value) => value + 1);
    } catch {
      setError("Unable to clear your cart.");
    }
  }

  function refreshCart() {
    setError("");
    setRetry((value) => value + 1);
  }

  function displayMoney(value: number | null | undefined) {
    if (loading) return "Updating...";

    return typeof value === "number" ? money(value) : "Pending";
  }

  if (!hasItems) {
    return (
      <section className="flex min-h-[240px] flex-col items-center justify-center gap-4 px-4 py-8 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#21172f]">
          <ShoppingBag
            size={38}
            strokeWidth={1.4}
            className="text-purple-400"
            aria-hidden="true"
          />
        </div>

        <h2 className="text-xl font-bold">
          Your cart is empty
        </h2>

        <p className="text-sm text-gray-400">
          Explore our product catalog.
        </p>

        <Link
          href="/products"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-purple-500 px-5 py-3 text-sm font-semibold text-purple-300"
        >
          View Products
        </Link>
      </section>
    );
  }

  const pricedItems =
    quote?.items.filter((item) => item.available) ?? [];

  const allAvailable = quote?.all_items_available === true;

  const hasEstimate =
    allAvailable &&
    quote !== null &&
    quote.estimated_total_cents !== null;

  return (
    <div className="min-w-0 space-y-4">
      {items.map((item) => {
        const product = quote?.items.find(
          (record) => record.sku === item.sku
        );

        // Retain descriptive metadata, never stale prices.
        const previousProduct = result?.quote?.items.find(
          (record) => record.sku === item.sku
        );

        const details =
          product ?? (loading ? previousProduct : undefined);

        const name = details?.name ?? item.sku;
        const imagePath = details?.image_path;
        const maximum = product?.max_cart_quantity ?? 0;

        const canIncrease =
          !loading &&
          product?.available === true &&
          item.quantity < maximum &&
          item.quantity < MAX_CART_QUANTITY;

        const message = product ? availabilityMessage(product) : null;

        return (
          <article
            key={item.sku}
            className="min-w-0 space-y-3 rounded-xl border border-[#493064] bg-[#171021] p-3 sm:p-4"
          >
            <div className="flex min-w-0 items-start gap-3">
              <CartProductImage
                key={`${item.sku}:${imagePath ?? ""}`}
                path={imagePath}
                name={name}
              />

              <div className="min-w-0 flex-1">
                {details?.slug ? (
                  <Link
                    href={`/products/${details.slug}`}
                    className="break-words text-sm font-semibold leading-snug text-white hover:text-purple-300"
                  >
                    {name}
                  </Link>
                ) : (
                  <p className="break-words text-sm font-semibold">
                    {name}
                  </p>
                )}

                {name !== item.sku && (
                  <p className="mt-1 break-all text-[11px] text-gray-400">
                    {item.sku}
                  </p>
                )}

                {product?.available &&
                product.unit_price_cents !== null ? (
                  <p className="mt-2 text-base font-bold text-purple-300">
                    {money(product.unit_price_cents)}
                  </p>
                ) : loading ? (
                  <p className="mt-2 text-xs text-gray-400">
                    Updating...
                  </p>
                ) : null}

                {product?.available && (
                  <p className="mt-1 text-xs font-medium text-green-300">
                    In stock
                  </p>
                )}
              </div>

              <button
                type="button"
                aria-label={`Remove ${name}`}
                onClick={() => remove(item.sku)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-red-500/10 hover:text-red-300"
              >
                <Trash2 size={18} />
              </button>
            </div>

            {message && (
              <div
                role="status"
                className="flex items-start gap-2 text-xs leading-relaxed text-amber-300"
              >
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-[#493064]">
                <button
                  type="button"
                  aria-label={`Decrease quantity for ${name}`}
                  disabled={item.quantity <= 1}
                  onClick={() =>
                    changeQuantity(item.sku, item.quantity - 1)
                  }
                  className={quantityButton}
                >
                  <Minus size={16} />
                </button>

                <span
                  aria-live="polite"
                  className="flex h-11 min-w-10 items-center justify-center border-x border-[#493064] text-sm font-semibold tabular-nums"
                >
                  {item.quantity}
                </span>

                <button
                  type="button"
                  aria-label={`Increase quantity for ${name}`}
                  disabled={!canIncrease}
                  onClick={() =>
                    changeQuantity(item.sku, item.quantity + 1)
                  }
                  className={quantityButton}
                >
                  <Plus size={16} />
                </button>
              </div>

              {product?.available &&
                product.line_total_cents !== null && (
                  <span className="break-words text-base font-bold tabular-nums text-white">
                    {money(product.line_total_cents)}
                  </span>
                )}
            </div>

            {product?.available && item.quantity >= maximum && (
              <p className="text-xs text-gray-400">
                Maximum available quantity selected.
              </p>
            )}

            {product?.availability_reason === "quantity_exceeds_stock" &&
              maximum > 0 && (
                <button
                  type="button"
                  onClick={() => changeQuantity(item.sku, maximum)}
                  className="min-h-11 w-full rounded-lg border border-purple-500 px-3 py-2 text-xs font-semibold text-purple-300 hover:bg-purple-500/10"
                >
                  Reduce Quantity to {maximum}
                </button>
              )}
          </article>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={refreshCart}
          className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-purple-300 disabled:opacity-40"
        >
          <RefreshCw
            size={16}
            className={loading ? "motion-safe:animate-spin" : ""}
          />
          Refresh Cart
        </button>

        <button
          type="button"
          onClick={handleClearCart}
          className="min-h-11 rounded-lg px-2 text-sm text-gray-400 hover:text-red-300"
        >
          Clear Cart
        </button>
      </div>

      {requestError && (
        <p
          role="alert"
          className="rounded-xl border border-red-900 p-4 text-sm text-red-300"
        >
          {requestError}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <section
        aria-label="Order pricing summary"
        aria-live="polite"
        aria-busy={loading}
        className="min-w-0 space-y-4 rounded-xl border border-[#493064] bg-[#171021] p-4"
      >
        <h2 className="text-lg font-bold">
          Order Summary
        </h2>

        <div className="space-y-3">
          <SummaryRow
            label={
              quote && !allAvailable && pricedItems.length > 0
                ? "Available Items Subtotal"
                : "Subtotal"
            }
            value={
              pricedItems.length > 0
                ? displayMoney(quote?.subtotal_cents)
                : loading
                  ? "Updating..."
                  : "Pending"
            }
          />

          <SummaryRow
            label="Shipping"
            value={displayMoney(quote?.shipping_cents)}
          />

          <SummaryRow
            label="Discount"
            value={displayMoney(quote?.discount_cents)}
          />

          <SummaryRow
            label="Additional Sales Tax"
            value="Pending review"
          />
        </div>

        {hasEstimate &&
          quote &&
          quote.estimated_total_cents !== null && (
            <div className="space-y-2 border-t border-[#493064] pt-4">
              <p className="text-sm font-semibold text-white">
                Estimated Total
              </p>
              <p className="break-words text-3xl font-bold tabular-nums text-purple-300">
                {money(quote.estimated_total_cents)}
              </p>
              <p className="text-xs leading-relaxed text-gray-400">
                Florida product pricing includes applicable product
                sales tax. Final tax accounting and delivery charges
                are subject to review.
              </p>
            </div>
          )}

        {quote && !allAvailable && (
          <p className="border-t border-[#493064] pt-3 text-xs leading-relaxed text-gray-400">
            A complete total cannot yet be calculated.
          </p>
        )}

        <div className="flex items-center gap-2 border-t border-[#493064] pt-3 text-xs leading-relaxed text-gray-400">
          <ShieldCheck
            size={18}
            className="shrink-0 text-purple-300"
            aria-hidden="true"
          />
          Order requests are subject to manual review.
          No payment is collected at checkout.
        </div>
      </section>
    </div>
  );
}
