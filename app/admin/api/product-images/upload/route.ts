import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

import { getAdminSession } from "@/lib/supabase/admin-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// =================================================
// PHARMATIDE LABS
// SECURE PRODUCT IMAGE UPLOAD
//
// Owner authorization and MFA.
// Private storage.
// Automatic WebP optimization.
// No automatic storefront publication.
// =================================================

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_STORAGE_BYTES = 5 * 1024 * 1024;

const MAX_INPUT_DIMENSION = 4096;
const RECOMMENDED_DIMENSION = 2048;
const MIN_RECOMMENDED_DIMENSION = 800;

const MAX_INPUT_PIXELS =
  MAX_INPUT_DIMENSION * MAX_INPUT_DIMENSION;

const IMAGE_BUCKET = "product-images";

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const ALLOWED_MIME_TYPES = new Set([
  "image/webp",
  "image/png",
  "image/jpeg",
]);

const RESPONSE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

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

// =================================================
// VERIFY ACTUAL IMAGE SIGNATURE
//
// File extensions and browser MIME types alone
// are not sufficient to establish image safety.
// =================================================

function detectImageFormat(
  bytes: Buffer
): "jpeg" | "png" | "webp" | null {

  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpeg";
  }

  const pngSignature = Buffer.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
  ]);

  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(pngSignature)
  ) {
    return "png";
  }

  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }

  return null;
}

// =================================================
// SERVER-SIDE STORAGE CLIENT
//
// Never expose these credentials to the browser.
// Only use after owner authorization.
// =================================================

