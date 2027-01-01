"use client";

interface ResearchCostEstimateProps {
  priceCents?: number;
  unavailable?: boolean;
}

const currencyFormatter =
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });

export default function ResearchCostEstimate({
  priceCents,
  unavailable = false,
}: ResearchCostEstimateProps) {

  const validPrice =
    typeof priceCents === "number" &&
    Number.isSafeInteger(priceCents) &&
    priceCents > 0;

  if (unavailable) {

    return (

      <div className="min-w-0 space-y-2">

        <p className="text-lg font-semibold text-white">
          Pricing unavailable
        </p>

        <p className="text-xs leading-relaxed text-[#b9afc9]">
          Reference pricing could not be
          retrieved. Please check back later.
        </p>

      </div>

    );
  }

  if (!validPrice) {

    return (

      <div className="min-w-0 space-y-2">

        <p className="text-lg font-semibold text-white">
          Pricing pending
        </p>

        <p className="text-xs leading-relaxed text-[#b9afc9]">
          Reference pricing is currently
          unavailable.
        </p>

      </div>

    );
  }

  return (

    <div className="min-w-0 space-y-2">

      <p className="text-sm text-[#b9afc9]">
        Reference price per unit
      </p>

      <p className="break-words text-3xl font-bold tracking-tight text-white md:text-4xl">

        {currencyFormatter.format(
          priceCents / 100
        )}

      </p>

      <p className="text-xs leading-relaxed text-[#b9afc9]">
        Reference pricing for informational
        purposes only.
      </p>

    </div>

  );
}
