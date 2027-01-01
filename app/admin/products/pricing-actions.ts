
"use server";

import { revalidatePath } from "next/cache";

import {
  getAdminSession,
} from "@/lib/supabase/admin-server";


// =================================================
// ACTION RESULT TYPES
// =================================================

export type PricingActionResult =
  | {
      success: true;
      message: string;
    }
  | {
      success: false;
      message: string;
    };


export interface RetailPriceInput {

  productId: string;

  variantId: string;

  priceCents: number | null;

  sourceReference: string | null;

  approvePublication: boolean;

  expectedPriceCents: number | null;

  expectedSourceReference: string | null;

  expectedPublicationApproved: boolean;

  expectedMatchStatus: string;

}


export interface WholesaleCostInput {

  productId: string;

  variantId: string;

  costCents: number | null;

}


export interface InventoryQuantityInput {

  productId: string;

  variantId: string;

  quantity: number;

  expectedQuantity: number | null;

  reason: string;

}


// =================================================
// VALIDATION CONFIGURATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const MAX_INTEGER = 2147483647;

const MAX_REFERENCE_LENGTH = 1000;

const MAX_REASON_LENGTH = 1000;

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


function validNonNegativeInteger(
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

    validNonNegativeInteger(value)

  );

}


function validRetailPrice(
  value: unknown
): value is number | null {

  return (

    value === null ||

    (

      validNonNegativeInteger(value) &&

      value > 0

    )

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


function failure(
  message: string
): PricingActionResult {

  return {

    success: false,

    message,

  };

}


function success(
  message: string
): PricingActionResult {

  return {

    success: true,

    message,

  };

}


// =================================================
// OWNER AUTHORIZATION
//
// All database functions independently enforce
// owner authorization and MFA.
// =================================================

async function getOwnerSession() {

  const session =
    await getAdminSession();

  if (

    !session ||

    session.role !== "owner" ||

    !session.mfaVerified

  ) {

    return null;

  }

  return session;

}


// =================================================
// VERIFY PRODUCT AND VARIANT RELATIONSHIP
//
// Prevent adjustments from being associated
// with an incorrect product.
//
// Retail price editing also verifies this
// relationship directly in its database RPC.
// =================================================

async function verifyVariantMembership(

  session: NonNullable<
    Awaited<ReturnType<typeof getOwnerSession>>
  >,

  productId: string,

  variantId: string

): Promise<boolean> {

  const { data, error } =
    await session.supabase.rpc(

      "pl_admin_get_product_pricing",

      {

        p_product_id: productId,

      }

    );


  if (error || !Array.isArray(data)) {

    return false;

  }


  const matches = data.filter(

    (row: unknown) =>

      isRecord(row) &&

      row.product_id === productId &&

      row.variant_id === variantId

  );


  return matches.length === 1;

}


// =================================================
// CACHE INVALIDATION
//
// Private wholesale costs do not require
// public storefront cache invalidation.
// =================================================

function refreshAdminPages(
  productId: string
) {

  revalidatePath("/admin");

  revalidatePath("/admin/products");

  revalidatePath(
    `/admin/products/${productId}`
  );

}


function refreshStorefrontPages() {

  revalidatePath("/");

  revalidatePath("/products");

  revalidatePath(
    "/products/[slug]",
    "page"
  );

  revalidatePath("/research");

  revalidatePath(
    "/research/[slug]",
    "page"
  );

  revalidatePath("/cart");

  revalidatePath("/checkout");

}


// =================================================
// DATABASE ERROR MESSAGES
//
// Avoid exposing internal database details
// to the browser.
// =================================================

function databaseErrorMessage(

  error: unknown,

  fallback: string

): string {

  if (!isRecord(error)) {

    return fallback;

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

    return "Owner authorization and two-factor authentication are required.";

  }


  if (

    message.includes(
      "RETAIL_PRICE_CHANGED_REFRESH_REQUIRED"
    ) ||

    message.includes(
      "INVENTORY_CHANGED_REFRESH_REQUIRED"
    )

  ) {

    return "This information was changed elsewhere. Refresh the page before saving again.";

  }


  if (

    message.includes(
      "PRODUCT_VARIANT_NOT_FOUND"
    ) ||

    message.includes(
      "INVENTORY_RECORD_NOT_FOUND"
    )

  ) {

    return "The requested product variant or inventory record could not be found.";

  }


  if (

    message.includes(
      "PRODUCT_VARIANT_VERIFICATION_REQUIRED"
    )

  ) {

    return "The product and variant must be verified before the retail price can be approved.";

  }


  if (

    message.includes(
      "PRICE_IDENTITY_REVIEW_REQUIRED"
    )

  ) {

    return "This price has an unresolved identity or review restriction.";

  }


  if (

    message.includes(
      "PRICE_SOURCE_REFERENCE_REQUIRED"
    )

  ) {

    return "A valid owner-provided price reference is required before publication approval.";

  }


  if (

    message.includes(
      "PRICE_SOURCE_REFERENCE_TOO_LONG"
    )

  ) {

    return "The price source reference is too long.";

  }


  if (

    message.includes(
      "QUANTITY_BELOW_RESERVED_STOCK"
    )

  ) {

    return "Inventory cannot be reduced below the currently reserved quantity.";

  }


  if (

    message.includes(
      "INVENTORY_REASON_REQUIRED"
    )

  ) {

    return "An inventory adjustment reason is required.";

  }


  if (

    message.includes(
      "INVALID_RETAIL_PRICE"
    ) ||

    message.includes(
      "CONFIGURED_RETAIL_PRICE_REQUIRED"
    )

  ) {

    return "Enter a valid positive retail price before approving publication.";

  }


  if (

    message.includes(
      "INVALID_WHOLESALE_COST"
    )

  ) {

    return "Enter a valid nonnegative wholesale cost.";

  }


  if (

    message.includes(
      "INVALID_INVENTORY_QUANTITY"
    )

  ) {

    return "Enter a valid nonnegative whole-number inventory quantity.";

  }


  return fallback;

}


// =================================================
// RETAIL PRICE EDITING
//
// Migration 041:
//
// pl_admin_set_retail_price
//
// Preserves product verification requirements,
// price review restrictions and independent
// publication approval.
// =================================================

export async function saveRetailPriceAction(

  input: RetailPriceInput

): Promise<PricingActionResult> {


  // ===============================================
  // VALIDATE REQUEST
  // ===============================================

  if (

    !isRecord(input) ||

    !validUuid(input.productId) ||

    !validUuid(input.variantId) ||

    !validRetailPrice(input.priceCents) ||

    !validNullableInteger(
      input.expectedPriceCents
    ) ||

    !validNullableText(
      input.sourceReference
    ) ||

    !validNullableText(
      input.expectedSourceReference
    ) ||

    typeof input.approvePublication !== "boolean" ||

    typeof input.expectedPublicationApproved !== "boolean" ||

    typeof input.expectedMatchStatus !== "string" ||

    !PRICE_MATCH_STATUSES.has(
      input.expectedMatchStatus
    )

  ) {

    return failure(
      "Invalid retail price request."
    );

  }


  const productId =
    input.productId.toLowerCase();

  const variantId =
    input.variantId.toLowerCase();

  const sourceReference =

    input.sourceReference?.trim() ||

    null;


  if (

    sourceReference !== null &&

    sourceReference.length >
      MAX_REFERENCE_LENGTH

  ) {

    return failure(
      "Price source references cannot exceed 1,000 characters."
    );

  }


  if (

    input.approvePublication &&

    (

      input.priceCents === null ||

      !sourceReference

    )

  ) {

    return failure(
      "A configured retail price and genuine source reference are required for publication approval."
    );

  }


  try {


    // =============================================
    // AUTHORIZE OWNER
    // =============================================

    const session =
      await getOwnerSession();

    if (!session) {

      return failure(
        "Owner authorization and two-factor authentication are required."
      );

    }


    // =============================================
    // UPDATE RETAIL PRICE
    // =============================================

    const { data, error } =
      await session.supabase.rpc(

        "pl_admin_set_retail_price",

        {

          p_product_id:

            productId,

          p_variant_id:

            variantId,

          p_price_cents:

            input.priceCents,

          p_source_reference:

            sourceReference,

          p_approve_publication:

            input.approvePublication,

          p_expected_price_cents:

            input.expectedPriceCents,

          p_expected_source_reference:

            input.expectedSourceReference,

          p_expected_publication_approved:

            input.expectedPublicationApproved,

          p_expected_match_status:

            input.expectedMatchStatus,

        }

      );


    if (error) {

      return failure(

        databaseErrorMessage(

          error,

          "Retail price could not be saved."

        )

      );

    }


    // =============================================
    // CONFIRM DATABASE STATE
    // =============================================

    if (

      !isRecord(data) ||

      data.success !== true ||

      data.product_id !== productId ||

      data.variant_id !== variantId ||

      data.retail_price_cents !==
        input.priceCents ||

      data.price_source_reference !==
        sourceReference ||

      data.price_publication_approved !==
        input.approvePublication ||

      (

        input.approvePublication &&

        data.price_match_status !== "matched"

      )

    ) {

      return failure(
        "Unable to confirm the retail price update. Refresh the page before trying again."
      );

    }


    // =============================================
    // REFRESH ADMIN AND STOREFRONT
    // =============================================

    refreshAdminPages(productId);

    refreshStorefrontPages();


    return success(

      input.approvePublication

        ? "Retail price saved and approved for publication."

        : "Retail price saved privately without publication approval."

    );


  } catch {

    return failure(
      "Unable to confirm the retail price update. Refresh the page before trying again."
    );

  }

}


// =================================================
// PRIVATE WHOLESALE COST EDITING
//
// Existing database function:
//
// pl_admin_set_product_cost
//
// NULL clears an unconfigured cost.
// Zero is accepted only when explicitly entered.
// Wholesale costs are never returned to the
// public storefront.
// =================================================

export async function saveWholesaleCostAction(

  input: WholesaleCostInput

): Promise<PricingActionResult> {


  // ===============================================
  // VALIDATE REQUEST
  // ===============================================

  if (

    !isRecord(input) ||

    !validUuid(input.productId) ||

    !validUuid(input.variantId) ||

    !validNullableInteger(input.costCents)

  ) {

    return failure(
      "Invalid wholesale cost request."
    );

  }


  const productId =
    input.productId.toLowerCase();

  const variantId =
    input.variantId.toLowerCase();


  try {


    // =============================================
    // AUTHORIZE OWNER
    // =============================================

    const session =
      await getOwnerSession();

    if (!session) {

      return failure(
        "Owner authorization and two-factor authentication are required."
      );

    }


    // =============================================
    // VERIFY VARIANT MEMBERSHIP
    // =============================================

    const belongsToProduct =
      await verifyVariantMembership(

        session,

        productId,

        variantId

      );


    if (!belongsToProduct) {

      return failure(
        "The requested variant could not be verified for this product."
      );

    }


    // =============================================
    // SAVE PRIVATE WHOLESALE COST
    // =============================================

    const { data, error } =
      await session.supabase.rpc(

        "pl_admin_set_product_cost",

        {

          p_variant_id:

            variantId,

          p_cost_cents:

            input.costCents,

        }

      );


    if (error) {

      return failure(

        databaseErrorMessage(

          error,

          "Wholesale cost could not be saved."

        )

      );

    }


    if (data !== true) {

      return failure(
        "Unable to confirm the wholesale cost update."
      );

    }


    // =============================================
    // REFRESH PRIVATE ADMIN PAGES ONLY
    // =============================================

    refreshAdminPages(productId);


    return success(

      input.costCents === null

        ? "Wholesale cost cleared."

        : "Wholesale cost saved successfully."

    );


  } catch {

    return failure(
      "Unable to confirm the wholesale cost update. Refresh the page before trying again."
    );

  }

}


// =================================================
// ACTUAL INVENTORY QUANTITY EDITING
//
// Existing database function:
//
// pl_admin_set_inventory_quantity
//
// Preserves:
// - Reserved inventory safeguards
// - Stale-state protection
// - Inventory adjustment reason
// - Existing adjustment history trigger
//
// Test inventory fixtures are never modified.
// =================================================

export async function saveInventoryQuantityAction(

  input: InventoryQuantityInput

): Promise<PricingActionResult> {


  // ===============================================
  // VALIDATE REQUEST
  // ===============================================

  if (

    !isRecord(input) ||

    !validUuid(input.productId) ||

    !validUuid(input.variantId) ||

    !validNonNegativeInteger(input.quantity) ||

    !validNullableInteger(
      input.expectedQuantity
    ) ||

    typeof input.reason !== "string"

  ) {

    return failure(
      "Invalid inventory adjustment request."
    );

  }


  const productId =
    input.productId.toLowerCase();

  const variantId =
    input.variantId.toLowerCase();

  const reason =
    input.reason.trim();


  if (

    reason.length === 0 ||

    reason.length > MAX_REASON_LENGTH

  ) {

    return failure(
      "Enter an inventory adjustment reason between 1 and 1,000 characters."
    );

  }


  try {


    // =============================================
    // AUTHORIZE OWNER
    // =============================================

    const session =
      await getOwnerSession();

    if (!session) {

      return failure(
        "Owner authorization and two-factor authentication are required."
      );

    }


    // =============================================
    // VERIFY VARIANT MEMBERSHIP
    // =============================================

    const belongsToProduct =
      await verifyVariantMembership(

        session,

        productId,

        variantId

      );


    if (!belongsToProduct) {

      return failure(
        "The requested variant could not be verified for this product."
      );

    }


    // =============================================
    // SAVE ACTUAL INVENTORY
    //
    // The database locks the inventory record
    // and independently checks current reserved
    // stock before applying this adjustment.
    // =============================================

    const { data, error } =
      await session.supabase.rpc(

        "pl_admin_set_inventory_quantity",

        {

          p_variant_id:

            variantId,

          p_quantity:

            input.quantity,

          p_expected_quantity:

            input.expectedQuantity,

          p_reason:

            reason,

        }

      );


    if (error) {

      return failure(

        databaseErrorMessage(

          error,

          "Inventory quantity could not be saved."

        )

      );

    }


    if (data !== true) {

      return failure(
        "Unable to confirm the inventory adjustment."
      );

    }


    // =============================================
    // REFRESH ADMIN AND PUBLIC STOCK INFORMATION
    // =============================================

    refreshAdminPages(productId);

    refreshStorefrontPages();


    return success(
      "Inventory quantity updated successfully."
    );


  } catch {

    return failure(
      "Unable to confirm the inventory adjustment. Refresh the page before trying again."
    );

  }

}