function createStorageClient() {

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
// MAIN UPLOAD ENDPOINT
// =================================================

export async function POST(request: Request) {

  try {

    // =============================================
    // 1. SAME-ORIGIN REQUEST PROTECTION
    // =============================================

    const origin = request.headers.get("origin");

    if (
      !origin ||
      origin !== new URL(request.url).origin
    ) {
      return failure(
        403,
        "The upload request is not authorized."
      );
    }

    // =============================================
    // 2. VERIFY OWNER AUTHORIZATION AND MFA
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
    // 3. VALIDATE REQUEST SIZE AND CONTENT TYPE
    // =============================================

    const contentType =
      request.headers.get("content-type") || "";

    if (
      !contentType.toLowerCase().startsWith(
        "multipart/form-data"
      )
    ) {
      return failure(
        415,
        "Select a supported image file."
      );
    }

    const contentLength =
      request.headers.get("content-length");

    if (contentLength !== null) {

      const bytes = Number(contentLength);

      if (
        !Number.isSafeInteger(bytes) ||
        bytes < 0 ||
        bytes > MAX_FILE_BYTES + 65536
      ) {
        return failure(
          413,
          "The image exceeds the maximum upload size of 4 MiB."
        );
      }
    }

    let form: FormData;

    try {
      form = await request.formData();
    } catch {
      return failure(
        400,
        "The uploaded form could not be read."
      );
    }

    // =============================================
    // 4. VALIDATE PRODUCT AND IMAGE FIELDS
    // =============================================

    const productId = form.get("productId");
    const file = form.get("image");
    const rawAltText = form.get("altText");

    if (
      typeof productId !== "string" ||
      !UUID_PATTERN.test(productId)
    ) {
      return failure(
        400,
        "Invalid product identity."
      );
    }

    if (
      form.getAll("productId").length !== 1 ||
      form.getAll("image").length !== 1 ||
      form.getAll("altText").length > 1
    ) {
      return failure(
        400,
        "Upload one image at a time."
      );
    }

    if (!(file instanceof File)) {
      return failure(
        400,
        "Select an image to upload."
      );
    }

    if (
      file.size <= 0 ||
      file.size > MAX_FILE_BYTES
    ) {
      return failure(
        413,
        "Images must be nonempty and no larger than 4 MiB."
      );
    }

    if (
      file.type &&
      !ALLOWED_MIME_TYPES.has(file.type)
    ) {
      return failure(
        415,
        "Supported formats are WebP, PNG, JPG and JPEG."
      );
    }

    if (
      rawAltText !== null &&
      typeof rawAltText !== "string"
    ) {
      return failure(
        400,
        "Invalid image alternative text."
      );
    }

    const altText =
      typeof rawAltText === "string"
        ? rawAltText.trim()
        : "";

    if (
      Array.from(altText).length > 300 ||
      altText.includes("\u0000")
    ) {
      return failure(
        400,
        "Image alternative text must not exceed 300 characters."
      );
    }

    const normalizedProductId =
      productId.toLowerCase();

    // =============================================
    // 5. VERIFY PRODUCT EXISTS BEFORE UPLOADING
    // =============================================

    const {
      data: product,
      error: productError,
    } = await session.supabase.rpc(
      "pl_admin_get_product_images",
      {
        p_product_id: normalizedProductId,
      }
    );

    if (
      productError ||
      product?.success !== true ||
      product?.product_id !== normalizedProductId
    ) {
      return failure(
        400,
        "The product could not be verified. Refresh the product editor."
      );
    }

    // =============================================
    // 6. VERIFY ACTUAL IMAGE CONTENT
    // =============================================

    const inputBytes = Buffer.from(
      await file.arrayBuffer()
    );

    const detectedFormat =
      detectImageFormat(inputBytes);

    if (!detectedFormat) {
      return failure(
        415,
        "The file is not a supported WebP, PNG or JPEG image."
      );
    }

    const expectedMimeType =
      detectedFormat === "jpeg"
        ? "image/jpeg"
        : `image/${detectedFormat}`;

    if (
      file.type &&
      file.type !== expectedMimeType
    ) {
      return failure(
        415,
        "The file type does not match its image contents."
      );
    }

    // =============================================
    // 7. VALIDATE DIMENSIONS AND OPTIMIZE
    // =============================================

    let optimizedBytes: Buffer;

    let originalWidth: number;
    let originalHeight: number;

    let outputWidth: number;
    let outputHeight: number;

    const warnings: string[] = [];

    try {

      const image = sharp(inputBytes, {
        failOn: "warning",
        limitInputPixels: MAX_INPUT_PIXELS,
        animated: false,
      });

      const metadata =
        await image.metadata();

      if (
        metadata.format !== detectedFormat ||
        !metadata.width ||
        !metadata.height
      ) {
        return failure(
          415,
          "The image could not be validated."
        );
      }

      if (
        metadata.width > MAX_INPUT_DIMENSION ||
        metadata.height > MAX_INPUT_DIMENSION
      ) {
        return failure(
          422,
          "Maximum image dimensions are 4096 × 4096 pixels. Resize the image before uploading."
        );
      }

      if ((metadata.pages ?? 1) > 1) {
        return failure(
          415,
          "Animated images are not supported. Upload a static product image."
        );
      }

      const orientation =
        metadata.orientation ?? 1;

      const rotated =
        orientation >= 5 && orientation <= 8;

      originalWidth = rotated
        ? metadata.height
        : metadata.width;

      originalHeight = rotated
        ? metadata.width
        : metadata.height;

      if (
        originalWidth < MIN_RECOMMENDED_DIMENSION ||
        originalHeight < MIN_RECOMMENDED_DIMENSION
      ) {
        warnings.push(
          "This image is smaller than the recommended 800 × 800 pixels."
        );
      }

      const ratio =
        originalWidth / originalHeight;

      if (ratio < 0.9 || ratio > 1.1) {
        warnings.push(
          "Square images are recommended for consistent storefront presentation."
        );
      }

      // Preserve proportions and transparency.
      // Do not crop or enlarge smaller images.
      // Sharp removes embedded metadata by default.

      const optimized = await image
        .rotate()
        .resize({
          width: RECOMMENDED_DIMENSION,
          height: RECOMMENDED_DIMENSION,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({
          quality: 88,
          alphaQuality: 100,
          effort: 4,
        })
        .toBuffer({
          resolveWithObject: true,
        });

      optimizedBytes = optimized.data;

      outputWidth = optimized.info.width;
      outputHeight = optimized.info.height;

    } catch {
      return failure(
        422,
        "The image is damaged, unsupported or exceeds the permitted dimensions."
      );
    }

    if (
      optimizedBytes.length <= 0 ||
      optimizedBytes.length > MAX_STORAGE_BYTES
    ) {
      return failure(
        422,
        "The optimized image exceeds the permitted storage size."
      );
    }

    // =============================================
    // 8. GENERATE UNIQUE PRIVATE STORAGE PATH
    // =============================================

    const imageId = randomUUID();

    const storagePath =
      `${normalizedProductId}-${imageId}.webp`;

    const storage = createStorageClient();

    if (!storage) {
      return failure(
        503,
        "Image storage is currently unavailable."
      );
    }

    // =============================================
    // 9. UPLOAD OPTIMIZED IMAGE
    //
    // Never overwrite an existing storage object.
    // =============================================

    const {
      error: uploadError,
    } = await storage.storage
      .from(IMAGE_BUCKET)
      .upload(
        storagePath,
        optimizedBytes,
        {
          contentType: "image/webp",
          cacheControl: "3600",
          upsert: false,
        }
      );

    if (uploadError) {
      return failure(
        503,
        "The image upload could not be confirmed. Refresh the media gallery before retrying."
      );
    }

    // =============================================
    // 10. REGISTER IMAGE THROUGH OWNER RPC
    //
    // New images remain private and unapproved.
    // =============================================

    const {
      data: registered,
      error: registrationError,
    } = await session.supabase.rpc(
      "pl_admin_register_product_image",
      {
        p_product_id: normalizedProductId,
        p_image_id: imageId,
        p_extension: "webp",
        p_alt_text: altText,
      }
    );

    // Do not automatically delete the stored image
    // if the registration result is uncertain.
    //
    // The database transaction may have committed
    // before a network interruption occurred.

    if (
      registrationError ||
      registered?.success !== true ||
      registered?.image_id !== imageId ||
      registered?.product_id !== normalizedProductId ||
      registered?.storage_path !== storagePath ||
      registered?.approved !== false ||
      registered?.is_primary !== false
    ) {

      console.error(
        "Product image registration unconfirmed",
        {
          imageId,
          productId: normalizedProductId,
        }
      );

      return respond(503, {
        success: false,
        refreshRequired: true,
        message:
          "The image registration could not be confirmed. Refresh the media gallery before uploading again.",
      });
    }

    // =============================================
    // 11. RETURN CONFIRMED UPLOAD RESULT
    // =============================================

    return respond(201, {

      success: true,

      message:
        "Image uploaded and optimized successfully. It remains private until approved.",

      image: {
        imageId,
        productId: normalizedProductId,
        altText,
        approved: false,
        isPrimary: false,
        displayOrder: registered.display_order,
        createdAt: registered.created_at,
      },

      optimization: {
        originalWidth,
        originalHeight,
        originalBytes: file.size,
        optimizedWidth: outputWidth,
        optimizedHeight: outputHeight,
        optimizedBytes: optimizedBytes.length,
        format: "webp",
      },

      warnings,

    });

  } catch {

    return respond(503, {
      success: false,
      refreshRequired: true,
      message:
        "The upload could not be confirmed. Refresh the media gallery before trying again.",
    });
  }
}
