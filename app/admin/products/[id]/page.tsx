import type { Metadata } from "next";

import { redirect, notFound } from "next/navigation";

import {
  ArrowLeft,
  FileText,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import ProductContentPanel from
  "@/components/admin/ProductContentPanel";

import ProductVisibilityToggle from
  "@/components/admin/ProductVisibilityToggle";

import ProductPricingEditor from
  "@/components/admin/ProductPricingEditor";

import ProductMediaManager from
  "@/components/admin/ProductMediaManager";

import type {
  ProductPricingVariant,
} from "@/components/admin/ProductPricingEditor";

import {
  setProductVisibilityAction,
} from "../visibility-actions";

// =================================================
// PAGE CONFIGURATION
// =================================================

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit Product",
  robots: {
    index: false,
    follow: false,
  },
};

// =================================================
// TYPES
// =================================================

interface ProductPageProps {
  params: Promise<{
    id: string;
  }>;
}

interface EditableProduct {
  id: string;
  name: string;
  code: string;
  published: boolean;
  reviewStatus: string;
  variantIds: string[];
}

type ProductLookupResult =
  | {
      status: "found";
      product: EditableProduct;
    }
  | {
      status: "missing";
    }
  | {
      status: "unavailable";
    };

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const MAX_INTEGER = 2147483647;

const REVIEW_STATUSES = new Set([
  "pending_review",
  "verified",
  "rejected",
]);

const PRICE_MATCH_STATUSES = new Set([
  "pending_review",
  "matched",
  "identity_unconfirmed",
  "rejected",
]);

// =================================================
// GENERAL VALIDATION
// =================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function validUuid(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

function validText(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
}

function validNullableText(
  value: unknown
): value is string | null {
  return (
    value === null ||
    typeof value === "string"
  );
}

function validInteger(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_INTEGER
  );
}

function validNullableInteger(
  value: unknown
): value is number | null {
  return (
    value === null ||
    validInteger(value)
  );
}

// =================================================
// ADMINISTRATIVE CATALOG VALIDATION
// =================================================

function findCatalogProduct(
  data: unknown,
  productId: string
): ProductLookupResult {

  if (!Array.isArray(data)) {
    return {
      status: "unavailable",
    };
  }

  const seenIds = new Set<string>();
  const seenVariantIds = new Set<string>();

  let product: EditableProduct | null = null;

  for (const row of data) {

    if (
      !isRecord(row) ||
      !validUuid(row.product_id) ||
      !validText(row.product_code) ||
      !validText(row.name) ||
      typeof row.published !== "boolean" ||
      typeof row.review_status !== "string" ||
      !REVIEW_STATUSES.has(row.review_status) ||
      !Array.isArray(row.variant_ids)
    ) {
      return {
        status: "unavailable",
      };
    }

    const normalizedId =
      row.product_id.toLowerCase();

    if (seenIds.has(normalizedId)) {
      return {
        status: "unavailable",
      };
    }

    seenIds.add(normalizedId);

    const variantIds: string[] = [];

    for (const variantId of row.variant_ids) {

      if (!validUuid(variantId)) {
        return {
          status: "unavailable",
        };
      }

      const normalizedVariantId =
        variantId.toLowerCase();

      if (
        seenVariantIds.has(normalizedVariantId)
      ) {
        return {
          status: "unavailable",
        };
      }

      seenVariantIds.add(
        normalizedVariantId
      );

      variantIds.push(
        normalizedVariantId
      );
    }

    if (normalizedId === productId) {

      product = {
        id: normalizedId,
        name: row.name,
        code: row.product_code,
        published: row.published,
        reviewStatus: row.review_status,
        variantIds,
      };
    }
  }

  if (!product) {
    return {
      status: "missing",
    };
  }

  return {
    status: "found",
    product,
  };
}

// =================================================
// PRIVATE PRICING AND INVENTORY VALIDATION
//
// Migration 040:
// pl_admin_get_product_pricing
//
// Validate product ownership, variant membership,
// monetary values and inventory consistency.
//
// Missing values remain NULL.
// =================================================

