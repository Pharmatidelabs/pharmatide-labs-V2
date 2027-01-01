"use server";

import { revalidatePath } from "next/cache";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import {
  parseProductHtml,
  type ProductHtmlNode,
} from "@/lib/products/safe-description-html";

import type { NewProductContent } from
  "@/app/admin/products/create-actions";

import type { ProductContentFormat } from
  "@/components/shared/ProductDescriptionRenderer";


// =================================================
// PHARMATIDE LABS
// PRODUCT CONTENT PUBLICATION
//
// Save Draft = Private content
// Save = Approved published content
//
// Product visibility remains independent.
// Checkout authorization remains independent.
// =================================================


// =================================================
// PUBLICATION INPUT
// =================================================

export interface PublishProductContentInput {

  productId: string;

  expectedRevision: number;

  expectedContentFormat: ProductContentFormat;

  contentFormat: ProductContentFormat;

  content: NewProductContent;

  reviewConfirmed: boolean;

}


// =================================================
// PUBLICATION RESULT
// =================================================

export type PublishProductContentResult =

  | {

      success: true;

      productId: string;

      productName: string;

      slug: string;

      revision: number;

      publicationVersion: number;

      contentFormat: ProductContentFormat;

      approvedAt: string;

      productVisible: boolean;

      cacheRefreshConfirmed: boolean;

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

  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


const SLUG_PATTERN =

  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;


const VALID_FORMATS = new Set<string>([

  "plain_text",

  "markdown_v1",

  "html_v1",

]);


const CONTENT_LIMITS = {

  short_description: 1000,

  product_description: 20000,

  product_highlights: 4000,

  research_faq: 10000,

  scientific_references: 10000,

  image_alt_text: 300,

  seo_title: 200,

  meta_description: 500,

} as const;


const CONTENT_LABELS: Record<
  keyof NewProductContent,
  string
> = {

  short_description: "Short description",

  product_description: "Product description",

  product_highlights: "Research highlights",

  research_faq: "Research FAQ",

  scientific_references: "Scientific references",

  image_alt_text: "Image alternative text",

  seo_title: "SEO title",

  meta_description: "Meta description",

};


// =================================================
// GENERAL VALIDATION UTILITIES
// =================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {

  return (

    typeof value === "object" &&

    value !== null &&

    !Array.isArray(value)

  );

}


function isValidFormat(
  value: unknown
): value is ProductContentFormat {

  return (

    typeof value === "string" &&

    VALID_FORMATS.has(value)

  );

}


function characterCount(value: string): number {

  return Array.from(value).length;

}


function failure(

  message: string,

  refreshRequired = false

): PublishProductContentResult {

  return {

    success: false,

    message,

    refreshRequired,

  };

}


// =================================================
// DETECT MEANINGFUL HTML CONTENT
//
// An empty paragraph, whitespace, or empty
// formatting elements must not qualify as a
// complete product description.
// =================================================

function hasMeaningfulText(
  nodes: ProductHtmlNode[]
): boolean {

  return nodes.some((node) => {

    if (node.type === "text") {

      return node.value
        .replace(/[\s\u200B-\u200D\uFEFF]/g, "")
        .length > 0;

    }

    return hasMeaningfulText(node.children);

  });

}


// =================================================
// VALIDATE COMPLETE CONTENT PAYLOAD
// =================================================

function validateContent(

  value: unknown,

  format: ProductContentFormat

):

  | {

      valid: true;

      content: NewProductContent;

    }

  | {

      valid: false;

      message: string;

    }

