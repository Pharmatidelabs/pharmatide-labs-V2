"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { getAdminSession } from "@/lib/supabase/admin-server";

// =================================================
// PHARMATIDE LABS
// UNIFIED PRODUCT MEDIA MANAGEMENT
//
// Migration 054
//
// Optional alternative text.
// Flexible image ordering.
// Automatic primary image selection.
// Primary and last-image deletion.
// Secure storage cleanup.
// =================================================

const IMAGE_BUCKET = "product-images";

const MAX_SNAPSHOT_BYTES = 262144;
const MAX_INTEGER = 2147483647;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const IMAGE_PATH_PATTERN =
  /^[a-z0-9][a-z0-9_-]{0,119}\.(webp|png|jpg|jpeg)$/;

const SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// =================================================
// TYPES
// =================================================

export type MediaOperation =
  | "set_alt_text"
  | "approve"
  | "unapprove"
  | "set_primary"
  | "reorder"
  | "remove";

export interface MediaSnapshotEntry {
  altText: string;
  approved: boolean;
  isPrimary: boolean;
  displayOrder: number;
}

export type MediaSnapshot =
  Record<string, MediaSnapshotEntry>;

export interface ManageProductImagesInput {
  productId: string;
  operation: MediaOperation;
  expectedImages: MediaSnapshot;
  imageId?: string;
  altText?: string;
  order?: string[];
  confirmed?: boolean;
}

export type ManageProductImagesResult =
  | {
      success: true;
      productId: string;
      imageId: string | null;
      operation: MediaOperation;
      images: MediaSnapshot;
      primaryImageId: string | null;
      imageRemoved: boolean;
      productVisible: boolean;
      storageCleanupConfirmed: boolean | null;
      storageCleanupPending: boolean;
      cacheRefreshConfirmed: boolean;
      message: string;
    }
  | {
      success: false;
      message: string;
      refreshRequired: boolean;
    };

type AdminSession = NonNullable<
  Awaited<ReturnType<typeof getAdminSession>>
>;

const OPERATIONS = new Set<string>([
  "set_alt_text",
  "approve",
  "unapprove",
  "set_primary",
  "reorder",
  "remove",
]);

// =================================================
// GENERAL VALIDATION
// =================================================

function failure(
  message: string,
  refreshRequired = false
): ManageProductImagesResult {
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
    Array.from(value).length <= 300 &&
    !value.includes("\u0000")
  );
}

function hasImage(
  images: MediaSnapshot,
  imageId: string
): boolean {
  return Object.prototype.hasOwnProperty.call(
    images,
    imageId
  );
}

// =================================================
// VALIDATE CURRENT IMAGE GALLERY
//
// Zero primary images is permitted.
// Alternative text is optional.
// A primary image must be approved.
// =================================================

