
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  Package,
  Search,
  SlidersHorizontal,
  ArrowLeft,
  Settings2,
  Boxes,
  ChevronRight,
  Plus,
} from "lucide-react";

import ExistingProductManagement from
  "@/components/admin/ExistingProductManagement";

import ProductVisibilityToggle from
  "@/components/admin/ProductVisibilityToggle";

import {
  setProductVisibilityAction,
} from "./visibility-actions";

import {
  getAdminSession,
} from "@/lib/supabase/admin-server";


export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Products",
  robots: {
    index: false,
    follow: false,
  },
};


// =================================================
// TYPES
// =================================================

interface ProductQuery {
  q?: string | string[];
  status?: string | string[];
  manage?: string | string[];
  cost?: string | string[];
  inventory?: string | string[];
  removal?: string | string[];
}

interface ProductsPageProps {
  searchParams: Promise<ProductQuery>;
}

interface CatalogProduct {
  id: string;
  code: string;
  name: string;
  published: boolean;
  reviewStatus: string;
  variantIds: string[];
}

interface InventoryRecord {
  variantId: string;
  sku: string;
  available: number | null;
}

interface PriceRecord {
  sku: string;
  cents: number;
}

type StatusFilter =
  | "all"
  | "published"
  | "unpublished";


// =================================================
// CONFIGURATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const panelClass =
  "min-w-0 rounded-xl border " +
  "border-[#35303f] bg-[#1c1923]";

const inputClass =
  "min-h-12 w-full min-w-0 rounded-lg " +
  "border border-[#35303f] bg-[#25212e] " +
  "px-3 py-2 text-sm text-gray-100";

const currencyFormatter =
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });


// =================================================
// DATA VALIDATION
// =================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function isQuantity(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 2147483647
  );
}

function parseCatalog(
  data: unknown
): CatalogProduct[] | null {

  if (!Array.isArray(data)) {
    return null;
  }

  const products: CatalogProduct[] = [];

  const seenProducts = new Set<string>();
  const seenVariants = new Set<string>();

  for (const row of data) {

    if (
      !isRecord(row) ||

      typeof row.product_id !== "string" ||
      !UUID_PATTERN.test(row.product_id) ||
      seenProducts.has(row.product_id) ||

      typeof row.product_code !== "string" ||
      !row.product_code.trim() ||

      typeof row.name !== "string" ||
      !row.name.trim() ||

      typeof row.published !== "boolean" ||

      typeof row.review_status !== "string" ||
      !row.review_status.trim() ||

      !Array.isArray(row.variant_ids)
    ) {
      return null;
    }

    const variantIds: string[] = [];

    for (const variantId of row.variant_ids) {

      if (
        typeof variantId !== "string" ||
        !UUID_PATTERN.test(variantId) ||
        seenVariants.has(variantId)
      ) {
        return null;
      }

      seenVariants.add(variantId);
      variantIds.push(variantId);

    }

    seenProducts.add(row.product_id);

    products.push({
      id: row.product_id,
      code: row.product_code,
      name: row.name,
      published: row.published,
      reviewStatus: row.review_status,
      variantIds,
    });

  }

  return products;

}


function parseInventory(
  data: unknown
): InventoryRecord[] | null {

  if (!Array.isArray(data)) {
    return null;
  }

  const records: InventoryRecord[] = [];

  const seenIds = new Set<string>();
  const seenSkus = new Set<string>();

  for (const row of data) {

    if (
      !isRecord(row) ||

      typeof row.variant_id !== "string" ||
      !UUID_PATTERN.test(row.variant_id) ||
      seenIds.has(row.variant_id) ||

      typeof row.sku !== "string" ||
      !row.sku.trim() ||
      seenSkus.has(row.sku) ||

      (
        row.actual_quantity !== null &&
        !isQuantity(row.actual_quantity)
      ) ||

      !isQuantity(row.reserved_quantity) ||

      (
        row.available_quantity !== null &&
        !isQuantity(row.available_quantity)
      )
    ) {
      return null;
    }

    if (
      row.actual_quantity === null
        ? (
            row.available_quantity !== null ||
            row.reserved_quantity !== 0
          )
        : (
            row.reserved_quantity >
              row.actual_quantity ||

            row.available_quantity !==
              row.actual_quantity -
              row.reserved_quantity
          )
    ) {
      return null;
    }

    seenIds.add(row.variant_id);
    seenSkus.add(row.sku);

    records.push({
      variantId: row.variant_id,
      sku: row.sku,
      available: row.available_quantity,
    });

  }

  return records;

}


