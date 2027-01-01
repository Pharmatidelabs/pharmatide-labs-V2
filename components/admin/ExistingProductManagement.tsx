import type { Metadata } from "next";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import {
  ShieldCheck,
  Package,
  PackageX,
  Layers,
  ShoppingBag,
  Settings,
  LogOut,
  DollarSign,
  Trash2,
} from "lucide-react";

import { getAdminSession } from "@/lib/supabase/admin-server";
import { adminSignOut } from "@/app/admin/actions";
import { AdminMfa } from "@/components/admin/AdminMfa";

import OwnerPriceReview from "@/components/admin/OwnerPriceReview";
import ProductContentPanel from "@/components/admin/ProductContentPanel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Administrative Dashboard",
  robots: {
    index: false,
    follow: false,
  },
};

// =================================================
// TYPES
// =================================================

interface Overview {
  success: true;

  catalog: {
    total_products: number;
    published_products: number;
    unpublished_products: number;
    total_variants: number;
    total_collections: number;
  };

  sandbox: {
    retained_demo_orders: number;
  };

  commerce: {
    currency: string;
    live_checkout_enabled: boolean;
    external_attribution_enabled: boolean;
    shipping_base_cents: number;
    local_pickup_enabled: boolean;
    free_shipping_enabled: boolean;
    free_shipping_threshold_cents: number | null;
    discounts_enabled: boolean;
  };

  generated_at: string;
}

interface ProductRecord {
  variantId: string;
  productName: string;
  sku: string;
  wholesaleCostCents: number | null;
  actualQuantity: number | null;
  reservedQuantity: number;
  availableQuantity: number | null;
}

interface PriceRecord {
  sku: string;
  name: string;
  priceCents: number;
}

interface CatalogProduct {
  productId: string;
  productCode: string;
  name: string;
  published: boolean;
  variantIds: string[];
}

interface AdminPageProps {
  searchParams: Promise<{
    cost?: string | string[];
    inventory?: string | string[];
    removal?: string | string[];
  }>;
}

// =================================================
// CONSTANTS AND VALIDATION
// =================================================

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const MAX_INTEGER = 2147483647;

const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function money(cents: number) {
  return formatter.format(cents / 100);
}

function isInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_INTEGER
  );
}

function isNullableInteger(
  value: unknown
): value is number | null {
  return value === null || isInteger(value);
}

function parseQuantity(
  value: FormDataEntryValue | null
): number | undefined {
  if (
    typeof value !== "string" ||
    !/^\d{1,10}$/.test(value)
  ) {
    return undefined;
  }

  const quantity = Number(value);

  return isInteger(quantity)
    ? quantity
    : undefined;
}

// =================================================
// PRODUCT AND INVENTORY RECORD VALIDATION
// =================================================

function parseProductRecords(
  data: unknown
): ProductRecord[] | null {
  if (!Array.isArray(data)) {
    return null;
  }

  const records: ProductRecord[] = [];
  const seenIds = new Set<string>();
  const seenSkus = new Set<string>();

  for (const item of data) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      return null;
    }

    const row = item as Record<string, unknown>;

    if (
      typeof row.variant_id !== "string" ||
      !UUID_PATTERN.test(row.variant_id) ||
      typeof row.product_name !== "string" ||
      !row.product_name.trim() ||
      typeof row.sku !== "string" ||
      !row.sku.trim() ||
      !isNullableInteger(row.wholesale_cost_cents) ||
      !isNullableInteger(row.actual_quantity) ||
      !isInteger(row.reserved_quantity) ||
      !isNullableInteger(row.available_quantity) ||
      seenIds.has(row.variant_id) ||
      seenSkus.has(row.sku)
    ) {
      return null;
    }

    if (
      row.actual_quantity === null
        ? row.reserved_quantity !== 0 ||
          row.available_quantity !== null
        : row.reserved_quantity > row.actual_quantity ||
          row.available_quantity !==
            row.actual_quantity - row.reserved_quantity
    ) {
      return null;
    }

    seenIds.add(row.variant_id);
    seenSkus.add(row.sku);

    records.push({
      variantId: row.variant_id,
      productName: row.product_name,
      sku: row.sku,
      wholesaleCostCents: row.wholesale_cost_cents,
      actualQuantity: row.actual_quantity,
      reservedQuantity: row.reserved_quantity,
      availableQuantity: row.available_quantity,
    });
  }

  return records;
}

// =================================================
// PRICE RECORD VALIDATION
// =================================================

