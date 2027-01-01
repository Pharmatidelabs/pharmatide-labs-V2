
"use server";

import { revalidatePath } from "next/cache";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import { parseProductHtml } from
  "@/lib/products/safe-description-html";

import type { ProductContentFormat } from
  "@/components/shared/ProductDescriptionRenderer";


// =================================================
// PHARMATIDE LABS
// FORMAT-AWARE PRODUCT CREATION SERVER ACTION
//
// Migration 048
//
// Supported formats:
// - plain_text
// - markdown_v1
// - html_v1
//
// All newly created products remain unpublished.
// =================================================


// =================================================
// PRODUCT CONTENT TYPES
// =================================================

export interface NewProductContent {
  short_description: string;
  product_description: string;
  product_highlights: string;
  research_faq: string;
  scientific_references: string;
  image_alt_text: string;
  seo_title: string;
  meta_description: string;
}

export interface CreateProductInput {
  name: string;
  labeledQuantityMg: string;
  slug: string;
  content: NewProductContent;

  // Optional for compatibility with
  // the existing Markdown creation form.
  contentFormat?: ProductContentFormat;
}

export type CreateProductResult =
  | {
      success: true;
      productId: string;
      productCode: string;
      variantId: string;
      sku: string;
      name: string;
      slug: string;
      contentRevision: number;
      contentFormat: ProductContentFormat;
      redirectPath: string;
      message: string;
    }
  | {
      success: false;
      message: string;
    };


// =================================================
// VALIDATION CONFIGURATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const SLUG_PATTERN =
  /^[a-z0-9]+(-[a-z0-9]+)*$/;

const PRODUCT_CODE_PATTERN =
  /^PL-[0-9]{3,9}$/;

const MAX_NAME_LENGTH = 150;

const MAX_SLUG_LENGTH = 150;

const MAX_QUANTITY = 9999.999;


// =================================================
// DATABASE CONTENT LIMITS
// =================================================

const CONTENT_LIMITS: Record<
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

const CONTENT_LABELS: Record<
  keyof NewProductContent,
  string
> = {
  short_description: "Short description",
  product_description: "Product description",
  product_highlights: "Research highlights",
  research_faq: "Research FAQs",
  scientific_references: "Scientific references",
  image_alt_text: "Image alt text",
  seo_title: "SEO page title",
  meta_description: "Meta description",
};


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

function validContentFormat(
  value: unknown
): value is ProductContentFormat {

  return (
    value === "plain_text" ||
    value === "markdown_v1" ||
    value === "html_v1"
  );

}

function failure(
  message: string
): CreateProductResult {

  return {
    success: false,
    message,
  };

}


// =================================================
// URL SLUG GENERATION
// =================================================

function generateSlug(
  name: string
): string {

  return name
    .trim()
    .toLowerCase()
    .replace(/\+/g, " plus ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

}


// =================================================
// LABELED QUANTITY VALIDATION
//
// Catalog label information only.
// Not a dosage recommendation.
// =================================================

function parseQuantity(
  input: string
): number | null {

  const value = input.trim();

  if (!/^\d{1,4}(\.\d{1,3})?$/.test(value)) {
    return null;
  }

  const quantity = Number(value);

  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > MAX_QUANTITY
  ) {
    return null;
  }

  return quantity;

}


// =================================================
// CONTENT VALIDATION
//
// Validate all supported content fields.
//
// HTML validation applies only to the primary
// product description. Other fields remain text.
// =================================================

type ContentValidationResult =
  | {
      valid: true;
      content: NewProductContent;
    }
  | {
      valid: false;
      message: string;
    };


