import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, AlertCircle } from "lucide-react";

import { getAdminSession } from
  "@/lib/supabase/admin-server";

import ProductDeletionPanel from
  "@/components/admin/ProductDeletionPanel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Delete Product",
  robots: {
    index: false,
    follow: false,
  },
};

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

interface ProductIdentity {
  id: string;
  code: string;
  name: string;
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export default async function DeleteProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAdminSession();

  if (!session) {
    redirect("/admin/login");
  }

  if (
    session.role !== "owner" ||
    !session.mfaVerified
  ) {
    redirect("/admin");
  }

  const { id } = await params;

  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const productId = id.toLowerCase();

  let product: ProductIdentity | null = null;
  let catalogAvailable = false;

  try {
    const { data, error } =
      await session.supabase.rpc(
        "pl_admin_get_catalog_products"
      );

    if (!error && Array.isArray(data)) {
      const seen = new Set<string>();

      let valid = true;

      for (const row of data) {
        if (
          !isRecord(row) ||
          typeof row.product_id !== "string" ||
          !UUID_PATTERN.test(row.product_id) ||
          typeof row.product_code !== "string" ||
          !row.product_code.trim() ||
          typeof row.name !== "string" ||
          !row.name.trim()
        ) {
          valid = false;
          break;
        }

        const rowId = row.product_id.toLowerCase();

        if (seen.has(rowId)) {
          valid = false;
          break;
        }

        seen.add(rowId);

        if (rowId === productId) {
          product = {
            id: rowId,
            code: row.product_code,
            name: row.name,
          };
        }
      }

      catalogAvailable = valid;
    }
  } catch {
    catalogAvailable = false;
  }

  return (
    <main className="min-h-screen px-4 py-6 text-gray-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl space-y-6">

        <Link
          href="/admin/products"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#35303f] bg-[#1c1923] px-4 py-2 text-sm text-purple-300"
        >
          <ArrowLeft size={17} />
          Back to Products
        </Link>

        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">
            Catalog Management
          </p>

          <h1 className="text-2xl font-bold sm:text-3xl">
            {catalogAvailable && product
              ? "Delete Product"
              : "Product Deletion Status"}
          </h1>
        </header>

        {!catalogAvailable ? (
          <section
            role="alert"
            className="space-y-3 rounded-xl border border-amber-500/30 bg-[#18181F] p-5"
          >
            <div className="flex items-center gap-2 text-amber-300">
              <AlertCircle size={20} />
              <h2 className="font-semibold">
                Product information unavailable
              </h2>
            </div>

            <p className="text-sm text-gray-400">
              The catalog could not be verified.
              Product deletion is unavailable until
              the catalog can be retrieved successfully.
            </p>

            <a
              href={`/admin/products/delete/${productId}`}
              className="inline-flex min-h-11 items-center rounded-lg border border-[#494951] px-4 py-2 text-sm text-purple-300"
            >
              Refresh Page
            </a>
          </section>
        ) : (
          <ProductDeletionPanel
            key={productId}
            productId={productId}
            product={product}
          />
        )}

      </div>
    </main>
  );
}
