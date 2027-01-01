import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import {
  getStorefrontConfiguration,
} from "@/lib/commerce/storefront-config";

import {
  getStorefrontCatalog,
} from "@/lib/products/storefront-catalog";

export const dynamic = "force-dynamic";

type Fulfillment = "shipping" | "pickup";

type AvailabilityReason =
  | "not_eligible"
  | "inventory_unknown"
  | "out_of_stock"
  | "quantity_exceeds_stock"
  | null;

interface CartSelection {
  sku: string;
  quantity: number;
}

interface ProductMetadata {
  name: string;
  slug: string;
  image_path: string | null;
}

interface CatalogRecord extends ProductMetadata {
  sku: string;
  unit_price_cents: number;
  max_cart_quantity: number;
  inventory_configured: boolean;
  in_stock: boolean;
}

interface ResolvedItem {
  sku: string;
  quantity: number;
  available: boolean;
  name: string | null;
  slug: string | null;
  image_path: string | null;
  unit_price_cents: number | null;
  line_total_cents: number | null;
  max_cart_quantity: number;
  availability_reason: AvailabilityReason;
}

const MAX_CART_LINES = 100;
const MAX_CART_QUANTITY = 99;
const MAX_REQUEST_BYTES = 20000;

const SKU_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const SLUG_PATTERN =
  /^[a-z0-9][a-z0-9-]*$/;

const MEDIA_PATTERN =
  /^\/api\/catalog-media\/image\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function respond(
  body: unknown,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function isObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function isInteger(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value)
  );
}

function safeImagePath(
  path: unknown
): string | null {
  if (typeof path !== "string") {
    return null;
  }

  const localImage =
    /^\/images\/products\/[a-z0-9_-]+\.(webp|png|jpg|jpeg)$/i;

  return (
    localImage.test(path) ||
    MEDIA_PATTERN.test(path)
  )
    ? path
    : null;
}

async function readRequestBody(
  request: Request
): Promise<string | null> {
  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();

  let received = 0;
  let raw = "";

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) break;

      received += value.byteLength;

      if (received > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return null;
      }

      raw += decoder.decode(value, {
        stream: true,
      });
    }

    return raw + decoder.decode();

  } finally {
    reader.releaseLock();
  }
}

function parseCatalogRecord(
  value: unknown
): CatalogRecord | null {
  if (!isObject(value)) {
    return null;
  }

  if (
    typeof value.sku !== "string" ||
    !SKU_PATTERN.test(value.sku) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.slug !== "string" ||
    !SLUG_PATTERN.test(value.slug) ||
    !isInteger(value.unit_price_cents) ||
    value.unit_price_cents <= 0 ||
    !isInteger(value.max_cart_quantity) ||
    value.max_cart_quantity < 0 ||
    value.max_cart_quantity > MAX_CART_QUANTITY ||
    typeof value.inventory_configured !== "boolean" ||
    typeof value.in_stock !== "boolean" ||
    (
      value.image_path !== null &&
      typeof value.image_path !== "string"
    )
  ) {
    return null;
  }

  if (
    value.in_stock !==
      (value.max_cart_quantity > 0) ||
    (
      !value.inventory_configured &&
      value.max_cart_quantity !== 0
    )
  ) {
    return null;
  }

  return {
    sku: value.sku,
    name: value.name,
    slug: value.slug,
    image_path: safeImagePath(value.image_path),
    unit_price_cents: value.unit_price_cents,
    max_cart_quantity: value.max_cart_quantity,
    inventory_configured: value.inventory_configured,
    in_stock: value.in_stock,
  };
}

// Retrieve descriptive information exclusively
// from the existing public-facing catalog.
//
// This lookup does not establish availability,
// purchase eligibility, pricing or inventory.

