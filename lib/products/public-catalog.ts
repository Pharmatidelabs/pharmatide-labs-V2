
import "server-only";

import { createClient } from "@supabase/supabase-js";


// =================================================
// PUBLIC CATALOG TYPES
// =================================================

export interface PublicCatalogVariant {
  sku: string;
  labeled_quantity_mg: number;
}

export interface PublicCatalogCollection {
  name: string;
  slug: string;
  is_primary: boolean;
}

export interface PublicCatalogImage {
  image_id: string;
  image_path: string;
  alt_text: string | null;
  is_primary: boolean;
}

export interface PublicCatalogSpecification {
  key: string;
  label: string;
  value: string;
  source_reference: string;
}

export interface PublicCatalogProduct {
  product_code: string;
  name: string;
  slug: string;
  research_description: string | null;
  research_description_source: string | null;
  variants: PublicCatalogVariant[];
  collections: PublicCatalogCollection[];
  images: PublicCatalogImage[];
  specifications: PublicCatalogSpecification[];
}

export interface PublicCatalogPage {
  total_products: number;
  products: PublicCatalogProduct[];
}


// =================================================
// PUBLIC COLLECTION TYPES
// =================================================

export interface PublicCollectionInfo {
  name: string;
  slug: string;
  description: string | null;
}

export interface PublicCollectionCatalogPage
  extends PublicCatalogPage {

  collection: PublicCollectionInfo;

}

export type PublicCollectionCatalogResult =
  | {
      status: "success";
      data: PublicCollectionCatalogPage;
    }
  | {
      status: "missing";
    }
  | {
      status: "unavailable";
    };


// =================================================
// PUBLIC DISPLAY ORDER SCOPES
// =================================================

export type PublicCatalogScope =
  | "homepage"
  | "all_products";

type CatalogResult =
  | {
      status: "success";
      data: PublicCatalogPage;
    }
  | {
      status: "unavailable";
    };

interface CatalogOptions {
  slug?: string;
  limit?: number;
  offset?: number;
  scope?: PublicCatalogScope;
}

interface CollectionCatalogOptions {
  limit?: number;
  offset?: number;
}


// =================================================
// VALIDATION CONFIGURATION
// =================================================

const SLUG_PATTERN =
  /^[a-z0-9][a-z0-9-]*$/;

const SKU_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;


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

function validText(
  value: unknown
): value is string {

  return (
    typeof value === "string" &&
    value.trim().length > 0
  );

}

function nullableText(
  value: unknown
): value is string | null {

  return (
    value === null ||
    typeof value === "string"
  );

}

function validSlug(
  value: unknown
): value is string {

  return (
    typeof value === "string" &&
    SLUG_PATTERN.test(value)
  );

}