function parsePriceRecords(
  data: unknown
): PriceRecord[] | null {
  if (!Array.isArray(data)) {
    return null;
  }

  const records: PriceRecord[] = [];
  const seen = new Set<string>();

  for (const item of data) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      return null;
    }

    const row = item as Record<string, unknown>;

    if (
      typeof row.sku !== "string" ||
      !row.sku.trim() ||
      !isInteger(row.price_cents) ||
      row.price_cents === 0 ||
      seen.has(row.sku)
    ) {
      return null;
    }

    seen.add(row.sku);

    records.push({
      sku: row.sku,
      name: row.sku,
      priceCents: row.price_cents,
    });
  }

  return records.sort(
    (a, b) => a.sku.localeCompare(b.sku)
  );
}

// =================================================
// CATALOG RECORD VALIDATION
// =================================================

function parseCatalogProducts(
  data: unknown
): CatalogProduct[] | null {
  if (!Array.isArray(data)) {
    return null;
  }

  const products: CatalogProduct[] = [];
  const seenProducts = new Set<string>();
  const seenVariants = new Set<string>();

  for (const item of data) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      return null;
    }

    const row = item as Record<string, unknown>;

    if (
      typeof row.product_id !== "string" ||
      !UUID_PATTERN.test(row.product_id) ||
      seenProducts.has(row.product_id) ||
      typeof row.product_code !== "string" ||
      !row.product_code.trim() ||
      typeof row.name !== "string" ||
      !row.name.trim() ||
      typeof row.published !== "boolean" ||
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
      productId: row.product_id,
      productCode: row.product_code,
      name: row.name,
      published: row.published,
      variantIds,
    });
  }

  return products;
}

// =================================================
// REQUIRE AUTHORIZED OWNER SESSION
// =================================================

async function requireOwner() {
  const session = await getAdminSession();

  if (
    !session ||
    !session.mfaVerified ||
    String(session.role) !== "owner"
  ) {
    redirect("/admin");
  }

  return session;
}

// =================================================
// REFRESH STOREFRONT AFTER PRODUCT CHANGES
// =================================================

function refreshStorefront() {
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath("/products/[slug]", "page");
  revalidatePath("/cart");
}

// =================================================
// SAVE WHOLESALE COST
// =================================================

async function saveWholesaleCost(
  formData: FormData
) {
  "use server";

  const session = await requireOwner();

  const variantId = formData.get("variantId");
  const rawCost = formData.get("wholesaleCost");

  if (
    typeof variantId !== "string" ||
    !UUID_PATTERN.test(variantId) ||
    typeof rawCost !== "string"
  ) {
    redirect("/admin?cost=invalid#product-costs");
  }

  const value = rawCost.trim();

  if (
    value.length > 13 ||
    !/^\d+(\.\d{1,2})?$/.test(value)
  ) {
    redirect("/admin?cost=invalid#product-costs");
  }

  const [whole, fraction = ""] = value.split(".");

  const cents =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  if (!isInteger(cents)) {
    redirect("/admin?cost=invalid#product-costs");
  }

  let saved = false;

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_set_product_cost",
        {
          p_variant_id: variantId,
          p_cost_cents: cents,
        }
      );

    saved = !error && data === true;
  } catch {
    saved = false;
  }

  if (!saved) {
    redirect("/admin?cost=error#product-costs");
  }

  revalidatePath("/admin");

  redirect("/admin?cost=saved#product-costs");
}

// =================================================
// SAVE INVENTORY QUANTITY
// =================================================

async function saveInventoryQuantity(
  formData: FormData
) {
  "use server";

  const session = await requireOwner();

  const variantId = formData.get("variantId");
  const rawExpected = formData.get("expectedQuantity");
  const rawReason = formData.get("adjustmentReason");

  const quantity = parseQuantity(
    formData.get("inventoryQuantity")
  );

  const expectedQuantity =
    rawExpected === "unconfigured"
      ? null
      : parseQuantity(rawExpected);

  if (
    typeof variantId !== "string" ||
    !UUID_PATTERN.test(variantId) ||
    quantity === undefined ||
    expectedQuantity === undefined ||
    typeof rawReason !== "string" ||
    rawReason.trim().length === 0 ||
    rawReason.trim().length > 1000
  ) {
    redirect("/admin?inventory=invalid#product-costs");
  }

  let status = "error";

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_set_inventory_quantity",
        {
          p_variant_id: variantId,
          p_quantity: quantity,
          p_expected_quantity: expectedQuantity,
          p_reason: rawReason.trim(),
        }
      );

    if (!error && data === true) {
      status = "saved";
    } else if (
      error?.message.includes(
        "INVENTORY_CHANGED_REFRESH_REQUIRED"
      )
    ) {
      status = "conflict";
    } else if (
      error?.message.includes(
        "QUANTITY_BELOW_RESERVED_STOCK"
      )
    ) {
      status = "reserved";
    }
  } catch {
    status = "error";
  }

  if (status === "saved") {
    refreshStorefront();
  } else {
    revalidatePath("/admin");
  }

  redirect(
    `/admin?inventory=${status}#product-costs`
  );
}

