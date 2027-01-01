import type { Metadata } from "next";

import Image from "next/image";
import Link from "next/link";

import { notFound } from "next/navigation";

import {
  ArrowLeft,
  ChevronRight,
  FileCheck,
  Layers,
  Package,
  UserRound,
} from "lucide-react";

import {
  getStorefrontProduct,
  type StorefrontProduct,
} from "@/lib/products/storefront-catalog";

import {
  getPublicPrices,
} from "@/lib/products/public-pricing";

import {
  getPublicProductContent,
  type PublicProductContent,
} from "@/lib/products/public-content";

import ResearchCostEstimate from
  "@/components/products/ResearchCostEstimate";

import ProductInformation from
  "@/components/products/ProductInformation";

import ProductVariantSelector from
  "@/components/products/ProductVariantSelector";

import PurchaseControls from
  "@/components/cart/PurchaseControls";

import ProductDescriptionRenderer from
  "@/components/shared/ProductDescriptionRenderer";


// =================================================
// PHARMATIDE LABS
// PUBLIC PRODUCT DETAIL PAGE
//
// Approved product content.
// Dynamic SEO titles and meta descriptions.
// Canonical URL generation.
//
// Private drafts are never publicly displayed.
// Search engine indexing remains disabled.
// =================================================

export const dynamic = "force-dynamic";

export const dynamicParams = true;

const SITE_URL = "https://pharmatidelabs.com";

interface ProductPageProps {
  params: Promise<{
    slug: string;
  }>;
}


// =================================================
// SHARED APPROVED CONTENT LOOKUP
//
// Both metadata and page rendering use the
// same approved-content validation rules.
// =================================================

async function getApprovedContent(
  product: StorefrontProduct
): Promise<PublicProductContent | null> {

  if (
    product.reviewStatus !== "verified" ||
    process.env.PL_CATALOG_SOURCE !== "database"
  ) {
    return null;
  }

  const result = await getPublicProductContent(
    product.slug
  );

  if (result.status !== "found") {
    return null;
  }

  const { content } = result;

  if (
    content.product_code !== product.id ||
    content.slug !== product.slug ||
    content.product_name !== product.name
  ) {
    return null;
  }

  return content;

}


// =================================================
// SEO METADATA
//
// Approved custom SEO titles are used exactly
// as entered, without the root layout adding
// another brand suffix.
//
// Private draft metadata is never retrieved.
// =================================================

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {

  const { slug } = await params;

  const result = await getStorefrontProduct(slug);

  if (result.status !== "found") {

    return {
      title:
        result.status === "missing"
          ? "Product Not Found"
          : "Product Information Unavailable",

      robots: {
        index: false,
        follow: false,
      },
    };

  }

  const { product } = result;

  const approvedContent =
    await getApprovedContent(product);

  const customTitle =
    approvedContent?.seo_title.trim() || "";

  const customDescription =
    approvedContent?.meta_description.trim() || "";

  const fallbackTitle =
    `${product.name} Product Information`;

  const fallbackDescription =
    `View information about ${product.name} and supporting documentation from Pharmatide Labs.`;

  const canonicalUrl =
    `${SITE_URL}/products/${encodeURIComponent(product.slug)}`;

  return {

    title: customTitle
      ? {
          absolute: customTitle,
        }
      : fallbackTitle,

    description:
      customDescription || fallbackDescription,

    alternates: {
      canonical: canonicalUrl,
    },

    // Development indexing restrictions.
    // Do not enable indexing until approved.

    robots: {
      index: false,
      follow: false,
    },

  };

}


// =================================================
// APPROVED RESEARCH CONTENT SECTION
//
// Supporting fields remain safely rendered text.
// HTTPS URLs are automatically clickable through
// ProductDescriptionRenderer.
// =================================================

function ResearchContentSection({
  title,
  content,
}: {
  title: string;
  content: string;
}) {

  if (!content.trim()) {
    return null;
  }

  return (

    <section className="min-w-0 rounded-xl border border-[#493064] bg-[#110d19] p-5 md:p-8">

      <h2 className="mb-4 text-xl font-semibold text-white">
        {title}
      </h2>

      <ProductDescriptionRenderer
        content={content}
        format="plain_text"
      />

    </section>

  );

}


// =================================================
// MAIN PRODUCT PAGE
// =================================================

