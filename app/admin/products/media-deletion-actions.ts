"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

// =================================================
// PHARMATIDE LABS
// SECURE PRODUCT IMAGE DELETION
//
// Migration 052: Image record removal.
// Migration 053: Safe physical storage cleanup.
//
// Owner authorization and MFA required.
// Primary images protected.
// Failed cleanup can be retried.
// =================================================

const IMAGE_BUCKET = "product-images";

const MAX_SNAPSHOT_BYTES = 262144;
const MAX_CLEANUP_BATCH = 10;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const IMAGE_PATH_PATTERN =
  /^[a-z0-9][a-z0-9_-]{0,119}\.(webp|png|jpg|jpeg)$/;

const SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// =================================================
// TYPES
// =================================================

type AdminSession = NonNullable<
  Awaited<ReturnType<typeof getAdminSession>>
>;

interface ImageSnapshotEntry {
  altText: string;
  approved: boolean;
  isPrimary: boolean;
  displayOrder: number;
}

type ImageGallerySnapshot =
  Record<string, ImageSnapshotEntry>;

interface RemoveProductImageInput {
  productId: string;
  imageId: string;
  expectedImages: ImageGallerySnapshot;
  confirmed: boolean;
}

interface PendingCleanup {
  imageId: string;
  productId: string;
  storagePath: string;
  storageFileExists: boolean;
  safeToDelete: boolean;
}

interface ActionFailure {
  success: false;
  message: string;
  refreshRequired: boolean;
}

type RemoveProductImageResult =
  | {
      success: true;
      productId: string;
      imageId: string;
      imageRemoved: true;
      storageCleanupConfirmed: boolean;
      cacheRefreshConfirmed: boolean;
      images: ImageGallerySnapshot;
      message: string;
    }
  | ActionFailure;

type RetryCleanupResult =
  | {
      success: true;
      productId: string;
      completedCount: number;
      pendingCount: number;
      message: string;
    }
  | ActionFailure;

// =================================================
// VALIDATION HELPERS
// =================================================

function failure(
  message: string,
  refreshRequired = false
): ActionFailure {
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
      typeof entry.altText !== "string" ||
      Array.from(entry.altText).length > 300 ||
      entry.altText.includes("\u0000") ||
      typeof entry.approved !== "boolean" ||
      typeof entry.isPrimary !== "boolean" ||
      typeof entry.displayOrder !== "number" ||
      !Number.isSafeInteger(entry.displayOrder) ||
      entry.displayOrder < 0 ||
      entry.displayOrder > 2147483647
    ) {
      return null;
    }

    if (entry.isPrimary) {
      primaryCount += 1;

      if (!entry.approved || primaryCount > 1) {
        return null;
      }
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
// VERIFY ONLY THE SELECTED IMAGE WAS REMOVED
// =================================================

function removalMatches(
  before: ImageGallerySnapshot,
  after: ImageGallerySnapshot,
  removedId: string
): boolean {

  if (
    Object.prototype.hasOwnProperty.call(
      after,
      removedId
    )
  ) {
    return false;
  }

  const remainingIds =
    Object.keys(before).filter(
      (id) => id !== removedId
    );

  if (
    Object.keys(after).length !==
    remainingIds.length
  ) {
    return false;
  }

  return remainingIds.every((id) => {

    if (
      !Object.prototype.hasOwnProperty.call(
        after,
        id
      )
    ) {
      return false;
    }

    const previous = before[id];
    const current = after[id];

    return (
      previous.altText === current.altText &&
      previous.approved === current.approved &&
      previous.isPrimary === current.isPrimary &&
      previous.displayOrder === current.displayOrder
    );
  });
}

// =================================================
// OWNER AUTHORIZATION
// =================================================

async function getAuthorizedOwner():
  Promise<AdminSession | null> {

  const session = await getAdminSession();

  if (
    !session ||
    session.role !== "owner" ||
    session.mfaVerified !== true
  ) {
    return null;
  }

  return session;
}

// =================================================
// SERVER-SIDE STORAGE CLIENT
//
// Credentials never returned to the browser.
// Only used after owner authorization.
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
// GET DATABASE-AUTHORIZED CLEANUP RECORDS
//
// Never accept a storage filename from the browser.
// The filename must come from the private
// database cleanup queue.
// =================================================

async function getPendingCleanup(
  session: AdminSession,
  productId: string
): Promise<PendingCleanup[] | null> {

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
    return null;
  }

  const pending: PendingCleanup[] = [];
  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();

  for (const item of data.pending) {

    if (
      !isRecord(item) ||
      !validUuid(item.image_id) ||
      item.product_id !== productId ||
      typeof item.storage_path !== "string" ||
      !IMAGE_PATH_PATTERN.test(item.storage_path) ||
      typeof item.storage_file_exists !== "boolean" ||
      typeof item.safe_to_delete !== "boolean" ||
      seenIds.has(item.image_id) ||
      seenPaths.has(item.storage_path)
    ) {
      return null;
    }

    seenIds.add(item.image_id);
    seenPaths.add(item.storage_path);

    pending.push({
      imageId: item.image_id,
      productId,
      storagePath: item.storage_path,
      storageFileExists:
        item.storage_file_exists,
      safeToDelete:
        item.safe_to_delete,
    });
  }

  return pending;
}

