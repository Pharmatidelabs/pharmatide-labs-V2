"use server";

import { revalidatePath } from "next/cache";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

// =================================================
// PHARMATIDE LABS
// SECURE PRODUCT IMAGE EDITING
//
// Migration 051
//
// Supported operations:
// - Edit alternative text
// - Approve image
// - Return image to private status
// - Set primary image
//
// Requires owner authorization and MFA.
// Protects against outdated gallery changes.
// =================================================

type ImageOperation =
  | "set_alt_text"
  | "approve"
  | "unapprove"
  | "set_primary";

interface ImageSnapshotEntry {
  altText: string;
  approved: boolean;
  isPrimary: boolean;
  displayOrder: number;
}

type ImageGallerySnapshot =
  Record<string, ImageSnapshotEntry>;

interface UpdateProductImageInput {
  productId: string;
  imageId: string;
  operation: ImageOperation;
  expectedImages: ImageGallerySnapshot;
  altText?: string;
}

type UpdateProductImageResult =
  | {
      success: true;
      productId: string;
      imageId: string;
      operation: ImageOperation;
      images: ImageGallerySnapshot;
      productVisible: boolean;
      eligibleForPublicDisplay: boolean;
      cacheRefreshConfirmed: boolean;
      message: string;
    }
  | {
      success: false;
      message: string;
      refreshRequired: boolean;
    };

// =================================================
// VALIDATION CONSTANTS
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const MAX_ALT_TEXT_LENGTH = 300;

const MAX_SNAPSHOT_BYTES = 262144;

const MAX_INTEGER = 2147483647;

const OPERATIONS = new Set<string>([
  "set_alt_text",
  "approve",
  "unapprove",
  "set_primary",
]);

// =================================================
// RESPONSE HELPERS
// =================================================

