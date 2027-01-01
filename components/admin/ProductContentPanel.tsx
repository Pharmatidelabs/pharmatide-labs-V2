import "server-only";

import { getAdminSession } from "@/lib/supabase/admin-server";

import FormatAwareProductContentEditor, {
  type ProductContentDraft,
} from "@/components/admin/FormatAwareProductContentEditor";

import type { NewProductContent } from "@/app/admin/products/create-actions";

import type { ProductContentFormat } from "@/components/shared/ProductDescriptionRenderer";


// =================================================
// PHARMATIDE LABS
// SECURE FORMAT-AWARE PRODUCT CONTENT PANEL
//
// Supports:
// - Individual product content editing
// - Multi-product administrative editing
// - Plain text, Markdown and HTML
// - Owner authorization and MFA
//
// Private draft retrieval only.
// =================================================

interface ProductContentPanelProps {
  productId?: string;
}


// =================================================
// VALIDATION CONFIGURATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const SLUG_PATTERN =
  /^[a-z0-9]+(-[a-z0-9]+)*$/;

const MAX_REVISION = 2147483647;

const FIELD_LIMITS: Record<
  keyof NewProductContent,
  number
> = {
  short_description: 1000,
  product_description: 20000,
  product_highlights: 4000,
  research_faq: 10000,
  scientific_references: 10000,
  image_alt_text: 300,
  seo_title: 200,
  meta_description: 500,
};

const FIELD_NAMES = Object.keys(
  FIELD_LIMITS
) as (keyof NewProductContent)[];


// =================================================
// VALIDATION HELPERS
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

function validContentFormat(
  value: unknown
): value is ProductContentFormat {

  return (
    value === "plain_text" ||
    value === "markdown_v1" ||
    value === "html_v1"
  );

}


// =================================================
// PARSE PRIVATE PRODUCT CONTENT DRAFTS
//
// Validate the exact shape returned by:
//
// pl_admin_get_product_content_drafts()
//
// Migration 047 includes content_format.
//
// Invalid or unsupported formats are rejected
// instead of silently converting stored content.
// =================================================

function parseDrafts(
  data: unknown
): ProductContentDraft[] | null {

  if (!Array.isArray(data)) {
    return null;
  }

  const products: ProductContentDraft[] = [];

  const seen = new Set<string>();

  for (const row of data) {

    if (!isRecord(row)) {
      return null;
    }


    // =============================================
    // VALIDATE PRODUCT IDENTITY
    // =============================================

    if (
      typeof row.product_id !== "string" ||

      !UUID_PATTERN.test(row.product_id) ||

      typeof row.product_name !== "string" ||

      !row.product_name.trim() ||

      typeof row.slug !== "string" ||

      !SLUG_PATTERN.test(row.slug) ||

      row.slug.length > 150 ||

      typeof row.published !== "boolean"
    ) {

      return null;

    }


    const normalizedId =
      row.product_id.toLowerCase();

    if (seen.has(normalizedId)) {
      return null;
    }


    // =============================================
    // VALIDATE DRAFT REVISION
    // =============================================

    if (
      typeof row.revision !== "number" ||

      !Number.isSafeInteger(row.revision) ||

      row.revision < 0 ||

      row.revision > MAX_REVISION
    ) {

      return null;

    }


    // =============================================
    // VALIDATE DESCRIPTION FORMAT
    // =============================================

    if (!validContentFormat(row.content_format)) {

      return null;

    }


    // Products without existing content drafts
    // must use the default initial format.

    if (
      row.revision === 0 &&
      row.content_format !== "markdown_v1"
    ) {

      return null;

    }


    // =============================================
    // VALIDATE DRAFT TIMESTAMP
    // =============================================

    if (
      row.updated_at !== null &&
      (
        typeof row.updated_at !== "string" ||
        !Number.isFinite(
          Date.parse(row.updated_at)
        )
      )
    ) {

      return null;

    }

    if (
      row.revision === 0 &&
      row.updated_at !== null
    ) {

      return null;

    }

    if (
      row.revision > 0 &&
      row.updated_at === null
    ) {

      return null;

    }


    // =============================================
    // VALIDATE ALL EIGHT CONTENT FIELDS
    //
    // Preserve the original source text.
    // HTML is validated by the shared renderer
    // and format-aware server save action.
    // =============================================

    const fields: NewProductContent = {
      short_description: "",
      product_description: "",
      product_highlights: "",
      research_faq: "",
      scientific_references: "",
      image_alt_text: "",
      seo_title: "",
      meta_description: "",
    };

    for (const field of FIELD_NAMES) {

      const value = row[field];

      if (
        typeof value !== "string" ||

        Array.from(value).length >
          FIELD_LIMITS[field] ||

        value.includes("\u0000")
      ) {

        return null;

      }

      fields[field] = value;

    }


    // =============================================
    // RETURN VALIDATED PRODUCT DRAFT
    // =============================================

    seen.add(normalizedId);

    products.push({

      product_id: normalizedId,

      product_name: row.product_name,

      slug: row.slug,

      published: row.published,

      content_format: row.content_format,

      revision: row.revision,

      updated_at: row.updated_at,

      ...fields,

    });

  }

  return products;

}


