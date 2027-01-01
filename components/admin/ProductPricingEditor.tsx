
"use client";

import {
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import { useRouter } from "next/navigation";

import {
  DollarSign,
  Boxes,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

import {
  saveRetailPriceAction,
  saveWholesaleCostAction,
  saveInventoryQuantityAction,
} from "@/app/admin/products/pricing-actions";

import type {
  PricingActionResult,
} from "@/app/admin/products/pricing-actions";


// =================================================
// PRODUCT PRICING TYPES
// =================================================

export interface ProductPricingVariant {
  product_id: string;
  product_code: string;
  product_name: string;
  published: boolean;
  product_review_status: string;

  variant_id: string;
  sku: string;
  labeled_quantity_mg: number;
  variant_review_status: string;

  retail_price_cents: number | null;
  price_source_reference: string | null;
  price_match_status: string;
  price_publication_approved: boolean;

  wholesale_cost_cents: number | null;

  inventory_record_exists: boolean;
  actual_quantity: number | null;
  reserved_quantity: number | null;
  available_quantity: number | null;
  low_stock_threshold: number | null;
  inventory_status: string | null;
}

interface ProductPricingEditorProps {
  variants: ProductPricingVariant[];
}

type SaveSection =
  | "retail"
  | "wholesale"
  | "inventory";

type Notice = {
  section: SaveSection;
  success: boolean;
  message: string;
};


// =================================================
// CONFIGURATION
// =================================================

const MAX_INTEGER = 2147483647;

const inputClass =
  "min-h-12 w-full rounded-lg border " +
  "border-[#393344] bg-[#25212e] " +
  "px-3 py-2 text-sm text-gray-100 " +
  "focus:border-purple-500 focus:outline-none " +
  "disabled:cursor-not-allowed disabled:opacity-60";

const buttonClass =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg bg-[#7544ce] px-4 py-2 " +
  "text-sm font-semibold text-white " +
  "hover:bg-[#8755df] disabled:cursor-not-allowed " +
  "disabled:opacity-40";

const panelClass =
  "min-w-0 space-y-4 rounded-xl border " +
  "border-[#35303f] bg-[#1c1923] p-4 sm:p-5";

const currencyFormatter =
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });


// =================================================
// CURRENCY AND QUANTITY HELPERS
//
// Empty values remain NULL.
// Invalid values return undefined.
// Money is converted to integer cents.
// =================================================

function moneyInput(
  cents: number | null
): string {
  return cents === null
    ? ""
    : (cents / 100).toFixed(2);
}

function moneyLabel(
  cents: number | null
): string {
  return cents === null
    ? "Not configured"
    : currencyFormatter.format(cents / 100);
}

function parseMoney(
  input: string,
  allowZero: boolean
): number | null | undefined {

  const value = input.trim();

  if (value === "") {
    return null;
  }

  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    return undefined;
  }

  const [whole, fraction = ""] =
    value.split(".");

  const cents =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  if (
    !Number.isSafeInteger(cents) ||
    cents < 0 ||
    cents > MAX_INTEGER ||
    (!allowZero && cents === 0)
  ) {
    return undefined;
  }

  return cents;
}

function parseQuantity(
  input: string
): number | undefined {

  const value = input.trim();

  if (!/^\d{1,10}$/.test(value)) {
    return undefined;
  }

  const quantity = Number(value);

  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 0 ||
    quantity > MAX_INTEGER
  ) {
    return undefined;
  }

  return quantity;
}

function quantityLabel(
  value: number | null
): string {
  return value === null
    ? "Not configured"
    : value.toLocaleString("en-US");
}


// =================================================
// SAVE BUTTON
// =================================================

function SaveButton({
  saving,
  disabled,
  label,
}: {
  saving: boolean;
  disabled: boolean;
  label: string;
}) {

  return (
    <button
      type="submit"
      disabled={disabled || saving}
      className={buttonClass}
    >
      {saving && (
        <Loader2
          size={16}
          className="animate-spin"
          aria-hidden="true"
        />
      )}

      {saving ? "Saving..." : label}
    </button>
  );
}


// =================================================
// ACTION RESULT NOTICE
// =================================================

