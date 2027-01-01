
"use server";

import { revalidatePath } from "next/cache";

import {
  getAdminSession,
} from "@/lib/supabase/admin-server";

import type {
  ProductVisibilityActionResult,
} from "@/components/admin/ProductVisibilityToggle";


// =================================================
// VALIDATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;


// =================================================
// PRODUCT VISIBILITY SERVER ACTION
//
// Migration 038:
//
// pl_admin_set_product_visibility
//
// Owner authorization and MFA required.
// Product information is never deleted.
// =================================================

export async function setProductVisibilityAction(

  productId: string,

  nextPublished: boolean,

  expectedPublished: boolean

): Promise<ProductVisibilityActionResult> {


  // ===============================================
  // VALIDATE REQUEST
  // ===============================================

  if (

    typeof productId !== "string" ||

    !UUID_PATTERN.test(productId) ||

    typeof nextPublished !== "boolean" ||

    typeof expectedPublished !== "boolean"

  ) {

    return {

      success: false,

      message:
        "Invalid product visibility request.",

    };

  }


  try {


    // =============================================
    // OWNER AUTHORIZATION
    // =============================================

    const session =
      await getAdminSession();

    if (

      !session ||

      session.role !== "owner" ||

      !session.mfaVerified

    ) {

      return {

        success: false,

        message:
          "Owner authorization and two-factor authentication are required.",

      };

    }


    // =============================================
    // UPDATE DATABASE VISIBILITY
    //
    // The database independently validates
    // authorization, verification status and
    // the expected previous visibility state.
    // =============================================

    const { data, error } =
      await session.supabase.rpc(

        "pl_admin_set_product_visibility",

        {

          p_product_id:
            productId,

          p_published:
            nextPublished,

          p_expected_published:
            expectedPublished,

        }

      );


    // =============================================
    // HANDLE DATABASE ERRORS
    // =============================================

    if (error) {

      const message =
        error.message ?? "";


      if (
        message.includes(
          "PRODUCT_VISIBILITY_CHANGED_REFRESH_REQUIRED"
        )
      ) {

        return {

          success: false,

          message:
            "Visibility was changed elsewhere. Refresh the page and try again.",

        };

      }


      if (
        message.includes(
          "PRODUCT_VERIFICATION_REQUIRED"
        )
      ) {

        return {

          success: false,

          message:
            "This product must be verified before it can appear on the website.",

        };

      }


      if (
        message.includes(
          "PRODUCT_NOT_FOUND"
        )
      ) {

        return {

          success: false,

          message:
            "The product could not be found.",

        };

      }


      if (
        error.code === "42501" ||

        message.includes(
          "OWNER_AUTHORIZATION_REQUIRED"
        )
      ) {

        return {

          success: false,

          message:
            "You are not authorized to change product visibility.",

        };

      }


      return {

        success: false,

        message:
          "Product visibility could not be updated.",

      };

    }


    // =============================================
    // VERIFY DATABASE CONFIRMATION
    // =============================================

    if (

      !data ||

      typeof data !== "object" ||

      Array.isArray(data) ||

      data.success !== true ||

      data.product_id !== productId ||

      typeof data.published !== "boolean" ||

      data.published !== nextPublished

    ) {

      return {

        success: false,

        message:
          "The visibility update could not be confirmed. Refresh the page before trying again.",

      };

    }


    // =============================================
    // REFRESH ADMINISTRATIVE PAGES
    // =============================================

    revalidatePath("/admin");

    revalidatePath("/admin/products");

    revalidatePath(
      "/admin/products/display-order"
    );

    revalidatePath(
      "/admin/products/[id]",
      "page"
    );


    // =============================================
    // REFRESH PUBLIC STOREFRONT
    // =============================================

    // Homepage and featured products.

    revalidatePath("/");


    // All Products and individual product pages.

    revalidatePath("/products");

    revalidatePath(
      "/products/[slug]",
      "page"
    );


    // Research areas and collection product pages.

    revalidatePath("/research");

    revalidatePath(
      "/research/[slug]",
      "page"
    );


    // Refresh cart and checkout pages.
    // Existing database authorization and order
    // validation remain independently enforced.

    revalidatePath("/cart");

    revalidatePath("/checkout");


    // =============================================
    // RETURN CONFIRMED VISIBILITY
    // =============================================

    return {

      success: true,

      published:
        data.published,

    };


  } catch {

    return {

      success: false,

      message:
        "Unable to confirm the visibility update. Refresh the page and try again.",

    };

  }

}
