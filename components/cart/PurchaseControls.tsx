"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  ShoppingBag,
  Plus,
  Minus,
  Check,
  PackageX,
  Loader2,
} from "lucide-react";

import {
  useStorefrontCart,
} from "@/lib/commerce/storefront-cart";

interface PurchaseControlsProps {
  sku: string;
  available?: boolean;
  maxCartQuantity?: number;
  compact?: boolean;
}

type StockStatus =
  | "loading"
  | "in_stock"
  | "out_of_stock"
  | "unknown"
  | "unavailable";

interface StockResult {
  status: StockStatus;
  maxQuantity: number;
}

type Reason =
  | "not_eligible"
  | "inventory_unknown"
  | "out_of_stock"
  | "quantity_exceeds_stock"
  | null;

interface Availability {
  available: boolean;
  reason: Reason;
  maxQuantity: number;
}

const MAX_QUANTITY = 99;

const SKU_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const INITIAL_STOCK: StockResult = {
  status: "loading",
  maxQuantity: 0,
};

const REASONS = [
  "not_eligible",
  "inventory_unknown",
  "out_of_stock",
  "quantity_exceeds_stock",
];

// One server request answers everything: the cart
// endpoint checks live inventory for the SKU. When an
// administrator sets inventory to 0 the server reports
// "out_of_stock" and the item can no longer be added.

async function getAvailability(
  sku: string,
  quantity: number,
  signal: AbortSignal
): Promise<Availability> {

  const response = await fetch(
    "/api/storefront-cart",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        items: [{ sku, quantity }],
        fulfillment: "shipping",
      }),

      cache: "no-store",
      signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      "Availability could not be confirmed."
    );
  }

  const data = await response.json();

  if (
    !data ||
    !Array.isArray(data.items) ||
    data.items.length !== 1
  ) {
    throw new Error(
      "Invalid cart information."
    );
  }

  const item = data.items[0];

  if (
    !item ||
    item.sku !== sku ||
    item.quantity !== quantity ||
    typeof item.available !== "boolean" ||
    !Number.isSafeInteger(
      item.max_cart_quantity
    ) ||
    item.max_cart_quantity < 0 ||
    item.max_cart_quantity > MAX_QUANTITY ||
    (
      item.availability_reason !== null &&
      !REASONS.includes(
        item.availability_reason
      )
    )
  ) {
    throw new Error(
      "Invalid product availability."
    );
  }

  if (
    item.available &&
    (
      item.availability_reason !== null ||
      item.max_cart_quantity < quantity
    )
  ) {
    throw new Error(
      "Invalid product availability."
    );
  }

  return {
    available: item.available,
    reason: item.availability_reason,
    maxQuantity: item.max_cart_quantity,
  };
}

function toStock(
  result: Availability
): StockResult {

  if (result.available) {
    return {
      status: "in_stock",
      maxQuantity: result.maxQuantity,
    };
  }

  if (result.reason === "out_of_stock") {
    return {
      status: "out_of_stock",
      maxQuantity: 0,
    };
  }

  if (
    result.reason === "quantity_exceeds_stock" &&
    result.maxQuantity > 0
  ) {
    return {
      status: "in_stock",
      maxQuantity: result.maxQuantity,
    };
  }

  return {
    status: "unavailable",
    maxQuantity: 0,
  };
}

export default function PurchaseControls(
  props: PurchaseControlsProps
) {
  return (
    <PurchaseControlsContent
      key={props.sku}
      {...props}
    />
  );
}

