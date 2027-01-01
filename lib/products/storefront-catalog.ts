
import "server-only";

import { cache } from "react";

import {
  products,
  getProductBySlug,
} from "@/data/products";

import type {
  ProductDraft,
} from "@/data/products";

import {
  getPublicResearchCatalog,
  getPublicResearchProduct,
  getPublicCollectionCatalog,
} from "@/lib/products/public-catalog";

import type {
  PublicCatalogProduct,
  PublicCatalogScope,
} from "@/lib/products/public-catalog";


// =================================================
// STOREFRONT TYPES
// =================================================

export interface StorefrontVariant {
  sku: string;
  labeledQuantityMg: number;
}

export interface StorefrontProduct {
  id: string;
  name: string;
  slug: string;
  imagePath: string | null;
  imageAlt: string;

  reviewStatus:
    | "pending_review"
    | "verified"
    | "rejected";

  description: string | null;
  descriptionSource: string | null;

  variants: StorefrontVariant[];

  specifications: {
    key: string;
    label: string;
    value: string;
    sourceReference: string;
  }[];

  collections: {
    name: string;
    slug: string;
    isPrimary: boolean;
  }[];
}


// =================================================
// STOREFRONT COLLECTION TYPES
// =================================================

export interface StorefrontCollectionInfo {
  name: string;
  slug: string;
  description: string | null;
}

export type StorefrontCollectionCatalogResult =

  | {
      status: "success";
      collection: StorefrontCollectionInfo;
      products: StorefrontProduct[];
      totalProducts: number;
    }

  | {
      status: "missing";
    }

  | {
      status: "unavailable";
    };


// =================================================
// EXISTING STOREFRONT RESULT TYPES
// =================================================

export type StorefrontCatalogResult =

  | {
      status: "success";
      products: StorefrontProduct[];
      totalProducts: number;
    }

  | {
      status: "unavailable";
    };


export type StorefrontProductResult =

  | {
      status: "found";
      product: StorefrontProduct;
    }

  | {
      status: "missing";
    }

  | {
      status: "unavailable";
    };


// =================================================
// CATALOG SOURCE CONFIGURATION
// =================================================

function getCatalogMode() {

  const source =
    process.env.PL_CATALOG_SOURCE;

  if (!source || source === "static") {
    return "static";
  }

  if (source === "database") {
    return "database";
  }

  return "unavailable";

}


// =================================================
// REQUEST VALIDATION
// =================================================

function validScope(
  value: unknown
): value is PublicCatalogScope {

  return (
    value === "homepage" ||
    value === "all_products"
  );

}

function validSlug(
  value: unknown
): value is string {

  return (
    typeof value === "string" &&
    /^[a-z0-9][a-z0-9-]*$/.test(value)
  );

}

function validPagination(
  limit: number,
  offset: number
): boolean {

  return (
    Number.isSafeInteger(limit) &&
    limit >= 1 &&
    limit <= 100 &&
    Number.isSafeInteger(offset) &&
    offset >= 0 &&
    offset <= 2147483647
  );

}


// =================================================
// EXISTING STATIC PRODUCT ADAPTER
//
// Static mode is retained for existing callers.
// Administrative ordering requires database mode.
// =================================================

function fromStatic(
  product: ProductDraft
): StorefrontProduct {

  return {

    id: product.id,

    name: product.name,

    slug: product.slug,

    imagePath:
      product.variants[0]?.imagePath ?? null,

    imageAlt:
      `${product.name} supplied packaging`,

    reviewStatus:
      product.reviewStatus,

    description: null,

    descriptionSource: null,

    variants: product.variants.map(
      (variant) => ({
        sku: variant.sku,
        labeledQuantityMg:
          variant.labeledQuantityMg,
      })
    ),

    specifications: [],

    collections: [],

  };

}


// =================================================
// SHARED DATABASE PRODUCT ADAPTER
//
// Used by:
// Homepage Featured Products
// All Products
// Individual product pages
// Individual collection pages
//
// Preserve approved product information.
// =================================================

function fromDatabase(
  product: PublicCatalogProduct
): StorefrontProduct {

  const image =
    product.images.find(
      (entry) => entry.is_primary
    ) ?? product.images[0];

  return {

    id: product.product_code,

    name: product.name,

    slug: product.slug,

    imagePath:
      image?.image_path ?? null,

    imageAlt:
      image?.alt_text ||
      `${product.name} product image`,

    reviewStatus: "verified",

    description:
      product.research_description,

    descriptionSource:
      product.research_description_source,

    variants: product.variants.map(
      (variant) => ({
        sku: variant.sku,
        labeledQuantityMg:
          variant.labeled_quantity_mg,
      })
    ),

    specifications:
      product.specifications.map(
        (specification) => ({
          key: specification.key,
          label: specification.label,
          value: specification.value,
          sourceReference:
            specification.source_reference,
        })
      ),

    collections: product.collections.map(
      (collection) => ({
        name: collection.name,
        slug: collection.slug,
        isPrimary:
          collection.is_primary,
      })
    ),

  };

}


