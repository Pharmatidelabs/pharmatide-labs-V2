"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  ShoppingBag,
  X,
  LockKeyhole,
} from "lucide-react";

import {
  useStorefrontCart,
} from "@/lib/commerce/storefront-cart";

import StorefrontCartContents from
  "@/components/cart/StorefrontCartContents";

interface StorefrontCartButtonProps {
  onOpen?: () => void;
}

export default function StorefrontCartButton({
  onOpen,
}: StorefrontCartButtonProps) {

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const [open, setOpen] =
    useState(false);

  const pathname = usePathname();

  const { itemCount } =
    useStorefrontCart();

  const openCart = useCallback(() => {

    const dialog = dialogRef.current;

    if (!dialog || dialog.open) {
      return;
    }

    onOpen?.();

    dialog.showModal();

    setOpen(true);

  }, [onOpen]);

  const closeCart = useCallback(() => {

    const dialog = dialogRef.current;

    if (dialog?.open) {

      dialog.close();

    }

    setOpen(false);

  }, []);

  /* AUTOMATIC OPEN AFTER ADD TO CART */

  useEffect(() => {

    window.addEventListener(

      "pharmatide:cart-open",

      openCart

    );

    return () => {

      window.removeEventListener(

        "pharmatide:cart-open",

        openCart

      );

    };

  }, [openCart]);

  /* CLOSE WHEN NAVIGATING */

  useEffect(() => {

    const dialog = dialogRef.current;

    if (dialog?.open) {

      dialog.close();

    }

  }, [pathname]);

  /* PREVENT BACKGROUND SCROLLING */

  useEffect(() => {

    if (!open) return;

    const previous =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    return () => {

      document.body.style.overflow =
        previous;

    };

  }, [open]);

  return (

    <>

      {/* HEADER SHOPPING BAG */}

      <button
        type="button"
        aria-label={`Open shopping cart, ${itemCount} items`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openCart}
        className="relative flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border border-purple-100 text-[#7900cf] transition-colors hover:bg-purple-50 focus-visible:outline-2 focus-visible:outline-purple-500"
      >

        <ShoppingBag
          size={23}
          strokeWidth={1.7}
          aria-hidden="true"
        />

        {itemCount > 0 && (

          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#7900cf] px-1 text-[10px] font-bold tabular-nums text-white"
          >

            {itemCount > 99

              ? "99+"

              : itemCount}

          </span>

        )}

      </button>

      {/* RESPONSIVE CART DRAWER */}

      <dialog
        ref={dialogRef}
        aria-labelledby="storefront-cart-title"
        onClose={() => setOpen(false)}
        onClick={(event) => {

          if (
            event.target === event.currentTarget
          ) {

            closeCart();

          }

        }}
        className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-[#09070d] p-0 text-white backdrop:bg-black/65 sm:max-w-[440px]"
      >

        <div className="flex h-full min-h-0 min-w-0 flex-col">

          {/* DRAWER HEADER */}

          <header className="shrink-0 border-b border-[#493064] bg-[#171021] px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">

            <div className="flex items-center justify-between gap-3">

              <div className="min-w-0">

                <h2
                  id="storefront-cart-title"
                  className="text-xl font-bold"
                >

                  Your Cart

                </h2>

                <p
                  aria-live="polite"
                  className="mt-1 text-sm text-gray-400"
                >

                  {itemCount}{" "}

                  {itemCount === 1

                    ? "item"

                    : "items"}

                </p>

              </div>

              <button
                type="button"
                autoFocus
                aria-label="Close shopping cart"
                onClick={closeCart}
                className="flex h-12 w-12 shrink-0 touch-manipulation items-center justify-center rounded-lg text-purple-300 hover:bg-purple-500/10"
              >

                <X
                  size={26}
                  aria-hidden="true"
                />

              </button>

            </div>

          </header>

          {/* CART ITEMS AND PRICING */}

          <div
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
            onClickCapture={(event) => {

              if (
                event.target instanceof Element &&
                event.target.closest("a[href]")
              ) {

                closeCart();

              }

            }}
          >

            {open && (

              <StorefrontCartContents />

            )}

          </div>

          {/* MOBILE BOTTOM ACTIONS */}

          <footer className="shrink-0 space-y-3 border-t border-[#493064] bg-[#171021] px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">

            {itemCount > 0 && (

              <div className="flex items-center justify-center gap-2 text-xs text-gray-400">

                <LockKeyhole
                  size={15}
                  className="shrink-0"
                  aria-hidden="true"
                />

                Checkout currently unavailable

              </div>

            )}

            <Link
              href="/cart"
              onClick={closeCart}
              className="flex min-h-12 w-full touch-manipulation items-center justify-center rounded-xl bg-gradient-to-r from-[#6500ff] to-[#8b12cf] px-4 py-3 text-base font-semibold !text-white hover:brightness-110"
            >

              View Cart

            </Link>

            <button
              type="button"
              onClick={closeCart}
              className="flex min-h-12 w-full touch-manipulation items-center justify-center rounded-xl border border-[#493064] px-4 py-3 text-sm font-semibold text-purple-200 hover:bg-purple-500/10"
            >

              Continue Shopping

            </button>

          </footer>

        </div>

      </dialog>

    </>

  );

}