function validScope(
  value: unknown
): value is PublicCatalogScope {

  return (
    value === "homepage" ||
    value === "all_products"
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
// IMAGE PATH VALIDATION
// =================================================

function validImagePath(
  value: unknown
): value is string {

  if (typeof value !== "string") {
    return false;
  }

  if (value.startsWith("/images/")) {

    return (
      /^\/images\/[A-Za-z0-9_./-]+\.(webp|png|jpg|jpeg)$/.test(
        value
      ) &&
      !value.includes("..")
    );

  }

  const prefix =
    "/api/catalog-media/image/";

  if (value.startsWith(prefix)) {

    return UUID_PATTERN.test(
      value.slice(prefix.length)
    );

  }

  return false;

}


// =================================================
// PRODUCT VARIANT VALIDATION
// =================================================

function validVariant(
  value: unknown
): value is PublicCatalogVariant {

  return (
    isRecord(value) &&
    typeof value.sku === "string" &&
    SKU_PATTERN.test(value.sku) &&
    typeof value.labeled_quantity_mg === "number" &&
    Number.isFinite(
      value.labeled_quantity_mg
    ) &&
    value.labeled_quantity_mg > 0
  );

}


// =================================================
// COLLECTION MEMBERSHIP VALIDATION
// =================================================

function validCollection(
  value: unknown
): value is PublicCatalogCollection {

  return (
    isRecord(value) &&
    validText(value.name) &&
    validSlug(value.slug) &&
    typeof value.is_primary === "boolean"
  );

}


// =================================================
// COLLECTION INFORMATION VALIDATION
// =================================================

function validCollectionInfo(
  value: unknown
): value is PublicCollectionInfo {

  return (
    isRecord(value) &&
    validText(value.name) &&
    validSlug(value.slug) &&
    nullableText(value.description)
  );

}


// =================================================
// IMAGE VALIDATION
// =================================================

function validImage(
  value: unknown
): value is PublicCatalogImage {

  return (
    isRecord(value) &&
    typeof value.image_id === "string" &&
    UUID_PATTERN.test(value.image_id) &&
    validImagePath(value.image_path) &&
    nullableText(value.alt_text) &&
    typeof value.is_primary === "boolean"
  );

}


// =================================================
// VERIFIED SPECIFICATION VALIDATION
// =================================================

function validSpecification(
  value: unknown
): value is PublicCatalogSpecification {

  return (
    isRecord(value) &&
    validText(value.key) &&
    validText(value.label) &&
    validText(value.value) &&
    validText(value.source_reference)
  );

}


// =================================================
// PUBLIC PRODUCT VALIDATION
// =================================================

function validProduct(
  value: unknown
): value is PublicCatalogProduct {

  if (!isRecord(value)) {
    return false;
  }

  return (
    validText(value.product_code) &&

    validText(value.name) &&

    validSlug(value.slug) &&

    nullableText(
      value.research_description
    ) &&

    nullableText(
      value.research_description_source
    ) &&

    (
      value.research_description === null ||
      validText(
        value.research_description_source
      )
    ) &&

    Array.isArray(value.variants) &&

    value.variants.every(
      validVariant
    ) &&

    Array.isArray(value.collections) &&

    value.collections.every(
      validCollection
    ) &&

    Array.isArray(value.images) &&

    value.images.every(
      validImage
    ) &&

    Array.isArray(value.specifications) &&

    value.specifications.every(
      validSpecification
    )
  );

}


// =================================================
// CATALOG RESPONSE VALIDATION
// =================================================

function validCatalogPage(
  value: unknown
): value is PublicCatalogPage {

  return (
    isRecord(value) &&

    typeof value.total_products === "number" &&

    Number.isSafeInteger(
      value.total_products
    ) &&

    value.total_products >= 0 &&

    Array.isArray(value.products) &&

    value.products.length <= 100 &&

    value.products.length <=
      value.total_products &&

    value.products.every(validProduct)
  );

}


// =================================================
// PUBLIC SUPABASE CATALOG CLIENT
//
// Public read-only credentials.
// Never expose administrative or service-role
// credentials through public catalog retrieval.
// =================================================

function getCatalogClient() {

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;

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
// PUBLIC RESEARCH CATALOG
//
// Existing unscoped catalog retrieval preserved.
//
// Homepage:
// Independent homepage display ordering.
//
// All Products:
// Independent All Products display ordering.
// =================================================

export async function getPublicResearchCatalog(

  options: CatalogOptions = {}

): Promise<CatalogResult> {

  try {

    const slug =
      options.slug ?? null;

    const limit =
      options.limit ?? 24;

    const offset =
      options.offset ?? 0;

    const scope =
      options.scope;


    // Validate request options.

    if (
      (slug !== null && !validSlug(slug)) ||

      (
        scope !== undefined &&
        !validScope(scope)
      ) ||

      !validPagination(limit, offset)
    ) {

      return {
        status: "unavailable",
      };

    }


    // Create public database connection.

    const supabase =
      getCatalogClient();

    if (!supabase) {

      return {
        status: "unavailable",
      };

    }


    // Select the appropriate catalog RPC.

    const response =

      scope === undefined

        ? await supabase.rpc(

            "pl_get_public_research_catalog",

            {
              p_slug: slug,
              p_limit: limit,
              p_offset: offset,
            }

          )

        : await supabase.rpc(

            "pl_get_ordered_public_research_catalog",

            {
              p_scope: scope,
              p_slug: slug,
              p_limit: limit,
              p_offset: offset,
            }

          );


    const { data, error } =
      response;


    // Validate database response.

    if (
      error ||
      !validCatalogPage(data)
    ) {

      return {
        status: "unavailable",
      };

    }


    // Preserve database display ordering.

    return {
      status: "success",
      data,
    };

  } catch {

    return {
      status: "unavailable",
    };

  }

}


// =================================================
// INDIVIDUAL PUBLIC PRODUCT RETRIEVAL
//
// Existing slug-based retrieval preserved.
// =================================================

export async function getPublicResearchProduct(

  slug: string

): Promise<
  | {
      status: "found";
      product: PublicCatalogProduct;
    }
  | {
      status: "missing";
    }
  | {
      status: "unavailable";
    }
> {

  if (!validSlug(slug)) {

    return {
      status: "missing",
    };

  }

  const result =
    await getPublicResearchCatalog({

      slug,
      limit: 1,
      offset: 0,

    });

  if (result.status !== "success") {

    return {
      status: "unavailable",
    };

  }

  const product =
    result.data.products.find(
      (entry) => entry.slug === slug
    );

  if (!product) {

    return {
      status: "missing",
    };

  }

  return {
    status: "found",
    product,
  };

}


// =================================================
// PUBLIC COLLECTION PRODUCT CATALOG
//
// Migration 037:
//
// pl_get_public_collection_catalog
//
// Supports:
// - Dynamically created collections
// - Published collection verification
// - Verified public products
// - Independent collection product ordering
// - Pagination
//
// No static product fallback.
// =================================================

export async function getPublicCollectionCatalog(

  collectionSlug: string,

  options: CollectionCatalogOptions = {}

): Promise<PublicCollectionCatalogResult> {


  // ===============================================
  // VALIDATE COLLECTION SLUG
  // ===============================================

  if (!validSlug(collectionSlug)) {

    return {
      status: "missing",
    };

  }


  const limit =
    options.limit ?? 24;

  const offset =
    options.offset ?? 0;


  // ===============================================
  // VALIDATE PAGINATION
  // ===============================================

  if (!validPagination(limit, offset)) {

    return {
      status: "unavailable",
    };

  }


  try {


    // =============================================
    // PUBLIC DATABASE CONNECTION
    // =============================================

    const supabase =
      getCatalogClient();

    if (!supabase) {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // RETRIEVE INDEPENDENTLY ORDERED COLLECTION
    // =============================================

    const { data, error } =
      await supabase.rpc(

        "pl_get_public_collection_catalog",

        {

          p_collection_slug:
            collectionSlug,

          p_limit:
            limit,

          p_offset:
            offset,

        }

      );


    // =============================================
    // VALIDATE BASE RESPONSE
    // =============================================

    if (
      error ||
      !isRecord(data) ||
      typeof data.collection_found !== "boolean"
    ) {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // UNPUBLISHED OR NONEXISTENT COLLECTION
    //
    // Do not expose hidden collection information.
    // =============================================

    if (data.collection_found === false) {

      if (
        data.collection !== null ||
        data.total_products !== 0 ||
        !Array.isArray(data.products) ||
        data.products.length !== 0
      ) {

        return {
          status: "unavailable",
        };

      }

      return {
        status: "missing",
      };

    }


    // =============================================
    // VALIDATE PUBLISHED COLLECTION INFORMATION
    // =============================================

    const collection =
      data.collection;

    if (

      !validCollectionInfo(collection) ||

      collection.slug !== collectionSlug ||

      !validCatalogPage(data)

    ) {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // VALIDATE PRODUCT COUNT AND PAGINATION
    // =============================================

    const expectedCount = Math.min(

      limit,

      Math.max(
        0,
        data.total_products - offset
      )

    );

    if (data.products.length !== expectedCount) {

      return {
        status: "unavailable",
      };

    }


    // =============================================
    // VALIDATE COLLECTION MEMBERSHIP
    //
    // Every returned product must belong to the
    // requested published collection.
    // Reject duplicate product records.
    // =============================================

    const seenProducts =
      new Set<string>();

    const seenSlugs =
      new Set<string>();

    for (const product of data.products) {

      if (
        seenProducts.has(product.product_code) ||

        seenSlugs.has(product.slug) ||

        !product.collections.some(

          (membership) =>
            membership.slug === collectionSlug

        )
      ) {

        return {
          status: "unavailable",
        };

      }

      seenProducts.add(
        product.product_code
      );

      seenSlugs.add(
        product.slug
      );

    }


    // =============================================
    // RETURN VERIFIED COLLECTION CATALOG
    //
    // Preserve the ordering returned by Supabase.
    // Never apply additional alphabetical sorting.
    // =============================================

    return {

      status: "success",

      data: {

        collection: {

          name: collection.name,

          slug: collection.slug,

          description: collection.description,

        },

        total_products:
          data.total_products,

        products:
          data.products,

      },

    };

  } catch {

    return {
      status: "unavailable",
    };

  }

}