function parseSnapshot(
  value: unknown
): MediaSnapshot | null {

  if (!isRecord(value)) {
    return null;
  }

  const entries: [
    string,
    MediaSnapshotEntry
  ][] = [];

  let primaryCount = 0;

  for (
    const [imageId, image]
    of Object.entries(value)
  ) {

    if (
      !validUuid(imageId) ||
      !isRecord(image) ||
      Object.keys(image).length !== 4 ||
      !validAltText(image.altText) ||
      typeof image.approved !== "boolean" ||
      typeof image.isPrimary !== "boolean" ||
      typeof image.displayOrder !== "number" ||
      !Number.isSafeInteger(image.displayOrder) ||
      image.displayOrder < 0 ||
      image.displayOrder > MAX_INTEGER
    ) {
      return null;
    }

    if (image.isPrimary) {

      primaryCount += 1;

      if (!image.approved || primaryCount > 1) {
        return null;
      }
    }

    entries.push([
      imageId,
      {
        altText: image.altText,
        approved: image.approved,
        isPrimary: image.isPrimary,
        displayOrder: image.displayOrder,
      },
    ]);
  }

  const snapshot = Object.fromEntries(entries);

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
// VALIDATE COMPLETE IMAGE ORDER
//
// Every current image must be represented
// exactly once.
// =================================================

function parseOrder(
  value: unknown,
  images: MediaSnapshot
): string[] | null {

  if (
    !Array.isArray(value) ||
    value.length !== Object.keys(images).length
  ) {
    return null;
  }

  const seen = new Set<string>();
  const order: string[] = [];

  for (const imageId of value) {

    if (
      !validUuid(imageId) ||
      !hasImage(images, imageId) ||
      seen.has(imageId)
    ) {
      return null;
    }

    seen.add(imageId);
    order.push(imageId);
  }

  return order;
}

// =================================================
// VALIDATE DATABASE OPERATION RESULT
//
// Confirm that only the requested changes
// were applied.
//
// For ordering operations, approved images
// must precede private images.
// =================================================

function verifyUpdatedSnapshot(
  before: MediaSnapshot,
  after: MediaSnapshot,
  operation: MediaOperation,
  imageId: string | null,
  altText: string | null,
  order: string[] | null
): boolean {

  const expectedIds = Object.keys(before).filter(
    (id) =>
      operation !== "remove" ||
      id !== imageId
  );

  if (
    Object.keys(after).length !==
    expectedIds.length
  ) {
    return false;
  }

  for (const id of expectedIds) {

    if (!hasImage(after, id)) {
      return false;
    }

    const previous = before[id];
    const current = after[id];

    let expectedApproval =
      previous.approved;

    let expectedAltText =
      previous.altText;

    if (id === imageId) {

      if (operation === "approve") {
        expectedApproval = true;
      }

      if (operation === "unapprove") {
        expectedApproval = false;
      }

      if (operation === "set_alt_text") {
        expectedAltText = altText ?? "";
      }
    }

    if (
      current.approved !== expectedApproval ||
      current.altText !== expectedAltText
    ) {
      return false;
    }

    // Editing alternative text must not
    // affect image ordering or primary status.

    if (
      operation === "set_alt_text" &&
      (
        current.isPrimary !== previous.isPrimary ||
        current.displayOrder !== previous.displayOrder
      )
    ) {
      return false;
    }
  }

  if (operation === "set_alt_text") {
    return true;
  }

  const orderedIds = Object.keys(after).sort(
    (first, second) =>
      after[first].displayOrder -
      after[second].displayOrder
  );

  let privateImageReached = false;

  let expectedPrimaryId: string | null = null;

  for (
    let index = 0;
    index < orderedIds.length;
    index += 1
  ) {

    const id = orderedIds[index];
    const image = after[id];

    // Display order must be sequential.

    if (image.displayOrder !== index) {
      return false;
    }

    if (!image.approved) {

      privateImageReached = true;

    } else {

      if (privateImageReached) {
        return false;
      }

      if (expectedPrimaryId === null) {
        expectedPrimaryId = id;
      }
    }
  }

  // Only the first approved image may
  // be designated as primary.

  for (const id of orderedIds) {

    if (
      after[id].isPrimary !==
      (id === expectedPrimaryId)
    ) {
      return false;
    }
  }

  if (
    operation === "set_primary" &&
    expectedPrimaryId !== imageId
  ) {
    return false;
  }

  // Verify requested ordering within the
  // approved and private image groups.

  if (operation === "reorder") {

    if (!order) {
      return false;
    }

    const expectedOrder = [
      ...order.filter((id) => after[id].approved),
      ...order.filter((id) => !after[id].approved),
    ];

    if (
      expectedOrder.length !== orderedIds.length ||
      expectedOrder.some(
        (id, index) => id !== orderedIds[index]
      )
    ) {
      return false;
    }
  }

  // For other operations, verify retained
  // relative image order when the previous
  // display positions were unique.

  if (operation !== "reorder") {

    const previousIds = Object.keys(before);

    const distinctPositions = new Set(
      previousIds.map(
        (id) => before[id].displayOrder
      )
    );

    if (distinctPositions.size === previousIds.length) {

      let expectedOrder = previousIds
        .filter((id) => hasImage(after, id))
        .sort((first, second) => {

          const primaryDifference =
            Number(before[second].isPrimary) -
            Number(before[first].isPrimary);

          return (
            primaryDifference ||
            before[first].displayOrder -
              before[second].displayOrder
          );
        });

      if (
        operation === "set_primary" &&
        imageId !== null
      ) {

        expectedOrder = [
          imageId,
          ...expectedOrder.filter(
            (id) => id !== imageId
          ),
        ];
      }

      expectedOrder = [
        ...expectedOrder.filter(
          (id) => after[id].approved
        ),
        ...expectedOrder.filter(
          (id) => !after[id].approved
        ),
      ];

      if (
        expectedOrder.some(
          (id, index) => id !== orderedIds[index]
        )
      ) {
        return false;
      }
    }
  }

  return true;
}

// =================================================
// SERVER-SIDE STORAGE CLIENT
//
// Never expose storage credentials to the browser.
// =================================================

function getStorageClient() {

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return null;
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
        }),
    },
  });
}