function failure(
  message: string,
  refreshRequired = false
): UpdateProductImageResult {

  return {
    success: false,
    message,
    refreshRequired,
  };
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {

  return (
    typeof value === "object" &&
    value !== null &&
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

function validAltText(
  value: unknown
): value is string {

  return (
    typeof value === "string" &&
    Array.from(value).length <=
      MAX_ALT_TEXT_LENGTH &&
    !value.includes("\u0000")
  );
}

// =================================================
// VALIDATE IMAGE GALLERY SNAPSHOT
//
// Used to detect changes made by another browser
// session before updating image records.
// =================================================

function parseSnapshot(
  value: unknown
): ImageGallerySnapshot | null {

  if (!isRecord(value)) {
    return null;
  }

  const entries: [
    string,
    ImageSnapshotEntry
  ][] = [];

  let primaryCount = 0;

  for (
    const [imageId, entry]
    of Object.entries(value)
  ) {

    if (
      !validUuid(imageId) ||
      !isRecord(entry) ||
      Object.keys(entry).length !== 4 ||
      !validAltText(entry.altText) ||
      typeof entry.approved !== "boolean" ||
      typeof entry.isPrimary !== "boolean" ||
      typeof entry.displayOrder !== "number" ||
      !Number.isSafeInteger(entry.displayOrder) ||
      entry.displayOrder < 0 ||
      entry.displayOrder > MAX_INTEGER
    ) {
      return null;
    }

    if (entry.isPrimary) {

      primaryCount += 1;

      if (!entry.approved) {
        return null;
      }
    }

    if (primaryCount > 1) {
      return null;
    }

    entries.push([
      imageId,
      {
        altText: entry.altText,
        approved: entry.approved,
        isPrimary: entry.isPrimary,
        displayOrder: entry.displayOrder,
      },
    ]);
  }

  const snapshot =
    Object.fromEntries(entries);

  if (
    Buffer.byteLength(
      JSON.stringify(snapshot),
      "utf8"
    ) > MAX_SNAPSHOT_BYTES
  ) {
    return null;
  }

  return snapshot;
}

// =================================================
// COMPARE IMAGE GALLERY SNAPSHOTS
//
// Object key ordering must not affect comparison.
// =================================================

function snapshotsMatch(
  first: ImageGallerySnapshot,
  second: ImageGallerySnapshot
): boolean {

  const firstIds = Object.keys(first);
  const secondIds = Object.keys(second);

  if (
    firstIds.length !== secondIds.length
  ) {
    return false;
  }

  return firstIds.every((imageId) => {

    if (
      !Object.prototype.hasOwnProperty.call(
        second,
        imageId
      )
    ) {
      return false;
    }

    const firstImage = first[imageId];
    const secondImage = second[imageId];

    return (
      firstImage.altText ===
        secondImage.altText &&

      firstImage.approved ===
        secondImage.approved &&

      firstImage.isPrimary ===
        secondImage.isPrimary &&

      firstImage.displayOrder ===
        secondImage.displayOrder
    );
  });
}

// =================================================
// CALCULATE EXPECTED RESULT
//
// Confirm that the database operation changed
// only the intended image properties.
// =================================================

function createExpectedResult(
  snapshot: ImageGallerySnapshot,
  imageId: string,
  operation: ImageOperation,
  altText: string | null
): ImageGallerySnapshot {

  const expected =
    Object.fromEntries(
      Object.entries(snapshot).map(
        ([id, image]) => [
          id,
          { ...image },
        ]
      )
    );

  switch (operation) {

    case "set_alt_text":

      expected[imageId].altText =
        altText ?? "";

      break;

    case "approve":

      expected[imageId].approved = true;

      break;

    case "unapprove":

      expected[imageId].approved = false;

      break;

    case "set_primary":

      for (
        const [id, image]
        of Object.entries(expected)
      ) {

        image.isPrimary =
          id === imageId;
      }

      break;
  }

  return expected;
}

// =================================================
// DATABASE ERROR MAPPING
//
// Return clear owner-facing messages without
// exposing private database implementation details.
// =================================================

function mapDatabaseError(
  code: string | undefined,
  message: string
): UpdateProductImageResult {

  if (
    code === "42501" ||
    message.includes(
      "OWNER_AUTHORIZATION_REQUIRED"
    )
  ) {

    return failure(
      "Owner authorization and two-factor authentication are required.",
      true
    );
  }

  if (
    code === "40001" ||
    message.includes(
      "IMAGE_GALLERY_CHANGED_REFRESH_REQUIRED"
    )
  ) {

    return failure(
      "The image gallery has changed. Refresh Media before making another change.",
      true
    );
  }

  if (
    message.includes(
      "PRODUCT_NOT_FOUND"
    ) ||
    message.includes(
      "PRODUCT_IMAGE_NOT_FOUND"
    )
  ) {

    return failure(
      "The product or image is no longer available. Refresh Media.",
      true
    );
  }

  if (
    message.includes(
      "SELECT_ANOTHER_PRIMARY_IMAGE_FIRST"
    )
  ) {

    return failure(
      "Select another approved primary image before returning this image to private status."
    );
  }

  if (
    message.includes(
      "APPROVED_IMAGE_REQUIRES_ALT_TEXT"
    ) ||
    message.includes(
      "IMAGE_ALT_TEXT_REQUIRED"
    )
  ) {

    return failure(
      "Enter accurate image alternative text before approving this image."
    );
  }

  if (
    message.includes(
      "IMAGE_ALT_TEXT_TOO_LONG"
    )
  ) {

    return failure(
      "Image alternative text must not exceed 300 characters."
    );
  }

  if (
    message.includes(
      "PRODUCT_VERIFICATION_REQUIRED"
    )
  ) {

    return failure(
      "The product must be verified before its images can be approved."
    );
  }

  if (
    message.includes(
      "IMAGE_APPROVAL_REQUIRED"
    )
  ) {

    return failure(
      "Approve this image before setting it as the primary image."
    );
  }

  if (
    message.includes(
      "IMAGE_STORAGE_FILE_MISSING_OR_INVALID"
    ) ||
    message.includes(
      "INVALID_IMAGE_STORAGE_PATH"
    )
  ) {

    return failure(
      "The image file is missing or invalid. Refresh Media and verify the uploaded image.",
      true
    );
  }

  if (code === "22023") {

    return failure(
      "The requested image change is invalid. Refresh Media and try again.",
      true
    );
  }

  return failure(
    "The image change could not be confirmed. Refresh Media before trying again.",
    true
  );
}

// =================================================
// STOREFRONT CACHE REVALIDATION
//
// Revalidate affected product and collection pages.
// This does not change product visibility,
// indexing or checkout authorization.
// =================================================

function refreshAffectedPages(
  productId: string,
  slug: string
): boolean {

  let confirmed = true;

  const paths = [
    "/admin",
    "/admin/products",
    `/admin/products/${productId}`,
    "/",
    "/products",
    `/products/${slug}`,
    "/research",
  ];

  for (const path of paths) {

    try {

      revalidatePath(path);

    } catch {

      confirmed = false;
    }
  }

  try {

    revalidatePath(
      "/research/[slug]",
      "page"
    );

  } catch {

    confirmed = false;
  }

  return confirmed;
}

// =================================================
// OWNER-FACING SUCCESS MESSAGES
// =================================================

function successMessage(
  operation: ImageOperation,
  productVisible: boolean,
  cacheRefreshConfirmed: boolean
): string {

  let message: string;

  switch (operation) {

    case "set_alt_text":

      message =
        "Image alternative text saved.";

      break;

    case "approve":

      message = productVisible

        ? "Image approved for storefront display."

        : "Image approved. The product remains hidden.";

      break;

    case "unapprove":

      message =
        "Image returned to private status. The stored image has been preserved.";

      break;

    case "set_primary":

      message = productVisible

        ? "Primary product image updated."

        : "Primary image updated. The product remains hidden.";

      break;
  }

  if (!cacheRefreshConfirmed) {

    message +=
      " The database change was saved, but the storefront cache refresh could not be fully confirmed.";
  }

  return message;
}

// =================================================
// MAIN IMAGE EDITING SERVER ACTION
// =================================================

export async function updateProductImageAction(
  input: UpdateProductImageInput
): Promise<UpdateProductImageResult> {

  try {

    // =============================================
    // 1. VERIFY OWNER AUTHORIZATION AND MFA
    // =============================================

    const session = await getAdminSession();

    if (
      !session ||
      session.role !== "owner" ||
      session.mfaVerified !== true
    ) {

      return failure(
        "Owner authorization and two-factor authentication are required.",
        true
      );
    }

    // =============================================
    // 2. VALIDATE REQUEST
    // =============================================

    if (
      !isRecord(input) ||
      !validUuid(input.productId) ||
      !validUuid(input.imageId) ||
      typeof input.operation !== "string" ||
      !OPERATIONS.has(input.operation)
    ) {

      return failure(
        "Invalid image editing request."
      );
    }

    const productId =
      input.productId;

    const imageId =
      input.imageId;

    const operation =
      input.operation;

    const expectedImages =
      parseSnapshot(
        input.expectedImages
      );

    if (
      !expectedImages ||
      !Object.prototype.hasOwnProperty.call(
        expectedImages,
        imageId
      )
    ) {

      return failure(
        "The image gallery could not be verified. Refresh Media.",
        true
      );
    }

    const selectedImage =
      expectedImages[imageId];

    // =============================================
    // 3. VALIDATE OPERATION-SPECIFIC REQUIREMENTS
    // =============================================

    let altText: string | null = null;

    if (operation === "set_alt_text") {

      if (!validAltText(input.altText)) {

        return failure(
          "Image alternative text must not exceed 300 characters."
        );
      }

      altText = input.altText.trim();

      if (
        selectedImage.approved &&
        !altText
      ) {

        return failure(
          "Approved images require alternative text."
        );
      }
    }

    if (
      operation === "approve" &&
      !selectedImage.altText.trim()
    ) {

      return failure(
        "Enter accurate image alternative text before approving this image."
      );
    }

    if (
      operation === "set_primary" &&
      !selectedImage.approved
    ) {

      return failure(
        "Approve this image before setting it as the primary image."
      );
    }

    if (
      operation === "unapprove" &&
      selectedImage.isPrimary
    ) {

      return failure(
        "Select another approved primary image before returning this image to private status."
      );
    }

    const expectedResult =
      createExpectedResult(
        expectedImages,
        imageId,
        operation,
        altText
      );

    // =============================================
    // 4. EXECUTE SECURE DATABASE FUNCTION
    //
    // Database independently validates:
    // - Owner authorization and MFA
    // - Product and image ownership
    // - Current image gallery snapshot
    // - Product verification status
    // - File existence and MIME metadata
    // - Primary image consistency
    // =============================================

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_update_product_image",
        {
          p_product_id: productId,
          p_image_id: imageId,
          p_operation: operation,
          p_expected_images: expectedImages,
          p_alt_text: altText,
        }
      );

    if (error) {

      return mapDatabaseError(
        error.code,
        error.message
      );
    }

    // =============================================
    // 5. VERIFY DATABASE RESPONSE
    // =============================================

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.product_id !== productId ||
      data.image_id !== imageId ||
      data.operation !== operation ||
      typeof data.slug !== "string" ||
      data.slug.length > 150 ||
      !SLUG_PATTERN.test(data.slug) ||
      typeof data.product_visible !== "boolean" ||
      typeof data.eligible_for_public_display !==
        "boolean" ||
      data.visibility_changed !== false ||
      data.image_deleted !== false
    ) {

      return failure(
        "The image update response could not be confirmed. Refresh Media before continuing.",
        true
      );
    }

    const updatedImages =
      parseSnapshot(data.images);

    if (
      !updatedImages ||
      !snapshotsMatch(
        expectedResult,
        updatedImages
      )
    ) {

      return failure(
        "The updated image gallery could not be verified. Refresh Media before continuing.",
        true
      );
    }

    const updatedImage =
      updatedImages[imageId];

    if (
      data.alt_text !== updatedImage.altText ||
      data.approved !== updatedImage.approved ||
      data.is_primary !== updatedImage.isPrimary ||
      data.display_order !== updatedImage.displayOrder
    ) {

      return failure(
        "The updated image properties could not be confirmed. Refresh Media.",
        true
      );
    }

    if (
      data.eligible_for_public_display &&
      (
        !updatedImage.approved ||
        !data.product_visible
      )
    ) {

      return failure(
        "The image publication status could not be verified. Refresh Media.",
        true
      );
    }

    // =============================================
    // 6. REVALIDATE AFFECTED PAGES
    // =============================================

    const cacheRefreshConfirmed =
      refreshAffectedPages(
        productId,
        data.slug
      );

    // =============================================
    // 7. RETURN CONFIRMED RESULT
    // =============================================

    return {
      success: true,
      productId,
      imageId,
      operation,
      images: updatedImages,
      productVisible:
        data.product_visible,
      eligibleForPublicDisplay:
        data.eligible_for_public_display,
      cacheRefreshConfirmed,
      message: successMessage(
        operation,
        data.product_visible,
        cacheRefreshConfirmed
      ),
    };

  } catch {

    // The operation may have committed before
    // a network interruption occurred.
    // Do not retry automatically.

    return failure(
      "The image change could not be confirmed. Refresh Media before trying again.",
      true
    );
  }
}
