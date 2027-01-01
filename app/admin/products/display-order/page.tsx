
import type { Metadata } from "next";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import {
  ArrowLeft,
  ListOrdered,
  House,
  Package,
  Layers,
  AlertCircle,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";

import ProductDisplayOrderEditor from
  "@/components/admin/ProductDisplayOrderEditor";

import type {
  DisplayOrderScope,
  DisplayOrderItem,
  DisplayOrderSaveResult,
} from "@/components/admin/ProductDisplayOrderEditor";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Product Display Order",
  robots: {
    index: false,
    follow: false,
  },
};


// =================================================
// TYPES
// =================================================

interface DisplayOrderPageProps {
  searchParams: Promise<{
    scope?: string | string[];
    collection?: string | string[];
  }>;
}


// =================================================
// CONFIGURATION
// =================================================

const BASE_PATH =
  "/admin/products/display-order";

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const MAX_ITEMS = 10000;

const scopes: DisplayOrderScope[] = [
  "homepage",
  "all_products",
  "research_areas",
  "collection",
];


// =================================================
// VALIDATION HELPERS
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

function isUuid(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

function isScope(
  value: unknown
): value is DisplayOrderScope {
  return (
    typeof value === "string" &&
    scopes.includes(value as DisplayOrderScope)
  );
}

function isValidScopeSelection(
  scope: unknown,
  collectionId: unknown
): boolean {
  if (!isScope(scope)) {
    return false;
  }

  return scope === "collection"
    ? isUuid(collectionId)
    : collectionId === null;
}

function isValidIdList(
  value: unknown
): value is string[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_ITEMS ||
    !value.every(isUuid)
  ) {
    return false;
  }

  return new Set(
    value.map((id) => id.toLowerCase())
  ).size === value.length;
}


// =================================================
// VALIDATE DATABASE RESPONSE
// =================================================

function parseDisplayOrder(
  data: unknown,
  scope: DisplayOrderScope,
  collectionId: string | null
): DisplayOrderItem[] | null {

  if (
    !isRecord(data) ||
    data.success !== true ||
    data.scope !== scope ||
    data.collection_id !== collectionId ||
    !Array.isArray(data.items) ||
    data.items.length > MAX_ITEMS
  ) {
    return null;
  }

  const result: DisplayOrderItem[] = [];

  const seen = new Set<string>();

  for (const row of data.items) {

    if (
      !isRecord(row) ||

      !isUuid(row.id) ||
      seen.has(row.id.toLowerCase()) ||

      typeof row.name !== "string" ||
      !row.name.trim() ||

      typeof row.slug !== "string" ||
      !row.slug.trim() ||

      typeof row.published !== "boolean" ||

      (
        row.display_order !== null &&
        (
          typeof row.display_order !== "number" ||
          !Number.isSafeInteger(row.display_order)
        )
      ) ||

      (
        row.product_code !== undefined &&
        typeof row.product_code !== "string"
      ) ||

      (
        row.is_primary !== undefined &&
        typeof row.is_primary !== "boolean"
      )
    ) {
      return null;
    }

    seen.add(row.id.toLowerCase());

    const item: DisplayOrderItem = {
      id: row.id,
      name: row.name,
      slug: row.slug,
      published: row.published,
      display_order: row.display_order,
    };

    if (typeof row.product_code === "string") {
      item.product_code = row.product_code;
    }

    if (typeof row.is_primary === "boolean") {
      item.is_primary = row.is_primary;
    }

    result.push(item);
  }

  return result;
}


// =================================================
// LOAD SAVED DISPLAY ORDER
// =================================================

async function loadDisplayOrder(
  session: NonNullable<
    Awaited<ReturnType<typeof getAdminSession>>
  >,
  scope: DisplayOrderScope,
  collectionId: string | null
): Promise<DisplayOrderItem[] | null> {

  try {

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_display_order",
        {
          p_scope: scope,
          p_collection_id: collectionId,
        }
      );

    if (error) {
      return null;
    }

    return parseDisplayOrder(
      data,
      scope,
      collectionId
    );

  } catch {

    return null;

  }
}