// =================================================
// CONFIRM PHYSICAL FILE DELETION
// =================================================

async function confirmStorageCleanup(
  session: AdminSession,
  productId: string,
  imageId: string
): Promise<boolean> {

  const { data, error } =
    await session.supabase.rpc(
      "pl_admin_finish_product_image_cleanup",
      {
        p_product_id: productId,
        p_image_id: imageId,
      }
    );

  return (
    !error &&
    isRecord(data) &&
    data.success === true &&
    data.product_id === productId &&
    data.image_id === imageId &&
    data.storage_deleted === true &&
    data.cleanup_pending === false &&
    typeof data.storage_deleted_at === "string" &&
    Number.isFinite(
      Date.parse(data.storage_deleted_at)
    )
  );
}

// =================================================
// CLEAN UP ONE REMOVED IMAGE
//
// Only use filenames obtained from the
// authorized private database cleanup queue.
//
// Never delete files using paths supplied
// by the browser.
// =================================================

async function cleanupRemovedImage(
  session: AdminSession,
  productId: string,
  imageId: string
): Promise<boolean> {

  try {

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_product_image_cleanup",
        {
          p_product_id: productId,
        }
      );

    if (
      error ||
      !isRecord(data) ||
      data.success !== true ||
      data.product_id !== productId ||
      !Array.isArray(data.pending) ||
      data.pending_count !== data.pending.length
    ) {
      return false;
    }

    const matching = data.pending.filter(
      (entry) =>
        isRecord(entry) &&
        entry.image_id === imageId
    );

    // The cleanup may already have been
    // completed by another authorized request.

    if (matching.length === 0) {

      return await confirmStorageCleanup(
        session,
        productId,
        imageId
      );
    }

    if (matching.length !== 1) {
      return false;
    }

    const item: unknown = matching[0];

    if (
      !isRecord(item) ||
      item.product_id !== productId ||
      item.image_id !== imageId ||
      typeof item.storage_path !== "string" ||
      !IMAGE_PATH_PATTERN.test(item.storage_path) ||
      typeof item.storage_file_exists !== "boolean" ||
      item.safe_to_delete !== true
    ) {
      return false;
    }

    if (item.storage_file_exists) {

      const storage = getStorageClient();

      if (!storage) {
        return false;
      }

      try {

        const { error: removalError } =
          await storage.storage
            .from(IMAGE_BUCKET)
            .remove([item.storage_path]);

        if (removalError) {

          console.warn(
            "Image storage removal unconfirmed",
            { productId, imageId }
          );
        }

      } catch {

        console.warn(
          "Image storage removal interrupted",
          { productId, imageId }
        );
      }
    }

    // Independently confirm the storage object
    // is no longer registered before reporting
    // successful cleanup.

    return await confirmStorageCleanup(
      session,
      productId,
      imageId
    );

  } catch {

    return false;
  }
}

// =================================================
// DATABASE ERROR MAPPING
// =================================================

