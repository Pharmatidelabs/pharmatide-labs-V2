
"use server";

import { revalidatePath } from "next/cache";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import { parseProductHtml } from
  "@/lib/products/safe-description-html";

import type { NewProductContent } from
  "./create-actions";

import type { ProductContentFormat } from
  "@/components/shared/ProductDescriptionRenderer";


// =================================================
// PHARMATIDE LABS
// FORMAT-AWARE PRODUCT CONTENT SAVE ACTION
//
// Supports editing existing product drafts.
//
// Migration 048:
// pl_admin_save_product_content_draft_v2
//
// Supported formats:
// - plain_text
// - markdown_v1
// - html_v1
//
// Does not publish or approve product content.
// =================================================


// =================================================
// REQUEST AND RESPONSE TYPES
// =================================================

export interface SaveProductDraftInput {

  productId: string;

  expectedRevision: number;

  expectedContentFormat: ProductContentFormat;

  contentFormat: ProductContentFormat;

  content: NewProductContent;

}

export type SaveProductDraftResult =

  | {

      success: true;

      productId: string;

      revision: number;

      contentFormat: ProductContentFormat;

      message: string;

    }

  | {

      success: false;

      message: string;

      refreshRequired: boolean;

    };


// =================================================
// VALIDATION CONFIGURATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const MAX_REVISION = 2147483647;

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

const CONTENT_FIELDS = Object.keys(
  CONTENT_LIMITS
) as (keyof NewProductContent)[];


// =================================================
// GENERAL VALIDATION HELPERS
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

function validRevision(
  value: unknown
): value is number {

  return (

    typeof value === "number" &&

    Number.isSafeInteger(value) &&

    value >= 0 &&

    value < MAX_REVISION

  );

}

function failure(

  message: string,

  refreshRequired = false

): SaveProductDraftResult {

  return {

    success: false,

    message,

    refreshRequired,

  };

}


// =================================================
// CONTENT VALIDATION
//
// Unlike initial product creation, existing
// product updates require all eight content fields.
//
// This prevents accidental removal of existing
// content when saving an incomplete request.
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


  // Reject unsupported fields.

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
  // VALIDATE ALL REQUIRED CONTENT FIELDS
  // ===============================================

  for (const field of CONTENT_FIELDS) {

    const value = content[field];


    if (typeof value !== "string") {

      return {

        valid: false,

        message:

          `${CONTENT_LABELS[field]} must be provided as text.`,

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


    // Preserve the original content.
    // Do not trim or rewrite the HTML source.

    normalized[field] = value;

  }


  // ===============================================
  // SERVER-SIDE HTML VALIDATION
  //
  // Only the main product description supports
  // HTML formatting.
  //
  // SEO, FAQ, references and other content
  // fields remain text.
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


  return {

    valid: true,

    content: normalized,

  };

}


// =================================================
// SAFE DATABASE ERROR HANDLING
//
// Do not expose internal SQL details.
// =================================================

function databaseFailure(

  error: unknown

): SaveProductDraftResult {

  if (!isRecord(error)) {

    return failure(

      "Unable to confirm the draft save. " +

      "Keep a copy of your edits before refreshing."

    );

  }


  const message =

    typeof error.message === "string"

      ? error.message

      : "";


  // ===============================================
  // OWNER AUTHORIZATION
  // ===============================================

  if (

    error.code === "42501" ||

    message.includes(

      "OWNER_AUTHORIZATION_REQUIRED"

    )

  ) {

    return failure(

      "Your secure owner session has expired or " +

      "two-factor authentication is required. " +

      "Keep a copy of your edits before signing in again."

    );

  }


  // ===============================================
  // STALE REVISION PROTECTION
  // ===============================================

  if (

    message.includes(

      "PRODUCT_CONTENT_CHANGED_REFRESH_REQUIRED"

    )

  ) {

    return failure(

      "This product draft was updated elsewhere. " +

      "Copy your unsaved changes before refreshing the page.",

      true

    );

  }


  // ===============================================
  // STALE FORMAT PROTECTION
  // ===============================================

  if (

    message.includes(

      "PRODUCT_CONTENT_FORMAT_CHANGED_REFRESH_REQUIRED"

    )

  ) {

    return failure(

      "The saved description format has changed. " +

      "Copy your unsaved changes before refreshing the page.",

      true

    );

  }


  // ===============================================
  // PRODUCT NOT FOUND
  // ===============================================

  if (

    message.includes("PRODUCT_NOT_FOUND")

  ) {

    return failure(

      "The selected product could not be found. " +

      "Return to the product catalog.",

      true

    );

  }


  // ===============================================
  // INVALID DESCRIPTION FORMAT
  // ===============================================

  if (

    message.includes(

      "INVALID_PRODUCT_CONTENT_FORMAT"

    )

  ) {

    return failure(

      "The selected product description format " +

      "is not supported."

    );

  }


  // ===============================================
  // INVALID CONTENT LENGTH
  // ===============================================

  if (

    message.includes(

      "PRODUCT_CONTENT_FIELD_TOO_LONG"

    ) ||

    error.code === "22001"

  ) {

    return failure(

      "One or more content fields exceed their " +

      "permitted character limits."

    );

  }


  // ===============================================
  // INVALID CONTENT PAYLOAD
  // ===============================================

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

    return failure(

      "The product content could not be validated. " +

      "Review the entered information."

    );

  }


  // ===============================================
  // CONCURRENT INSERT OR REVISION CONFLICT
  // ===============================================

  if (error.code === "23505") {

    return failure(

      "The product draft may have changed. " +

      "Copy your edits before refreshing the page.",

      true

    );

  }


  return failure(

    "Unable to confirm the draft save. " +

    "Keep a copy of your edits and verify the saved draft."

  );

}