function parsePrices(
  data: unknown
): PriceRecord[] | null {

  if (!Array.isArray(data)) {
    return null;
  }

  const records: PriceRecord[] = [];

  const seen = new Set<string>();

  for (const row of data) {

    if (
      !isRecord(row) ||

      typeof row.sku !== "string" ||
      !row.sku.trim() ||
      seen.has(row.sku) ||

      !isQuantity(row.price_cents) ||
      row.price_cents === 0
    ) {
      return null;
    }

    seen.add(row.sku);

    records.push({
      sku: row.sku,
      cents: row.price_cents,
    });

  }

  return records;

}


// =================================================
// DISPLAY HELPERS
// =================================================

function money(cents: number): string {

  return currencyFormatter.format(
    cents / 100
  );

}


function getPriceLabel(
  variants: InventoryRecord[],
  expectedVariants: number,
  prices: Map<string, number>,
  pricesLoaded: boolean
): string {

  if (
    !pricesLoaded ||
    variants.length !== expectedVariants
  ) {
    return "Unavailable";
  }

  if (variants.length === 0) {
    return "Not configured";
  }

  const values = variants.map(
    (variant) => prices.get(variant.sku)
  );

  if (
    values.every(
      (value) => value === undefined
    )
  ) {
    return "Not approved";
  }

  if (
    values.some(
      (value) => value === undefined
    )
  ) {
    return "Partially configured";
  }

  const approved = values.filter(
    (value): value is number =>
      typeof value === "number"
  );

  const minimum = Math.min(...approved);
  const maximum = Math.max(...approved);

  return minimum === maximum
    ? money(minimum)
    : `${money(minimum)} – ${money(maximum)}`;

}


function getInventoryLabel(
  variants: InventoryRecord[],
  expectedVariants: number
): {
  label: string;
  style: string;
} {

  if (
    variants.length !== expectedVariants
  ) {

    return {
      label: "Unavailable",
      style: "text-gray-400",
    };

  }

  if (
    variants.length === 0 ||
    variants.some(
      (variant) => variant.available === null
    )
  ) {

    return {
      label: "Not fully configured",
      style: "text-amber-300",
    };

  }

  const quantity = variants.reduce(
    (total, variant) =>
      total + (variant.available ?? 0),
    0
  );

  if (quantity === 0) {

    return {
      label: "Out of stock",
      style: "text-red-300",
    };

  }

  return {
    label: `${quantity.toLocaleString()} available`,
    style: "text-green-300",
  };

}


function filterHref(
  status: StatusFilter,
  search: string
): string {

  const params = new URLSearchParams();

  if (status !== "all") {
    params.set("status", status);
  }

  if (search) {
    params.set("q", search);
  }

  const query = params.toString();

  return query
    ? `/admin/products?${query}`
    : "/admin/products";

}


// =================================================
// INDIVIDUAL PRODUCT EDITOR LINK
// =================================================

function productEditHref(
  productId: string
): string {

  return `/admin/products/${encodeURIComponent(
    productId.toLowerCase()
  )}`;

}


// =================================================
// MAIN PRODUCTS PAGE
// =================================================

