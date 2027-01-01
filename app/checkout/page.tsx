import type { Metadata } from "next";

import Link from "next/link";

import {
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";

import {
  getStorefrontConfiguration,
} from "@/lib/commerce/storefront-config";

import StorefrontCheckout from
  "@/components/cart/StorefrontCheckout";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Guest Checkout",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function CheckoutPage() {

  const configuration =
    await getStorefrontConfiguration();

  return (

    <main className="min-h-screen bg-[#09070d] px-4 py-6 text-white sm:px-6 sm:py-12">

      <div className="mx-auto max-w-[1180px] space-y-5">

        <Link
          href="/cart"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-purple-300"
        >

          <ArrowLeft
            size={18}
            aria-hidden="true"
          />

          Return to Cart

        </Link>

        <header className="space-y-2">

          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Checkout
          </h1>

          <div className="flex items-center gap-2 text-sm text-gray-400">

            <ShieldCheck
              size={16}
              className="text-purple-400"
              aria-hidden="true"
            />

            No customer account required.

          </div>

        </header>

        <StorefrontCheckout
          configuration={configuration}
        />

      </div>

    </main>

  );
}