function ResultNotice({
  notice,
  section,
}: {
  notice: Notice | null;
  section: SaveSection;
}) {

  if (!notice || notice.section !== section) {
    return null;
  }

  const Icon = notice.success
    ? CheckCircle2
    : AlertCircle;

  return (
    <div
      role={notice.success ? "status" : "alert"}
      className={
        "flex items-start gap-2 rounded-lg border p-3 text-xs " +
        (
          notice.success
            ? "border-emerald-900 bg-[#123024] text-emerald-300"
            : "border-red-900 bg-[#371c23] text-red-300"
        )
      }
    >
      <Icon
        size={16}
        className="shrink-0"
        aria-hidden="true"
      />

      <span>{notice.message}</span>
    </div>
  );
}


// =================================================
// INDIVIDUAL VARIANT PRICING EDITOR
// =================================================

function VariantPricingEditor({
  variant,
}: {
  variant: ProductPricingVariant;
}) {

  const router = useRouter();

  const [refreshing, startRefresh] =
    useTransition();

  const savingRef = useRef(false);

  const [saving, setSaving] =
    useState<SaveSection | null>(null);

  const [notice, setNotice] =
    useState<Notice | null>(null);


  // ===============================================
  // RETAIL PRICE STATE
  // ===============================================

  const [retail, setRetail] = useState(
    moneyInput(variant.retail_price_cents)
  );

  const [source, setSource] = useState(
    variant.price_source_reference ?? ""
  );

  const [approved, setApproved] = useState(
    variant.price_publication_approved
  );


  // ===============================================
  // WHOLESALE COST STATE
  // ===============================================

  const [wholesale, setWholesale] = useState(
    moneyInput(variant.wholesale_cost_cents)
  );


  // ===============================================
  // INVENTORY STATE
  // ===============================================

  const [quantity, setQuantity] = useState(
    variant.actual_quantity === null
      ? ""
      : String(variant.actual_quantity)
  );

  const [reason, setReason] = useState("");


  // ===============================================
  // SYNCHRONIZE SAVED DATABASE VALUES
  //
  // Separate effects preserve unrelated drafts
  // when another section is saved.
  // ===============================================

  useEffect(() => {

    setRetail(
      moneyInput(variant.retail_price_cents)
    );

    setSource(
      variant.price_source_reference ?? ""
    );

    setApproved(
      variant.price_publication_approved
    );

  }, [
    variant.retail_price_cents,
    variant.price_source_reference,
    variant.price_publication_approved,
    variant.price_match_status,
  ]);


  useEffect(() => {

    setWholesale(
      moneyInput(variant.wholesale_cost_cents)
    );

  }, [
    variant.wholesale_cost_cents,
  ]);


  useEffect(() => {

    setQuantity(
      variant.actual_quantity === null
        ? ""
        : String(variant.actual_quantity)
    );

    setReason("");

  }, [
    variant.actual_quantity,
  ]);


  // ===============================================
  // VALIDATE CURRENT EDITS
  // ===============================================

  const retailCents =
    parseMoney(retail, false);

  const wholesaleCents =
    parseMoney(wholesale, true);

  const nextQuantity =
    parseQuantity(quantity);

  const normalizedSource =
    source.trim() || null;

  const busy =
    saving !== null || refreshing;


  const retailChanged =
    retailCents !== variant.retail_price_cents ||
    normalizedSource !==
      (variant.price_source_reference?.trim() || null) ||
    approved !== variant.price_publication_approved;


  const wholesaleChanged =
    wholesaleCents !== variant.wholesale_cost_cents;


  const inventoryChanged =
    nextQuantity !== variant.actual_quantity;


  const verified =
    variant.product_review_status === "verified" &&
    variant.variant_review_status === "verified";


  const matchEligible =
    variant.price_match_status === "matched" ||
    variant.price_match_status === "pending_review";


  const canApprove =
    verified &&
    matchEligible &&
    typeof retailCents === "number" &&
    retailCents > 0 &&
    normalizedSource !== null;


  const retailValid =
    retailCents !== undefined &&
    source.length <= 1000 &&
    (!approved || canApprove);


  const wholesaleValid =
    wholesaleCents !== undefined;


  const inventoryValid =
    variant.inventory_record_exists &&
    nextQuantity !== undefined &&
    variant.reserved_quantity !== null &&
    nextQuantity >= variant.reserved_quantity &&
    reason.trim().length > 0 &&
    reason.trim().length <= 1000;


  // ===============================================
  // LIVE GROSS PROFIT AND MARGIN PREVIEW
  //
  // Missing costs are not treated as zero.
  // Negative margins remain visible.
  // ===============================================

  const grossProfit =
    typeof retailCents === "number" &&
    typeof wholesaleCents === "number"
      ? retailCents - wholesaleCents
      : null;


  const grossMargin =
    grossProfit !== null &&
    typeof retailCents === "number" &&
    retailCents > 0
      ? (grossProfit / retailCents) * 100
      : null;


  const projectedAvailable =
    nextQuantity !== undefined &&
    variant.reserved_quantity !== null &&
    nextQuantity >= variant.reserved_quantity
      ? nextQuantity - variant.reserved_quantity
      : null;


  // ===============================================
  // SHARED SAVE HANDLER
  // ===============================================

  async function runSave(
    section: SaveSection,
    action: () => Promise<PricingActionResult>
  ) {

    if (savingRef.current || busy) {
      return;
    }

    savingRef.current = true;

    setSaving(section);
    setNotice(null);

    try {

      const result = await action();

      setNotice({
        section,
        success: result.success,
        message: result.message,
      });

      if (result.success) {

        if (section === "inventory") {
          setReason("");
        }

        startRefresh(() => {
          router.refresh();
        });

      }

    } catch {

      setNotice({
        section,
        success: false,
        message:
          "Unable to confirm the update. Refresh the page before trying again.",
      });

    } finally {

      savingRef.current = false;
      setSaving(null);

    }

  }


  // ===============================================
  // RETAIL PRICE SAVE
  // ===============================================

  async function saveRetail() {

    if (
      busy ||
      !retailChanged ||
      !retailValid ||
      retailCents === undefined
    ) {
      return;
    }

    if (
      variant.price_publication_approved &&
      !approved
    ) {

      const confirmed = window.confirm(
        "Save this retail price without publication approval? Its price will no longer be eligible for public display until approved again."
      );

      if (!confirmed) {
        return;
      }

    }

    await runSave(
      "retail",
      () => saveRetailPriceAction({

        productId: variant.product_id,
        variantId: variant.variant_id,

        priceCents: retailCents,
        sourceReference: normalizedSource,
        approvePublication: approved,

        expectedPriceCents:
          variant.retail_price_cents,

        expectedSourceReference:
          variant.price_source_reference,

        expectedPublicationApproved:
          variant.price_publication_approved,

        expectedMatchStatus:
          variant.price_match_status,

      })
    );

  }


  // ===============================================
  // WHOLESALE COST SAVE
  // ===============================================

  async function saveWholesale() {

    if (
      busy ||
      !wholesaleChanged ||
      !wholesaleValid ||
      wholesaleCents === undefined
    ) {
      return;
    }

    await runSave(
      "wholesale",
      () => saveWholesaleCostAction({

        productId: variant.product_id,
        variantId: variant.variant_id,
        costCents: wholesaleCents,

      })
    );

  }


  // ===============================================
  // INVENTORY SAVE
  // ===============================================

  async function saveInventory() {

    if (
      busy ||
      !inventoryChanged ||
      !inventoryValid ||
      nextQuantity === undefined
    ) {
      return;
    }

    await runSave(
      "inventory",
      () => saveInventoryQuantityAction({

        productId: variant.product_id,
        variantId: variant.variant_id,

        quantity: nextQuantity,

        expectedQuantity:
          variant.actual_quantity,

        reason: reason.trim(),

      })
    );

  }


  // ===============================================
  // VARIANT EDITING INTERFACE
  // ===============================================

  return (

    <div className="space-y-4">


      {/* VARIANT HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-3">

        <div className="space-y-1">

          <h3 className="font-semibold text-gray-100">
            {variant.labeled_quantity_mg} mg
          </h3>

          <p className="break-all text-xs text-gray-400">
            SKU: {variant.sku}
          </p>

        </div>

        <span className="rounded-md border border-[#493064] bg-[#302044] px-3 py-1.5 text-xs text-purple-200">
          {verified
            ? "Verified variant"
            : "Verification required"}
        </span>

      </div>


      {/* =========================================
          LIVE PROFIT PREVIEW
      ========================================== */}

      <section className={panelClass}>

        <div className="flex items-center gap-2">

          <DollarSign
            size={20}
            className="text-purple-400"
            aria-hidden="true"
          />

          <h3 className="font-semibold text-gray-100">
            Gross Profit Preview
          </h3>

        </div>

        <div className="grid gap-3 sm:grid-cols-2">

          <div className="rounded-lg border border-[#393344] bg-[#21182f] p-4">

            <p className="text-xs text-gray-400">
              Gross profit per unit
            </p>

            <p
              className={
                "mt-2 break-words text-2xl font-bold tabular-nums " +
                (
                  grossProfit === null
                    ? "text-gray-400"
                    : grossProfit < 0
                      ? "text-red-300"
                      : "text-emerald-300"
                )
              }
            >
              {grossProfit === null
                ? "N/A"
                : moneyLabel(grossProfit)}
            </p>

          </div>

          <div className="rounded-lg border border-[#393344] bg-[#21182f] p-4">

            <p className="text-xs text-gray-400">
              Gross profit margin
            </p>

            <p
              className={
                "mt-2 break-words text-2xl font-bold tabular-nums " +
                (
                  grossMargin === null
                    ? "text-gray-400"
                    : grossMargin < 0
                      ? "text-red-300"
                      : "text-emerald-300"
                )
              }
            >
              {grossMargin === null
                ? "N/A"
                : `${grossMargin.toFixed(2)}%`}
            </p>

          </div>

        </div>

        <p className="text-xs leading-relaxed text-gray-400">

          Calculated from the current price and
          cost inputs, including unsaved edits.
          Excludes shipping, advertising, taxes
          and operating expenses.

        </p>

        {wholesaleCents === null && (

          <p className="text-xs text-amber-300">

            Enter the actual wholesale cost
            to calculate gross profit and margin.

          </p>

        )}

      </section>


      {/* =========================================
          RETAIL PRICE
      ========================================== */}

      <form
        className={panelClass}
        onSubmit={(event) => {
          event.preventDefault();
          void saveRetail();
        }}
      >

        <div className="flex flex-wrap items-center justify-between gap-3">

          <h3 className="font-semibold text-gray-100">
            Retail Price
          </h3>

          <span
            className={
              "rounded-full px-3 py-1 text-xs " +
              (
                variant.price_publication_approved &&
                variant.price_match_status === "matched"
                  ? "bg-[#123024] text-emerald-300"
                  : "bg-[#352a16] text-amber-300"
              )
            }
          >

            {variant.price_publication_approved &&
             variant.price_match_status === "matched"
              ? "Saved price approved"
              : "Saved price not approved"}

          </span>

        </div>

        <fieldset
          disabled={busy}
          className="space-y-4 disabled:opacity-70"
        >

          <label className="block space-y-2">

            <span className="text-sm text-gray-300">
              Retail price ($)
            </span>

            <input
              type="text"
              inputMode="decimal"
              value={retail}
              maxLength={12}
              placeholder="Not configured"
              className={inputClass}
              onChange={(event) => {

                setRetail(event.target.value);
                setApproved(false);
                setNotice(null);

              }}
            />

          </label>

          {retailCents === undefined && (

            <p className="text-xs text-red-300">
              Enter a positive price with no more
              than two decimal places.
            </p>

          )}

          <p className="text-xs text-gray-400">

            Saved retail price:{" "}
            {moneyLabel(variant.retail_price_cents)}

          </p>


          {/* PRICE DOCUMENTATION */}

          <label className="block space-y-2">

            <span className="text-sm text-gray-300">
              Price source reference
            </span>

            <textarea
              rows={3}
              value={source}
              maxLength={1000}
              placeholder="Owner pricing record or document reference"
              className={inputClass}
              onChange={(event) => {

                setSource(event.target.value);
                setApproved(false);
                setNotice(null);

              }}
            />

          </label>

          <p className="text-xs leading-relaxed text-gray-400">

            Use genuine owner-provided pricing
            documentation. Changing a price or
            its reference requires renewed approval.

          </p>


          {/* EXPLICIT PUBLICATION APPROVAL */}

          <label className="flex items-start gap-3 rounded-lg border border-[#493064] bg-[#21182f] p-3">

            <input
              type="checkbox"
              checked={approved}
              disabled={!approved && !canApprove}
              className="mt-1 h-4 w-4 shrink-0 accent-purple-600"
              onChange={(event) => {
                setApproved(event.target.checked);
                setNotice(null);
              }}
            />

            <span className="text-xs leading-relaxed text-purple-200">

              I confirm that the price and source
              reference match this exact product
              variant, and approve the retail price
              for publication.

            </span>

          </label>

          {!verified && (

            <p className="text-xs text-amber-300">
              Product and variant verification
              are required before price approval.
            </p>

          )}

          {!matchEligible && (

            <p className="text-xs text-amber-300">
              An existing price identity or review
              restriction must be resolved first.
            </p>

          )}

          {!variant.published && (

            <p className="text-xs text-gray-400">

              This product is currently hidden.
              Approving its price does not change
              product visibility.

            </p>

          )}

          <SaveButton
            saving={saving === "retail"}
            disabled={
              busy ||
              !retailChanged ||
              !retailValid
            }
            label="Save Retail Price"
          />

        </fieldset>

        <ResultNotice
          notice={notice}
          section="retail"
        />

      </form>


      {/* =========================================
          PRIVATE WHOLESALE COST
      ========================================== */}

      <form
        className={panelClass}
        onSubmit={(event) => {
          event.preventDefault();
          void saveWholesale();
        }}
      >

        <div className="flex items-center gap-2">

          <Lock
            size={18}
            className="text-purple-400"
            aria-hidden="true"
          />

          <h3 className="font-semibold text-gray-100">
            Wholesale Cost
          </h3>

        </div>

        <p className="text-xs leading-relaxed text-gray-400">

          Private cost per unit.
          Never displayed on the public storefront.

        </p>

        <fieldset
          disabled={busy}
          className="space-y-4 disabled:opacity-70"
        >

          <label className="block space-y-2">

            <span className="text-sm text-gray-300">
              Wholesale cost ($)
            </span>

            <input
              type="text"
              inputMode="decimal"
              value={wholesale}
              maxLength={12}
              placeholder="Not configured"
              className={inputClass}
              onChange={(event) => {
                setWholesale(event.target.value);
                setNotice(null);
              }}
            />

          </label>

          {wholesaleCents === undefined && (

            <p className="text-xs text-red-300">

              Enter a nonnegative cost with
              no more than two decimal places.

            </p>

          )}

          <p className="text-xs text-gray-400">

            Saved wholesale cost:{" "}
            {moneyLabel(variant.wholesale_cost_cents)}

          </p>

          <p className="text-xs text-gray-400">

            Leave blank if the cost is unknown.
            Enter zero only when the actual cost
            is zero.

          </p>

          <SaveButton
            saving={saving === "wholesale"}
            disabled={
              busy ||
              !wholesaleChanged ||
              !wholesaleValid
            }
            label="Save Wholesale Cost"
          />

        </fieldset>

        <ResultNotice
          notice={notice}
          section="wholesale"
        />

      </form>


      {/* =========================================
          ACTUAL INVENTORY
      ========================================== */}

      <form
        className={panelClass}
        onSubmit={(event) => {
          event.preventDefault();
          void saveInventory();
        }}
      >

        <div className="flex items-center gap-2">

          <Boxes
            size={20}
            className="text-purple-400"
            aria-hidden="true"
          />

          <h3 className="font-semibold text-gray-100">
            Inventory
          </h3>

        </div>


        {/* CURRENT DATABASE INVENTORY */}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">

          <div className="rounded-lg bg-[#25212e] p-3">

            <p className="text-xs text-gray-400">
              Actual on hand
            </p>

            <p className="mt-2 break-words text-lg font-semibold text-gray-100">
              {quantityLabel(variant.actual_quantity)}
            </p>

          </div>

          <div className="rounded-lg bg-[#25212e] p-3">

            <p className="text-xs text-gray-400">
              Reserved
            </p>

            <p className="mt-2 break-words text-lg font-semibold text-amber-300">
              {quantityLabel(variant.reserved_quantity)}
            </p>

          </div>

          <div className="rounded-lg bg-[#25212e] p-3">

            <p className="text-xs text-gray-400">
              Available
            </p>

            <p
              className={
                "mt-2 break-words text-lg font-semibold " +
                (
                  variant.available_quantity === null
                    ? "text-gray-400"
                    : variant.available_quantity === 0
                      ? "text-red-300"
                      : "text-emerald-300"
                )
              }
            >
              {quantityLabel(variant.available_quantity)}
            </p>

          </div>

        </div>


        {!variant.inventory_record_exists && (

          <p
            role="alert"
            className="rounded-lg border border-amber-900 bg-[#352a16] p-3 text-xs text-amber-300"
          >

            The inventory record is unavailable.
            Inventory editing is disabled.

          </p>

        )}


        <fieldset
          disabled={
            busy ||
            !variant.inventory_record_exists
          }
          className="space-y-4 disabled:opacity-70"
        >

          <label className="block space-y-2">

            <span className="text-sm text-gray-300">
              Update quantity on hand
            </span>

            <input
              type="text"
              inputMode="numeric"
              value={quantity}
              maxLength={10}
              placeholder="Enter actual quantity"
              className={inputClass}
              onChange={(event) => {
                setQuantity(event.target.value);
                setNotice(null);
              }}
            />

          </label>

          {quantity.trim() !== "" &&
           nextQuantity === undefined && (

            <p className="text-xs text-red-300">

              Enter a nonnegative whole number.

            </p>

          )}

          {nextQuantity !== undefined &&
           variant.reserved_quantity !== null &&
           nextQuantity < variant.reserved_quantity && (

            <p className="text-xs text-red-300">

              Quantity cannot be reduced below
              the reserved inventory.

            </p>

          )}

          <div className="rounded-lg border border-[#393344] bg-[#21182f] p-3">

            <p className="text-xs text-gray-400">
              Projected available inventory
            </p>

            <p className="mt-1 text-xl font-semibold text-purple-200">
              {projectedAvailable === null
                ? "N/A"
                : projectedAvailable.toLocaleString("en-US")}
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Based on the current reserved quantity.
            </p>

          </div>

          {variant.low_stock_threshold !== null && (

            <p className="text-xs text-gray-400">

              Low-stock threshold:{" "}
              {variant.low_stock_threshold}

            </p>

          )}


          {/* REQUIRED ADJUSTMENT REASON */}

          <label className="block space-y-2">

            <span className="text-sm text-gray-300">
              Inventory adjustment reason
            </span>

            <textarea
              rows={3}
              maxLength={1000}
              value={reason}
              placeholder="Examples: stock received, physical stock count, damaged inventory"
              className={inputClass}
              onChange={(event) => {
                setReason(event.target.value);
                setNotice(null);
              }}
            />

          </label>

          <p className="text-xs leading-relaxed text-gray-400">

            Enter the actual total quantity on hand,
            not the number of units being added.
            Adjustments are recorded in inventory history.

          </p>

          <SaveButton
            saving={saving === "inventory"}
            disabled={
              busy ||
              !inventoryChanged ||
              !inventoryValid
            }
            label="Save Inventory"
          />

        </fieldset>

        <ResultNotice
          notice={notice}
          section="inventory"
        />

      </form>

    </div>

  );

}