// =================================================
// MAIN FORMAT-AWARE PRODUCT DRAFT SAVE ACTION
// =================================================

export async function saveProductDraftAction(

  input: SaveProductDraftInput

): Promise<SaveProductDraftResult> {


  // ===============================================
  // 1. VALIDATE REQUEST STRUCTURE
  // ===============================================

  if (!isRecord(input)) {

    return failure(

      "Invalid product content request."

    );

  }


  // ===============================================
  // 2. VALIDATE PRODUCT IDENTIFIER
  // ===============================================

  if (!validUuid(input.productId)) {

    return failure(

      "Invalid product identifier. Refresh the page.",

      true

    );

  }

  const productId =

    input.productId.toLowerCase();


  // ===============================================
  // 3. VALIDATE EXPECTED REVISION
  // ===============================================

  if (!validRevision(input.expectedRevision)) {

    return failure(

      "Invalid draft revision. Refresh the page.",

      true

    );

  }

  const expectedRevision =

    input.expectedRevision;


  // ===============================================
  // 4. VALIDATE DESCRIPTION FORMATS
  // ===============================================

  if (

    !validContentFormat(

      input.expectedContentFormat

    ) ||

    !validContentFormat(

      input.contentFormat

    )

  ) {

    return failure(

      "Invalid product description format."

    );

  }


  const expectedContentFormat =

    input.expectedContentFormat;

  const contentFormat =

    input.contentFormat;


  // Existing products without a saved draft
  // use revision zero and the default format.

  if (

    expectedRevision === 0 &&

    expectedContentFormat !== "markdown_v1"

  ) {

    return failure(

      "The initial draft format is inconsistent. " +

      "Refresh the product editor.",

      true

    );

  }


  try {


    // =============================================
    // 5. VERIFY OWNER SESSION AND MFA
    // =============================================

    const session =

      await getAdminSession();


    if (

      !session ||

      session.role !== "owner" ||

      !session.mfaVerified

    ) {

      return failure(

        "Owner authorization and two-factor " +

        "authentication are required."

      );

    }


    // =============================================
    // 6. VALIDATE ALL CONTENT FIELDS
    //
    // HTML is independently validated on
    // the server before any database update.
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
    // 7. CALL FORMAT-AWARE DATABASE FUNCTION
    //
    // Migration 048 independently validates
    // authorization and expected draft state.
    //
    // The content and selected description format
    // are saved atomically.
    // =============================================

    const { data, error } =

      await session.supabase.rpc(

        "pl_admin_save_product_content_draft_v2",

        {

          p_product_id:

            productId,

          p_expected_revision:

            expectedRevision,

          p_expected_content_format:

            expectedContentFormat,

          p_content_format:

            contentFormat,

          p_content:

            contentResult.content,

        }

      );


    if (error) {

      return databaseFailure(error);

    }


    // =============================================
    // 8. VERIFY CONFIRMED DRAFT REVISION
    //
    // The database must return the expected
    // incremented revision.
    // =============================================

    if (

      typeof data !== "number" ||

      !Number.isSafeInteger(data) ||

      data !== expectedRevision + 1

    ) {

      return failure(

        "Unable to confirm the saved draft revision. " +

        "Keep a copy of your changes before refreshing.",

        true

      );

    }


    const revision = data;


    // =============================================
    // 9. REFRESH ADMINISTRATIVE PAGES
    //
    // Public product pages remain untouched.
    //
    // A private draft save must not change
    // approved storefront content.
    // =============================================

    let refreshFailed = false;

    try {

      revalidatePath("/admin");

      revalidatePath("/admin/products");

      revalidatePath(

        `/admin/products/${productId}`

      );

    } catch {

      // The database save already succeeded.
      // Do not report it as a failed save.

      refreshFailed = true;

    }


    // =============================================
    // 10. RETURN CONFIRMED SAVE RESULT
    // =============================================

    return {

      success: true,

      productId,

      revision,

      contentFormat,

      message: refreshFailed

        ? (

            "Product content saved as a private draft. " +

            "Refresh the editor if the latest revision " +

            "is not displayed."

          )

        : (

            "Product content saved successfully " +

            "as a private draft."

          ),

    };


  } catch {

    return failure(

      "Unable to confirm the product content save. " +

      "Keep a copy of your edits before refreshing.",

      true

    );

  }

}