// =================================================
// STOREFRONT CATALOG RETRIEVAL
//
// Homepage:
// getStorefrontCatalog(4, 0, "homepage")
//
// All Products:
// getStorefrontCatalog(limit, offset)
//
// Existing ordering functionality is preserved.
// =================================================

export const getStorefrontCatalog = cache(

  async (
    limit = 24,
    offset = 0,
    scope: PublicCatalogScope = "all_products"
  ): Promise<StorefrontCatalogResult> => {

    if (
      !validPagination(limit, offset) ||
      !validScope(scope)
    ) {

      return {
        status: "unavailable",
      };

    }

    const mode = getCatalogMode();


    // =============================================
    // EXISTING STATIC CATALOG MODE
    // =============================================

    if (mode === "static") {

      return {

        status: "success",

        products: products
          .slice(offset, offset + limit)
          .map(fromStatic),

        totalProducts:
          products.length,

      };

    }

    if (mode !== "database") {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // DATABASE CATALOG WITH INDEPENDENT ORDERING
    // =============================================

    const result =
      await getPublicResearchCatalog({

        limit,
        offset,
        scope,

      });

    if (result.status !== "success") {

      return {
        status: "unavailable",
      };

    }


    // Preserve the database response sequence.

    return {

      status: "success",

      products:
        result.data.products.map(fromDatabase),

      totalProducts:
        result.data.total_products,

    };

  }

);


// =================================================
// INDIVIDUAL STOREFRONT PRODUCT RETRIEVAL
//
// Existing product URLs and product detail
// page functionality remain unchanged.
// =================================================

export const getStorefrontProduct = cache(

  async (
    slug: string
  ): Promise<StorefrontProductResult> => {

    if (!validSlug(slug)) {

      return {
        status: "missing",
      };

    }

    const mode = getCatalogMode();


    // =============================================
    // EXISTING STATIC PRODUCT LOOKUP
    // =============================================

    if (mode === "static") {

      const product =
        getProductBySlug(slug);

      if (!product) {

        return {
          status: "missing",
        };

      }

      return {

        status: "found",

        product:
          fromStatic(product),

      };

    }

    if (mode !== "database") {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // VERIFIED DATABASE PRODUCT LOOKUP
    // =============================================

    const result =
      await getPublicResearchProduct(slug);

    if (result.status !== "found") {

      return {
        status: result.status,
      };

    }

    return {

      status: "found",

      product:
        fromDatabase(result.product),

    };

  }

);


// =================================================
// INDIVIDUAL COLLECTION PRODUCT CATALOG
//
// Migration 037.
//
// Retrieves published collections and their
// associated verified products.
//
// Independent collection ordering is applied
// in the database before pagination.
//
// Example:
//
// getStorefrontCollectionCatalog(
//   "recovery-research",
//   24,
//   0
// );
//
// No hardcoded collection names.
// No hardcoded product assignments.
// No static fallback.
// =================================================

export const getStorefrontCollectionCatalog = cache(

  async (

    slug: string,

    limit = 24,

    offset = 0

  ): Promise<StorefrontCollectionCatalogResult> => {


    // =============================================
    // VALIDATE COLLECTION SLUG
    // =============================================

    if (!validSlug(slug)) {

      return {
        status: "missing",
      };

    }


    // =============================================
    // VALIDATE PAGINATION
    // =============================================

    if (!validPagination(limit, offset)) {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // REQUIRE DATABASE CATALOG MODE
    //
    // Collection assignments and display positions
    // are managed dynamically in Supabase.
    // =============================================

    if (getCatalogMode() !== "database") {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // LOAD PUBLISHED COLLECTION
    // =============================================

    const result =
      await getPublicCollectionCatalog(

        slug,

        {
          limit,
          offset,
        }

      );


    // =============================================
    // COLLECTION DOES NOT EXIST OR IS UNPUBLISHED
    // =============================================

    if (result.status === "missing") {

      return {
        status: "missing",
      };

    }


    // =============================================
    // DATABASE OR VALIDATION FAILURE
    // =============================================

    if (result.status !== "success") {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // CONVERT TO SHARED STOREFRONT PRODUCT FORMAT
    //
    // Preserve collection-specific display order.
    // Do not alphabetically sort or filter again.
    // =============================================

    return {

      status: "success",

      collection: {

        name:
          result.data.collection.name,

        slug:
          result.data.collection.slug,

        description:
          result.data.collection.description,

      },

      products:
        result.data.products.map(fromDatabase),

      totalProducts:
        result.data.total_products,

    };

  }

);