function PurchaseControlsContent({
  sku,
  compact = false,
}: PurchaseControlsProps) {

  const { items, addItem } =
    useStorefrontCart();

  const [quantity, setQuantity] =
    useState(1);

  const [added, setAdded] =
    useState(false);

  const [error, setError] =
    useState("");

  const [stock, setStock] =
    useState<StockResult>(
      INITIAL_STOCK
    );

  const [adding, setAdding] =
    useState(false);

  const addController =
    useRef<AbortController | null>(
      null
    );

  const validSku =
    SKU_PATTERN.test(sku);

  const existingQuantity =
    items.find(
      (item) => item.sku === sku
    )?.quantity ?? 0;

  // ===============================================
  // LIVE INVENTORY
  // ===============================================

  useEffect(() => {

    if (!validSku) {
      return;
    }

    let controller:
      AbortController | null = null;

    async function loadStock() {

      controller?.abort();

      const activeController =
        new AbortController();

      controller = activeController;

      try {

        const result =
          await getAvailability(
            sku,
            1,
            activeController.signal
          );

        if (
          !activeController.signal.aborted
        ) {
          setStock(toStock(result));
        }

      } catch {

        if (
          !activeController.signal.aborted
        ) {
          setStock({
            status: "unknown",
            maxQuantity: 0,
          });
        }

      }

    }

    // Refresh quietly when the customer returns to
    // the tab so inventory changes appear promptly.

    function refreshOnReturn() {

      if (
        document.visibilityState ===
        "visible"
      ) {
        void loadStock();
      }

    }

    void loadStock();

    document.addEventListener(
      "visibilitychange",
      refreshOnReturn
    );

    return () => {

      controller?.abort();

      addController.current?.abort();

      document.removeEventListener(
        "visibilitychange",
        refreshOnReturn
      );

    };

  }, [sku, validSku]);

  // ===============================================
  // INVENTORY-AWARE QUANTITY
  // ===============================================

  const remainingQuantity =
    Math.max(
      0,
      stock.maxQuantity -
        existingQuantity
    );

  const canAdd =
    validSku &&
    stock.status === "in_stock" &&
    remainingQuantity > 0 &&
    !adding;

  const selectedQuantity =
    remainingQuantity === 0
      ? 0
      : compact
        ? 1
        : Math.max(
            1,
            Math.min(
              quantity,
              remainingQuantity
            )
          );

  // ===============================================
  // ADD TO CART
  // ===============================================

  async function handleAddToCart() {

    if (
      !canAdd ||
      selectedQuantity < 1 ||
      addController.current
    ) {
      return;
    }

    const controller =
      new AbortController();

    addController.current =
      controller;

    setAdding(true);
    setAdded(false);
    setError("");

    try {

      // Confirm the full requested quantity against
      // current inventory immediately before adding.

      const result =
        await getAvailability(
          sku,
          existingQuantity +
            selectedQuantity,
          controller.signal
        );

      if (
        controller.signal.aborted
      ) {
        return;
      }

      if (!result.available) {

        setStock(toStock(result));

        if (
          result.reason ===
            "quantity_exceeds_stock" &&
          result.maxQuantity > 0
        ) {
          setError(
            `Only ${result.maxQuantity} ` +
            `unit${result.maxQuantity === 1 ? "" : "s"} ` +
            "currently available."
          );
        }

        return;

      }

      addItem(
        sku,
        selectedQuantity
      );

      setStock({
        status: "in_stock",
        maxQuantity:
          result.maxQuantity,
      });

      setAdded(true);
      setQuantity(1);

      window.dispatchEvent(
        new Event(
          "pharmatide:cart-open"
        )
      );

    } catch {

      if (
        !controller.signal.aborted
      ) {

        setError(
          "Unable to confirm current inventory."
        );

      }

    } finally {

      if (
        addController.current ===
        controller
      ) {

        addController.current = null;

        if (
          !controller.signal.aborted
        ) {
          setAdding(false);
        }

      }

    }

  }

  // ===============================================
  // BUTTON LABELS
  // ===============================================

  const outOfStock =
    stock.status === "out_of_stock";

  const loading =
    stock.status === "loading";

  const buttonLabel =
    !validSku
      ? "Currently Unavailable"
      : loading
        ? "Checking Stock..."
        : outOfStock
          ? "Out of Stock"
          : stock.status === "unknown"
            ? "Stock Unavailable"
            : stock.status === "unavailable"
              ? "Currently Unavailable"
              : adding
                ? "Checking Availability..."
                : remainingQuantity === 0
                  ? "Maximum Quantity Reached"
                  : "Add to Cart";

  const quantityButton =
    "flex h-12 w-12 touch-manipulation " +
    "items-center justify-center " +
    "text-purple-300 hover:bg-purple-500/10 " +
    "disabled:opacity-40";

  return (

    <div className="min-w-0 space-y-3">

      {/* QUANTITY SELECTOR */}

      {!compact &&
        stock.status === "in_stock" && (

          <div className="space-y-2">

            <p className="text-sm font-semibold text-white">
              Quantity
            </p>

            <div className="inline-flex min-h-12 items-center overflow-hidden rounded-xl border border-[#493064] bg-[#171021]">

              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={
                  !canAdd ||
                  selectedQuantity <= 1
                }
                onClick={() => {

                  setQuantity(
                    Math.max(
                      1,
                      selectedQuantity - 1
                    )
                  );

                  setAdded(false);

                }}
                className={quantityButton}
              >

                <Minus size={18} />

              </button>

              <span
                aria-live="polite"
                className="flex h-12 min-w-14 items-center justify-center border-x border-[#493064] text-base font-semibold tabular-nums text-white"
              >

                {selectedQuantity}

              </span>

              <button
                type="button"
                aria-label="Increase quantity"
                disabled={
                  !canAdd ||
                  selectedQuantity >=
                    remainingQuantity
                }
                onClick={() => {

                  setQuantity(
                    Math.min(
                      remainingQuantity,
                      selectedQuantity + 1
                    )
                  );

                  setAdded(false);

                }}
                className={quantityButton}
              >

                <Plus size={18} />

              </button>

            </div>

          </div>

      )}

      {/* ADD TO CART BUTTON */}

      <button
        type="button"
        disabled={!canAdd}
        onClick={handleAddToCart}
        className={`flex min-h-12 w-full min-w-0 touch-manipulation items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6500ff] to-[#8b12cf] px-3 py-3 font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:from-[#30243e] disabled:to-[#30243e] disabled:text-gray-400 ${
          compact
            ? "text-xs sm:text-sm"
            : "text-base"
        }`}
      >

        {loading || adding ? (

          <Loader2
            size={17}
            className="shrink-0 animate-spin"
            aria-hidden="true"
          />

        ) : outOfStock ? (

          <PackageX
            size={17}
            className="shrink-0"
            aria-hidden="true"
          />

        ) : added && canAdd ? (

          <Check
            size={17}
            aria-hidden="true"
          />

        ) : (

          <ShoppingBag
            size={17}
            aria-hidden="true"
          />

        )}

        {buttonLabel}

      </button>

      {/* BUY NOW REMAINS DISABLED */}

      {!compact && !outOfStock && (

        <button
          type="button"
          disabled
          className="flex min-h-12 w-full cursor-not-allowed items-center justify-center rounded-xl border border-[#493064] px-4 py-3 text-base font-semibold text-gray-500"
        >

          Buy Now

        </button>

      )}

      {stock.status === "in_stock" &&
        remainingQuantity === 0 && (

          <p className="text-center text-xs text-gray-400">

            Maximum available quantity is
            already in your cart.

          </p>

      )}

      {added &&
        stock.status === "in_stock" && (

          <p
            role="status"
            className="text-center text-xs text-green-400"
          >

            Item added to your cart.

          </p>

      )}

      {error && (

        <p
          role="alert"
          className="text-center text-xs text-red-300"
        >

          {error}

        </p>

      )}

    </div>

  );
}