{

  if (!isRecord(value)) {

    return {

      valid: false,

      message: "Invalid product content.",

    };

  }


  const allowedFields = Object.keys(CONTENT_LIMITS);


  for (const key of Object.keys(value)) {

    if (!allowedFields.includes(key)) {

      return {

        valid: false,

        message:
          "The product contains an unsupported content field.",

      };

    }

  }


  for (
    const field of allowedFields as
      (keyof NewProductContent)[]
  ) {

    const fieldValue = value[field];

    const label = CONTENT_LABELS[field];


    if (typeof fieldValue !== "string") {

      return {

        valid: false,

        message: `${label} is missing or invalid.`,

      };

    }


    if (fieldValue.includes("\u0000")) {

      return {

        valid: false,

        message:
          `${label} contains an unsupported character.`,

      };

    }


    if (

      characterCount(fieldValue) >

      CONTENT_LIMITS[field]

    ) {

      return {

        valid: false,

        message:
          `${label} exceeds its character limit.`,

      };

    }

  }


  // Construct a new allowlisted content object.
  // Do not pass arbitrary client properties
  // to the database publication function.

  const content: NewProductContent = {

    short_description:
      value.short_description as string,

    product_description:
      value.product_description as string,

    product_highlights:
      value.product_highlights as string,

    research_faq:
      value.research_faq as string,

    scientific_references:
      value.scientific_references as string,

    image_alt_text:
      value.image_alt_text as string,

    seo_title:
      value.seo_title as string,

    meta_description:
      value.meta_description as string,

  };


  // ===============================================
  // REQUIRE PRODUCT DESCRIPTION
  // ===============================================

  if (

    !content.product_description
      .replace(/[\s\u200B-\u200D\uFEFF]/g, "")

  ) {

    return {

      valid: false,

      message:
        "A product description is required before publication.",

    };

  }


  // ===============================================
  // VALIDATE HTML DESCRIPTIONS
  // ===============================================

  if (format === "html_v1") {

    const validation = parseProductHtml(

      content.product_description

    );


    if (!validation.valid) {

      return {

        valid: false,

        message:
          `HTML validation failed on line ${validation.line}: ` +
          validation.message,

      };

    }


    if (!hasMeaningfulText(validation.nodes)) {

      return {

        valid: false,

        message:
          "The product description must contain readable text.",

      };

    }

  }


  // ===============================================
  // REQUIRE SCIENTIFIC REFERENCES
  //
  // Presence is checked here.
  // Scientific accuracy and authenticity must
  // be reviewed by the authorized owner.
  // ===============================================

  if (

    !content.scientific_references
      .replace(/[\s\u200B-\u200D\uFEFF]/g, "")

  ) {

    return {

      valid: false,

      message:
        "Documented scientific references are required before publication.",

    };

  }


  return {

    valid: true,

    content,

  };

}


// =================================================
// DATABASE ERROR HANDLING
//
// Return safe messages rather than exposing
// database internals to the browser.
// =================================================

function handlePublicationError(

  message: string,

  code?: string

): PublishProductContentResult {

  if (

    message.includes(
      "OWNER_AUTHORIZATION_REQUIRED"
    ) ||

    code === "42501"

  ) {

    return failure(

      "Owner authorization and two-factor authentication are required.",

      true

    );

  }


  if (

    message.includes(
      "CONTENT_REVIEW_CONFIRMATION_REQUIRED"
    )

  ) {

    return failure(

      "Review and confirm the product content before publishing."

    );

  }


  if (

    message.includes(
      "PRODUCT_CONTENT_FORMAT_CHANGED_REFRESH_REQUIRED"
    ) ||

    message.includes(
      "PRODUCT_CONTENT_CHANGED_REFRESH_REQUIRED"
    )

  ) {

    return failure(

      "This product content was changed after you opened the editor. Refresh the page before saving again.",

      true

    );

  }


  if (

    message.includes(
      "PRODUCT_VERIFICATION_REQUIRED"
    )

  ) {

    return failure(

      "The product identity must be verified before its content can be published.",

      true

    );

  }


  if (

    message.includes(
      "PRODUCT_NOT_FOUND"
    )

  ) {

    return failure(

      "This product could not be found. Refresh the product list.",

      true

    );

  }


  if (

    message.includes(
      "PRODUCT_DESCRIPTION_REQUIRED"
    )

  ) {

    return failure(

      "A product description is required before publication."

    );

  }


  if (

    message.includes(
      "SCIENTIFIC_REFERENCES_REQUIRED"
    )

  ) {

    return failure(

      "Documented scientific references are required before publication."

    );

  }


  if (

    message.includes(
      "INVALID_PRODUCT_CONTENT_FORMAT"
    ) ||

    message.includes(
      "INVALID_PRODUCT_CONTENT_REQUEST"
    ) ||

    message.includes(
      "INVALID_PRODUCT_CONTENT"
    ) ||

    message.includes(
      "UNSUPPORTED_PRODUCT_CONTENT_FIELD"
    ) ||

    message.includes(
      "PRODUCT_CONTENT_FIELD_TOO_LONG"
    ) ||

    message.includes(
      "PRODUCT_CONTENT_PAYLOAD_TOO_LARGE"
    ) ||

    code === "22023" ||

    code === "23514"

  ) {

    return failure(

      "The product content did not pass publication validation. Review the description and other content fields."

    );

  }


  return failure(

    "Publication could not be confirmed. Refresh the product editor before attempting to save again.",

    true

  );

}


