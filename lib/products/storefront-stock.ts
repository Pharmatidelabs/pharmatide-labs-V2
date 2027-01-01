import "server-only";

import {
  createClient,
} from "@supabase/supabase-js";

export type StockStatus =
  | "in_stock"
  | "out_of_stock"
  | "unknown";

const SKU_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const BATCH_SIZE = 100;

function validStatus(
  value: unknown
): value is StockStatus {
  return (
    value === "in_stock" ||
    value === "out_of_stock" ||
    value === "unknown"
  );
}

export async function getStorefrontStock(
  skus: string[]
): Promise<Map<string, StockStatus> | null> {

  const requested =
    Array.from(new Set(skus));

  if (
    requested.some(
      (sku) => !SKU_PATTERN.test(sku)
    )
  ) {
    return null;
  }

  const statuses =
    new Map<string, StockStatus>();

  if (requested.length === 0) {
    return statuses;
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
    return null;
  }

  try {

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

    for (
      let offset = 0;
      offset < requested.length;
      offset += BATCH_SIZE
    ) {

      const batch = requested.slice(
        offset,
        offset + BATCH_SIZE
      );

      const batchSkus = new Set(batch);

      const { data, error } =
        await supabase.rpc(
          "pl_get_storefront_stock_status",
          {
            p_skus: batch,
          }
        );

      if (error || !Array.isArray(data)) {
        return null;
      }

      for (const record of data) {

        if (
          !record ||
          typeof record.sku !== "string" ||
          !batchSkus.has(record.sku) ||
          statuses.has(record.sku) ||
          !validStatus(record.stock_status)
        ) {
          return null;
        }

        statuses.set(
          record.sku,
          record.stock_status
        );

      }

    }

    return statuses;

  } catch {
    return null;
  }
}