function parseProductPricing(
  data: unknown,
  product: EditableProduct
): ProductPricingVariant[] | null {

  if (!Array.isArray(data)) {
    return null;
  }

  const variants: ProductPricingVariant[] = [];

  const expectedIds = new Set(
    product.variantIds
  );

  const seenIds = new Set<string>();
  const seenSkus = new Set<string>();

  for (const row of data) {

    if (
      !isRecord(row) ||

      !validUuid(row.product_id) ||

      row.product_id.toLowerCase() !==
        product.id ||

      !validText(row.product_code) ||

      row.product_code !== product.code ||

      !validText(row.product_name) ||

      typeof row.published !== "boolean" ||

      typeof row.product_review_status !==
        "string" ||

      !REVIEW_STATUSES.has(
        row.product_review_status
      ) ||

      !validUuid(row.variant_id) ||

      !validText(row.sku) ||

      typeof row.labeled_quantity_mg !==
        "number" ||

      !Number.isFinite(
        row.labeled_quantity_mg
      ) ||

      row.labeled_quantity_mg <= 0 ||

      typeof row.variant_review_status !==
        "string" ||

      !REVIEW_STATUSES.has(
        row.variant_review_status
      ) ||

      !validNullableInteger(
        row.retail_price_cents
      ) ||

      !validNullableText(
        row.price_source_reference
      ) ||

      typeof row.price_match_status !==
        "string" ||

      !PRICE_MATCH_STATUSES.has(
        row.price_match_status
      ) ||

      typeof row.price_publication_approved !==
        "boolean" ||

      !validNullableInteger(
        row.wholesale_cost_cents
      ) ||

      typeof row.inventory_record_exists !==
        "boolean" ||

      !validNullableInteger(
        row.actual_quantity
      ) ||

      !validNullableInteger(
        row.reserved_quantity
      ) ||

      !validNullableInteger(
        row.available_quantity
      ) ||

      !validNullableInteger(
        row.low_stock_threshold
      ) ||

      !validNullableText(
        row.inventory_status
      )
    ) {
      return null;
    }

    // Confirm that the variant belongs to
    // the current product.

    const variantId =
      row.variant_id.toLowerCase();

    if (
      !expectedIds.has(variantId) ||
      seenIds.has(variantId) ||
      seenSkus.has(row.sku)
    ) {
      return null;
    }

    // Validate inventory consistency.

    if (row.inventory_record_exists) {

      if (
        row.reserved_quantity === null ||
        row.low_stock_threshold === null
      ) {
        return null;
      }

      if (row.actual_quantity === null) {

        if (
          row.reserved_quantity !== 0 ||
          row.available_quantity !== null
        ) {
          return null;
        }

      } else {

        if (
          row.reserved_quantity >
            row.actual_quantity ||

          row.available_quantity !==
            row.actual_quantity -
            row.reserved_quantity
        ) {
          return null;
        }
      }

    } else {

      // Missing inventory must never be
      // interpreted as zero inventory.

      if (
        row.actual_quantity !== null ||
        row.reserved_quantity !== null ||
        row.available_quantity !== null ||
        row.low_stock_threshold !== null ||
        row.inventory_status !== null
      ) {
        return null;
      }
    }

    seenIds.add(variantId);
    seenSkus.add(row.sku);

    // Return only fields required by the
    // authorized product pricing editor.

    variants.push({
      product_id: product.id,

      product_code:
        row.product_code,

      product_name:
        row.product_name,

      published:
        row.published,

      product_review_status:
        row.product_review_status,

      variant_id:
        variantId,

      sku:
        row.sku,

      labeled_quantity_mg:
        row.labeled_quantity_mg,

      variant_review_status:
        row.variant_review_status,

      retail_price_cents:
        row.retail_price_cents,

      price_source_reference:
        row.price_source_reference,

      price_match_status:
        row.price_match_status,

      price_publication_approved:
        row.price_publication_approved,

      wholesale_cost_cents:
        row.wholesale_cost_cents,

      inventory_record_exists:
        row.inventory_record_exists,

      actual_quantity:
        row.actual_quantity,

      reserved_quantity:
        row.reserved_quantity,

      available_quantity:
        row.available_quantity,

      low_stock_threshold:
        row.low_stock_threshold,

      inventory_status:
        row.inventory_status,
    });
  }

  // Every expected variant must be
  // returned exactly once.

  if (
    variants.length !== expectedIds.size
  ) {
    return null;
  }

  return variants;
}

// =================================================
// INDIVIDUAL PRODUCT EDITOR
// =================================================

