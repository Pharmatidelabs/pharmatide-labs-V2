"use server";

import { revalidatePath } from "next/cache";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import { retryProductImageCleanupAction } from
  "@/app/admin/products/media-deletion-actions";

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface DeleteProductInput {
  productId: string;
  confirmationCode: string;
  confirmed: boolean;
}

type DeleteProductResult =
  | {
      success: true;
      productDeleted: true;
      productId: string;
      productCode: string;
      productName: string;
      slug: string;
      variantsDeleted: number;
      imagesRemoved: number;
      pendingStorageCleanup: number | null;
      storageCleanupConfirmed: boolean;
      cacheInvalidationRequested: boolean;
      message: string;
    }
  | {
      success: false;
      message: string;
      refreshRequired: boolean;
    };

function failure(
  message: string,
  refreshRequired = false
): DeleteProductResult {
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

function validCount(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

// =================================================
// DATABASE ERROR MESSAGES
// =================================================

function mapDeletionError(
  code: string | undefined,
  message: string
): DeleteProductResult {

  if (
    code === "42501" ||
    message.includes("OWNER_AUTHORIZATION_REQUIRED")
  ) {
    return failure(
      "Owner authorization and two-factor authentication are required.",
      true
    );
  }

  const blockers: Record<string, string> = {
    PRODUCT_HAS_ORDER_HISTORY:
      "This product has historical orders and cannot be permanently deleted. Hide the product instead.",

    PRODUCT_EXISTS_IN_CARTS:
      "This product exists in shopping carts. Hide the product instead.",

    PRODUCT_HAS_RESERVED_INVENTORY:
      "This product has reserved inventory. Resolve the inventory commitments before deleting it.",

    PRODUCT_HAS_BATCH_OR_COA_RECORDS:
      "This product has protected batch or COA records. Hide the product instead.",

    PRODUCT_HAS_SALES_AUTHORIZATIONS:
      "This product has protected sales authorization records. Hide the product instead.",

    PRODUCT_CONFIRMATION_CODE_MISMATCH:
      "The confirmation code does not match the product code.",

    PRODUCT_DELETION_CONFIRMATION_REQUIRED:
      "Confirm permanent product deletion before continuing.",

    INVALID_PRODUCT_IMAGE_STORAGE_PATH:
      "An associated image has an invalid storage path. Deletion was blocked.",

    PRODUCT_IMAGE_REFERENCED_ELSEWHERE:
      "An associated image is referenced by another product. Deletion was blocked.",

    PRODUCT_IMAGE_REFERENCED_BY_ORDER:
      "An associated image is referenced by historical orders. Deletion was blocked.",

    PRODUCT_NOT_FOUND:
      "This product is no longer available. Refresh the product list.",
  };

  for (const [key, text] of Object.entries(blockers)) {
    if (message.includes(key)) {
      return failure(
        text,
        key === "PRODUCT_NOT_FOUND"
      );
    }
  }

  if (code === "23503") {
    return failure(
      "A protected database relationship prevents permanent deletion. No product removal was confirmed.",
      true
    );
  }

  if (
    code === "40001" ||
    code === "40P01"
  ) {
    return failure(
      "Another database operation interrupted deletion. Refresh before continuing.",
      true
    );
  }

  return failure(
    "Product deletion could not be confirmed. Refresh the product list before trying again.",
    true
  );
}

// =================================================
// INVALIDATE STOREFRONT AND ADMIN CACHE
// =================================================

function invalidateProductCache(): boolean {
  try {

    // Product deletion affects catalog listings,
    // collections, product pages and the admin.
    revalidatePath("/", "layout");

    return true;

  } catch {
    return false;
  }
}

// =================================================
// PERMANENT PRODUCT DELETION
// =================================================

export async function deleteProductAction(
  input: DeleteProductInput
): Promise<DeleteProductResult> {

  try {

    // 1. Owner authorization and MFA.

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

    // 2. Validate product identity and confirmation.

    if (
      !isRecord(input) ||
      typeof input.productId !== "string" ||
      !UUID_PATTERN.test(input.productId) ||
      typeof input.confirmationCode !== "string"
    ) {
      return failure(
        "Invalid product deletion request."
      );
    }

    if (input.confirmed !== true) {
      return failure(
        "Confirm permanent deletion before continuing."
      );
    }

    const productId = input.productId;

    const confirmationCode =
      input.confirmationCode.trim();

    if (
      !confirmationCode ||
      confirmationCode.length > 128 ||
      confirmationCode.includes("\u0000")
    ) {
      return failure(
        "Enter the correct product code."
      );
    }

    // 3. Execute migration 055.
    //
    // The database independently checks ownership,
    // confirmation, orders, carts, inventory,
    // batches and protected relationships.

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_delete_product",
        {
          p_product_id: productId,
          p_confirmation_code: confirmationCode,
          p_confirmed: true,
        }
      );

    if (error) {
      return mapDeletionError(
        error.code,
        error.message
      );
    }

    // 4. Confirm the deletion result.

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.product_deleted !== true ||
      data.product_id !== productId ||
      data.product_code !== confirmationCode ||
      typeof data.product_name !== "string" ||
      !data.product_name.trim() ||
      typeof data.slug !== "string" ||
      !SLUG_PATTERN.test(data.slug) ||
      !validCount(data.variants_deleted) ||
      !validCount(data.images_removed) ||
      !validCount(data.pending_storage_cleanup) ||
      data.storage_cleanup_pending !==
        (data.pending_storage_cleanup > 0)
    ) {
      return failure(
        "The deletion response could not be verified. Refresh the product list before continuing.",
        true
      );
    }

    // 5. Preserve confirmed database deletion status.
    //
    // Storage cleanup failures must not incorrectly
    // report that the product itself was not deleted.

    let pendingStorageCleanup: number | null =
      data.pending_storage_cleanup;

    let storageCleanupConfirmed =
      pendingStorageCleanup === 0;

    // 6. Reuse the existing storage cleanup action.
    //
    // This action independently verifies authorization
    // and retrieves paths from the private cleanup queue.

    if (pendingStorageCleanup > 0) {

      try {

        const cleanup =
          await retryProductImageCleanupAction(
            productId
          );

        if (
          cleanup.success === true &&
          cleanup.productId === productId &&
          validCount(cleanup.pendingCount)
        ) {

          pendingStorageCleanup =
            cleanup.pendingCount;

          storageCleanupConfirmed =
            cleanup.pendingCount === 0;

        } else {

          pendingStorageCleanup = null;
          storageCleanupConfirmed = false;

        }

      } catch {

        pendingStorageCleanup = null;
        storageCleanupConfirmed = false;

      }
    }

    // 7. Invalidate cached storefront and admin pages.

    const cacheInvalidationRequested =
      invalidateProductCache();

    // 8. Return the actual deletion outcome.

    let message = storageCleanupConfirmed

      ? "Product permanently deleted."

      : "Product permanently deleted. Image storage cleanup remains unconfirmed and can be retried.";

    if (!cacheInvalidationRequested) {
      message +=
        " Refresh the product list and storefront to retrieve the latest data.";
    }

    return {
      success: true,
      productDeleted: true,
      productId,
      productCode: data.product_code,
      productName: data.product_name,
      slug: data.slug,
      variantsDeleted: data.variants_deleted,
      imagesRemoved: data.images_removed,
      pendingStorageCleanup,
      storageCleanupConfirmed,
      cacheInvalidationRequested,
      message,
    };

  } catch {

    // Never automatically repeat a destructive operation
    // after an interrupted or uncertain response.

    return failure(
      "Product deletion could not be confirmed. Refresh the product list before trying again.",
      true
    );
  }
}