// =================================================
// OWNER-ONLY PRODUCT CONTENT PANEL
//
// productId supplied:
//   Display the selected product only.
//
// productId omitted:
//   Display all products with a selector.
//
// Never returns private draft data to
// unauthorized users.
// =================================================

export default async function ProductContentPanel({

  productId,

}: ProductContentPanelProps = {}) {


  // ===============================================
  // VERIFY ADMINISTRATIVE SESSION
  // ===============================================

  const session = await getAdminSession();

  if (
    !session ||
    !session.mfaVerified ||
    session.role !== "owner"
  ) {

    return null;

  }


  let products: ProductContentDraft[] | null = null;

  let invalidProductId = false;

  let productNotFound = false;


  // ===============================================
  // VALIDATE OPTIONAL PRODUCT IDENTIFIER
  // ===============================================

  const normalizedProductId =
    typeof productId === "string"
      ? productId.toLowerCase()
      : undefined;

  if (
    productId !== undefined &&
    (
      !normalizedProductId ||
      !UUID_PATTERN.test(normalizedProductId)
    )
  ) {

    invalidProductId = true;

  }


  // ===============================================
  // RETRIEVE PRIVATE PRODUCT CONTENT
  // ===============================================

  if (!invalidProductId) {

    try {

      const { data, error } =
        await session.supabase.rpc(
          "pl_admin_get_product_content_drafts"
        );

      if (!error) {

        products = parseDrafts(data);

      }

    } catch {

      products = null;

    }

  }


  // ===============================================
  // FILTER TO THE REQUESTED PRODUCT
  //
  // Never fall back to a different product when
  // a specific product UUID was requested.
  // ===============================================

  if (products && normalizedProductId) {

    products = products.filter(

      (product) =>
        product.product_id === normalizedProductId

    );

    if (products.length === 0) {

      productNotFound = true;

    }

  }


  // ===============================================
  // DARK MODE CONTENT MANAGEMENT PANEL
  // ===============================================

  return (

    <section
      id="product-content"
      className={[
        "min-w-0 scroll-mt-6 space-y-5",
        "rounded-2xl border border-[#34343F]",
        "bg-[#101014] p-4 sm:p-6",
        "text-[#F4F4F5]",
        "[color-scheme:dark]",
      ].join(" ")}
    >

      <header className="space-y-2">

        <h2 className="text-xl font-bold">
          Product Content & SEO
        </h2>

        <p className="text-sm leading-relaxed text-[#A1A1AA]">

          Manage product descriptions, HTML formatting,
          research information, scientific references
          and search engine listings.

        </p>

        <p className="text-xs leading-relaxed text-[#A1A1AA]">

          Saving a draft does not modify the
          public website.

        </p>

      </header>


      {/* INVALID PRODUCT IDENTIFIER */}

      {invalidProductId ? (

        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
        >

          The requested product identifier is invalid.
          Return to the product catalog and select
          the product again.

        </div>


      /* PRODUCT CONTENT RETRIEVAL FAILURE */

      ) : products === null ? (

        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
        >

          Product content could not be loaded or
          validated. Refresh the page before editing.

        </div>


      /* REQUESTED PRODUCT NOT FOUND */

      ) : productNotFound ? (

        <div
          role="alert"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300"
        >

          No content record was returned for this
          product. Return to the product catalog
          and open the product again.

        </div>


      /* FORMAT-AWARE PRODUCT EDITOR */

      ) : (

        <FormatAwareProductContentEditor
          key={normalizedProductId ?? "all-products"}
          products={products}
        />

      )}

    </section>

  );

}
