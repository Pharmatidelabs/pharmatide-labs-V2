import { NextResponse } from "next/server";

import {
  getStorefrontStock,
} from "@/lib/products/storefront-stock";

export const dynamic = "force-dynamic";

const SKU_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

function respond(
  body: unknown,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control":
        "private, no-store, max-age=0",
      "X-Robots-Tag":
        "noindex, nofollow",
    },
  });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);

    const sku = url.searchParams.get("sku");

    if (!sku || !SKU_PATTERN.test(sku)) {
      return respond(
        {
          error: "Invalid product reference.",
        },
        400
      );
    }

    const stock = await getStorefrontStock([sku]);

    if (stock === null) {
      return respond(
        {
          error: "Stock information unavailable.",
        },
        503
      );
    }

    return respond({
      sku,
      stock_status:
        stock.get(sku) ?? "unavailable",
    });

  } catch {
    return respond(
      {
        error: "Stock information unavailable.",
      },
      503
    );
  }
}
