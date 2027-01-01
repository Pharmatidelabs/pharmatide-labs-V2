import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =================================================
// PHARMATIDE LABS
// ADMIN PRODUCT IMAGE LIST AND PRIVATE PREVIEWS
//
// Owner authorization and MFA required.
//
// Supports approved and unapproved images.
// Supports visible and hidden products.
// Never exposes storage credentials.
// =================================================

const IMAGE_BUCKET = "product-images";

const SIGNED_URL_LIFETIME = 60;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const IMAGE_PATH_PATTERN =
  /^[a-z0-9][a-z0-9_-]{0,119}\.(webp|png|jpg|jpeg)$/;

const RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

// =================================================
// IMAGE RECORD TYPES
// =================================================

interface AdminImageRecord {
  imageId: string;
  productId: string;
  storagePath: string;
  altText: string;
  approved: boolean;
  isPrimary: boolean;
  displayOrder: number;
  createdAt: string;
  storageFileExists: boolean;
}

interface AdminProductImages {
  productId: string;
  productCode: string;
  productName: string;
  slug: string;
  productVisible: boolean;
  reviewStatus: string;
  images: AdminImageRecord[];
}

// =================================================
// RESPONSE HELPERS
// =================================================

function respond(
  status: number,
  data: Record<string, unknown>
) {
  return NextResponse.json(data, {
    status,
    headers: RESPONSE_HEADERS,
  });
}

function failure(
  status: number,
  message: string
) {
  return respond(status, {
    success: false,
    message,
  });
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

// =================================================
// VALIDATE IMAGE DATABASE RECORDS
//
// Never trust arbitrary client-supplied storage
// filenames or paths.
// =================================================

function parseImage(
  value: unknown,
  productId: string
): AdminImageRecord | null {

  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.image_id !== "string" ||
    !UUID_PATTERN.test(value.image_id) ||
    value.product_id !== productId
  ) {
    return null;
  }

  if (
    typeof value.storage_path !== "string" ||
    !IMAGE_PATH_PATTERN.test(value.storage_path)
  ) {
    return null;
  }

  if (
    value.alt_text !== null &&
    typeof value.alt_text !== "string"
  ) {
    return null;
  }

  if (
    typeof value.approved !== "boolean" ||
    typeof value.is_primary !== "boolean" ||
    typeof value.storage_file_exists !== "boolean"
  ) {
    return null;
  }

  if (
    typeof value.display_order !== "number" ||
    !Number.isInteger(value.display_order) ||
    value.display_order < 0
  ) {
    return null;
  }

  if (
    typeof value.created_at !== "string" ||
    !Number.isFinite(Date.parse(value.created_at))
  ) {
    return null;
  }

  return {
    imageId: value.image_id,
    productId,
    storagePath: value.storage_path,
    altText:
      typeof value.alt_text === "string"
        ? value.alt_text
        : "",
    approved: value.approved,
    isPrimary: value.is_primary,
    displayOrder: value.display_order,
    createdAt: value.created_at,
    storageFileExists: value.storage_file_exists,
  };
}

// =================================================
// VALIDATE COMPLETE PRODUCT IMAGE RESPONSE
// =================================================

function parseProductImages(
  value: unknown,
  productId: string
): AdminProductImages | null {

  if (!isRecord(value)) {
    return null;
  }

  if (
    value.success !== true ||
    value.product_id !== productId
  ) {
    return null;
  }

  if (
    typeof value.product_code !== "string" ||
    !value.product_code.trim() ||
    typeof value.product_name !== "string" ||
    !value.product_name.trim()
  ) {
    return null;
  }

  if (
    typeof value.slug !== "string" ||
    value.slug.length > 150 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug)
  ) {
    return null;
  }

  if (
    typeof value.product_visible !== "boolean" ||
    typeof value.review_status !== "string" ||
    ![
      "verified",
      "pending_review",
      "rejected",
    ].includes(value.review_status)
  ) {
    return null;
  }

  if (
    !Array.isArray(value.images) ||
    value.image_count !== value.images.length
  ) {
    return null;
  }

  const images: AdminImageRecord[] = [];
  const seenIds = new Set<string>();

  for (const item of value.images) {

    const image = parseImage(
      item,
      productId
    );

    if (
      !image ||
      seenIds.has(image.imageId)
    ) {
      return null;
    }

    seenIds.add(image.imageId);
    images.push(image);
  }

  return {
    productId,
    productCode: value.product_code,
    productName: value.product_name,
    slug: value.slug,
    productVisible: value.product_visible,
    reviewStatus: value.review_status,
    images,
  };
}

// =================================================
// GENERATE PRIVATE ADMIN PREVIEW URL
//
// The browser receives an administrative endpoint,
// not a direct storage filename.
// =================================================

function createPreviewPath(
  productId: string,
  imageId: string
): string {

  const params = new URLSearchParams({
    productId,
    imageId,
  });

  return `/admin/api/product-images?${params.toString()}`;
}

