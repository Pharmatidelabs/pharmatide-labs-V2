
import type { Metadata } from "next";
import Link from "next/link";

import {
  ArrowLeft,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";

import StorefrontCartContents from
  "@/components/cart/StorefrontCartContents";

export const metadata: Metadata = {
  title: "Shopping Cart",
  robots: {
    index: false,
    follow: false,
  },
};

export default function CartPage() {
  return (
    <main className="min-h-[65vh] bg-[#09070d] px-4 py-6 text-white sm:px-6 sm:py-12">
      <div className="mx-auto max-w-[1100px] space-y-5">

        <Link
          href="/products"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-purple-300"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          Continue Shopping
        </Link>

        <header className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Your Shopping Cart
          </h1>
          <p className="text-sm leading-relaxed text-gray-400">
            Review your selected products, quantities,
            pricing and estimated total.
          </p>
        </header>

        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">

          <section
            aria-label="Shopping cart contents"
            className="min-w-0 rounded-2xl border border-[#493064] bg-[#110d19] p-3 sm:p-5"
          >
            <StorefrontCartContents />
          </section>

          <aside className="min-w-0 space-y-4 rounded-2xl border border-[#493064] bg-[#171021] p-4 sm:p-5 lg:sticky lg:top-6">
            <div className="flex items-center gap-3">
              <LockKeyhole
                size={22}
                className="shrink-0 text-purple-400"
                aria-hidden="true"
              />
              <h2 className="text-xl font-bold">
                Checkout
              </h2>
            </div>

            <p className="text-sm leading-relaxed text-gray-400">
              Continue to checkout to enter your contact
              and delivery information. Order requests are
              subject to manual review. No payment is
              collected at this time.
            </p>

            <Link
              href="/checkout"
              prefetch={false}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6500ff] to-[#8b12cf] px-4 py-4 text-base font-semibold !text-white hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
            >
              Checkout
            </Link>

            <Link
              href="/products"
              className="flex min-h-12 w-full items-center justify-center rounded-xl border border-purple-600 px-4 py-3 text-sm font-semibold text-purple-200 hover:bg-purple-500/10"
            >
              Continue Shopping
            </Link>

            <div className="flex items-center justify-center gap-2 text-xs text-gray-400">
              <ShieldCheck
                size={16}
                className="shrink-0 text-purple-300"
                aria-hidden="true"
              />
              No customer account required
            </div>
          </aside>

        </div>
      </div>
    </main>
  );
}