function mapDatabaseError(
  code: string | undefined,
  message: string
): ManageProductImagesResult {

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
      "The image gallery has changed. Refresh Media before continuing.",
      true
    );
  }

  if (
    message.includes("PRODUCT_NOT_FOUND") ||
    message.includes("PRODUCT_IMAGE_NOT_FOUND")
  ) {
    return failure(
      "The product or image is no longer available. Refresh Media.",
      true
    );
  }

  if (
    message.includes(
      "IMAGE_CONFIRMATION_REQUIRED"
    )
  ) {
    return failure(
      "Confirm the requested image operation before continuing."
    );
  }

  if (
    message.includes(
      "PRODUCT_VERIFICATION_REQUIRED"
    )
  ) {
    return failure(
      "Product verification is required before approving images."
    );
  }

  if (
    message.includes(
      "IMAGE_APPROVAL_REQUIRED"
    )
  ) {
    return failure(
      "Approve this image before setting it as primary."
    );
  }

  if (
    message.includes(
      "IMAGE_ALT_TEXT_TOO_LONG"
    )
  ) {
    return failure(
      "Alternative text must not exceed 300 characters."
    );
  }

  if (
    message.includes(
      "IMAGE_ORDER_MEMBERSHIP_MISMATCH"
    ) ||
    message.includes(
      "INVALID_IMAGE_ORDER"
    )
  ) {
    return failure(
      "The image order could not be verified. Refresh Media.",
      true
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
      "The stored image is missing or invalid. Refresh Media.",
      true
    );
  }

  return failure(
    "The image change could not be confirmed. Refresh Media before trying again.",
    true
  );
}

// =================================================
// REFRESH AFFECTED PRODUCT PAGES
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

function buildSuccessMessage(
  operation: MediaOperation,
  primaryImageId: string | null,
  productVisible: boolean,
  storageCleanupConfirmed: boolean | null,
  cacheRefreshConfirmed: boolean
): string {

  let message: string;

  switch (operation) {

    case "set_alt_text":

      message = "Image alternative text saved.";

      break;

    case "approve":

      message = productVisible

        ? "Image approved for storefront display."

        : "Image approved. The product remains hidden.";

      break;

    case "unapprove":

      message = "Image returned to private status.";

      break;

    case "set_primary":

      message = "Primary product image updated.";

      break;

    case "reorder":

      message = "Product image order saved.";

      break;

    case "remove":

      message = storageCleanupConfirmed

        ? "Image deleted successfully."

        : "Image removed from the product gallery. Storage cleanup is pending.";

      break;
  }

  if (
    primaryImageId === null &&
    operation !== "set_alt_text"
  ) {

    message +=
      " This product currently has no approved images.";
  }

  if (!cacheRefreshConfirmed) {

    message +=
      " The database change was saved, but storefront cache refresh could not be fully confirmed.";
  }

  return message;
}

// =================================================
// MAIN UNIFIED MEDIA MANAGEMENT SERVER ACTION
// =================================================

