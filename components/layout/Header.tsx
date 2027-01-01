"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import Image from "next/image";
import Link from "next/link";

import {
  usePathname,
} from "next/navigation";

import {
  Menu,
  X,
  ChevronRight,
  Package,
  Layers,
} from "lucide-react";

import StorefrontCartButton from
  "@/components/cart/StorefrontCartButton";

const navigation = [
  { label: "Home", href: "/" },
  { label: "Products", href: "/products" },
  { label: "Research Areas", href: "/research" },
  { label: "About Us", href: "/about" },
  { label: "Documentation", href: "/documentation" },
  { label: "FAQ", href: "/faq" },
];

export default function Header() {

  const [menuOpen, setMenuOpen] =
    useState(false);

  const pathname = usePathname();

  const menuButtonRef =
    useRef<HTMLButtonElement>(null);

  function isActive(href: string) {
    if (href === "/") {
      return pathname === "/";
    }

    return (
      pathname === href ||
      pathname.startsWith(`${href}/`)
    );
  }

  useEffect(() => {

    if (!menuOpen) return;

    function handleEscape(
      event: KeyboardEvent
    ) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    window.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleEscape
      );
    };

  }, [menuOpen]);

  return (

    <header className="relative z-40 bg-white text-[#2b1055]">

      {/* ANNOUNCEMENT BAR */}

      <div
        className="px-4 py-2.5 text-center text-[10px] font-semibold tracking-[0.12em] text-white sm:text-xs"
        style={{
          background:
            "linear-gradient(90deg, #210d40, #6500be, #210d40)",
        }}
      >
        WHERE SCIENCE MEETS PURITY
      </div>

      {/* MAIN HEADER */}

      <div className="mx-auto grid min-h-[76px] max-w-[1280px] grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3 px-4 lg:flex lg:min-h-[88px] lg:justify-between lg:px-8">

        {/* MOBILE MENU */}

        <button
          ref={menuButtonRef}
          type="button"
          aria-label={
            menuOpen
              ? "Close menu"
              : "Open menu"
          }
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() =>
            setMenuOpen((current) => !current)
          }
          className="flex h-11 w-11 items-center justify-center rounded-lg text-[#2b1055] transition-colors hover:bg-purple-50 lg:hidden"
        >

          {menuOpen ? (
            <X size={26} strokeWidth={1.8} />
          ) : (
            <Menu size={26} strokeWidth={1.8} />
          )}

        </button>

        {/* LOGO */}

        <Link
          href="/"
          aria-label="Pharmatide Labs homepage"
          onClick={() => setMenuOpen(false)}
          className="mx-auto block w-full max-w-[225px] shrink-0 lg:mx-0 lg:w-[220px] lg:max-w-none xl:w-[250px]"
        >

          <Image
            src="/images/branding/pharmatide-logo.png"
            alt="Pharmatide Labs"
            width={330}
            height={78}
            loading="eager"
            className="h-auto w-full object-contain"
          />

        </Link>

        {/* DESKTOP NAVIGATION */}

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-4 lg:flex xl:gap-7"
        >

          {navigation.map((item) => {

            const active =
              isActive(item.href);

            return (

              <Link
                key={item.href}
                href={item.href}
                aria-current={
                  pathname === item.href
                    ? "page"
                    : undefined
                }
                onClick={() =>
                  setMenuOpen(false)
                }
                className={`group relative whitespace-nowrap py-3 text-sm font-semibold transition-colors ${
                  active
                    ? "text-[#7900cf]"
                    : "text-[#2b1055] hover:text-[#7900cf]"
                }`}
              >

                <span>{item.label}</span>

                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-1 h-0.5 origin-center bg-[#7900cf] transition-transform ${
                    active
                      ? "scale-x-100"
                      : "scale-x-0 group-hover:scale-100"
                  }`}
                />

              </Link>

            );
          })}

        </nav>

        {/* SHOPPING CART AND DRAWER */}

        <StorefrontCartButton
          onOpen={() => setMenuOpen(false)}
        />

      </div>

      {/* MOBILE QUICK ACCESS */}

      <nav
        aria-label="Quick access navigation"
        className="border-t border-purple-100 bg-[#faf9ff] px-4 py-2.5 lg:hidden"
      >

        <div className="mx-auto grid max-w-[600px] grid-cols-2 gap-3">

          <Link
            href="/products"
            aria-current={
              pathname === "/products"
                ? "page"
                : undefined
            }
            onClick={() =>
              setMenuOpen(false)
            }
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#6500ff] to-[#8b12cf] px-2 py-2.5 text-sm font-semibold !text-white transition-colors hover:brightness-110"
          >

            <Package
              size={19}
              strokeWidth={1.8}
              aria-hidden="true"
            />

            <span>Products</span>

          </Link>

          <Link
            href="/research"
            aria-current={
              pathname === "/research"
                ? "page"
                : undefined
            }
            onClick={() =>
              setMenuOpen(false)
            }
            className={`flex min-h-[46px] items-center justify-center gap-2 rounded-lg border px-2 py-2.5 text-sm font-semibold transition-colors ${
              isActive("/research")
                ? "border-[#7900cf] bg-purple-100 text-[#7900cf]"
                : "border-[#d9c3ee] bg-white text-[#2b1055] hover:bg-purple-50"
            }`}
          >

            <Layers
              size={19}
              strokeWidth={1.8}
              className="text-[#7900cf]"
              aria-hidden="true"
            />

            <span>Collections</span>

          </Link>

        </div>

      </nav>

      {/* MOBILE HAMBURGER NAVIGATION */}

      <nav
        id="mobile-navigation"
        aria-label="Mobile navigation"
        hidden={!menuOpen}
        className="border-t border-purple-100 bg-white px-5 pb-5 pt-2 lg:hidden"
      >

        {navigation.map((item) => {

          const active =
            isActive(item.href);

          return (

            <Link
              key={item.href}
              href={item.href}
              aria-current={
                pathname === item.href
                  ? "page"
                  : undefined
              }
              onClick={() =>
                setMenuOpen(false)
              }
              className={`flex min-h-[54px] items-center justify-between rounded-md border-b border-purple-100 px-3 text-sm font-semibold transition-colors ${
                active
                  ? "bg-purple-50 text-[#7900cf]"
                  : "text-[#2b1055] hover:bg-purple-50"
              }`}
            >

              <span>{item.label}</span>

              <ChevronRight
                size={17}
                className="shrink-0 text-purple-600"
                aria-hidden="true"
              />

            </Link>

          );
        })}

      </nav>

      <div
        aria-hidden="true"
        className="h-px bg-gradient-to-r from-transparent via-purple-600 to-transparent"
      />

    </header>
  );
}
