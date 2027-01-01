"use client";

import { useState } from "react";

interface PriceRecord {
  sku: string;
  name: string;
  priceCents: number;
}

interface OwnerPriceReviewProps {
  records: PriceRecord[];
  shippingBaseCents: number;
  freeShippingEnabled: boolean;
  freeShippingThresholdCents: number | null;
}

const currency = new Intl.NumberFormat(
  "en-US",
  {
    style: "currency",
    currency: "USD",
  }
);

function money(cents: number) {
  return currency.format(cents / 100);
}

export default function OwnerPriceReview({
  records,
  shippingBaseCents,
  freeShippingEnabled,
  freeShippingThresholdCents,
}: OwnerPriceReviewProps) {

  const [quantities, setQuantities] =
    useState<Record<string, number>>({});

  function updateQuantity(
    sku: string,
    quantity: number
  ) {
    setQuantities((current) => ({
      ...current,
      [sku]: Math.max(
        0,
        Math.min(99, quantity)
      ),
    }));
  }

  const subtotal = records.reduce(
    (sum, record) =>
      sum +
      record.priceCents *
        (quantities[record.sku] ?? 0),
    0
  );

  const shipping =
    subtotal === 0
      ? 0
      : freeShippingEnabled &&
          freeShippingThresholdCents !== null &&
          subtotal >= freeShippingThresholdCents
        ? 0
        : shippingBaseCents;

  const estimatedTotal =
    subtotal + shipping;

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-[#493064] bg-[#171021] p-4 sm:p-6">

      <div className="space-y-2">
        <h2 className="text-xl font-bold">
          Internal Pricing Review
        </h2>

        <p className="text-sm leading-relaxed text-gray-400">
          Owner-only calculation worksheet.
          No orders, payments or inventory
          reservations are created.
        </p>
      </div>

      {records.length === 0 && (
        <p className="text-sm text-gray-400">
          Approved pricing records are unavailable.
        </p>
      )}

      <div className="divide-y divide-[#493064]">

        {records.map((record) => {

          const quantity =
            quantities[record.sku] ?? 0;

          return (
            <div
              key={record.sku}
              className="space-y-3 py-4"
            >
              <div className="flex flex-wrap justify-between gap-2">

                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-white">
                    {record.name}
                  </p>

                  <p className="break-all text-xs text-gray-400">
                    {record.sku}
                  </p>
                </div>

                <p className="font-semibold text-purple-300">
                  {money(record.priceCents)}
                </p>

              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">

                <div className="inline-flex overflow-hidden rounded-xl border border-[#493064]">

                  <button
                    type="button"
                    aria-label={`Decrease quantity for ${record.name}`}
                    disabled={quantity === 0}
                    onClick={() =>
                      updateQuantity(
                        record.sku,
                        quantity - 1
                      )
                    }
                    className="h-12 w-12 text-lg text-purple-300 disabled:opacity-30"
                  >
                    −
                  </button>

                  <span className="flex h-12 min-w-12 items-center justify-center border-x border-[#493064] tabular-nums">
                    {quantity}
                  </span>

                  <button
                    type="button"
                    aria-label={`Increase quantity for ${record.name}`}
                    disabled={quantity >= 99}
                    onClick={() =>
                      updateQuantity(
                        record.sku,
                        quantity + 1
                      )
                    }
                    className="h-12 w-12 text-lg text-purple-300 disabled:opacity-30"
                  >
                    +
                  </button>

                </div>

                <p className="font-medium tabular-nums">
                  {money(
                    quantity *
                    record.priceCents
                  )}
                </p>

              </div>
            </div>
          );
        })}

      </div>

      <div
        aria-live="polite"
        className="space-y-4 border-t border-[#493064] pt-5"
      >

        <div className="flex justify-between gap-3 text-sm">
          <span>Subtotal</span>
          <span>{money(subtotal)}</span>
        </div>

        <div className="flex justify-between gap-3 text-sm">
          <span>Estimated shipping</span>
          <span>{money(shipping)}</span>
        </div>

        <div className="flex justify-between gap-3 text-sm text-gray-400">
          <span>Sales tax</span>
          <span>Not calculated</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#493064] pt-4">

          <span className="font-semibold">
            Estimated total before tax
          </span>

          <span className="text-2xl font-bold text-purple-300 tabular-nums">
            {money(estimatedTotal)}
          </span>

        </div>

        <button
          type="button"
          onClick={() => setQuantities({})}
          className="min-h-12 w-full rounded-xl border border-[#493064] text-sm text-purple-300"
        >
          Reset Calculation
        </button>

      </div>

    </section>
  );
}