function validateContent(
  content: unknown,
  contentFormat: ProductContentFormat
): ContentValidationResult {

  if (!isRecord(content)) {

    return {
      valid: false,
      message: "Invalid product content.",
    };

  }


  const allowedFields = Object.keys(
    CONTENT_LIMITS
  ) as (keyof NewProductContent)[];


  // Reject unexpected fields, including
  // publication and verification flags.

  for (const key of Object.keys(content)) {

    if (
      !Object.prototype.hasOwnProperty.call(
        CONTENT_LIMITS,
        key
      )
    ) {

      return {
        valid: false,
        message:
          "Unsupported product content field.",
      };

    }

  }


  const normalized: NewProductContent = {
    short_description: "",
    product_description: "",
    product_highlights: "",
    research_faq: "",
    scientific_references: "",
    image_alt_text: "",
    seo_title: "",
    meta_description: "",
  };


  // ===============================================
  // VALIDATE FIELD TYPES AND CHARACTER LIMITS
  // ===============================================

  for (const field of allowedFields) {

    const value = content[field];

    if (value === undefined) {
      continue;
    }

    if (typeof value !== "string") {

      return {
        valid: false,
        message:
          `${CONTENT_LABELS[field]} must be text.`,
      };

    }

    if (
      Array.from(value).length >
      CONTENT_LIMITS[field]
    ) {

      return {
        valid: false,
        message:
          `${CONTENT_LABELS[field]} cannot exceed ` +
          `${CONTENT_LIMITS[field].toLocaleString("en-US")} characters.`,
      };

    }

    if (value.includes("\u0000")) {

      return {
        valid: false,
        message:
          `${CONTENT_LABELS[field]} contains an invalid character.`,
      };

    }

    normalized[field] = value;

  }


  // ===============================================
  // VALIDATE HTML DESCRIPTION
  //
  // Reject unsupported elements, unsafe URLs,
  // arbitrary attributes and malformed markup.
  //
  // Never render or execute raw HTML.
  // ===============================================

  if (contentFormat === "html_v1") {

    const parsed = parseProductHtml(
      normalized.product_description
    );

    if (!parsed.valid) {

      return {
        valid: false,
        message:
          `HTML validation failed on line ${parsed.line}: ` +
          parsed.message,
      };

    }

  }


  // Preserve the owner's original validated source.
  // Do not silently rewrite formatting.

  return {
    valid: true,
    content: normalized,
  };

}


// =================================================
// DATABASE ERROR HANDLING
//
// Never expose raw database errors or internal
// database structures to the browser.
// =================================================

function databaseErrorMessage(
  error: unknown
): string {

  if (!isRecord(error)) {

    return (
      "The product could not be created. " +
      "Check the product list before trying again."
    );

  }

  const message =
    typeof error.message === "string"
      ? error.message
      : "";


  if (
    error.code === "42501" ||
    message.includes(
      "OWNER_AUTHORIZATION_REQUIRED"
    )
  ) {

    return (
      "Owner authorization and two-factor " +
      "authentication are required."
    );

  }


  if (
    message.includes(
      "PRODUCT_SLUG_ALREADY_EXISTS"
    )
  ) {

    return (
      "A product with this URL handle already " +
      "exists. Open the existing product or " +
      "choose a different URL handle."
    );

  }


  if (
    message.includes(
      "PRODUCT_SKU_ALREADY_EXISTS"
    )
  ) {

    return (
      "A duplicate SKU was detected. " +
      "No new product was created."
    );

  }


  if (
    message.includes(
      "INVALID_PRODUCT_NAME"
    )
  ) {

    return (
      "Enter a valid product name " +
      "between 1 and 150 characters."
    );

  }


  if (
    message.includes(
      "INVALID_LABELED_QUANTITY"
    ) ||
    message.includes(
      "PRODUCT_QUANTITY_PRECISION_MISMATCH"
    )
  ) {

    return (
      "Enter a valid labeled quantity between " +
      "0.001 and 9999.999 mg, with no more " +
      "than three decimal places."
    );

  }


  if (
    message.includes(
      "INVALID_PRODUCT_SLUG"
    )
  ) {

    return (
      "The URL handle must contain lowercase " +
      "letters, numbers and single hyphens."
    );

  }


  if (
    message.includes(
      "INVALID_PRODUCT_CONTENT_FORMAT"
    )
  ) {

    return (
      "The selected description format is not supported. " +
      "Choose plain text, Markdown or HTML."
    );

  }


  if (
    message.includes(
      "PRODUCT_CONTENT_FIELD_TOO_LONG"
    )
  ) {

    return (
      "One or more product content fields " +
      "exceed their permitted character limits."
    );

  }


  if (
    message.includes(
      "INVALID_PRODUCT_CONTENT"
    ) ||
    message.includes(
      "UNSUPPORTED_PRODUCT_CONTENT_FIELD"
    ) ||
    message.includes(
      "PRODUCT_CONTENT_PAYLOAD_TOO_LARGE"
    )
  ) {

    return (
      "The product content could not be validated. " +
      "Review the entered information."
    );

  }


  if (
    message.includes(
      "PRODUCT_CONTENT_FORMAT_SAVE_FAILED"
    ) ||
    message.includes(
      "PRODUCT_INVENTORY_INITIALIZATION_FAILED"
    ) ||
    message.includes(
      "PRODUCT_CONTENT_DRAFT_SAVE_FAILED"
    ) ||
    message.includes(
      "PRODUCT_CREATION_CONFIRMATION_FAILED"
    ) ||
    message.includes(
      "PRODUCT_PUBLICATION_STATE_INVALID"
    )
  ) {

    return (
      "The database could not complete product " +
      "initialization. The creation transaction " +
      "was not completed."
    );

  }


  if (
    message.includes(
      "PRODUCT_CODE_LIMIT_REACHED"
    )
  ) {

    return (
      "The product code allocation limit " +
      "has been reached."
    );

  }


  if (error.code === "23505") {

    return (
      "A duplicate product identifier was detected. " +
      "Refresh the product list before trying again."
    );

  }


  return (
    "Unable to confirm product creation. " +
    "Check the product list before trying again."
  );

}


