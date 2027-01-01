
"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Users,
  Package,
  ClipboardList,
  ExternalLink,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  List,
  ListOrdered,
} from "lucide-react";

import { adminSignOut } from "@/app/admin/actions";

interface AdminNavigationProps {
  role: "owner" | "admin";
}

// MAIN NAVIGATION

const navigation = [
  {
    label: "Dashboard",
    href: "/admin",
    icon: LayoutDashboard,
    ownerOnly: false,
  },
  {
    label: "Orders",
    href: "/admin/orders",
    icon: ShoppingBag,
    ownerOnly: true,
  },
  {
    label: "Customers",
    href: "/admin/customers",
    icon: Users,
    ownerOnly: true,
  },
  {
    label: "Products",
    href: "/admin/products",
    icon: Package,
    ownerOnly: true,
  },
  {
    label: "Audit Log",
    href: "/admin/audit",
    icon: ClipboardList,
    ownerOnly: false,
  },
];

// PRODUCT SUBMENU

const productNavigation = [
  {
    label: "All Products",
    href: "/admin/products",
    icon: List,
  },
  {
    label: "Display Order",
    href: "/admin/products/display-order",
    icon: ListOrdered,
  },
];

// SHARED STYLING

const linkClass =
  "flex min-h-11 w-full items-center gap-3 " +
  "rounded-lg border border-transparent px-3 py-3 " +
  "text-left text-sm font-medium transition-colors";

const activeClass =
  "border-[#493064] bg-[#302044] text-purple-200";

const inactiveClass =
  "text-gray-400 hover:bg-[#25212e] hover:text-gray-100";

// MAIN ADMIN NAVIGATION

export default function AdminNavigation({
  role,
}: AdminNavigationProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const items = navigation.filter(
    (item) => !item.ownerOnly || role === "owner"
  );

  const inProducts =
    pathname === "/admin/products" ||
    pathname.startsWith("/admin/products/");

  const inDisplayOrder =
    pathname === "/admin/products/display-order" ||
    pathname.startsWith("/admin/products/display-order/");

  return (
    <aside className="shrink-0 border-b border-[#35303f] bg-[#141218] text-gray-100 lg:sticky lg:top-0 lg:h-dvh lg:w-[245px] lg:overflow-y-auto lg:border-b-0 lg:border-r">

      {/* BRANDING */}

      <header className="flex items-center justify-between gap-3 border-b border-[#35303f] bg-[#211331] px-4 py-5 lg:block lg:px-5">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-wide text-purple-200">
            PHARMATIDE LABS
          </p>

          <p className="mt-1 text-xs text-gray-400">
            Administration
          </p>

          <div className="mt-3 flex items-center gap-1.5 text-xs text-green-300">
            <ShieldCheck size={15} aria-hidden="true" />
            MFA verified · {role === "owner" ? "Owner" : "Admin"}
          </div>
        </div>

        {/* MOBILE MENU BUTTON */}

        <button
          type="button"
          aria-label={open ? "Close admin menu" : "Open admin menu"}
          aria-expanded={open}
          aria-controls="admin-navigation-menu"
          onClick={() => setOpen((current) => !current)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#493064] text-purple-200 hover:bg-[#302044] lg:hidden"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </header>

      {/* RESPONSIVE NAVIGATION */}

      <div
        id="admin-navigation-menu"
        className={`${open ? "block" : "hidden"} space-y-5 p-3 lg:block lg:p-4`}
      >
        <nav
          aria-label="Administrative navigation"
          className="space-y-1"
        >
          <p className="px-3 pb-2 pt-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
            Management
          </p>

          {items.map((item) => {
            const Icon = item.icon;
            const isProductsItem = item.href === "/admin/products";

            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);

            return (
              <div key={item.href} className="space-y-1">
                <a
                  href={item.href}
                  aria-current={
                    pathname === item.href ? "page" : undefined
                  }
                  onClick={() => setOpen(false)}
                  className={`${linkClass} ${active ? activeClass : inactiveClass}`}
                >
                  <Icon
                    size={19}
                    strokeWidth={1.8}
                    className="shrink-0"
                    aria-hidden="true"
                  />

                  <span className="min-w-0 flex-1">
                    {item.label}
                  </span>

                  {isProductsItem && (
                    inProducts ? (
                      <ChevronDown
                        size={16}
                        className="shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        size={16}
                        className="shrink-0"
                        aria-hidden="true"
                      />
                    )
                  )}
                </a>

                {/* PRODUCT SUBMENU */}

                {isProductsItem &&
                  inProducts &&
                  role === "owner" && (
                    <div
                      role="group"
                      aria-label="Product management"
                      className="ml-5 space-y-1 border-l border-[#35303f] py-1 pl-3"
                    >
                      {productNavigation.map((child) => {
                        const ChildIcon = child.icon;

                        const childActive =
                          child.href === "/admin/products"
                            ? !inDisplayOrder
                            : inDisplayOrder;

                        return (
                          <a
                            key={child.href}
                            href={child.href}
                            aria-current={
                              pathname === child.href
                                ? "page"
                                : undefined
                            }
                            onClick={() => setOpen(false)}
                            className={
                              "flex min-h-10 items-center gap-2.5 " +
                              "rounded-lg border border-transparent " +
                              "px-3 py-2 text-sm font-medium " +
                              "transition-colors " +
                              (childActive ? activeClass : inactiveClass)
                            }
                          >
                            <ChildIcon
                              size={17}
                              strokeWidth={1.8}
                              className="shrink-0"
                              aria-hidden="true"
                            />

                            <span className="min-w-0 break-words">
                              {child.label}
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  )}
              </div>
            );
          })}
        </nav>

        {/* ACCOUNT CONTROLS */}

        <div className="space-y-1 border-t border-[#35303f] pt-4">
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
            Account
          </p>

          <a
            href="/"
            className={`${linkClass} ${inactiveClass}`}
          >
            <ExternalLink
              size={18}
              className="shrink-0"
              aria-hidden="true"
            />
            View Storefront
          </a>

          <form action={adminSignOut}>
            <button
              type="submit"
              className={`${linkClass} ${inactiveClass}`}
            >
              <LogOut
                size={18}
                className="shrink-0"
                aria-hidden="true"
              />
              Sign Out
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