export default async function EditProductPage({
  params,
}: ProductPageProps) {

  // ===============================================
  // REQUIRE AUTHORIZED OWNER SESSION
  // ===============================================

  const session = await getAdminSession();

  if (!session) {
    redirect("/admin/login");
  }

  if (
    !session.mfaVerified ||
    session.role !== "owner"
  ) {
    redirect("/admin");
  }

  // ===============================================
  // VALIDATE PRODUCT IDENTIFIER
  // ===============================================

  const { id } = await params;

  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const productId = id.toLowerCase();

  // ===============================================
  // RETRIEVE ADMINISTRATIVE PRODUCT CATALOG
  // ===============================================

  let lookup: ProductLookupResult = {
    status: "unavailable",
  };

  try {

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_catalog_products"
      );

    if (!error) {
      lookup = findCatalogProduct(
        data,
        productId
      );
    }

  } catch {

    lookup = {
      status: "unavailable",
    };
  }

  // ===============================================
  // NONEXISTENT PRODUCT
  // ===============================================

  if (lookup.status === "missing") {
    notFound();
  }

  // ===============================================
  // CATALOG RETRIEVAL FAILURE
  // ===============================================

  if (lookup.status === "unavailable") {

    return (

      <main className="min-h-screen px-4 py-6 text-gray-100 sm:px-6 lg:px-8">

        <div className="mx-auto max-w-6xl space-y-6">

          <a
            href="/admin/products"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#35303f] bg-[#1c1923] px-4 py-2 text-sm font-medium text-purple-300 hover:border-purple-600 hover:text-purple-200"
          >
            <ArrowLeft
              size={18}
              aria-hidden="true"
            />

            Back to Products

          </a>

          <section
            role="alert"
            className="space-y-4 rounded-xl border border-amber-900 bg-[#352a16] p-5"
          >

            <div className="flex items-center gap-3">

              <AlertCircle
                size={23}
                className="shrink-0 text-amber-300"
                aria-hidden="true"
              />

              <h1 className="text-xl font-semibold text-amber-200">

                Product Temporarily Unavailable

              </h1>

            </div>

            <p className="text-sm leading-relaxed text-amber-300">

              The current product information
              could not be retrieved.
              No product changes have been made.

            </p>

            <a
              href={`/admin/products/${productId}`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#493064] bg-[#302044] px-4 py-2 text-sm font-medium text-purple-200 hover:bg-[#3c2957]"
            >

              Try Again

            </a>

          </section>

        </div>

      </main>
    );
  }

  const product = lookup.product;

  // ===============================================
  // RETRIEVE PRIVATE PRICING AND INVENTORY
  //
  // Never use the public price RPC for
  // private wholesale costs or draft prices.
  // ===============================================

  let pricingVariants:
    ProductPricingVariant[] | null = null;

  try {

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_product_pricing",
        {
          p_product_id: product.id,
        }
      );

    if (!error) {

      pricingVariants =
        parseProductPricing(
          data,
          product
        );
    }

  } catch {

    pricingVariants = null;
  }

  // ===============================================
  // INDIVIDUAL PRODUCT PAGE
  // ===============================================

  return (

    <main className="min-h-screen px-4 py-6 text-gray-100 sm:px-6 lg:px-8">

      <div className="mx-auto max-w-6xl space-y-6">

        {/* BACK TO PRODUCT LIST */}

        <a
          href="/admin/products"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#35303f] bg-[#1c1923] px-4 py-2 text-sm font-medium text-purple-300 hover:border-purple-600 hover:text-purple-200"
        >

          <ArrowLeft
            size={18}
            aria-hidden="true"
          />

          Back to Products

        </a>

        {/* PAGE HEADER */}

        <header className="space-y-3">

          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">

            Catalog Management

          </p>

          <div className="flex items-center gap-3">

            <FileText
              size={27}
              className="shrink-0 text-purple-400"
              aria-hidden="true"
            />

            <h1 className="min-w-0 break-words text-3xl font-bold">

              {product.name}

            </h1>

          </div>

          {/* PRODUCT IDENTIFICATION */}

          <div className="flex flex-wrap items-center gap-3">

            <span className="rounded-md border border-[#35303f] bg-[#25212e] px-2.5 py-1 text-xs font-medium text-gray-300">

              {product.code}

            </span>

            <span className="text-xs text-gray-400">

              Edit Product

            </span>

          </div>

          <p className="text-sm leading-relaxed text-gray-400">

            Manage product visibility, images,
            pricing, inventory, research
            information and search engine
            optimization.

          </p>

          <div className="flex items-center gap-2 text-xs text-green-300">

            <ShieldCheck
              size={15}
              aria-hidden="true"
            />

            Secure owner editing session

          </div>

        </header>

        {/* =========================================
            QUICK SECTION NAVIGATION
        ========================================== */}

        <nav
          aria-label="Product editing sections"
          className="flex flex-wrap gap-2"
        >

          <a
            href="#product-visibility"
            className="inline-flex min-h-10 items-center rounded-lg border border-[#35303f] bg-[#1c1923] px-3 py-2 text-xs font-medium text-purple-300 hover:border-purple-600"
          >

            Visibility

          </a>

          <a
            href="#product-media-section"
            className="inline-flex min-h-10 items-center rounded-lg border border-[#35303f] bg-[#1c1923] px-3 py-2 text-xs font-medium text-purple-300 hover:border-purple-600"
          >

            Product Media

          </a>

          <a
            href="#product-content-editor"
            className="inline-flex min-h-10 items-center rounded-lg border border-[#35303f] bg-[#1c1923] px-3 py-2 text-xs font-medium text-purple-300 hover:border-purple-600"
          >

            Content &amp; SEO

          </a>

          <a
            href="#product-pricing-section"
            className="inline-flex min-h-10 items-center rounded-lg border border-[#35303f] bg-[#1c1923] px-3 py-2 text-xs font-medium text-purple-300 hover:border-purple-600"
          >

            Pricing &amp; Inventory

          </a>

        </nav>

        {/* =========================================
            PRODUCT VISIBILITY
        ========================================== */}

        <section
          id="product-visibility"
          aria-label="Product visibility management"
          className="scroll-mt-24"
        >

          <ProductVisibilityToggle
            productId={product.id}
            productName={product.name}
            published={product.published}
            reviewStatus={product.reviewStatus}
            setVisibilityAction={
              setProductVisibilityAction
            }
          />

        </section>

        {/* =========================================
            PRODUCT MEDIA MANAGEMENT

            Existing and newly uploaded images.
            Private owner previews.
            Secure uploads and WebP optimization.
            Product-specific media records.
        ========================================== */}

        <div
          id="product-media-section"
          className="min-w-0 scroll-mt-24"
        >

          <ProductMediaManager
            key={product.id}
            productId={product.id}
          />

        </div>

        {/* =========================================
            PRODUCT CONTENT AND SEO

            Existing description, research
            information and publication workflow.
        ========================================== */}

        <div
          id="product-content-editor"
          className="min-w-0 scroll-mt-24"
        >

          <ProductContentPanel
            productId={productId}
          />

        </div>

        {/* =========================================
            INDIVIDUAL PRICING AND INVENTORY
        ========================================== */}

        <div
          id="product-pricing-section"
          className="min-w-0 scroll-mt-24"
        >

          {pricingVariants === null ? (

            <section
              role="alert"
              className="space-y-4 rounded-xl border border-amber-900 bg-[#352a16] p-4 sm:p-5"
            >

              <div className="flex items-center gap-3">

                <AlertCircle
                  size={21}
                  className="shrink-0 text-amber-300"
                  aria-hidden="true"
                />

                <h2 className="font-semibold text-amber-200">

                  Pricing &amp; Inventory Temporarily Unavailable

                </h2>

              </div>

              <p className="text-sm leading-relaxed text-amber-300">

                The current pricing or inventory
                information could not be retrieved
                or verified. Editing has been
                disabled for this section to protect
                existing product information.

              </p>

              <p className="text-xs leading-relaxed text-gray-300">

                Product visibility, media and
                content editing remain available.

              </p>

              <div className="flex flex-wrap gap-3">

                <a
                  href={`/admin/products/${productId}#product-pricing-section`}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#493064] bg-[#302044] px-4 py-2 text-sm font-medium text-purple-200 hover:bg-[#3c2957]"
                >

                  Try Again

                </a>

                <a
                  href="/admin/products?manage=1#product-costs"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#35303f] bg-[#1c1923] px-4 py-2 text-sm font-medium text-gray-200 hover:border-purple-600"
                >

                  Existing Management Tools

                </a>

              </div>

            </section>

          ) : (

            <ProductPricingEditor
              key={product.id}
              variants={pricingVariants}
            />

          )}

        </div>

        {/* =========================================
            PRODUCT MANAGEMENT NOTICES
        ========================================== */}

        <footer className="space-y-3 border-t border-[#35303f] py-4 text-xs leading-relaxed text-gray-400">

          <p>

            <strong className="text-gray-200">
              Save Draft:
            </strong>
            {" "}
            Stores product content privately
            without changing the public website.

          </p>

          <p>

            <strong className="text-gray-200">
              Save:
            </strong>
            {" "}
            Saves and approves reviewed product
            content for storefront display.
            Hidden products remain hidden.

          </p>

          <p>

            <strong className="text-gray-200">
              Product Media:
            </strong>
            {" "}
            Newly uploaded images remain private
            until approved. Uploading images
            does not automatically replace the
            current primary product image.

          </p>

          <p>

            Changing product visibility does
            not automatically publish unsaved
            or unapproved content drafts.

          </p>

          <p>

            Retail price publication approval
            is separate from product visibility,
            scientific verification and
            commercial authorization.

          </p>

        </footer>

      </div>

    </main>

  );
}