// =================================================
// REMOVE PRODUCT FROM STOREFRONT
// =================================================

async function removeProduct(
  formData: FormData
) {
  "use server";

  const session = await requireOwner();

  const productId = formData.get("productId");
  const confirmed = formData.get("confirmed");

  if (
    typeof productId !== "string" ||
    !UUID_PATTERN.test(productId) ||
    confirmed !== "yes"
  ) {
    redirect("/admin?removal=invalid#product-costs");
  }

  let removed = false;

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_remove_catalog_product",
        {
          p_product_id: productId,
        }
      );

    removed = !error && data === true;
  } catch {
    removed = false;
  }

  if (!removed) {
    redirect("/admin?removal=error#product-costs");
  }

  refreshStorefront();

  redirect("/admin?removal=removed#product-costs");
}

// =================================================
// STATUS COMPONENT
// =================================================

function StatusRow({
  label,
  enabled,
}: {
  label: string;
  enabled: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm text-gray-300">
        {label}
      </span>

      <span
        className={
          enabled
            ? "text-sm text-green-300"
            : "text-sm text-gray-400"
        }
      >
        {enabled ? "Enabled" : "Disabled"}
      </span>
    </div>
  );
}

// =================================================
// FEEDBACK COMPONENT
// =================================================

function Feedback({
  message,
  success,
}: {
  message: string;
  success: boolean;
}) {
  return (
    <p
      role={success ? "status" : "alert"}
      className={
        success
          ? "rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-sm text-green-300"
          : "rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
      }
    >
      {message}
    </p>
  );
}

// =================================================
// INVENTORY MANAGEMENT COMPONENT
// =================================================

function InventoryForm({
  product,
}: {
  product: ProductRecord;
}) {
  return (
    <section className="space-y-4 border-t border-[#30233e] pt-4">

      <h4 className="text-sm font-semibold text-purple-300">
        Inventory Management
      </h4>

      <div className="grid grid-cols-3 gap-2">

        {[
          {
            label: "On Hand",
            value: product.actualQuantity,
          },
          {
            label: "Reserved",
            value: product.reservedQuantity,
          },
          {
            label: "Available",
            value: product.availableQuantity,
          },
        ].map((metric) => (
          <div
            key={metric.label}
            className="min-w-0 rounded-lg bg-[#171021] p-2.5"
          >
            <p className="break-words text-[11px] text-gray-400">
              {metric.label}
            </p>

            <p className="mt-2 break-all text-lg font-semibold tabular-nums">
              {metric.value ?? "Unset"}
            </p>
          </div>
        ))}

      </div>

      {product.availableQuantity === 0 ? (

        <div className="flex items-center gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-sm font-semibold text-red-300">

          <PackageX
            size={18}
            className="shrink-0"
            aria-hidden="true"
          />

          Out of Stock

        </div>

      ) : product.availableQuantity === null ? (

        <p className="text-xs text-gray-400">
          Inventory has not been configured.
        </p>

      ) : (

        <p className="text-xs font-medium text-green-300">
          {product.availableQuantity} units available in inventory.
        </p>

      )}

      <form
        action={saveInventoryQuantity}
        className="space-y-3"
      >

        <input
          type="hidden"
          name="variantId"
          value={product.variantId}
        />

        <input
          type="hidden"
          name="expectedQuantity"
          value={
            product.actualQuantity === null
              ? "unconfigured"
              : String(product.actualQuantity)
          }
        />

        <label
          htmlFor={`inventory-${product.variantId}`}
          className="block text-sm font-medium text-gray-300"
        >
          New Total Inventory
        </label>

        <input
          key={`${product.variantId}-${product.actualQuantity}`}
          id={`inventory-${product.variantId}`}
          name="inventoryQuantity"
          type="number"
          inputMode="numeric"
          min={product.reservedQuantity}
          max={MAX_INTEGER}
          step={1}
          required
          defaultValue={product.actualQuantity ?? ""}
          className="min-h-12 w-full min-w-0 rounded-xl border border-[#493064] bg-[#09070d] px-4 text-base text-white focus-visible:ring-2 focus-visible:ring-purple-400"
        />

        <p className="text-xs leading-relaxed text-gray-400">
          Enter the new total tracked quantity,
          not the number of additional units.
          Set the quantity to zero to mark this
          variant as out of stock when no units
          are reserved.
        </p>

        <label
          htmlFor={`reason-${product.variantId}`}
          className="block text-sm font-medium text-gray-300"
        >
          Adjustment Reason
        </label>

        <textarea
          id={`reason-${product.variantId}`}
          name="adjustmentReason"
          required
          maxLength={1000}
          rows={2}
          placeholder="Restock, stock correction, damaged inventory..."
          className="w-full min-w-0 rounded-xl border border-[#493064] bg-[#09070d] p-3 text-base text-white focus-visible:ring-2 focus-visible:ring-purple-400"
        />

        <button
          type="submit"
          className="min-h-12 w-full rounded-xl bg-[#7544ce] px-4 py-3 text-sm font-semibold text-white hover:bg-[#8758dd] focus-visible:ring-2 focus-visible:ring-purple-300"
        >
          Save Inventory
        </button>

      </form>

    </section>
  );
}