async function getCartMetadata(
  skus: string[]
): Promise<Map<string, ProductMetadata>> {
  const metadata =
    new Map<string, ProductMetadata>();

  const requested = new Set(skus);

  const pageSize = 100;
  const maxPages = 5;

  if (requested.size === 0) {
    return metadata;
  }

  try {
    for (
      let page = 0;
      page < maxPages;
      page++
    ) {
      const result = await getStorefrontCatalog(
        pageSize,
        page * pageSize
      );

      if (result.status !== "success") {
        break;
      }

      for (const product of result.products) {
        if (
          product.reviewStatus === "rejected" ||
          !SLUG_PATTERN.test(product.slug) ||
          !product.name.trim()
        ) {
          continue;
        }

        for (const variant of product.variants) {
          if (!requested.has(variant.sku)) {
            continue;
          }

          metadata.set(variant.sku, {
            name: product.name,
            slug: product.slug,
            image_path: safeImagePath(
              product.imagePath
            ),
          });
        }
      }

      if (
        metadata.size === requested.size ||
        result.products.length < pageSize ||
        (page + 1) * pageSize >=
          result.totalProducts
      ) {
        break;
      }
    }
  } catch {
    // Metadata is optional. A catalog lookup
    // failure must not alter purchase validation.
  }

  return metadata;
}