export default async function ProductsPage({
  searchParams,
}: ProductsPageProps) {

  const session = await getAdminSession();


  // ===============================================
  // OWNER AUTHENTICATION AND MFA
  // ===============================================

  if (!session) {
    redirect("/admin/login");
  }

  if (
    !session.mfaVerified ||
    session.role !== "owner"
  ) {
    redirect("/admin");
  }

  const query = await searchParams;


  // ===============================================
  // PRESERVE EXISTING EDITING WORKFLOW
  // ===============================================

  const showManagement =

    query.manage === "1" ||

    typeof query.cost === "string" ||

    typeof query.inventory === "string" ||

    typeof query.removal === "string";


  if (showManagement) {

    return (

      <div className="min-w-0">

        <header className="px-4 pt-6 sm:px-8">

          <div className="mx-auto max-w-6xl space-y-3">

            <a
              href="/admin/products"
              className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-purple-300 hover:text-purple-200"
            >

              <ArrowLeft
                size={18}
                aria-hidden="true"
              />

              Back to products

            </a>

            <h1 className="text-3xl font-bold text-gray-100">
              Product Management
            </h1>

            <p className="text-sm text-gray-400">
              Manage pricing, inventory,
              descriptions and SEO.
            </p>

          </div>

        </header>

        <div id="pl-existing-product-page">

          <ExistingProductManagement
            searchParams={searchParams}
          />

        </div>

      </div>

    );

  }


  // ===============================================
  // SEARCH AND STATUS FILTERS
  // ===============================================

  const search =

    typeof query.q === "string"

      ? query.q.trim().slice(0, 150)

      : "";

  const searchText =
    search.toLowerCase();

  const status: StatusFilter =

    query.status === "published" ||
    query.status === "unpublished"

      ? query.status

      : "all";


  // ===============================================
  // AUTHORIZED DATABASE FUNCTIONS
  // ===============================================

  let catalog: CatalogProduct[] | null = null;

  let inventory: InventoryRecord[] | null = null;

  let prices: PriceRecord[] | null = null;


  const results = await Promise.allSettled([

    session.supabase.rpc(
      "pl_admin_get_catalog_products"
    ),

    session.supabase.rpc(
      "pl_admin_get_product_costs"
    ),

    session.supabase.rpc(
      "pl_get_public_prices"
    ),

  ]);


  const catalogResult = results[0];

  if (
    catalogResult.status === "fulfilled" &&
    !catalogResult.value.error
  ) {

    catalog = parseCatalog(
      catalogResult.value.data
    );

  }


  const inventoryResult = results[1];

  if (
    inventoryResult.status === "fulfilled" &&
    !inventoryResult.value.error
  ) {

    inventory = parseInventory(
      inventoryResult.value.data
    );

  }


  const priceResult = results[2];

  if (
    priceResult.status === "fulfilled" &&
    !priceResult.value.error
  ) {

    prices = parsePrices(
      priceResult.value.data
    );

  }


  // ===============================================
  // BUILD PRODUCT LOOKUPS
  // ===============================================

  const inventoryById = new Map(

    (inventory ?? []).map(
      (record) => [
        record.variantId,
        record,
      ] as const
    )

  );

  const pricesBySku = new Map(

    (prices ?? []).map(
      (record) => [
        record.sku,
        record.cents,
      ] as const
    )

  );


  const products = (catalog ?? []).map(

    (product) => {

      const variants = product.variantIds

        .map(
          (id) => inventoryById.get(id)
        )

        .filter(
          (record): record is InventoryRecord =>
            record !== undefined
        );

      return {

        ...product,

        variants,

        priceLabel: getPriceLabel(
          variants,
          product.variantIds.length,
          pricesBySku,
          prices !== null
        ),

        inventoryLabel: getInventoryLabel(
          variants,
          product.variantIds.length
        ),

      };

    }

  );


  // ===============================================
  // FILTER AND SORT ADMINISTRATIVE CATALOG
  //
  // Does not modify public display ordering.
  // ===============================================

  const filteredProducts = products

    .filter((product) => {

      if (
        status === "published" &&
        !product.published
      ) {
        return false;
      }

      if (
        status === "unpublished" &&
        product.published
      ) {
        return false;
      }

      if (!searchText) {
        return true;
      }

      return (

        product.name
          .toLowerCase()
          .includes(searchText) ||

        product.code
          .toLowerCase()
          .includes(searchText) ||

        product.variants.some(
          (variant) =>
            variant.sku
              .toLowerCase()
              .includes(searchText)
        )

      );

    })

    .sort(
      (a, b) =>
        a.name.localeCompare(
          b.name,
          "en",
          {
            numeric: true,
            sensitivity: "base",
          }
        )
    );


  const filters: {
    label: string;
    value: StatusFilter;
    count: number;
  }[] = [

    {
      label: "All products",
      value: "all",
      count: products.length,
    },

    {
      label: "Visible",
      value: "published",
      count: products.filter(
        (product) => product.published
      ).length,
    },

    {
      label: "Hidden",
      value: "unpublished",
      count: products.filter(
        (product) => !product.published
      ).length,
    },

  ];


  // ===============================================
  // PRODUCTS INTERFACE
  // ===============================================

  return (

    <main className="min-h-screen bg-[#101014] px-4 py-6 text-gray-100 sm:px-6 lg:px-8 [color-scheme:dark]">

      <div className="mx-auto max-w-7xl space-y-6">


        {/* =========================================
            PAGE HEADER
            ========================================= */}

        <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">

          <div className="min-w-0 space-y-2">

            <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">

              Catalog Management

            </p>

            <h1 className="text-3xl font-bold">

              Products

            </h1>

            <p className="text-sm text-gray-400">

              Select a product to edit its information.
              Manage storefront visibility without
              deleting product records.

            </p>

          </div>


          {/* =======================================
              PRODUCT MANAGEMENT ACTIONS
              ======================================= */}

          <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap lg:justify-end">


            {/* EXISTING MANAGEMENT BUTTON */}

            <a
              href="/admin/products?manage=1"
              className={[
                "inline-flex min-h-12 w-full",
                "items-center justify-center gap-2",
                "rounded-lg border border-[#493064]",
                "bg-[#25212e] px-4 py-3",
                "text-sm font-semibold text-purple-200",
                "transition hover:bg-[#302044]",
                "focus-visible:outline-none",
                "focus-visible:ring-2",
                "focus-visible:ring-purple-400",
                "sm:w-auto",
              ].join(" ")}
            >

              <Settings2
                size={18}
                aria-hidden="true"
              />

              Manage products

            </a>


            {/* NEW ADD PRODUCT BUTTON */}

            <a
              href="/admin/products/new"
              className={[
                "inline-flex min-h-12 w-full",
                "items-center justify-center gap-2",
                "rounded-lg bg-[#7C3AED]",
                "px-5 py-3",
                "text-sm font-semibold text-white",
                "transition hover:bg-[#6D28D9]",
                "focus-visible:outline-none",
                "focus-visible:ring-2",
                "focus-visible:ring-purple-400",
                "sm:w-auto",
              ].join(" ")}
            >

              <Plus
                size={20}
                aria-hidden="true"
              />

              Add New Product

            </a>

          </div>

        </header>


        {/* =========================================
            CATALOG LOAD ERROR
            ========================================= */}

        {catalog === null && (

          <div
            role="alert"
            className="rounded-xl border border-red-900 bg-[#371c23] p-4 text-sm text-red-300"
          >

            The product catalog could not
            be retrieved. Refresh the page.

          </div>

        )}


        {/* =========================================
            PARTIAL DATA WARNING
            ========================================= */}

        {catalog !== null &&
          (
            inventory === null ||
            prices === null
          ) && (

          <div
            role="status"
            className="rounded-xl border border-amber-900 bg-[#352a16] p-4 text-sm text-amber-300"
          >

            Some pricing or inventory
            information is unavailable.
            Missing values are not treated
            as zero.

          </div>

        )}


        {/* =========================================
            PRODUCT LIST
            ========================================= */}

        {catalog !== null && (

          <section className={panelClass}>


            {/* STATUS TABS */}

            <div className="flex flex-wrap gap-2 border-b border-[#35303f] p-3 sm:p-4">

              {filters.map((filter) => (

                <a
                  key={filter.value}
                  href={filterHref(
                    filter.value,
                    search
                  )}
                  aria-current={
                    status === filter.value
                      ? "true"
                      : undefined
                  }
                  className={
                    "inline-flex min-h-10 items-center gap-2 " +
                    "rounded-lg px-3 py-2 text-sm font-medium " +
                    (
                      status === filter.value
                        ? "bg-[#302044] text-purple-200"
                        : "text-gray-400 hover:bg-[#25212e]"
                    )
                  }
                >

                  {filter.label}

                  <span className="text-xs opacity-80">

                    {filter.count}

                  </span>

                </a>

              ))}

            </div>


            {/* PRODUCT SEARCH */}

            <form
              method="get"
              action="/admin/products"
              className="space-y-3 border-b border-[#35303f] p-3 sm:p-4"
            >

              <input
                type="hidden"
                name="status"
                value={status}
              />

              <div className="flex flex-col gap-3 sm:flex-row">

                <div className="relative min-w-0 flex-1">

                  <label
                    htmlFor="product-search"
                    className="sr-only"
                  >

                    Search products

                  </label>

                  <Search
                    size={19}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                    aria-hidden="true"
                  />

                  <input
                    id="product-search"
                    type="search"
                    name="q"
                    defaultValue={search}
                    maxLength={150}
                    placeholder="Search by product name, code or SKU..."
                    className={`${inputClass} pl-10`}
                  />

                </div>

                <button
                  type="submit"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[#493064] bg-[#302044] px-4 py-2 text-sm font-medium text-purple-200 hover:bg-[#3c2957]"
                >

                  <SlidersHorizontal
                    size={17}
                    aria-hidden="true"
                  />

                  Search

                </button>

                {search && (

                  <a
                    href={filterHref(
                      status,
                      ""
                    )}
                    className="inline-flex min-h-12 items-center justify-center rounded-lg border border-[#35303f] px-4 text-sm text-gray-300 hover:bg-[#25212e]"
                  >

                    Clear

                  </a>

                )}

              </div>

              <p
                role="status"
                className="text-xs text-gray-400"
              >

                Showing {filteredProducts.length}
                {" of "}
                {products.length} products

              </p>

            </form>


            {/* =====================================
                DESKTOP PRODUCT TABLE
                ===================================== */}

            <div className="hidden overflow-x-auto md:block">

              <table className="w-full min-w-[730px] text-left text-sm">

                <thead>

                  <tr className="border-b border-[#35303f] text-xs text-gray-400">

                    <th className="px-5 py-4 font-medium">
                      Product
                    </th>

                    <th className="px-4 py-4 font-medium">
                      Visibility
                    </th>

                    <th className="px-4 py-4 font-medium">
                      Retail Price
                    </th>

                    <th className="px-4 py-4 font-medium">
                      Inventory
                    </th>

                  </tr>

                </thead>

                <tbody>

                  {filteredProducts.map((product) => (

                    <tr
                      key={product.id}
                      className="border-b border-[#35303f] last:border-b-0 hover:bg-[#25212e]"
                    >


                      {/* CLICKABLE PRODUCT NAME */}

                      <td className="px-5 py-4">

                        <a
                          href={productEditHref(product.id)}
                          aria-label={`Edit ${product.name}`}
                          className="group flex min-h-12 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                        >

                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#493064] bg-[#302044] transition-colors group-hover:border-purple-400">

                            <Package
                              size={21}
                              className="text-purple-300"
                              aria-hidden="true"
                            />

                          </div>

                          <div className="min-w-0 flex-1 space-y-1">

                            <p className="break-words font-semibold text-gray-100 transition-colors group-hover:text-purple-300 group-hover:underline">

                              {product.name}

                            </p>

                            <p className="break-all text-xs text-gray-400">

                              {product.variants.length === 1

                                ? product.variants[0].sku

                                : product.code}

                            </p>

                          </div>

                          <ChevronRight
                            size={17}
                            className="shrink-0 text-gray-500 transition-colors group-hover:text-purple-300"
                            aria-hidden="true"
                          />

                        </a>

                      </td>


                      {/* INDEPENDENT VISIBILITY SWITCH */}

                      <td className="px-4 py-4">

                        <ProductVisibilityToggle
                          productId={product.id}
                          productName={product.name}
                          published={product.published}
                          reviewStatus={product.reviewStatus}
                          compact
                          setVisibilityAction={
                            setProductVisibilityAction
                          }
                        />

                      </td>


                      {/* PRODUCT RETAIL PRICE */}

                      <td className="px-4 py-4 text-gray-200">

                        {product.priceLabel}

                      </td>


                      {/* PRODUCT INVENTORY */}

                      <td
                        className={
                          "px-4 py-4 text-sm " +
                          product.inventoryLabel.style
                        }
                      >

                        {product.inventoryLabel.label}

                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>


            {/* =====================================
                MOBILE PRODUCT CARDS
                ===================================== */}

            <div className="divide-y divide-[#35303f] md:hidden">

              {filteredProducts.map((product) => (

                <article
                  key={product.id}
                  className="space-y-4 p-4"
                >


                  {/* CLICKABLE MOBILE PRODUCT HEADER */}

                  <a
                    href={productEditHref(product.id)}
                    aria-label={`Edit ${product.name}`}
                    className="group flex min-h-12 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                  >

                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#302044]">

                      <Package
                        size={21}
                        className="text-purple-300"
                        aria-hidden="true"
                      />

                    </div>

                    <div className="min-w-0 flex-1 space-y-1">

                      <h2 className="break-words text-sm font-semibold transition-colors group-hover:text-purple-300 group-hover:underline">

                        {product.name}

                      </h2>

                      <p className="break-all text-xs text-gray-400">

                        {product.variants.length === 1

                          ? product.variants[0].sku

                          : product.code}

                      </p>

                    </div>

                    <ChevronRight
                      size={19}
                      className="shrink-0 text-gray-500 transition-colors group-hover:text-purple-300"
                      aria-hidden="true"
                    />

                  </a>


                  {/* MOBILE VISIBILITY SWITCH */}

                  <div className="rounded-lg border border-[#35303f] p-3">

                    <ProductVisibilityToggle
                      productId={product.id}
                      productName={product.name}
                      published={product.published}
                      reviewStatus={product.reviewStatus}
                      compact
                      setVisibilityAction={
                        setProductVisibilityAction
                      }
                    />

                  </div>


                  {/* MOBILE PRICING AND INVENTORY */}

                  <div className="grid grid-cols-2 gap-3">

                    <div className="rounded-lg bg-[#25212e] p-3">

                      <p className="text-xs text-gray-400">

                        Retail Price

                      </p>

                      <p className="mt-1 break-words text-sm font-medium">

                        {product.priceLabel}

                      </p>

                    </div>

                    <div className="rounded-lg bg-[#25212e] p-3">

                      <p className="text-xs text-gray-400">

                        Inventory

                      </p>

                      <p
                        className={
                          "mt-1 break-words text-sm " +
                          product.inventoryLabel.style
                        }
                      >

                        {product.inventoryLabel.label}

                      </p>

                    </div>

                  </div>

                </article>

              ))}

            </div>


            {/* =====================================
                EMPTY SEARCH STATE
                ===================================== */}

            {filteredProducts.length === 0 && (

              <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center">

                <Boxes
                  size={32}
                  className="text-gray-500"
                  aria-hidden="true"
                />

                <p className="font-medium text-gray-200">

                  No matching products

                </p>

                <p className="text-sm text-gray-400">

                  Change your search or
                  select another product status.

                </p>

                <a
                  href="/admin/products"
                  className="text-sm font-medium text-purple-300 hover:underline"
                >

                  View all products

                </a>

              </div>

            )}

          </section>

        )}


        {/* =========================================
            EXISTING EDITOR SHORTCUTS
            ========================================= */}

        <section className="grid gap-3 sm:grid-cols-2">

          <a
            href="/admin/products?manage=1#product-costs"
            className={`${panelClass} flex items-center gap-3 p-4 hover:border-purple-600`}
          >

            <Boxes
              size={23}
              className="shrink-0 text-purple-400"
              aria-hidden="true"
            />

            <div className="min-w-0">

              <p className="text-sm font-semibold">

                Pricing &amp; Inventory

              </p>

              <p className="mt-1 text-xs text-gray-400">

                Manage costs, prices and stock.

              </p>

            </div>

          </a>

          <a
            href="/admin/products?manage=1#product-content"
            className={`${panelClass} flex items-center gap-3 p-4 hover:border-purple-600`}
          >

            <Settings2
              size={23}
              className="shrink-0 text-purple-400"
              aria-hidden="true"
            />

            <div className="min-w-0">

              <p className="text-sm font-semibold">

                Product Content &amp; SEO

              </p>

              <p className="mt-1 text-xs text-gray-400">

                Edit descriptions and search listings.

              </p>

            </div>

          </a>

        </section>

      </div>

    </main>

  );

}
