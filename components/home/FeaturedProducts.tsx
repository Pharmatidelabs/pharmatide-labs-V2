
import Link from "next/link";

import {
  ArrowRight,
} from "lucide-react";

import {
  getStorefrontCatalog,
} from "@/lib/products/storefront-catalog";

import {
  getPublicPrices,
} from "@/lib/products/public-pricing";

import PublicProductCard from
  "@/components/products/PublicProductCard";


// =================================================
// HOMEPAGE FEATURED PRODUCTS
//
// Uses independent homepage display ordering.
//
// Ordering is managed through:
// /admin/products/display-order
// =================================================

export default async function FeaturedProducts() {

  const [catalog, pricing] =
    await Promise.all([

      getStorefrontCatalog(
        4,
        0,
        "homepage"
      ),

      getPublicPrices(),

    ]);

  const featuredProducts =
    catalog.status === "success"
      ? catalog.products
      : [];

  const totalProducts =
    catalog.status === "success"
      ? catalog.totalProducts
      : 0;

  return (

    <section
      id="featured-products"
      aria-labelledby="featured-products-heading"
      className="relative isolate overflow-hidden bg-[#09070d] py-10 text-white md:py-16"
    >

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background: `
            radial-gradient(
              ellipse at 50% 0%,
              rgba(101,0,255,0.12),
              transparent 60%
            )
          `,
        }}
      />

      <div className="site-container">

        <div className="mb-7 text-center md:mb-10">

          <p className="mb-3 text-[11px] font-bold tracking-[0.2em] text-[#c084fc]">
            PHARMATIDE LABS
          </p>

          <h2
            id="featured-products-heading"
            className="text-3xl font-bold tracking-tight md:text-5xl"
          >

            Featured{" "}

            <span className="text-[#c084fc]">
              Products
            </span>

          </h2>

          <div
            aria-hidden="true"
            className="mx-auto my-5 h-[2px] w-14 bg-gradient-to-r from-[#6500ff] to-[#c084fc]"
          />

          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#b9afc9] md:text-base">
            Explore selected records from our
            product information catalog.
          </p>

        </div>

        {catalog.status === "unavailable" ? (

          <p className="rounded-xl border border-[#493064] bg-[#110d19] p-6 text-center text-sm text-[#b9afc9]">
            Product information is temporarily
            unavailable.
          </p>

        ) : featuredProducts.length === 0 ? (

          <p className="rounded-xl border border-[#493064] bg-[#110d19] p-6 text-center text-sm text-[#b9afc9]">
            Verified product information will
            appear here when available.
          </p>

        ) : (

          <ul className="grid min-w-0 grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 lg:gap-6">

            {featuredProducts.map((product) => (

              <PublicProductCard
                key={product.id}
                product={product}
                priceCents={
                  pricing.prices[
                    product.variants[0]?.sku ?? ""
                  ]
                }
                pricingUnavailable={
                  pricing.unavailable
                }
              />

            ))}

          </ul>

        )}

        <div className="mx-auto mt-7 max-w-[340px] md:mt-10">

          <Link
            href="/products"
            className="button-primary min-h-[54px] w-full"
          >

            {totalProducts > 0
              ? `View All ${totalProducts} Products`
              : "View Product Catalog"}

            <ArrowRight
              size={19}
              aria-hidden="true"
            />

          </Link>

        </div>

        {featuredProducts.length > 0 && (

          <p className="mx-auto mt-5 max-w-xl text-center text-xs leading-relaxed text-[#b9afc9]">
            Placeholder prices are not purchase
            offers. Purchasing is currently
            unavailable.
          </p>

        )}

      </div>

    </section>

  );
}