// =================================================
// PUBLICATION RESPONSE VALIDATION
// =================================================

interface ConfirmedPublication {

  productId: string;

  productName: string;

  slug: string;

  revision: number;

  publicationVersion: number;

  contentFormat: ProductContentFormat;

  approvedAt: string;

  productVisible: boolean;

}


function validatePublicationResponse(

  value: unknown,

  input: PublishProductContentInput

): ConfirmedPublication | null {

  if (!isRecord(value)) {

    return null;

  }


  if (

    value.success !== true ||

    value.draft_saved !== true ||

    value.content_approved !== true ||

    value.visibility_changed !== false

  ) {

    return null;

  }


  if (

    typeof value.product_id !== "string" ||

    value.product_id.toLowerCase() !==
      input.productId.toLowerCase()

  ) {

    return null;

  }


  if (

    typeof value.product_name !== "string" ||

    !value.product_name.trim()

  ) {

    return null;

  }


  if (

    typeof value.slug !== "string" ||

    value.slug.length > 150 ||

    !SLUG_PATTERN.test(value.slug)

  ) {

    return null;

  }


  if (

    typeof value.draft_revision !== "number" ||

    !Number.isInteger(value.draft_revision) ||

    value.draft_revision !==
      input.expectedRevision + 1

  ) {

    return null;

  }


  if (

    typeof value.publication_version !== "number" ||

    !Number.isInteger(value.publication_version) ||

    value.publication_version < 1 ||

    value.publication_version > 2147483647

  ) {

    return null;

  }


  if (

    !isValidFormat(value.content_format) ||

    value.content_format !== input.contentFormat

  ) {

    return null;

  }


  if (

    typeof value.approved_at !== "string" ||

    !Number.isFinite(
      Date.parse(value.approved_at)
    )

  ) {

    return null;

  }


  if (

    typeof value.product_visible !== "boolean" ||

    value.eligible_for_public_display !==
      value.product_visible

  ) {

    return null;

  }


  return {

    productId:
      value.product_id,

    productName:
      value.product_name,

    slug:
      value.slug,

    revision:
      value.draft_revision,

    publicationVersion:
      value.publication_version,

    contentFormat:
      value.content_format,

    approvedAt:
      value.approved_at,

    productVisible:
      value.product_visible,

  };

}


// =================================================
// REFRESH ADMIN AND STOREFRONT ROUTES
//
// Publication is already committed when this
// function runs.
//
// Cache refresh failures must not be reported
// as database publication failures.
// =================================================

function refreshPublicationPaths(

  publication: ConfirmedPublication

): boolean {

  let allPathsRefreshed = true;


  const paths = [

    "/admin",

    "/admin/products",

    `/admin/products/${publication.productId}`,

    "/",

    "/products",

    `/products/${publication.slug}`,

    "/research",

    "/sitemap.xml",

  ];


  for (const path of paths) {

    try {

      revalidatePath(path);

    } catch {

      allPathsRefreshed = false;

    }

  }


  try {

    // Refresh all collection detail pages because
    // a product can belong to multiple collections.

    revalidatePath(
      "/research/[slug]",
      "page"
    );

  } catch {

    allPathsRefreshed = false;

  }


  return allPathsRefreshed;

}


// =================================================
// MAIN PRODUCT CONTENT PUBLICATION ACTION
// =================================================