// =================================================
// SERVER-SIDE STORAGE CLIENT
//
// Administrative authorization must be verified
// before this client is created or used.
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

  const supabase = createClient(url, key, {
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

  return {
    supabase,
    url,
  };
}

// =================================================
// MAIN ADMINISTRATIVE IMAGE ENDPOINT
//
// GET ?productId=UUID
// Returns the product's complete image list.
//
// GET ?productId=UUID&imageId=UUID
// Returns temporary private image access.
// =================================================

export async function GET(request: Request) {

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
        403,
        "Owner authorization and two-factor authentication are required."
      );
    }

    // =============================================
    // 2. VALIDATE REQUEST PARAMETERS
    // =============================================

    const params = new URL(
      request.url
    ).searchParams;

    const rawProductId =
      params.get("productId");

    const rawImageId =
      params.get("imageId");

    if (
      !rawProductId ||
      !UUID_PATTERN.test(rawProductId) ||
      params.getAll("productId").length !== 1
    ) {
      return failure(
        400,
        "Invalid product identity."
      );
    }

    if (
      params.getAll("imageId").length > 1 ||
      (
        rawImageId !== null &&
        !UUID_PATTERN.test(rawImageId)
      )
    ) {
      return failure(
        400,
        "Invalid image identity."
      );
    }

    const productId =
      rawProductId.toLowerCase();

    const imageId =
      rawImageId?.toLowerCase() ?? null;

    // =============================================
    // 3. LOAD AUTHORIZED PRODUCT IMAGE RECORDS
    // =============================================

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_product_images",
        {
          p_product_id: productId,
        }
      );

    if (error) {

      if (
        error.code === "42501" ||
        error.message.includes(
          "OWNER_AUTHORIZATION_REQUIRED"
        )
      ) {
        return failure(
          403,
          "Administrative authorization is required."
        );
      }

      if (
        error.message.includes(
          "PRODUCT_NOT_FOUND"
        )
      ) {
        return failure(
          404,
          "Product not found."
        );
      }

      return failure(
        503,
        "Product images could not be retrieved."
      );
    }

    const product = parseProductImages(
      data,
      productId
    );

    if (!product) {
      return failure(
        503,
        "Product image records could not be verified."
      );
    }

    // =============================================
    // 4. RETURN IMAGE LIST
    //
    // No storage paths or signed URLs are included
    // in the JSON response.
    // =============================================

    if (imageId === null) {

      return respond(200, {
        success: true,

        productId:
          product.productId,

        productCode:
          product.productCode,

        productName:
          product.productName,

        slug:
          product.slug,

        productVisible:
          product.productVisible,

        reviewStatus:
          product.reviewStatus,

        imageCount:
          product.images.length,

        images: product.images.map(
          (image) => ({
            imageId:
              image.imageId,

            productId:
              image.productId,

            altText:
              image.altText,

            approved:
              image.approved,

            isPrimary:
              image.isPrimary,

            displayOrder:
              image.displayOrder,

            createdAt:
              image.createdAt,

            storageFileExists:
              image.storageFileExists,

            previewUrl:
              image.storageFileExists
                ? createPreviewPath(
                    productId,
                    image.imageId
                  )
                : null,
          })
        ),
      });
    }

    // =============================================
    // 5. VERIFY IMAGE BELONGS TO REQUESTED PRODUCT
    // =============================================

    const image = product.images.find(
      (item) => item.imageId === imageId
    );

    if (
      !image ||
      !image.storageFileExists
    ) {
      return failure(
        404,
        "Product image unavailable."
      );
    }

    // =============================================
    // 6. CREATE TEMPORARY PRIVATE IMAGE ACCESS
    //
    // Unlike the public media endpoint, this
    // authorized administrative endpoint supports
    // unapproved and hidden-product images.
    // =============================================

    const storage = getStorageClient();

    if (!storage) {
      return failure(
        503,
        "Image storage is unavailable."
      );
    }

    const {
      data: signed,
      error: signingError,
    } = await storage.supabase.storage
      .from(IMAGE_BUCKET)
      .createSignedUrl(
        image.storagePath,
        SIGNED_URL_LIFETIME
      );

    if (
      signingError ||
      !signed?.signedUrl
    ) {
      return failure(
        404,
        "Product image preview unavailable."
      );
    }

    // =============================================
    // 7. VALIDATE TEMPORARY ACCESS DESTINATION
    //
    // Prevent redirects to unexpected hosts.
    // =============================================

    const signedUrl = new URL(
      signed.signedUrl
    );

    const configuredUrl = new URL(
      storage.url
    );

    if (
      signedUrl.protocol !== "https:" ||
      signedUrl.origin !== configuredUrl.origin ||
      signedUrl.username ||
      signedUrl.password ||
      !signedUrl.pathname.startsWith(
        "/storage/v1/object/sign/product-images/"
      )
    ) {
      return failure(
        503,
        "The image preview destination could not be verified."
      );
    }

    // =============================================
    // 8. RETURN TEMPORARY IMAGE REDIRECT
    // =============================================

    return NextResponse.redirect(
      signedUrl,
      {
        status: 307,
        headers: RESPONSE_HEADERS,
      }
    );

  } catch {

    return failure(
      503,
      "Product images are temporarily unavailable."
    );
  }
}
