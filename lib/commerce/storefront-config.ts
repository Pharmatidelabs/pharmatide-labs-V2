import "server-only";

import { createClient } from "@supabase/supabase-js";

export interface StorefrontConfiguration {
  currency: "USD";
  shipping_base_cents: number;
  local_pickup_enabled: boolean;
  free_shipping_enabled: boolean;
  free_shipping_threshold_cents: number | null;
  discounts_enabled: boolean;
  live_checkout_enabled: boolean;
}

export async function getStorefrontConfiguration():
  Promise<StorefrontConfiguration | null> {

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

    const { data, error } = await supabase.rpc(
      "pl_get_storefront_configuration"
    );

    if (
      error ||
      !data ||
      data.currency !== "USD" ||
      !Number.isSafeInteger(data.shipping_base_cents) ||
      data.shipping_base_cents < 0 ||
      typeof data.local_pickup_enabled !== "boolean" ||
      typeof data.free_shipping_enabled !== "boolean" ||
      typeof data.discounts_enabled !== "boolean" ||
      typeof data.live_checkout_enabled !== "boolean"
    ) {
      return null;
    }

    if (
      data.free_shipping_enabled &&
      (
        !Number.isSafeInteger(
          data.free_shipping_threshold_cents
        ) ||
        data.free_shipping_threshold_cents <= 0
      )
    ) {
      return null;
    }

    return data as StorefrontConfiguration;

  } catch {
    return null;
  }
}