// =================================================
// PRODUCT REMOVAL COMPONENT
// =================================================

function RemoveProductForm({
  catalogProduct,
}: {
  catalogProduct: CatalogProduct | null;
}) {
  if (!catalogProduct) {
    return (
      <p className="border-t border-[#30233e] pt-4 text-xs text-gray-400">
        Product removal is temporarily unavailable.
      </p>
    );
  }

  if (!catalogProduct.published) {
    return (
      <div className="space-y-2 border-t border-[#30233e] pt-4">

        <p className="text-sm font-semibold text-gray-400">
          Not displayed on storefront
        </p>

        <p className="text-xs leading-relaxed text-gray-500">
          Product and inventory records are retained.
        </p>

      </div>
    );
  }

  return (
    <section className="border-t border-[#30233e] pt-4">

      <details>

        <summary className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/30 px-4 py-3 text-sm font-semibold text-red-300 hover:bg-red-500/10">

          <Trash2
            size={17}
            aria-hidden="true"
          />

          Remove Product

        </summary>

        <form
          action={removeProduct}
          className="mt-4 space-y-4 rounded-xl border border-red-500/20 bg-red-500/5 p-4"
        >

          <input
            type="hidden"
            name="productId"
            value={catalogProduct.productId}
          />

          <p className="break-words text-sm font-semibold text-red-300">
            Remove {catalogProduct.name}?
          </p>

          <p className="text-xs leading-relaxed text-gray-400">
            This removes the entire product and
            all its variants from the storefront.
            Existing inventory, pricing and
            historical records are preserved.
          </p>

          <label className="flex min-h-11 items-start gap-3 text-sm text-gray-300">

            <input
              type="checkbox"
              name="confirmed"
              value="yes"
              required
              className="mt-1 h-5 w-5 shrink-0 accent-red-600"
            />

            <span>
              I confirm that this product should
              be removed from the storefront.
            </span>

          </label>

          <button
            type="submit"
            className="min-h-12 w-full rounded-xl bg-red-900 px-4 py-3 text-sm font-semibold text-white hover:bg-red-800"
          >
            Confirm Remove Product
          </button>

        </form>

      </details>

    </section>
  );
}

// =================================================
// PRODUCT MANAGEMENT CARD
// =================================================

function ProductCard({
  product,
  retailPrice,
  catalogProduct,
}: {
  product: ProductRecord;
  retailPrice: number | null;
  catalogProduct: CatalogProduct | null;
}) {
  const wholesaleCost = product.wholesaleCostCents;

  const grossProfit =
    retailPrice !== null &&
    wholesaleCost !== null
      ? retailPrice - wholesaleCost
      : null;

  const grossMargin =
    grossProfit !== null &&
    retailPrice !== null &&
    retailPrice > 0
      ? grossProfit / retailPrice * 100
      : null;

  return (
    <article className="min-w-0 space-y-4 rounded-xl border border-[#493064] bg-[#110d19] p-4">

      <div className="space-y-1">

        <h3 className="break-words font-semibold text-white">
          {product.productName}
        </h3>

        <p className="break-all text-xs text-gray-400">
          {product.sku}
        </p>

      </div>

      <div className="flex flex-wrap justify-between gap-2 border-b border-[#30233e] pb-3 text-sm">

        <span className="text-gray-400">
          Approved Retail Price
        </span>

        <span className="font-semibold text-purple-300">
          {retailPrice !== null
            ? money(retailPrice)
            : "Pending review"}
        </span>

      </div>

      <form
        action={saveWholesaleCost}
        className="space-y-3"
      >

        <input
          type="hidden"
          name="variantId"
          value={product.variantId}
        />

        <label
          htmlFor={`cost-${product.variantId}`}
          className="block text-sm font-medium text-gray-300"
        >
          Wholesale Cost Per Item
        </label>

        <div className="flex min-w-0 items-center rounded-xl border border-[#493064] bg-[#09070d]">

          <span className="px-3 text-gray-400">
            $
          </span>

          <input
            key={`${product.variantId}-${wholesaleCost}`}
            id={`cost-${product.variantId}`}
            name="wholesaleCost"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            required
            maxLength={13}
            pattern="[0-9]+([.][0-9]{1,2})?"
            defaultValue={
              wholesaleCost !== null
                ? (wholesaleCost / 100).toFixed(2)
                : ""
            }
            placeholder="Enter actual cost"
            className="min-h-12 w-full min-w-0 rounded-xl bg-transparent px-2 text-base text-white focus-visible:ring-2 focus-visible:ring-purple-400"
          />

        </div>

        <button
          type="submit"
          className="min-h-12 w-full rounded-xl border border-purple-500 px-4 py-3 text-sm font-semibold text-purple-300 hover:bg-purple-500/10"
        >
          Save Wholesale Cost
        </button>

      </form>

      <div className="grid grid-cols-2 gap-3">

        <div className="min-w-0 space-y-2 rounded-lg bg-[#171021] p-3">

          <p className="text-xs text-gray-400">
            Gross Profit Per Unit
          </p>

          <p
            className={
              grossProfit === null
                ? "text-sm text-gray-400"
                : grossProfit < 0
                  ? "break-words text-lg font-semibold text-red-300"
                  : "break-words text-lg font-semibold text-green-300"
            }
          >
            {grossProfit !== null
              ? money(grossProfit)
              : "Not calculated"}
          </p>

        </div>

        <div className="min-w-0 space-y-2 rounded-lg bg-[#171021] p-3">

          <p className="text-xs text-gray-400">
            Gross Margin
          </p>

          <p
            className={
              grossMargin === null
                ? "text-sm text-gray-400"
                : grossMargin < 0
                  ? "break-words text-lg font-semibold text-red-300"
                  : "break-words text-lg font-semibold text-purple-300"
            }
          >
            {grossMargin !== null
              ? `${grossMargin.toFixed(1)}%`
              : "Not calculated"}
          </p>

        </div>

      </div>

      <InventoryForm product={product} />

      <RemoveProductForm
        catalogProduct={catalogProduct}
      />

    </article>
  );
}