export async function publishProductContentAction(

  input: PublishProductContentInput

): Promise<PublishProductContentResult> {


  // ===============================================
  // VERIFY AUTHORIZED OWNER SESSION
  // ===============================================

  let session;

  try {

    session = await getAdminSession();

  } catch {

    return failure(

      "The administrative session could not be verified. Refresh the page or sign in again.",

      true

    );

  }


  if (

    !session ||

    session.role !== "owner" ||

    session.mfaVerified !== true

  ) {

    return failure(

      "An authorized owner session with two-factor authentication is required.",

      true

    );

  }


  // ===============================================
  // VALIDATE REQUEST
  // ===============================================

  if (

    !input ||

    typeof input !== "object"

  ) {

    return failure(

      "Invalid product publication request."

    );

  }


  if (

    typeof input.productId !== "string" ||

    !UUID_PATTERN.test(input.productId)

  ) {

    return failure(

      "Invalid product identity."

    );

  }


  if (

    !Number.isInteger(input.expectedRevision) ||

    input.expectedRevision < 0 ||

    input.expectedRevision >= 2147483647

  ) {

    return failure(

      "The draft revision is invalid. Refresh the product editor.",

      true

    );

  }


  if (

    !isValidFormat(
      input.expectedContentFormat
    ) ||

    !isValidFormat(
      input.contentFormat
    )

  ) {

    return failure(

      "The product description format is invalid."

    );

  }


  if (

    input.expectedRevision === 0 &&

    input.expectedContentFormat !== "markdown_v1"

  ) {

    return failure(

      "The initial draft format is invalid. Refresh the product editor.",

      true

    );

  }


  // ===============================================
  // REQUIRE OWNER PUBLICATION CONFIRMATION
  // ===============================================

  if (input.reviewConfirmed !== true) {

    return failure(

      "Confirm that the product content has been reviewed before publishing."

    );

  }


  // ===============================================
  // VALIDATE CONTENT AND HTML
  // ===============================================

  const validation = validateContent(

    input.content,

    input.contentFormat

  );


  if (!validation.valid) {

    return failure(

      validation.message

    );

  }


  // ===============================================
  // EXECUTE ATOMIC DATABASE PUBLICATION
  //
  // Migration 049 handles both operations:
  //
  // 1. Save latest private draft.
  // 2. Create or update approved content.
  //
  // Both succeed or both roll back.
  // ===============================================

  let confirmed: ConfirmedPublication;


  try {

    const { data, error } =

      await session.supabase.rpc(

        "pl_admin_publish_product_content",

        {

          p_product_id:
            input.productId.toLowerCase(),

          p_expected_revision:
            input.expectedRevision,

          p_expected_content_format:
            input.expectedContentFormat,

          p_content_format:
            input.contentFormat,

          p_content:
            validation.content,

          p_review_confirmed:
            true,

        }

      );


    if (error) {

      return handlePublicationError(

        error.message,

        error.code

      );

    }


    const publication =

      validatePublicationResponse(

        data,

        input

      );


    if (!publication) {

      return failure(

        "The database response could not be confirmed. Refresh the product editor before saving again.",

        true

      );

    }


    confirmed = publication;

  } catch {

    return failure(

      "The publication request could not be confirmed. Refresh the editor to check the latest saved revision.",

      true

    );

  }


  // ===============================================
  // REFRESH ADMIN AND STOREFRONT CACHE
  // ===============================================

  const cacheRefreshConfirmed =

    refreshPublicationPaths(confirmed);


  // ===============================================
  // CREATE ACCURATE SUCCESS MESSAGE
  //
  // Approved content on a hidden product
  // remains unavailable to the public.
  // ===============================================

  let message = confirmed.productVisible

    ? "Product content saved and approved for storefront display."

    : "Product content saved and approved. This product remains hidden from the storefront.";


  if (!cacheRefreshConfirmed) {

    message +=

      " The database save succeeded, but one or more cache refresh requests could not be confirmed.";

  }


  return {

    success: true,

    productId:
      confirmed.productId,

    productName:
      confirmed.productName,

    slug:
      confirmed.slug,

    revision:
      confirmed.revision,

    publicationVersion:
      confirmed.publicationVersion,

    contentFormat:
      confirmed.contentFormat,

    approvedAt:
      confirmed.approvedAt,

    productVisible:
      confirmed.productVisible,

    cacheRefreshConfirmed,

    message,

  };

}
