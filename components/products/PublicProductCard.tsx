import Image from "next/image";
import Link from "next/link";

import {
  ArrowRight,
  Package,
} from "lucide-react";

import type {
  StorefrontProduct,
} from "@/lib/products/storefront-catalog";

import {
  formatPublicPrice,
} from "@/lib/products/public-pricing";

import PurchaseControls from
  "@/components/cart/PurchaseControls";

interface PublicPriceProps {
  priceCents?: number;
  unavailable?: boolean;
  large?: boolean;
}

export function PublicPrice({
  priceCents,
  unavailable = false,
  large = false,
}: PublicPriceProps) {

  const validPrice =
    typeof priceCents === "number" &&
    Number.isSafeInteger(priceCents) &&
    priceCents > 0;

  const priceAvailable =
    validPrice && !unavailable;

  return (

    <div className="min-w-0">

      {priceAvailable && (

        <p className="mb-1 text-xs text-[#b9afc9]">
          Reference price
        </p>

      )}

      <p
        className={`break-words font-bold tracking-tight text-white ${
          priceAvailable
            ? large
              ? "text-4xl md:text-5xl"
              : "text-2xl md:text-3xl"
            : "text-sm md:text-base"
        }`}
      >

        {unavailable
          ? "Pricing unavailable"
          : validPrice
            ? formatPublicPrice(priceCents)
            : "Pricing pending"}

      </p>

      {unavailable && (

        <p className="mt-1 text-xs text-[#b9afc9]">
          Please check back later.
        </p>

      )}

    </div>

  );
}

interface PublicProductCardProps {
  product: StorefrontProduct;
  priceCents?: number;
  pricingUnavailable?: boolean;
}

export default function PublicProductCard({
  product,
  priceCents,
  pricingUnavailable = false,
}: PublicProductCardProps) {

  const variant = product.variants[0];

  const multipleVariants =
    product.variants.length > 1;

  const productUrl =
    `/products/${product.slug}`;

  const referencePrice =
    product.reviewStatus !== "rejected"
      ? priceCents
      : undefined;

  return (

    <li className="min-w-0">

      <article className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#493064] bg-[#110d19] transition-colors hover:border-[#a855f7]">

        <Link
          href={productUrl}
          aria-label={`View ${product.name}`}
          className="relative isolate block aspect-square overflow-hidden border-b border-[#493064]"
          style={{
            background: `
              radial-gradient(
                ellipse at 50% 45%,
                rgba(139,18,207,0.30),
                transparent 65%
              ),
              linear-gradient(
                145deg,
                #211334,
                #10091c
              )
            `,
          }}
        >

          {product.imagePath ? (

            <Image
              src={product.imagePath}
              alt={product.imageAlt}
              fill
              unoptimized={
                product.imagePath.startsWith(
                  "/api/catalog-media/"
                )
              }
              sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
              className="object-contain p-3 transition-transform duration-300 motion-safe:group-hover:scale-105 sm:p-5"
            />

          ) : (

            <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">

              <Package
                size={34}
                className="text-purple-400"
                aria-hidden="true"
              />

              <p className="text-xs text-[#b9afc9]">
                Image unavailable
              </p>

            </div>

          )}

        </Link>

        <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-5">

          <Link href={productUrl}>

            <h3 className="min-h-[40px] break-words text-sm font-bold leading-snug text-white hover:text-purple-300 md:min-h-[48px] md:text-lg">
              {product.name}
            </h3>

          </Link>

          <div className="mt-2">

            <span className="inline-flex rounded-md border border-purple-400/20 bg-purple-500/10 px-2.5 py-1 text-xs font-medium text-[#d8b4fe] md:text-sm">

              {multipleVariants
                ? `${product.variants.length} Variants`
                : variant
                  ? `${variant.labeledQuantityMg} mg`
                  : "Details pending"}

            </span>

          </div>

          {product.reviewStatus !== "verified" && (

            <p className="mt-2 text-[11px] text-[#b9afc9]">

              {product.reviewStatus === "rejected"
                ? "Product information not verified"
                : "Pending review"}

            </p>

          )}

          <div className="mt-auto pt-5">

            {multipleVariants ? (

              <p className="text-sm font-medium text-[#b9afc9]">
                View variant details
              </p>

            ) : (

              <PublicPrice
                priceCents={referencePrice}
                unavailable={pricingUnavailable}
              />

            )}

          </div>

          {!multipleVariants && variant && (

            <div className="mt-4">

              <PurchaseControls
                sku={variant.sku}
                available={false}
                compact
              />

            </div>

          )}

          <Link
            href={productUrl}
            className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-lg border border-[#493064] px-3 py-2 text-purple-300 transition-colors hover:border-purple-500 hover:bg-purple-500/10"
          >

            <span className="text-xs font-medium md:text-sm">
              View Product
            </span>

            <ArrowRight
              size={16}
              className="shrink-0"
              aria-hidden="true"
            />

          </Link>

        </div>

      </article>

    </li>

  );
}