export async function manageProductImagesAction(
  input: ManageProductImagesInput
): Promise<ManageProductImagesResult> {

  try {

    // =============================================
    // 1. OWNER AUTHORIZATION AND MFA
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
      typeof input.operation !== "string" ||
      !OPERATIONS.has(input.operation)
    ) {
      return failure(
        "Invalid image management request."
      );
    }

    const productId = input.productId;

    const operation = input.operation;

    const expectedImages = parseSnapshot(
      input.expectedImages
    );

    if (!expectedImages) {
      return failure(
        "The image gallery could not be verified. Refresh Media.",
        true
      );
    }

    let imageId: string | null = null;
    let altText: string | null = null;
    let order: string[] | null = null;

    // =============================================
    // 3. OPERATION-SPECIFIC VALIDATION
    // =============================================

    if (operation === "reorder") {

      if (input.imageId !== undefined) {
        return failure(
          "Invalid image ordering request."
        );
      }

      order = parseOrder(
        input.order,
        expectedImages
      );

      if (!order) {
        return failure(
          "The requested image order is invalid. Refresh Media.",
          true
        );
      }

    } else {

      if (
        !validUuid(input.imageId) ||
        !hasImage(
          expectedImages,
          input.imageId
        )
      ) {
        return failure(
          "The selected image could not be verified. Refresh Media.",
          true
        );
      }

      imageId = input.imageId;

      if (operation === "set_alt_text") {

        // Alternative text is completely optional.
        // An empty string is a valid saved value.

        if (!validAltText(input.altText)) {
          return failure(
            "Alternative text must not exceed 300 characters."
          );
        }

        altText = input.altText.trim();
      }

      if (
        operation === "set_primary" &&
        !expectedImages[imageId].approved
      ) {
        return failure(
          "Approve this image before setting it as primary."
        );
      }
    }

    // Explicit confirmation remains required
    // for approval and permanent image removal.

    if (
      (
        operation === "approve" ||
        operation === "remove"
      ) &&
      input.confirmed !== true
    ) {
      return failure(
        "Confirm the requested image operation before continuing."
      );
    }

    // =============================================
    // 4. EXECUTE MIGRATION 054 FUNCTION
    //
    // Primary and last-image deletion allowed.
    // Empty alternative text allowed.
    // Database independently verifies authorization
    // and the current gallery snapshot.
    // =============================================

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_manage_product_images",
        {
          p_product_id: productId,
          p_operation: operation,
          p_expected_images: expectedImages,
          p_image_id: imageId,
          p_alt_text: altText,
          p_order: order,
          p_confirmed: input.confirmed === true,
        }
      );

    if (error) {

      return mapDatabaseError(
        error.code,
        error.message
      );
    }

    // =============================================
    // 5. VALIDATE DATABASE RESPONSE
    // =============================================

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.product_id !== productId ||
      data.operation !== operation ||
      data.image_id !== imageId ||
      data.image_removed !==
        (operation === "remove") ||
      data.storage_cleanup_pending !==
        (operation === "remove") ||
      data.visibility_changed !== false ||
      typeof data.product_visible !== "boolean" ||
      typeof data.slug !== "string" ||
      data.slug.length > 150 ||
      !SLUG_PATTERN.test(data.slug)
    ) {
      return failure(
        "The media update response could not be verified. Refresh Media.",
        true
      );
    }

    const updatedImages = parseSnapshot(
      data.images
    );

    if (
      !updatedImages ||
      !verifyUpdatedSnapshot(
        expectedImages,
        updatedImages,
        operation,
        imageId,
        altText,
        order
      )
    ) {
      return failure(
        "The updated image gallery could not be verified. Refresh Media.",
        true
      );
    }

    // Zero primary images is a valid state.

    const primaryImageId =
      Object.keys(updatedImages).find(
        (id) => updatedImages[id].isPrimary
      ) ?? null;

    if (
      data.primary_image_id !== primaryImageId
    ) {
      return failure(
        "The primary image status could not be verified. Refresh Media.",
        true
      );
    }

    // =============================================
    // 6. REFRESH AFFECTED PAGES
    // =============================================

    const cacheRefreshConfirmed =
      refreshAffectedPages(
        productId,
        data.slug
      );

    // =============================================
    // 7. PERMANENT STORAGE CLEANUP
    //
    // Only remove the selected deleted image.
    // Failed cleanup remains queued for retry.
    // =============================================

    let storageCleanupConfirmed:
      boolean | null = null;

    if (
      operation === "remove" &&
      imageId !== null
    ) {

      storageCleanupConfirmed =
        await cleanupRemovedImage(
          session,
          productId,
          imageId
        );
    }

    // =============================================
    // 8. RETURN CONFIRMED RESULT
    // =============================================

    return {
      success: true,
      productId,
      imageId,
      operation,
      images: updatedImages,
      primaryImageId,
      imageRemoved: operation === "remove",
      productVisible: data.product_visible,
      storageCleanupConfirmed,
      storageCleanupPending:
        operation === "remove" &&
        storageCleanupConfirmed !== true,
      cacheRefreshConfirmed,
      message: buildSuccessMessage(
        operation,
        primaryImageId,
        data.product_visible,
        storageCleanupConfirmed,
        cacheRefreshConfirmed
      ),
    };

  } catch {

    // The database transaction may have committed
    // before a request was interrupted.
    //
    // Require refresh rather than automatically
    // repeating a potentially destructive action.

    return failure(
      "The image change could not be confirmed. Refresh Media before trying again.",
      true
    );
  }
}
