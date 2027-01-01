import type { ReactNode } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { getAdminSession } from "@/lib/supabase/admin-server";

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export default async function ProductEditorLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getAdminSession();

  const authorized =
    session?.role === "owner" &&
    session.mfaVerified === true &&
    UUID_PATTERN.test(id);

  return (
    <>
      {children}

      {authorized && (
        <div className="px-4 pb-8 sm:px-6 lg:px-8">
          <section
            id="delete-product"
            className="mx-auto max-w-6xl space-y-4 rounded-xl border border-red-500/30 bg-[#18181F] p-5 text-gray-100"
          >
            <h2 className="flex items-center gap-2 text-lg font-semibold text-red-300">
              <Trash2 size={20} aria-hidden="true" />
              Delete Product
            </h2>

            <p className="text-sm leading-relaxed text-gray-400">
              Permanently remove this product and its
              associated catalog information and images.
              This action cannot be undone.
            </p>

            <p className="text-xs leading-relaxed text-gray-400">
              Use Hide Product instead if you only want
              to temporarily remove it from the storefront.
              Products with protected records cannot be
              permanently deleted.
            </p>

            <Link
              href={`/admin/products/delete/${id.toLowerCase()}`}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/20 sm:w-auto"
            >
              <Trash2 size={17} aria-hidden="true" />
              Delete Product
            </Link>
          </section>
        </div>
      )}
    </>
  );
}