// =================================================
// MAIN ADMINISTRATIVE DASHBOARD
// =================================================

export default async function AdminPage({
  searchParams,
}: AdminPageProps) {
  const session = await getAdminSession();

  if (!session) {
    redirect("/admin/login");
  }

  // =================================================
  // MFA VERIFICATION
  // =================================================

  if (!session.mfaVerified) {
    const { data, error } =
      await session.supabase.auth.mfa.listFactors();

    if (error || !data) {
      return (
        <main className="min-h-screen bg-[#09070d] p-8 text-white">

          <p>
            Authenticator service unavailable.
          </p>

          <form
            action={adminSignOut}
            className="mt-5"
          >
            <button type="submit">
              Sign Out
            </button>
          </form>

        </main>
      );
    }

    const factors = data.all
      .filter(
        (factor) =>
          factor.status === "verified" &&
          factor.factor_type === "totp"
      )
      .map((factor) => ({
        id: factor.id,
        name:
          factor.friendly_name ||
          "Authenticator",
      }));

    return (
      <main className="min-h-screen bg-[#09070d] px-4 py-12 text-white">

        <div className="mx-auto max-w-lg space-y-5">

          <p className="text-sm font-semibold text-purple-400">
            PHARMATIDE LABS ADMINISTRATION
          </p>

          <AdminMfa
            factors={factors}
            enrollmentBlocked={
              data.all.some(
                (factor) =>
                  factor.status === "verified"
              )
            }
          />

        </div>

      </main>
    );
  }

  // =================================================
  // LOAD AUTHORIZED ADMIN OVERVIEW
  // =================================================

  const { data, error } =
    await session.supabase.rpc(
      "pl_admin_overview"
    );

  if (error || data?.success !== true) {
    return (
      <main className="min-h-screen bg-[#09070d] p-8 text-white">

        <p>
          Administrative data unavailable.
        </p>

        <form
          action={adminSignOut}
          className="mt-5"
        >
          <button type="submit">
            Sign Out
          </button>
        </form>

      </main>
    );
  }

  const overview = data as Overview;

  const isOwner =
    String(session.role) === "owner";

  const query = await searchParams;

  const costStatus =
    typeof query.cost === "string"
      ? query.cost
      : null;

  const inventoryStatus =
    typeof query.inventory === "string"
      ? query.inventory
      : null;

  const removalStatus =
    typeof query.removal === "string"
      ? query.removal
      : null;

  let products: ProductRecord[] | null = null;

  let priceRecords: PriceRecord[] | null = null;

  let catalogProducts: CatalogProduct[] | null = null;

  // =================================================
  // LOAD OWNER PRODUCT RECORDS
  // =================================================

  if (isOwner) {
    const results =
      await Promise.allSettled([

        session.supabase.rpc(
          "pl_admin_get_product_costs"
        ),

        session.supabase.rpc(
          "pl_get_public_prices"
        ),

        session.supabase.rpc(
          "pl_admin_get_catalog_products"
        ),

      ]);

    const costResult = results[0];

    if (
      costResult.status === "fulfilled" &&
      !costResult.value.error
    ) {
      products = parseProductRecords(
        costResult.value.data
      );
    }

    const priceResult = results[1];

    if (
      priceResult.status === "fulfilled" &&
      !priceResult.value.error
    ) {
      priceRecords = parsePriceRecords(
        priceResult.value.data
      );
    }

    const catalogResult = results[2];

    if (
      catalogResult.status === "fulfilled" &&
      !catalogResult.value.error
    ) {
      catalogProducts = parseCatalogProducts(
        catalogResult.value.data
      );
    }
  }

  const catalogByVariant =
    new Map<string, CatalogProduct>();

  for (const product of catalogProducts ?? []) {
    for (const variantId of product.variantIds) {
      catalogByVariant.set(
        variantId,
        product
      );
    }
  }

  const prices = new Map(
    (priceRecords ?? []).map(
      (record) => [
        record.sku,
        record.priceCents,
      ] as const
    )
  );

  const names = new Map(
    (products ?? []).map(
      (record) => [
        record.sku,
        record.productName,
      ] as const
    )
  );

  const worksheetRecords =
    (priceRecords ?? []).map((record) => ({
      ...record,
      name:
        names.get(record.sku) ??
        record.sku,
    }));

  // =================================================
  // INVENTORY AND PRODUCT METRICS
  // =================================================

  const configuredCosts =
    products?.filter(
      (product) =>
        product.wholesaleCostCents !== null
    ).length ?? 0;

  const configuredInventory =
    products?.filter(
      (product) =>
        product.actualQuantity !== null
    ).length ?? 0;

  const totalOnHand =
    products?.reduce(
      (sum, product) =>
        sum + (product.actualQuantity ?? 0),
      0
    ) ?? 0;

  const totalReserved =
    products?.reduce(
      (sum, product) =>
        sum + product.reservedQuantity,
      0
    ) ?? 0;

  const totalAvailable =
    products?.reduce(
      (sum, product) =>
        sum + (product.availableQuantity ?? 0),
      0
    ) ?? 0;

  const outOfStock =
    products?.filter(
      (product) =>
        product.availableQuantity === 0
    ).length ?? 0;

  const displayedProducts =
    products?.filter(
      (product) =>
        catalogByVariant.get(
          product.variantId
        )?.published !== false
    ) ?? [];

  const removedProducts =
    products?.filter(
      (product) =>
        catalogByVariant.get(
          product.variantId
        )?.published === false
    ) ?? [];

  // =================================================
  // SHIPPING CONFIGURATION VALIDATION
  // =================================================

  const shippingConfigurationValid =
    overview.commerce.currency === "USD" &&
    isInteger(
      overview.commerce.shipping_base_cents
    ) &&
    typeof overview.commerce.free_shipping_enabled ===
      "boolean" &&
    (
      overview.commerce.free_shipping_threshold_cents === null ||
      (
        isInteger(
          overview.commerce.free_shipping_threshold_cents
        ) &&
        overview.commerce.free_shipping_threshold_cents > 0
      )
    ) &&
    (
      !overview.commerce.free_shipping_enabled ||
      overview.commerce.free_shipping_threshold_cents !== null
    );

  const metrics = [
    {
      label: "Catalog Products",
      value: overview.catalog.total_products,
      icon: Package,
    },
    {
      label: "Published Products",
      value: overview.catalog.published_products,
      icon: Package,
    },
    {
      label: "Unpublished Products",
      value: overview.catalog.unpublished_products,
      icon: Package,
    },
    {
      label: "Product Variants",
      value: overview.catalog.total_variants,
      icon: Layers,
    },
    {
      label: "Collections",
      value: overview.catalog.total_collections,
      icon: Layers,
    },
    {
      label: "Retained Demo Orders",
      value: overview.sandbox.retained_demo_orders,
      icon: ShoppingBag,
    },
  ];

  // =================================================
  // ADMIN FEEDBACK MESSAGES
  // =================================================

  const costMessages: Record<string, string> = {
    saved:
      "Wholesale cost saved successfully.",
    invalid:
      "Enter a valid nonnegative wholesale cost.",
    error:
      "Wholesale cost could not be saved.",
  };

  const inventoryMessages: Record<string, string> = {
    saved:
      "Inventory quantity saved successfully.",
    invalid:
      "Enter a valid whole-number quantity and adjustment reason.",
    conflict:
      "Inventory changed since this page was loaded. Review the current quantity and try again.",
    reserved:
      "Inventory cannot be reduced below reserved stock.",
    error:
      "Inventory could not be saved. Please try again.",
  };

  const removalMessages: Record<string, string> = {
    removed:
      "Product removed from the published catalog. Historical records have been preserved.",
    invalid:
      "Confirm product removal before continuing.",
    error:
      "Product removal failed. Please try again.",
  };

  // =================================================
  // DASHBOARD RENDERING
  // =================================================

  return (
    <main className="min-h-screen bg-[#09070d] px-4 py-8 text-white sm:px-8">

      <div className="mx-auto max-w-6xl space-y-8">

        {/* ADMIN HEADER */}

        <header className="flex flex-wrap items-center justify-between gap-5">

          <div className="space-y-2">

            <p className="text-sm font-semibold text-purple-400">
              PHARMATIDE LABS ADMINISTRATION
            </p>

            <h1 className="text-3xl font-bold">
              Dashboard
            </h1>

            <div className="flex items-center gap-2 text-sm text-green-300">

              <ShieldCheck size={17} />

              MFA verified · {session.role}

            </div>

          </div>

          <form action={adminSignOut}>

            <button
              type="submit"
              className="flex min-h-11 items-center gap-2 rounded-xl border border-[#493064] px-4 py-3 text-sm text-gray-300"
            >
              <LogOut size={17} />
              Sign Out
            </button>

          </form>

        </header>

        {/* CATALOG METRICS */}

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">

          {metrics.map((metric) => {
            const Icon = metric.icon;

            return (
              <article
                key={metric.label}
                className="min-w-0 space-y-3 rounded-2xl border border-[#493064] bg-[#171021] p-4"
              >

                <Icon
                  size={24}
                  className="text-purple-400"
                />

                <p className="break-words text-sm text-gray-400">
                  {metric.label}
                </p>

                <p className="text-3xl font-bold">
                  {metric.value}
                </p>

              </article>
            );
          })}

        </section>

        {/* OWNER PRODUCT MANAGEMENT */}

        {isOwner && (

          <section
            id="product-costs"
            className="min-w-0 scroll-mt-24 space-y-5 rounded-2xl border border-[#493064] bg-[#171021] p-4 sm:p-6"
          >

            <div className="flex items-center gap-3">

              <DollarSign
                size={24}
                className="text-purple-400"
              />

              <h2 className="text-xl font-bold">
                Product Information
              </h2>

            </div>

            <p className="text-sm leading-relaxed text-gray-400">
              Manage wholesale costs, tracked
              inventory, product removal and
              profitability. Inventory changes
              are recorded automatically in
              the audit history.
            </p>

            {costStatus &&
              Object.prototype.hasOwnProperty.call(
                costMessages,
                costStatus
              ) && (

                <Feedback
                  message={costMessages[costStatus]}
                  success={costStatus === "saved"}
                />

              )}

            {inventoryStatus &&
              Object.prototype.hasOwnProperty.call(
                inventoryMessages,
                inventoryStatus
              ) && (

                <Feedback
                  message={inventoryMessages[inventoryStatus]}
                  success={inventoryStatus === "saved"}
                />

              )}

            {removalStatus &&
              Object.prototype.hasOwnProperty.call(
                removalMessages,
                removalStatus
              ) && (

                <Feedback
                  message={removalMessages[removalStatus]}
                  success={removalStatus === "removed"}
                />

              )}

            {products === null ? (

              <p className="text-sm text-gray-400">
                Product information could not be retrieved.
              </p>

            ) : (

              <>

                {/* INVENTORY SUMMARY */}

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">

                  {[
                    {
                      label: "Product Variants",
                      value: products.length,
                    },
                    {
                      label: "Costs Configured",
                      value:
                        `${configuredCosts}/${products.length}`,
                    },
                    {
                      label: "Inventory Configured",
                      value:
                        `${configuredInventory}/${products.length}`,
                    },
                    {
                      label: "Tracked Units",
                      value: totalOnHand,
                    },
                    {
                      label: "Reserved Units",
                      value: totalReserved,
                    },
                    {
                      label: "Available Units",
                      value: totalAvailable,
                    },
                    {
                      label: "Out-of-Stock Variants",
                      value: outOfStock,
                    },
                  ].map((metric) => (

                    <div
                      key={metric.label}
                      className="min-w-0 rounded-xl border border-[#493064] bg-[#110d19] p-3"
                    >

                      <p className="break-words text-xs text-gray-400">
                        {metric.label}
                      </p>

                      <p className="mt-2 break-all text-2xl font-bold text-purple-300">
                        {metric.value}
                      </p>

                    </div>

                  ))}

                </div>

                {configuredInventory < products.length && (

                  <p className="text-xs text-gray-400">
                    Inventory totals include
                    configured records only.
                  </p>

                )}

                {priceRecords === null && (

                  <p className="text-sm text-gray-400">
                    Approved pricing could not be retrieved.
                  </p>

                )}

                {catalogProducts === null && (

                  <p
                    role="alert"
                    className="rounded-xl border border-amber-500/20 p-3 text-sm text-amber-300"
                  >
                    Product removal is temporarily
                    unavailable. Inventory and
                    wholesale management remain
                    available.
                  </p>

                )}

                {displayedProducts.length === 0 && (

                  <p className="rounded-xl border border-[#493064] p-4 text-sm text-gray-400">
                    No products are currently listed
                    in this section.
                  </p>

                )}

                {/* PRODUCT CARDS */}

                <div className="grid gap-4 lg:grid-cols-2">

                  {displayedProducts.map((product) => (

                    <ProductCard
                      key={product.variantId}
                      product={product}
                      retailPrice={
                        prices.get(product.sku) ??
                        null
                      }
                      catalogProduct={
                        catalogByVariant.get(
                          product.variantId
                        ) ?? null
                      }
                    />

                  ))}

                </div>

                {/* REMOVED AND UNPUBLISHED PRODUCTS */}

                {removedProducts.length > 0 && (

                  <details className="rounded-xl border border-[#493064] bg-[#110d19] p-4">

                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gray-400">

                      Removed / Unpublished Products
                      {" "}
                      ({removedProducts.length} variants)

                    </summary>

                    <p className="mt-3 text-xs leading-relaxed text-gray-400">
                      These records are retained for
                      historical and inventory
                      management purposes.
                    </p>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">

                      {removedProducts.map((product) => (

                        <ProductCard
                          key={product.variantId}
                          product={product}
                          retailPrice={
                            prices.get(product.sku) ??
                            null
                          }
                          catalogProduct={
                            catalogByVariant.get(
                              product.variantId
                            ) ?? null
                          }
                        />

                      ))}

                    </div>

                  </details>

                )}

              </>

            )}

            <p className="text-xs leading-relaxed text-gray-400">
              Gross profit and gross margin exclude
              advertising, shipping, payment fees,
              taxes and other operating expenses.
              Inventory quantities do not establish
              product publication or sales authorization.
            </p>

          </section>

        )}

        {/* PRODUCT CONTENT AND SEO EDITOR */}

        {isOwner && (

          <ProductContentPanel />

        )}

        {/* COMMERCE CONFIGURATION */}

        <section className="rounded-2xl border border-[#493064] bg-[#171021] p-4 sm:p-6">

          <div className="mb-4 flex items-center gap-3">

            <Settings
              size={24}
              className="text-purple-400"
            />

            <h2 className="text-xl font-bold">
              Commerce Configuration
            </h2>

          </div>

          <div className="divide-y divide-[#30233e]">

            <StatusRow
              label="Live Checkout"
              enabled={
                overview.commerce.live_checkout_enabled
              }
            />

            <StatusRow
              label="External Attribution"
              enabled={
                overview.commerce.external_attribution_enabled
              }
            />

            <StatusRow
              label="Local Pickup"
              enabled={
                overview.commerce.local_pickup_enabled
              }
            />

            <StatusRow
              label="Free Shipping"
              enabled={
                overview.commerce.free_shipping_enabled
              }
            />

            <StatusRow
              label="Discount Codes"
              enabled={
                overview.commerce.discounts_enabled
              }
            />

            <div className="flex justify-between gap-3 py-3 text-sm">

              <span className="text-gray-300">
                Base Shipping Rate
              </span>

              <span className="font-medium">
                {shippingConfigurationValid
                  ? money(
                      overview.commerce.shipping_base_cents
                    )
                  : "Unavailable"}
              </span>

            </div>

          </div>

        </section>

        {/* EXISTING PRICING WORKSHEET */}

        {isOwner && (

          <>

            {worksheetRecords.length > 0 &&
              shippingConfigurationValid ? (

                <OwnerPriceReview
                  records={worksheetRecords}
                  shippingBaseCents={
                    overview.commerce.shipping_base_cents
                  }
                  freeShippingEnabled={
                    overview.commerce.free_shipping_enabled
                  }
                  freeShippingThresholdCents={
                    overview.commerce.free_shipping_threshold_cents
                  }
                />

              ) : (

                <section className="space-y-3 rounded-xl border border-[#493064] bg-[#171021] p-5">

                  <h2 className="font-semibold">
                    Internal Pricing Review
                  </h2>

                  <p className="text-sm text-gray-400">
                    Approved pricing records or
                    shipping configuration could
                    not be retrieved.
                  </p>

                </section>

              )}

          </>

        )}

        {/* ADMIN ACCESS NOTICE */}

        <section className="space-y-3 rounded-xl border border-[#493064] p-5">

          <h2 className="font-semibold">
            Administrative Access
          </h2>

          <p className="text-sm leading-relaxed text-gray-400">
            Your account is explicitly authorized
            and protected by multi-factor
            authentication. Inventory, wholesale
            costs and product removal require
            an authorized owner session.
          </p>

          <p className="break-all text-xs text-gray-500">
            Data retrieved: {overview.generated_at}
          </p>

        </section>

      </div>

    </main>
  );
}
