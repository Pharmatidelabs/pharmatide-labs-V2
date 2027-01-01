
import "server-only";

import { createClient } from "@supabase/supabase-js";


// =================================================
// PUBLIC PRICING RESULT
// =================================================

export interface PublicPricingResult {

  prices: Record<string, number>;

  unavailable: boolean;

}


// =================================================
// PUBLIC STOREFRONT PRICING
//
// Migration 042:
//
// pl_get_storefront_prices
//
// Returns prices only for:
// - Visible products
// - Verified products
// - Verified variants
// - Matched retail prices
// - Owner-approved retail prices
//
// Private wholesale costs and margins
// are never retrieved here.
// =================================================

export async function getPublicPrices():
  Promise<PublicPricingResult> {

  const prices: Record<string, number> =
    Object.create(null);


  // ===============================================
  // SUPABASE CONNECTION
  // ===============================================

  const url =

    process.env.NEXT_PUBLIC_SUPABASE_URL ||

    process.env.SUPABASE_URL;


  const key =

    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||

    process.env.SUPABASE_PUBLISHABLE_KEY ||

    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||

    process.env.SUPABASE_ANON_KEY;


  if (!url || !key) {

    return {

      prices,

      unavailable: true,

    };

  }


  try {


    // =============================================
    // PUBLIC SUPABASE CLIENT
    //
    // No administrative authentication.
    // No service-role credentials.
    // Prevent stale public pricing.
    // =============================================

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


    // =============================================
    // DEDICATED STOREFRONT PRICING RPC
    // =============================================

    const { data, error } =
      await supabase.rpc(

        "pl_get_storefront_prices"

      );


    if (error || !Array.isArray(data)) {

      return {

        prices,

        unavailable: true,

      };

    }


    // =============================================
    // VALIDATE RETURNED PUBLIC PRICES
    // =============================================

    for (const record of data) {

      if (

        !record ||

        typeof record !== "object" ||

        typeof record.sku !== "string" ||

        !record.sku.trim() ||

        !Number.isSafeInteger(
          record.price_cents
        ) ||

        record.price_cents <= 0 ||

        record.price_cents > 2147483647

      ) {

        continue;

      }


      prices[record.sku] =
        record.price_cents;

    }


    return {

      prices,

      unavailable: false,

    };


  } catch {

    return {

      prices,

      unavailable: true,

    };

  }

}


// =================================================
// PUBLIC CURRENCY FORMATTING
// =================================================

export function formatPublicPrice(

  priceCents: number

): string {

  return new Intl.NumberFormat("en-US", {

    style: "currency",

    currency: "USD",

  }).format(priceCents / 100);

}