// =================================================
// SECURE SERVER ACTION
// =================================================

async function saveDisplayOrder(
  scope: DisplayOrderScope,
  collectionId: string | null,
  expectedIds: string[],
  orderedIds: string[]
): Promise<DisplayOrderSaveResult> {

  "use server";

  // Authenticate every individual save operation.
  // Never trust authorization from the browser.

  const session = await getAdminSession();

  if (
    !session ||
    !session.mfaVerified ||
    session.role !== "owner"
  ) {
    return {
      success: false,
      message:
        "Your secure owner session has expired. Sign in again.",
    };
  }


  // Validate ordering scope and collection.

  if (
    !isValidScopeSelection(
      scope,
      collectionId
    )
  ) {
    return {
      success: false,
      message: "Invalid display ordering section.",
    };
  }


  // Validate submitted product identifiers.

  if (
    !isValidIdList(expectedIds) ||
    !isValidIdList(orderedIds) ||
    expectedIds.length !== orderedIds.length
  ) {
    return {
      success: false,
      message:
        "Invalid ordering data. Refresh the page and try again.",
    };
  }

  const normalizedExpected =
    expectedIds.map((id) => id.toLowerCase());

  const normalizedOrdered =
    orderedIds.map((id) => id.toLowerCase());

  const expectedSet =
    new Set(normalizedExpected);

  if (
    !normalizedOrdered.every(
      (id) => expectedSet.has(id)
    )
  ) {
    return {
      success: false,
      message:
        "The submitted products do not match this section.",
    };
  }


  // Use Migration 035.
  // The database independently enforces:
  // owner authorization, MFA, membership,
  // duplicate prevention and stale-order checks.

  let savedItems: DisplayOrderItem[] | null;

  try {

    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_save_display_order",
        {
          p_scope: scope,
          p_collection_id: collectionId,
          p_expected_ids: normalizedExpected,
          p_ordered_ids: normalizedOrdered,
        }
      );

    if (
      error?.message.includes(
        "DISPLAY_ORDER_CHANGED_REFRESH_REQUIRED"
      )
    ) {
      return {
        success: false,
        message:
          "This display order has changed elsewhere. Refresh the page before making additional changes.",
      };
    }

    if (
      error?.message.includes(
        "DISPLAY_ORDER_ITEM_SET_MISMATCH"
      ) ||
      error?.message.includes(
        "COLLECTION_NOT_FOUND"
      )
    ) {
      return {
        success: false,
        message:
          "The catalog has changed. Refresh the page to load the current products.",
      };
    }

    if (
      error?.code === "42501"
    ) {
      return {
        success: false,
        message:
          "Owner authorization and MFA verification are required.",
      };
    }

    if (error) {
      return {
        success: false,
        message:
          "The display order could not be saved. Please try again.",
      };
    }

    savedItems = parseDisplayOrder(
      data,
      scope,
      collectionId
    );

  } catch {

    return {
      success: false,
      message:
        "The ordering service is temporarily unavailable. Refresh before retrying if the previous save may have completed.",
    };

  }


  // Verify the database returned the
  // exact submitted item sequence.

  if (
    savedItems === null ||
    savedItems.length !== normalizedOrdered.length ||
    !savedItems.every(
      (item, index) =>
        item.id.toLowerCase() ===
        normalizedOrdered[index]
    )
  ) {
    return {
      success: false,
      message:
        "The database response could not be verified. Refresh the page to check the saved order.",
    };
  }


  // Refresh relevant administrative and
  // storefront routes after a successful save.
  //
  // Storefront ordering integration is
  // completed separately in Step 296E.

  try {

    revalidatePath(BASE_PATH);

    revalidatePath("/admin/products");

    revalidatePath("/");

    revalidatePath("/products");

  } catch {

    return {
      success: true,
      message:
        "Display order saved in the database. Refresh the affected pages to view the latest data.",
      items: savedItems,
    };

  }

  return {
    success: true,
    message:
      "Display order saved successfully.",
    items: savedItems,
  };
}