// =================================================
// MAIN PRODUCT PRICING COMPONENT
//
// Supports current single-variant products
// and future multi-variant products.
// =================================================

export default function ProductPricingEditor({
  variants,
}: ProductPricingEditorProps) {

  return (

    <section
      id="product-pricing-inventory"
      aria-labelledby="product-pricing-heading"
      className="space-y-5"
    >

      <header className="space-y-2">

        <h2
          id="product-pricing-heading"
          className="text-xl font-semibold text-gray-100"
        >
          Pricing & Inventory
        </h2>

        <p className="text-sm leading-relaxed text-gray-400">

          Manage retail prices, private wholesale
          costs and actual inventory for each
          product variant.

        </p>

      </header>

      {variants.length === 0 ? (

        <div
          role="status"
          className="rounded-xl border border-[#35303f] bg-[#1c1923] p-5 text-sm text-gray-400"
        >

          No product variants are configured.

        </div>

      ) : (

        variants.map((variant) => (

          <VariantPricingEditor
            key={variant.variant_id}
            variant={variant}
          />

        ))

      )}

      <footer className="flex items-start gap-2 text-xs leading-relaxed text-gray-400">

        <Lock
          size={15}
          className="shrink-0 text-purple-400"
          aria-hidden="true"
        />

        <p>

          Wholesale costs and gross margins are
          private administrative information.
          Pricing approval does not enable
          checkout or grant commercial authorization.

        </p>

      </footer>

    </section>

  );

}