// =================================================
// CREATE NEW PRODUCT WITH CONTENT FORMAT
//
// Uses Migration 048:
//
// pl_admin_create_product_with_content_v2
//
// Creates:
// - Product
// - Initial variant
// - Inventory record
// - Private content draft
// - Description format
//
// Does not approve or publish products.
// =================================================

export async function createProductAction(

  input: CreateProductInput

): Promise<CreateProductResult> {


  // ===============================================
  // 1. VALIDATE REQUEST STRUCTURE
  // ===============================================

  if (
    !isRecord(input) ||
    typeof input.name !== "string" ||
    typeof input.labeledQuantityMg !== "string" ||
    typeof input.slug !== "string"
  ) {

    return failure(
      "Invalid product creation request."
    );

  }


  // ===============================================
  // 2. VALIDATE DESCRIPTION FORMAT
  //
  // Existing creation forms do not currently
  // supply contentFormat.
  //
  // Preserve their Markdown behavior.
  // ===============================================

  const requestedFormat =
    input.contentFormat === undefined
      ? "markdown_v1"
      : input.contentFormat;

  if (!validContentFormat(requestedFormat)) {

    return failure(
      "Invalid product description format."
    );

  }

  const contentFormat = requestedFormat;


  // ===============================================
  // 3. VALIDATE PRODUCT NAME
  // ===============================================

  const name = input.name.trim();

  if (
    name.length === 0 ||
    Array.from(name).length > MAX_NAME_LENGTH ||
    /[\u0000-\u001f\u007f-\u009f]/.test(name)
  ) {

    return failure(
      "Enter a valid product name between 1 and 150 characters."
    );

  }


  // ===============================================
  // 4. VALIDATE LABELED QUANTITY
  // ===============================================

  const quantity = parseQuantity(
    input.labeledQuantityMg
  );

  if (quantity === null) {

    return failure(
      "Enter a valid labeled quantity between 0.001 and 9999.999 mg."
    );

  }


  // ===============================================
  // 5. VALIDATE OR GENERATE URL SLUG
  // ===============================================

  const customSlug =
    input.slug.trim().toLowerCase();

  const slug =
    customSlug || generateSlug(name);

  if (
    slug.length === 0 ||
    slug.length > MAX_SLUG_LENGTH ||
    !SLUG_PATTERN.test(slug)
  ) {

    return failure(
      "Enter a valid URL handle using letters, numbers and single hyphens."
    );

  }


  try {


    // =============================================
    // 6. AUTHORIZE OWNER SESSION
    // =============================================

    const session =
      await getAdminSession();

    if (
      !session ||
      session.role !== "owner" ||
      !session.mfaVerified
    ) {

      return failure(
        "Owner authorization and two-factor authentication are required."
      );

    }


    // =============================================
    // 7. VALIDATE DESCRIPTION AND SEO/AEO CONTENT
    //
    // HTML source is independently validated
    // on the server before the database request.
    // =============================================

    const contentResult = validateContent(
      input.content,
      contentFormat
    );

    if (!contentResult.valid) {

      return failure(
        contentResult.message
      );

    }


    // =============================================
    // 8. CALL FORMAT-AWARE CREATION RPC
    //
    // Product and content format are stored
    // together in one database transaction.
    // =============================================

    const { data, error } =
      await session.supabase.rpc(

        "pl_admin_create_product_with_content_v2",

        {
          p_name: name,

          p_labeled_quantity_mg: quantity,

          p_slug: slug,

          p_content: contentResult.content,

          p_content_format: contentFormat,
        }

      );


    if (error) {

      return failure(
        databaseErrorMessage(error)
      );

    }


    // =============================================
    // 9. VERIFY CONFIRMED DATABASE RESPONSE
    //
    // Includes confirmation of the selected
    // content format and unpublished status.
    // =============================================

    if (
      !isRecord(data) ||

      data.success !== true ||

      !validUuid(data.product_id) ||

      !validUuid(data.variant_id) ||

      typeof data.product_code !== "string" ||

      !PRODUCT_CODE_PATTERN.test(
        data.product_code
      ) ||

      typeof data.sku !== "string" ||

      data.sku !==
        `${data.product_code}-${quantity}MG` ||

      data.name !== name ||

      data.slug !== slug ||

      data.labeled_quantity_mg !== quantity ||

      data.published !== false ||

      data.review_status !== "pending_review" ||

      data.variant_review_status !== "pending_review" ||

      data.inventory_initialized !== true ||

      data.content_draft_initialized !== true ||

      data.content_draft_saved !== true ||

      data.content_format_saved !== true ||

      data.content_format !== contentFormat ||

      data.publication_status !== "draft" ||

      typeof data.content_revision !== "number" ||

      !Number.isSafeInteger(
        data.content_revision
      ) ||

      data.content_revision < 1

    ) {

      return failure(
        "Unable to confirm the new product. " +
        "Check the product list before submitting again."
      );

    }


    const productId =
      data.product_id.toLowerCase();

    const variantId =
      data.variant_id.toLowerCase();


    // =============================================
    // 10. REFRESH ADMINISTRATIVE PAGES
    //
    // No public publication changes.
    // =============================================

    let refreshFailed = false;

    try {

      revalidatePath("/admin");

      revalidatePath("/admin/products");

      revalidatePath("/admin/products/new");

      revalidatePath(
        "/admin/products/display-order"
      );

      revalidatePath(
        `/admin/products/${productId}`
      );

    } catch {

      // Product creation has already succeeded.
      // A cache refresh failure does not undo it.

      refreshFailed = true;

    }


    // =============================================
    // 11. RETURN CONFIRMED PRODUCT CREATION
    // =============================================

    return {

      success: true,

      productId,

      productCode: data.product_code,

      variantId,

      sku: data.sku,

      name,

      slug,

      contentRevision: data.content_revision,

      contentFormat,

      redirectPath:
        `/admin/products/${productId}`,

      message: refreshFailed

        ? (
            "Product draft created successfully. " +
            "Refresh the product list if the new " +
            "product is not immediately displayed."
          )

        : (
            "Product draft created successfully. " +
            "You can now continue editing the product."
          ),

    };


  } catch {

    return failure(

      "Unable to confirm product creation. " +
      "Check the product list before submitting again."

    );

  }

}
