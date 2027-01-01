"use client";

import { useState } from "react";

import PurchaseControls from
  "@/components/cart/PurchaseControls";

interface VariantOption {
  sku: string;
  labeledQuantityMg: number;
  priceCents: number | null;
}

interface ProductVariantSelectorProps {
  variants: VariantOption[];
  pricingUnavailable: boolean;
}

const currencyFormatter = new Intl.NumberFormat(
  "en-US",
  {
    style: "currency",
    currency: "USD",
  }
);

export default function ProductVariantSelector({
  variants,
  pricingUnavailable,
}: ProductVariantSelectorProps) {

  const [selectedSku, setSelectedSku] = useState(
    variants[0]?.sku ?? ""
  );

  const selected =
    variants.find(
      (variant) => variant.sku === selectedSku
    ) ?? variants[0];

  if (!selected) {
    return (
      <div className="rounded-xl border border-[#493064] bg-[#171021] p-4">

        <p className="text-sm text-[#b9afc9]">
          Variant information is not available.
        </p>

      </div>
    );
  }

  const validPrice =
    typeof selected.priceCents === "number" &&
    Number.isSafeInteger(selected.priceCents) &&
    selected.priceCents > 0;

  return (

    <div className="min-w-0 space-y-5">

      <fieldset className="min-w-0 space-y-3">

        <legend className="mb-3 text-sm font-semibold text-white">
          Select Size
        </legend>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">

          {variants.map((variant) => {

            const active =
              selected.sku === variant.sku;

            return (

              <label
                key={variant.sku}
                className="relative min-w-0 cursor-pointer"
              >

                <input
                  type="radio"
                  name="product-variant"
                  value={variant.sku}
                  checked={active}
                  onChange={() =>
                    setSelectedSku(variant.sku)
                  }
                  className="peer sr-only"
                />

                <span
                  className={`flex min-h-12 items-center justify-center rounded-xl border px-2 py-3 text-center text-sm font-semibold transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-purple-400 ${
                    active
                      ? "border-purple-400 bg-[#30204e] text-[#e9d5ff]"
                      : "border-[#493064] bg-[#171021] text-white hover:border-purple-500"
                  }`}
                >

                  {variant.labeledQuantityMg} mg

                </span>

              </label>

            );

          })}

        </div>

      </fieldset>

      <div
        aria-live="polite"
        className="space-y-3 rounded-xl border border-[#493064] bg-[#171021] p-4"
      >

        <div className="flex flex-wrap items-center justify-between gap-2">

          <span className="text-sm text-[#b9afc9]">
            Selected Size
          </span>

          <span className="font-semibold text-white">

            {selected.labeledQuantityMg} mg

          </span>

        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">

          <span className="text-sm text-[#b9afc9]">
            SKU
          </span>

          <span className="break-all text-xs font-medium text-white">

            {selected.sku}

          </span>

        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">

          <span className="text-sm text-[#b9afc9]">
            Inventory
          </span>

          <span className="text-xs text-[#b9afc9]">
            Availability not displayed
          </span>

        </div>

      </div>

      <div className="border-y border-[#39264e] py-5">

        <p className="text-3xl font-bold tracking-tight text-white md:text-4xl">

          {pricingUnavailable
            ? "Unavailable"
            : validPrice
              ? currencyFormatter.format(
                  selected.priceCents! / 100
                )
              : "$0.00"}

        </p>

        {!validPrice && !pricingUnavailable && (

          <p className="mt-2 text-xs text-[#b9afc9]">
            Placeholder pricing. Not a purchase offer.
          </p>

        )}

      </div>

      <PurchaseControls
        key={selected.sku}
        sku={selected.sku}
        available={false}
      />

    </div>

  );
}