export async function POST(request: Request) {
  try {
    const raw = await readRequestBody(request);

    if (raw === null) {
      return respond(
        { error: "Request too large." },
        413
      );
    }

    let body: unknown;

    try {
      body = JSON.parse(raw);
    } catch {
      return respond(
        { error: "Invalid cart request." },
        400
      );
    }

    if (
      !isObject(body) ||
      !Array.isArray(body.items) ||
      body.items.length > MAX_CART_LINES
    ) {
      return respond(
        { error: "Invalid cart contents." },
        400
      );
    }

    const items: CartSelection[] = [];
    const seen = new Set<string>();

    for (const item of body.items) {
      if (
        !isObject(item) ||
        typeof item.sku !== "string" ||
        !SKU_PATTERN.test(item.sku) ||
        !isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > MAX_CART_QUANTITY ||
        seen.has(item.sku)
      ) {
        return respond(
          { error: "Invalid product selection." },
          400
        );
      }

      seen.add(item.sku);

      items.push({
        sku: item.sku,
        quantity: item.quantity,
      });
    }

    const requestedFulfillment =
      "fulfillment" in body
        ? body.fulfillment
        : "shipping";

    if (
      requestedFulfillment !== "shipping" &&
      requestedFulfillment !== "pickup"
    ) {
      return respond(
        { error: "Invalid fulfillment method." },
        400
      );
    }

    const fulfillment: Fulfillment =
      requestedFulfillment;

    const configuration =
      await getStorefrontConfiguration();

    if (!configuration) {
      return respond(
        { error: "Commerce configuration unavailable." },
        503
      );
    }

    if (
      fulfillment === "pickup" &&
      !configuration.local_pickup_enabled
    ) {
      return respond(
        { error: "Local pickup is unavailable." },
        409
      );
    }

    if (items.length === 0) {
      return respond({
        currency: "USD",
        items: [],
        fulfillment,
        subtotal_cents: 0,
        shipping_cents: 0,
        discount_cents: 0,
        tax_cents: null,
        estimated_total_cents: 0,
        final_total_cents: null,
        all_items_available: false,
        checkout_enabled: false,
      });
    }

    const url =
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL;

    const key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY;

    if (!url || !key) {
      return respond(
        { error: "Cart service unavailable." },
        503
      );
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

    // Authoritative pricing and availability.

    const { data, error } = await supabase.rpc(
      "pl_resolve_storefront_cart_v2",
      {
        p_skus: items.map((item) => item.sku),
        p_fulfillment: fulfillment,
      }
    );

    if (
      error ||
      !Array.isArray(data) ||
      data.length > items.length
    ) {
      return respond(
        { error: "Unable to retrieve cart information." },
        503
      );
    }

    const catalog =
      new Map<string, CatalogRecord>();

    for (const value of data) {
      const record =
        parseCatalogRecord(value);

      if (
        !record ||
        !seen.has(record.sku) ||
        catalog.has(record.sku)
      ) {
        return respond(
          { error: "Invalid catalog response." },
          503
        );
      }

      catalog.set(record.sku, record);
    }

    // Resolve missing descriptive information
    // independently of purchase eligibility.

    const missingMetadata = items
      .filter((item) => {
        const product = catalog.get(item.sku);

        return !product || !product.image_path;
      })
      .map((item) => item.sku);

    const metadata =
      await getCartMetadata(missingMetadata);

    let subtotal = 0;

    const resolvedItems: ResolvedItem[] =
      items.map((item) => {
        const product =
          catalog.get(item.sku);

        const details =
          metadata.get(item.sku);

        const name =
          product?.name ??
          details?.name ??
          null;

        const slug =
          product?.slug ??
          details?.slug ??
          null;

        const imagePath =
          product?.image_path ??
          details?.image_path ??
          null;

        if (!product) {
          return {
            sku: item.sku,
            quantity: item.quantity,
            available: false,
            name,
            slug,
            image_path: imagePath,
            unit_price_cents: null,
            line_total_cents: null,
            max_cart_quantity: 0,
            availability_reason: "not_eligible",
          };
        }

        let reason: AvailabilityReason = null;

        if (!product.inventory_configured) {
          reason = "inventory_unknown";

        } else if (!product.in_stock) {
          reason = "out_of_stock";

        } else if (
          item.quantity >
          product.max_cart_quantity
        ) {
          reason = "quantity_exceeds_stock";
        }

        if (reason !== null) {
          return {
            sku: item.sku,
            quantity: item.quantity,
            available: false,
            name,
            slug,
            image_path: imagePath,
            unit_price_cents: null,
            line_total_cents: null,
            max_cart_quantity:
              product.max_cart_quantity,
            availability_reason: reason,
          };
        }

        const lineTotal =
          product.unit_price_cents *
          item.quantity;

        if (
          !Number.isSafeInteger(lineTotal) ||
          !Number.isSafeInteger(
            subtotal + lineTotal
          )
        ) {
          throw new Error(
            "Invalid monetary total."
          );
        }

        subtotal += lineTotal;

        return {
          sku: item.sku,
          quantity: item.quantity,
          available: true,
          name,
          slug,
          image_path: imagePath,
          unit_price_cents:
            product.unit_price_cents,
          line_total_cents: lineTotal,
          max_cart_quantity:
            product.max_cart_quantity,
          availability_reason: null,
        };
      });

    const allItemsAvailable =
      resolvedItems.length > 0 &&
      resolvedItems.every(
        (item) => item.available
      );

    const discountCents = 0;

    const discountedSubtotal =
      subtotal - discountCents;

    let shippingCents: number | null = null;

    if (allItemsAvailable) {
      const qualifiesForFreeShipping =
        configuration.free_shipping_enabled &&
        configuration.free_shipping_threshold_cents !== null &&
        discountedSubtotal >=
          configuration.free_shipping_threshold_cents;

      shippingCents =
        fulfillment === "pickup" ||
        qualifiesForFreeShipping
          ? 0
          : configuration.shipping_base_cents;
    }

    const estimatedTotal =
      shippingCents === null
        ? null
        : discountedSubtotal + shippingCents;

    if (
      estimatedTotal !== null &&
      (
        !Number.isSafeInteger(estimatedTotal) ||
        estimatedTotal < 0
      )
    ) {
      return respond(
        { error: "Invalid monetary total." },
        503
      );
    }

    return respond({
      currency: "USD",
      items: resolvedItems,
      fulfillment,
      subtotal_cents: subtotal,
      shipping_cents: shippingCents,
      discount_cents: discountCents,
      tax_cents: null,
      estimated_total_cents: estimatedTotal,
      final_total_cents: null,
      all_items_available: allItemsAvailable,
      checkout_enabled: false,
    });

  } catch {
    return respond(
      { error: "Cart service unavailable." },
      503
    );
  }
}