export default async function ProductPage({
  params,
}: ProductPageProps) {

  const { slug } = await params;

  const result = await getStorefrontProduct(slug);

  // Hidden and missing products are not exposed.

  if (result.status === "missing") {
    notFound();
  }

  if (result.status === "unavailable") {

    return (

      <main className="min-h-[65vh] bg-[#09070d] px-4 py-12 text-white">

        <section className="mx-auto max-w-lg space-y-4 rounded-2xl border border-[#493064] bg-[#110d19] p-6 text-center">

          <h1 className="text-2xl font-bold">
            Product Information Unavailable
          </h1>

          <p className="text-sm leading-relaxed text-[#b9afc9]">
            This product information could not
            be retrieved. Please try again.
          </p>

          <Link
            href={`/products/${slug}`}
            className="flex min-h-12 items-center justify-center rounded-xl border border-purple-500 px-4 text-purple-300"
          >
            Try Again
          </Link>

          <Link
            href="/products"
            className="flex min-h-11 items-center justify-center text-sm text-purple-300"
          >
            Return to All Products
          </Link>

        </section>

      </main>

    );

  }

  const { product } = result;

  const variant = product.variants[0];

  const multipleVariants =
    product.variants.length > 1;

  const verified =
    product.reviewStatus === "verified";

  const rejected =
    product.reviewStatus === "rejected";


  // ===============================================
  // LOAD APPROVED CONTENT AND RETAIL PRICING
  // ===============================================

  const [pricing, approvedContent] =
    await Promise.all([

      getPublicPrices(),

      getApprovedContent(product),

    ]);


  // ===============================================
  // APPROVED IMAGE ALTERNATIVE TEXT
  // ===============================================

  const productImageAlt =
    approvedContent?.image_alt_text.trim() ||
    product.imageAlt;


  // ===============================================
  // EXISTING PRICING AND VARIANT CONFIGURATION
  // ===============================================

  const referencePriceCents =
    variant &&
    !rejected &&
    !pricing.unavailable

      ? pricing.prices[variant.sku]

      : undefined;

  const variantOptions =
    product.variants.map((entry) => {

      const price =
        verified && !pricing.unavailable

          ? pricing.prices[entry.sku]

          : undefined;

      return {

        sku: entry.sku,

        labeledQuantityMg:
          entry.labeledQuantityMg,

        priceCents:
          typeof price === "number" &&
          Number.isSafeInteger(price) &&
          price > 0

            ? price

            : null,

      };

    });


  // ===============================================
  // VERIFIED PRODUCT SPECIFICATIONS
  // ===============================================

  const specifications = [

    {
      label: "Product Name",
      value: product.name,
    },

    {
      label: "Product Reference",
      value: product.id,
    },

    {
      label: "Intended Use",
      value: "Laboratory Research Only",
    },

    {
      label: "Verification Status",
      value: verified

        ? "Verified"

        : rejected

          ? "Not verified"

          : "Pending review",
    },

    ...product.variants.map(
      (entry) => ({
        label: `Labeled Quantity (${entry.sku})`,
        value: `${entry.labeledQuantityMg} mg`,
      })
    ),

    ...product.specifications.map(
      (entry) => ({
        label: entry.label,
        value: entry.value,
      })
    ),

  ];


  // ===============================================
  // PUBLIC STOREFRONT
  // ===============================================

  return (

    <main className="min-h-screen bg-[#09070d] text-white">


      {/* BREADCRUMB */}

      <div className="border-b border-[#39264e] bg-[#110d19]">

        <div className="site-container py-4">

          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 text-xs text-[#b9afc9] md:text-sm"
          >

            <Link href="/">
              Home
            </Link>

            <ChevronRight
              size={14}
              aria-hidden="true"
            />

            <Link href="/products">
              Products
            </Link>

            <ChevronRight
              size={14}
              aria-hidden="true"
            />

            <span
              aria-current="page"
              className="break-words text-[#c084fc]"
            >
              {product.name}
            </span>

          </nav>

        </div>

      </div>


      <div className="site-container py-6 md:py-10">


        {/* BACK TO PRODUCTS */}

        <Link
          href="/products"
          className="mb-6 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#c084fc]"
        >

          <ArrowLeft
            size={18}
            aria-hidden="true"
          />

          All Products

        </Link>


        {/* MAIN PRODUCT LAYOUT */}

        <div className="grid min-w-0 items-start gap-8 md:grid-cols-2 lg:gap-14">


          {/* PRODUCT IMAGE */}

          <div
            className="relative aspect-square min-w-0 overflow-hidden rounded-2xl border border-[#493064]"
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
                alt={productImageAlt}
                fill
                unoptimized={
                  product.imagePath.startsWith(
                    "/api/catalog-media/"
                  )
                }
                loading="eager"
                sizes="(max-width: 767px) 100vw, 50vw"
                className="object-contain p-5 md:p-8"
              />

            ) : (

              <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">

                <Package
                  size={48}
                  className="text-purple-400"
                  aria-hidden="true"
                />

                <p className="text-sm text-[#b9afc9]">
                  Product image unavailable
                </p>

              </div>

            )}

          </div>


          {/* PRODUCT INFORMATION */}

          <div className="min-w-0 md:py-4">

            <p className="mb-3 text-[11px] font-bold tracking-[0.2em] text-[#c084fc]">
              PHARMATIDE LABS
            </p>

            <h1 className="break-words text-3xl font-bold leading-tight tracking-tight md:text-5xl">
              {product.name}
            </h1>


            {/* RESEARCH USE ONLY */}

            <div className="mt-4">

              <span className="inline-flex rounded-md border border-purple-400/30 bg-purple-500/10 px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#d8b4fe]">
                Research Use Only
              </span>

              <p className="mt-2 text-xs leading-relaxed text-[#b9afc9]">
                Intended for laboratory research
                only. Not for human or veterinary use.
              </p>

            </div>


            {/* APPROVED SHORT DESCRIPTION */}

            {approvedContent?.short_description.trim() && (

              <div className="mt-5 min-w-0">

                <ProductDescriptionRenderer
                  content={
                    approvedContent.short_description
                  }
                  format="plain_text"
                />

              </div>

            )}


            {/* PRODUCT SIZE AND REFERENCE */}

            <div className="mt-5 flex flex-wrap items-center gap-3">

              {variant && !multipleVariants && (

                <span className="rounded-lg border border-purple-400/20 bg-purple-500/10 px-4 py-2 text-sm font-medium text-[#d8b4fe]">
                  {variant.labeledQuantityMg} mg
                </span>

              )}

              <span className="break-all text-xs text-[#b9afc9]">
                Reference: {product.id}
              </span>

            </div>

            {!verified && (

              <p className="mt-3 text-xs leading-relaxed text-[#b9afc9]">
                Product information remains
                subject to verification.
              </p>

            )}


            {/* COLLECTION ASSIGNMENTS */}

            {product.collections.length > 0 && (

              <div className="mt-4 flex flex-wrap gap-2">

                {product.collections.map(
                  (collection) => (

                    <span
                      key={collection.slug}
                      className="rounded-md border border-[#493064] px-3 py-2 text-xs text-purple-300"
                    >
                      {collection.name}
                    </span>

                  )
                )}

              </div>

            )}


            {/* VARIANT SELECTION AND PRICING */}

            {multipleVariants ? (

              <section
                aria-label="Product variants"
                className="mt-6"
              >

                <ProductVariantSelector
                  key={product.id}
                  variants={variantOptions}
                  pricingUnavailable={
                    pricing.unavailable
                  }
                />

              </section>

            ) : variant ? (

              <>

                <div className="my-6 border-y border-[#39264e] py-6">

                  <ResearchCostEstimate
                    key={variant.sku}
                    priceCents={
                      referencePriceCents
                    }
                    unavailable={
                      pricing.unavailable
                    }
                  />

                </div>

                <PurchaseControls
                  key={variant.sku}
                  sku={variant.sku}
                />

              </>

            ) : (

              <div className="mt-6 rounded-xl border border-[#493064] bg-[#171021] p-4">

                <p className="text-sm text-[#b9afc9]">
                  Variant information is not
                  currently available.
                </p>

              </div>

            )}


            {variant && (

              <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[#b9afc9]">

                <UserRound
                  size={16}
                  className="text-purple-300"
                  aria-hidden="true"
                />

                No customer account required

              </div>

            )}


            {/* APPROVED PRODUCT DESCRIPTION */}

            <section className="mt-6 min-w-0 rounded-xl border border-[#493064] bg-[#1b1428] p-5">

              <h2 className="text-base font-semibold text-white">
                Product Information
              </h2>

              {approvedContent ? (

                <div className="mt-4 min-w-0">

                  <ProductDescriptionRenderer
                    content={
                      approvedContent.product_description
                    }
                    format={
                      approvedContent.content_format
                    }
                  />

                </div>

              ) : (

                <>

                  <p className="mt-3 whitespace-pre-line break-words text-sm leading-7 text-[#b9afc9]">

                    {product.description ??

                      "Supporting scientific information and product documentation are currently undergoing review."}

                  </p>

                  {product.description &&
                    product.descriptionSource && (

                      <div className="mt-4 border-t border-[#493064] pt-4">

                        <p className="text-xs font-semibold text-purple-300">
                          Source Reference
                        </p>

                        <p className="mt-2 break-all text-xs leading-relaxed text-[#b9afc9]">
                          {product.descriptionSource}
                        </p>

                      </div>

                    )}

                </>

              )}

            </section>


            {/* EXISTING CHECKOUT NOTICE */}

            <p className="mt-5 text-xs leading-relaxed text-[#b9afc9]">

              Reference pricing and estimated
              research costs are provided for
              informational purposes only.
              Checkout is currently unavailable.

            </p>

          </div>

        </div>


        {/* APPROVED RESEARCH HIGHLIGHTS */}

        {approvedContent?.product_highlights.trim() && (

          <div className="mt-8 md:mt-12">

            <ResearchContentSection
              title="Research Highlights"
              content={
                approvedContent.product_highlights
              }
            />

          </div>

        )}


        {/* VERIFIED SPECIFICATIONS */}

        <div className="mt-10 md:mt-14">

          <ProductInformation
            name="Product Specifications"
            description={
              verified

                ? "Product information and available verified specifications."

                : "The following information reflects supplied product records and remains subject to verification."
            }
            specifications={specifications}
          />

        </div>


        {/* APPROVED RESEARCH FAQ */}

        {approvedContent?.research_faq.trim() && (

          <div className="mt-5">

            <ResearchContentSection
              title="Frequently Asked Questions"
              content={
                approvedContent.research_faq
              }
            />

          </div>

        )}


        {/* APPROVED SCIENTIFIC REFERENCES */}

        {approvedContent?.scientific_references.trim() && (

          <div className="mt-5">

            <ResearchContentSection
              title="Scientific References"
              content={
                approvedContent.scientific_references
              }
            />

          </div>

        )}


        {/* EXISTING SPECIFICATION REFERENCES */}

        {product.specifications.length > 0 && (

          <section className="mt-5 space-y-4 rounded-xl border border-[#493064] bg-[#110d19] p-5">

            <h2 className="text-lg font-semibold">
              Specification References
            </h2>

            {product.specifications.map(
              (entry) => (

                <div
                  key={entry.key}
                  className="space-y-1"
                >

                  <p className="text-sm font-medium text-purple-300">
                    {entry.label}
                  </p>

                  <p className="break-all text-xs leading-relaxed text-[#b9afc9]">
                    {entry.sourceReference}
                  </p>

                </div>

              )
            )}

          </section>

        )}


        {/* SUPPORTING DOCUMENTATION */}

        <div className="mt-5 grid gap-4 md:grid-cols-2">

          <div className="rounded-xl border border-[#493064] bg-[#110d19] p-5">

            <FileCheck
              size={28}
              className="mb-4 text-[#c084fc]"
              aria-hidden="true"
            />

            <h2 className="font-semibold">
              Certificates of Analysis
            </h2>

            <p className="mt-2 text-sm leading-6 text-[#b9afc9]">
              Verified analytical documents are
              not currently displayed.
            </p>

          </div>

          <div className="rounded-xl border border-[#493064] bg-[#110d19] p-5">

            <Layers
              size={28}
              className="mb-4 text-[#c084fc]"
              aria-hidden="true"
            />

            <h2 className="font-semibold">
              Batch &amp; Lot Records
            </h2>

            <p className="mt-2 text-sm leading-6 text-[#b9afc9]">
              Batch-specific documentation is
              not currently displayed.
            </p>

          </div>

        </div>

      </div>

    </main>

  );

}