// =================================================
// NAVIGATION HELPERS
// =================================================

function scopeHref(
  scope: DisplayOrderScope,
  collectionId?: string
): string {

  const params = new URLSearchParams({
    scope,
  });

  if (
    scope === "collection" &&
    collectionId
  ) {
    params.set(
      "collection",
      collectionId
    );
  }

  return `${BASE_PATH}?${params.toString()}`;
}

function scopeLinkClass(
  active: boolean
): string {

  return (
    "flex min-h-11 items-center gap-2 " +
    "rounded-lg border px-3 py-3 " +
    "text-sm font-medium transition-colors " +

    (
      active

        ? "border-[#62449c] bg-[#302044] text-purple-200"

        : "border-[#35303f] bg-[#25212e] text-gray-300 hover:border-purple-500"
    )
  );

}


// =================================================
// MAIN DISPLAY ORDER PAGE
// =================================================

export default async function DisplayOrderPage({
  searchParams,
}: DisplayOrderPageProps) {


  // ===============================================
  // OWNER AUTHENTICATION
  // ===============================================

  const session = await getAdminSession();

  if (!session) {
    redirect("/admin/login");
  }

  if (
    !session.mfaVerified ||
    session.role !== "owner"
  ) {
    redirect("/admin");
  }


  // ===============================================
  // SELECT ORDERING SECTION
  // ===============================================

  const query = await searchParams;

  const scope: DisplayOrderScope =
    isScope(query.scope)
      ? query.scope
      : "homepage";

  const collectionId =
    scope === "collection" &&
    isUuid(query.collection)

      ? query.collection.toLowerCase()

      : null;


  // ===============================================
  // LOAD CURRENT COLLECTIONS DYNAMICALLY
  //
  // No hardcoded collection names or
  // fixed product count.
  // ===============================================

  const collections = await loadDisplayOrder(
    session,
    "research_areas",
    null
  );

  const selectedCollection =
    scope === "collection"
      ? collections?.find(
          (collection) =>
            collection.id.toLowerCase() ===
            collectionId
        )
      : undefined;

  const validSelection =
    scope !== "collection" ||
    selectedCollection !== undefined;


  // ===============================================
  // LOAD SELECTED DISPLAY ORDER
  // ===============================================

  let items: DisplayOrderItem[] | null = null;

  if (validSelection) {

    if (scope === "research_areas") {

      items = collections;

    } else {

      items = await loadDisplayOrder(
        session,
        scope,
        collectionId
      );

    }

  }


  // ===============================================
  // BIND SERVER ACTION TO SELECTED SECTION
  // ===============================================

  const saveOrderAction =
    saveDisplayOrder.bind(
      null,
      scope,
      collectionId
    );


  const navigation = [
    {
      scope: "homepage" as const,
      label: "Homepage",
      icon: House,
    },
    {
      scope: "all_products" as const,
      label: "All Products",
      icon: Package,
    },
    {
      scope: "research_areas" as const,
      label: "Research Areas",
      icon: Layers,
    },
  ];


  // ===============================================
  // DISPLAY ORDER INTERFACE
  // ===============================================

  return (

    <main className="min-h-screen px-4 py-6 text-gray-100 sm:px-6 lg:px-8">

      <div className="mx-auto max-w-7xl space-y-6">


        {/* BACK TO PRODUCTS */}

        <a
          href="/admin/products"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#35303f] bg-[#1c1923] px-4 py-2 text-sm font-medium text-purple-300 hover:border-purple-500"
        >

          <ArrowLeft
            size={18}
            aria-hidden="true"
          />

          Back to Products

        </a>


        {/* PAGE HEADER */}

        <header className="space-y-3">

          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">

            Catalog Management

          </p>

          <div className="flex items-center gap-3">

            <ListOrdered
              size={29}
              className="shrink-0 text-purple-400"
              aria-hidden="true"
            />

            <h1 className="text-3xl font-bold">

              Product Display Order

            </h1>

          </div>

          <p className="max-w-2xl text-sm leading-relaxed text-gray-400">

            Control the order in which products
            and research areas appear throughout
            your storefront.

          </p>

        </header>


        {/* ORDERING SECTION SELECTOR */}

        <section className="space-y-5 rounded-xl border border-[#35303f] bg-[#1c1923] p-4 sm:p-5">

          <h2 className="font-semibold text-gray-100">

            Select Storefront Section

          </h2>

          <nav
            aria-label="Storefront ordering sections"
            className="grid gap-2 sm:grid-cols-3"
          >

            {navigation.map((item) => {

              const Icon = item.icon;

              const active =
                scope === item.scope;

              return (

                <a
                  key={item.scope}
                  href={scopeHref(item.scope)}
                  aria-current={
                    active
                      ? "page"
                      : undefined
                  }
                  className={
                    scopeLinkClass(active)
                  }
                >

                  <Icon
                    size={19}
                    className="shrink-0"
                    aria-hidden="true"
                  />

                  {item.label}

                </a>

              );

            })}

          </nav>


          {/* DYNAMIC COLLECTION SELECTOR */}

          <div className="space-y-3 border-t border-[#35303f] pt-5">

            <h3 className="text-sm font-semibold text-gray-300">

              Individual Research Collections

            </h3>

            {collections === null ? (

              <p
                role="alert"
                className="text-sm text-red-300"
              >

                Collections could not be loaded.
                Refresh the page.

              </p>

            ) : collections.length === 0 ? (

              <p className="text-sm text-gray-400">

                No collections are configured.

              </p>

            ) : (

              <nav
                aria-label="Collection ordering sections"
                className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
              >

                {collections.map(
                  (collection) => {

                    const active =
                      scope === "collection" &&
                      collection.id.toLowerCase() ===
                      collectionId;

                    return (

                      <a
                        key={collection.id}
                        href={scopeHref(
                          "collection",
                          collection.id
                        )}
                        aria-current={
                          active
                            ? "page"
                            : undefined
                        }
                        className={
                          scopeLinkClass(active)
                        }
                      >

                        <Layers
                          size={18}
                          className="shrink-0 text-purple-400"
                          aria-hidden="true"
                        />

                        <span className="min-w-0 flex-1 break-words">

                          {collection.name}

                        </span>

                        {!collection.published && (

                          <span className="text-xs text-gray-400">

                            Hidden

                          </span>

                        )}

                      </a>

                    );

                  }
                )}

              </nav>

            )}

          </div>

        </section>


        {/* SELECTED ORDERING EDITOR */}

        {!validSelection ? (

          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[#71303f] bg-[#371c23] p-4 text-sm text-red-300"
          >

            <AlertCircle
              size={20}
              className="shrink-0"
              aria-hidden="true"
            />

            <p>

              Select an available collection
              from the sections above.

            </p>

          </div>

        ) : items === null ? (

          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[#71303f] bg-[#371c23] p-4 text-sm text-red-300"
          >

            <AlertCircle
              size={20}
              className="shrink-0"
              aria-hidden="true"
            />

            <p>

              The current display order could
              not be retrieved. Refresh the
              page before making changes.

            </p>

          </div>

        ) : (

          <ProductDisplayOrderEditor

            key={`${scope}-${collectionId ?? "none"}`}

            scope={scope}

            collectionName={
              selectedCollection?.name
            }

            items={items}

            saveOrderAction={saveOrderAction}

          />

        )}


        {/* IMPLEMENTATION NOTICE */}

        <footer className="border-t border-[#35303f] py-4 text-xs leading-relaxed text-gray-400">

          Saved positions are stored independently
          for each section. Ordering does not modify
          product pricing, stock, collection membership
          or publication status. Storefront display
          integration is being completed separately.

        </footer>

      </div>

    </main>

  );

}
