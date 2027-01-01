import "server-only";

import {
  randomBytes,
  randomUUID,
} from "node:crypto";

import {
  createClient,
} from "@supabase/supabase-js";

import {
  hashOrderConfirmationToken,
} from "@/lib/commerce/order-confirmation";

export const CHECKOUT_QUOTE_COOKIE =
  process.env.NODE_ENV === "production"
    ? "__Host-pl_checkout_quote"
    : "pl_checkout_quote";

export const checkoutCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge: 86400,
};

export interface CheckoutPayload {

  items: {
    sku: string;
    quantity: number;
  }[];

  contact: {
    email: string;
    first_name: string;
    last_name: string;
    phone: string;
  };

  shipping_address: {
    address1: string;
    address2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: "US";
  } | null;

  fulfillment: "shipping" | "pickup";

  subtotal_cents: number;

  shipping_cents: number;
}

export interface TrustedTaxResult {

  taxCents: number;

  reference: string;

}

export function getCheckoutServiceClient() {

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {

    throw new Error(
      "Checkout service unavailable."
    );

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

export async function createTrustedCheckoutQuote(

  payload: CheckoutPayload,

  tax: TrustedTaxResult

) {

  if (

    !Number.isSafeInteger(tax.taxCents) ||

    tax.taxCents < 0 ||

    typeof tax.reference !== "string" ||

    tax.reference.trim().length < 1 ||

    tax.reference.length > 250

  ) {

    throw new Error(
      "Trusted tax calculation required."
    );

  }

  const quoteId = randomUUID();

  const token =
    randomBytes(32).toString("base64url");

  const confirmationHash =
    hashOrderConfirmationToken(token);

  const supabase =
    getCheckoutServiceClient();

  const { data, error } =
    await supabase.rpc(

      "pl_store_trusted_order_quote",

      {

        p_quote_id: quoteId,

        p_confirmation_hash:
          confirmationHash,

        p_payload: payload,

        p_tax_cents: tax.taxCents,

        p_tax_reference:
          tax.reference.trim(),

      }

    );

  if (

    error ||

    !data ||

    data.quote_id !== quoteId ||

    typeof data.expires_at !== "string" ||

    Number.isNaN(
      Date.parse(data.expires_at)
    )

  ) {

    throw new Error(
      "Unable to create checkout quote."
    );

  }

  // The token must only be delivered through
  // the protected HTTP-only checkout cookie.
  // Never include it in public JSON responses.

  return {

    quoteId,

    token,

    expiresAt: data.expires_at as string,

    taxCents: tax.taxCents,

  };
}