// =================================================
// CONFIRM STORAGE CLEANUP
//
// The database checks that the object is no
// longer registered in Supabase Storage.
//
// Repeated confirmations are safe.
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
// DELETE ONE AUTHORIZED STORAGE FILE
//
// Retrieve the latest pending cleanup records
// immediately before attempting deletion.
//
// Migration 053 prevents removed filenames from
// being registered as active product images.
// =================================================

async function cleanupImage(
  session: AdminSession,
  productId: string,
  imageId: string
): Promise<boolean> {

  try {

    const pending = await getPendingCleanup(
      session,
      productId
    );

    if (pending === null) {
      return false;
    }

    const item = pending.find(
      (entry) => entry.imageId === imageId
    );

    // Another authorized cleanup request may
    // already have completed this operation.

    if (!item) {
      return await confirmStorageCleanup(
        session,
        productId,
        imageId
      );
    }

    if (!item.safeToDelete) {
      return false;
    }

    if (item.storageFileExists) {

      const storage = getStorageClient();

      if (!storage) {
        return false;
      }

      try {

        const { error } =
          await storage.storage
            .from(IMAGE_BUCKET)
            .remove([item.storagePath]);

        if (error) {

          console.warn(
            "Product image storage removal unconfirmed",
            {
              productId,
              imageId,
            }
          );
        }

      } catch {

        console.warn(
          "Product image storage request interrupted",
          {
            productId,
            imageId,
          }
        );
      }
    }

    // Always verify through the database.
    // A network interruption may occur after
    // the Storage API successfully removes a file.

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
// MAP DATABASE ERRORS TO OWNER-FACING MESSAGES
// =================================================

function mapRemovalError(
  code: string | undefined,
  message: string
): ActionFailure {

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
      "The image gallery has changed. Refresh Media before deleting an image.",
      true
    );
  }

  if (
    message.includes(
      "SELECT_ANOTHER_PRIMARY_IMAGE_FIRST"
    )
  ) {
    return failure(
      "Select another approved primary image before deleting this image."
    );
  }

  if (
    message.includes(
      "IMAGE_DELETION_CONFIRMATION_REQUIRED"
    )
  ) {
    return failure(
      "Confirm the image deletion before continuing."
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
      "INVALID_IMAGE_STORAGE_PATH"
    )
  ) {
    return failure(
      "The image storage path could not be verified. No storage cleanup was attempted.",
      true
    );
  }

  return failure(
    "Image deletion could not be confirmed. Refresh Media before trying again.",
    true
  );
}

// =================================================
// REFRESH AFFECTED STOREFRONT PAGES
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
// MAIN IMAGE DELETION SERVER ACTION
// =================================================

export async function removeProductImageAction(
  input: RemoveProductImageInput
): Promise<RemoveProductImageResult> {

  try {

    // =============================================
    // 1. AUTHORIZE OWNER AND MFA
    // =============================================

    const session = await getAuthorizedOwner();

    if (!session) {
      return failure(
        "Owner authorization and two-factor authentication are required.",
        true
      );
    }

    // =============================================
    // 2. VERIFY REQUEST AND CONFIRMATION
    // =============================================

    if (
      !isRecord(input) ||
      !validUuid(input.productId) ||
      !validUuid(input.imageId)
    ) {
      return failure(
        "Invalid image deletion request."
      );
    }

    if (input.confirmed !== true) {
      return failure(
        "Confirm the image deletion before continuing."
      );
    }

    const productId = input.productId;
    const imageId = input.imageId;

    const expectedImages =
      parseSnapshot(input.expectedImages);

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

    // =============================================
    // 3. PROTECT PRIMARY IMAGE
    // =============================================

    if (expectedImages[imageId].isPrimary) {
      return failure(
        "Select another approved primary image before deleting this image."
      );
    }

    // =============================================
    // 4. REMOVE DATABASE IMAGE RECORD
    //
    // The database independently verifies:
    //
    // Owner authorization and MFA.
    // Product and image ownership.
    // Current gallery snapshot.
    // Primary image protection.
    // Explicit deletion confirmation.
    //
    // Removal and cleanup queue registration
    // occur in a single database transaction.
    // =============================================

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_remove_product_image",
        {
          p_product_id: productId,
          p_image_id: imageId,
          p_expected_images: expectedImages,
          p_confirmed: true,
        }
      );

    if (error) {
      return mapRemovalError(
        error.code,
        error.message
      );
    }

    // =============================================
    // 5. VERIFY DATABASE REMOVAL
    // =============================================

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.operation !== "remove" ||
      data.product_id !== productId ||
      data.image_id !== imageId ||
      data.image_removed !== true ||
      data.storage_cleanup_pending !== true ||
      data.visibility_changed !== false ||
      typeof data.product_visible !== "boolean" ||
      typeof data.slug !== "string" ||
      data.slug.length > 150 ||
      !SLUG_PATTERN.test(data.slug)
    ) {
      return failure(
        "Image removal could not be confirmed. Refresh Media before continuing.",
        true
      );
    }

    const remainingImages =
      parseSnapshot(data.images);

    if (
      !remainingImages ||
      !removalMatches(
        expectedImages,
        remainingImages,
        imageId
      )
    ) {
      return failure(
        "The updated image gallery could not be verified. Refresh Media before continuing.",
        true
      );
    }

    // =============================================
    // 6. REQUEST STOREFRONT REFRESH
    // =============================================

    const cacheRefreshConfirmed =
      refreshAffectedPages(
        productId,
        data.slug
      );

    // =============================================
    // 7. REMOVE PHYSICAL STORAGE FILE
    //
    // If cleanup fails, retain the queue record.
    // Do not restore the removed gallery image.
    // =============================================

    const storageCleanupConfirmed =
      await cleanupImage(
        session,
        productId,
        imageId
      );

    let message = storageCleanupConfirmed

      ? "Image deleted successfully."

      : "Image removed from the product gallery. Storage cleanup is pending and can be retried.";

    if (!cacheRefreshConfirmed) {
      message +=
        " The storefront cache refresh could not be fully confirmed.";
    }

    // =============================================
    // 8. RETURN CONFIRMED REMOVAL RESULT
    // =============================================

    return {
      success: true,
      productId,
      imageId,
      imageRemoved: true,
      storageCleanupConfirmed,
      cacheRefreshConfirmed,
      images: remainingImages,
      message,
    };

  } catch {

    // Never retry a destructive database operation
    // automatically following an uncertain response.

    return failure(
      "Image deletion could not be confirmed. Refresh Media before trying again.",
      true
    );
  }
}

// =================================================
// RETRY PENDING STORAGE CLEANUP
//
// This action does not remove any active image
// records from the product gallery.
//
// Only previously authorized cleanup records
// can be processed.
//
// Each retry handles a limited batch.
// =================================================

export async function retryProductImageCleanupAction(
  productId: string
): Promise<RetryCleanupResult> {

  try {

    const session = await getAuthorizedOwner();

    if (!session) {
      return failure(
        "Owner authorization and two-factor authentication are required.",
        true
      );
    }

    if (!validUuid(productId)) {
      return failure(
        "Invalid product identity."
      );
    }

    const pending = await getPendingCleanup(
      session,
      productId
    );

    if (pending === null) {
      return failure(
        "Pending image cleanup records could not be verified.",
        true
      );
    }

    if (pending.length === 0) {
      return {
        success: true,
        productId,
        completedCount: 0,
        pendingCount: 0,
        message:
          "There are no pending image cleanup requests.",
      };
    }

    let completedCount = 0;

    for (
      const item of pending.slice(
        0,
        MAX_CLEANUP_BATCH
      )
    ) {

      if (!item.safeToDelete) {
        continue;
      }

      const completed = await cleanupImage(
        session,
        productId,
        item.imageId
      );

      if (completed) {
        completedCount += 1;
      }
    }

    // Retrieve the actual remaining cleanup count.

    const remaining = await getPendingCleanup(
      session,
      productId
    );

    if (remaining === null) {
      return failure(
        "Cleanup processing finished, but its final status could not be verified. Refresh Media.",
        true
      );
    }

    return {
      success: true,
      productId,
      completedCount,
      pendingCount: remaining.length,
      message:
        remaining.length === 0

          ? "All pending image storage cleanup has been confirmed."

          : `${remaining.length} image cleanup request(s) remain pending. You may retry cleanup.`,
    };

  } catch {

    return failure(
      "Image storage cleanup could not be confirmed. Refresh Media before retrying.",
      true
    );
  }
}
