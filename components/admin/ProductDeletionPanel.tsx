"use client";

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import Link from "next/link";

import {
  Trash2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Loader2,
  ArrowLeft,
} from "lucide-react";

import {
  deleteProductAction,
} from "@/app/admin/products/product-deletion-actions";

import {
  retryProductImageCleanupAction,
} from "@/app/admin/products/media-deletion-actions";

interface ProductIdentity {
  id: string;
  code: string;
  name: string;
}

interface ProductDeletionPanelProps {
  productId: string;
  product: ProductIdentity | null;
}

interface StatusMessage {
  type: "success" | "warning" | "error";
  text: string;
}

const secondaryButton =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg border border-[#494951] " +
  "bg-[#22222B] px-4 py-2 text-sm font-medium " +
  "text-gray-200 hover:bg-[#34343F] " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const dangerButton =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg bg-red-700 px-4 py-2 " +
  "text-sm font-semibold text-white " +
  "hover:bg-red-600 focus-visible:ring-2 " +
  "focus-visible:ring-red-400 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

export default function ProductDeletionPanel({
  productId,
  product,
}: ProductDeletionPanelProps) {
  const locked = useRef(false);

  const [confirmationCode, setConfirmationCode] =
    useState("");

  const [pending, setPending] =
    useState<"delete" | "cleanup" | null>(null);

  const [deleted, setDeleted] =
    useState(false);

  const [deletedName, setDeletedName] =
    useState("");

  const [refreshRequired, setRefreshRequired] =
    useState(false);

  const [cleanupConfirmed, setCleanupConfirmed] =
    useState<boolean | null>(null);

  const [pendingFiles, setPendingFiles] =
    useState<number | null>(null);

  const [message, setMessage] =
    useState<StatusMessage | null>(null);

  const busy = pending !== null;

  const productUnavailable =
    deleted || product === null;

  const confirmationMatches =
    product !== null &&
    confirmationCode.trim() === product.code;

  // ===============================================
  // PERMANENT PRODUCT DELETION
  // ===============================================

  async function handleDelete(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      !product ||
      product.id !== productId ||
      !confirmationMatches ||
      productUnavailable ||
      refreshRequired ||
      busy ||
      locked.current
    ) {
      return;
    }

    locked.current = true;

    setPending("delete");
    setMessage(null);

    try {
      const result = await deleteProductAction({
        productId,
        confirmationCode: confirmationCode.trim(),
        confirmed: true,
      });

      if (!result.success) {
        setRefreshRequired(result.refreshRequired);

        setMessage({
          type: "error",
          text: result.message,
        });

        return;
      }

      if (
        result.productDeleted !== true ||
        result.productId !== productId ||
        result.productCode !== product.code
      ) {
        throw new Error(
          "Unverified product deletion response."
        );
      }

      setDeleted(true);
      setDeletedName(result.productName);

      setCleanupConfirmed(
        result.storageCleanupConfirmed
      );

      setPendingFiles(
        result.pendingStorageCleanup
      );

      setConfirmationCode("");

      setMessage({
        type:
          result.storageCleanupConfirmed &&
          result.cacheInvalidationRequested
            ? "success"
            : "warning",
        text: result.message,
      });

    } catch {
      setRefreshRequired(true);

      setMessage({
        type: "error",
        text:
          "Product deletion could not be confirmed. Refresh this page to retrieve the current product and cleanup status.",
      });

    } finally {
      locked.current = false;
      setPending(null);
    }
  }

  // ===============================================
  // RETRY STORAGE CLEANUP
  //
  // Only previously removed image records
  // are eligible for cleanup.
  // ===============================================

  async function retryCleanup() {
    if (
      !productUnavailable ||
      busy ||
      locked.current
    ) {
      return;
    }

    locked.current = true;

    setPending("cleanup");
    setMessage(null);

    try {
      const result =
        await retryProductImageCleanupAction(
          productId
        );

      if (!result.success) {
        setCleanupConfirmed(null);

        setMessage({
          type: "error",
          text: result.message,
        });

        return;
      }

      if (
        result.productId !== productId ||
        !Number.isSafeInteger(result.pendingCount) ||
        result.pendingCount < 0
      ) {
        throw new Error(
          "Unverified storage cleanup response."
        );
      }

      setPendingFiles(result.pendingCount);

      setCleanupConfirmed(
        result.pendingCount === 0
      );

      setMessage({
        type: result.pendingCount === 0
          ? "success"
          : "warning",
        text: result.message,
      });

    } catch {
      setCleanupConfirmed(null);

      setMessage({
        type: "error",
        text:
          "Storage cleanup could not be confirmed. You may check again.",
      });

    } finally {
      locked.current = false;
      setPending(null);
    }
  }

  // ===============================================
  // STATUS MESSAGE
  // ===============================================

  function renderStatus() {
    if (!message) {
      return null;
    }

    return (
      <div
        role={
          message.type === "error"
            ? "alert"
            : "status"
        }
        className={`flex items-start gap-3 rounded-lg border p-4 text-sm leading-relaxed ${
          message.type === "success"
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            : message.type === "warning"
              ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
              : "border-red-500/30 bg-red-500/10 text-red-300"
        }`}
      >
        {message.type === "success" ? (
          <CheckCircle2
            size={19}
            className="shrink-0"
          />
        ) : (
          <AlertCircle
            size={19}
            className="shrink-0"
          />
        )}

        <p className="min-w-0 flex-1">
          {message.text}
        </p>
      </div>
    );
  }

  // ===============================================
  // DELETED OR UNAVAILABLE PRODUCT
  //
  // This view remains accessible after refresh.
  // ===============================================

  if (productUnavailable) {
    return (
      <section className="space-y-5 rounded-xl border border-[#34343F] bg-[#18181F] p-5 text-gray-100 sm:p-6">

        <div className="flex items-start gap-3">

          {deleted ? (
            <CheckCircle2
              size={27}
              className="shrink-0 text-emerald-400"
            />
          ) : (
            <AlertCircle
              size={27}
              className="shrink-0 text-purple-400"
            />
          )}

          <div className="min-w-0">

            <h2 className="text-lg font-semibold">
              {deleted
                ? "Product Permanently Deleted"
                : "Product No Longer in Catalog"}
            </h2>

            {deletedName && (
              <p className="mt-1 break-words text-sm text-gray-400">
                {deletedName}
              </p>
            )}

          </div>
        </div>

        {renderStatus()}

        <div className="space-y-3 rounded-lg border border-[#34343F] bg-[#22222B] p-4">

          <h3 className="text-sm font-semibold">
            Image Storage Cleanup
          </h3>

          {cleanupConfirmed === true ? (
            <p className="text-sm text-emerald-300">
              No pending image storage cleanup.
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-gray-400">
              {pendingFiles !== null
                ? `${pendingFiles} image cleanup request(s) remain pending.`
                : "Check whether any previously removed images still require storage cleanup."}
            </p>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void retryCleanup()}
            className={secondaryButton}
          >
            <RefreshCw
              size={16}
              className={
                pending === "cleanup"
                  ? "animate-spin"
                  : ""
              }
            />

            {pending === "cleanup"
              ? "Checking Storage..."
              : "Check / Retry Storage Cleanup"}
          </button>

        </div>

        {cleanupConfirmed !== true && (
          <p className="text-xs leading-relaxed text-gray-400">
            Keep or bookmark this page if storage
            cleanup remains unfinished. You can return
            here after leaving the product catalog.
          </p>
        )}

        <Link
          href="/admin/products"
          className={secondaryButton}
        >
          <ArrowLeft size={17} />
          Return to Products
        </Link>

      </section>
    );
  }

  // ===============================================
  // PRODUCT DELETION CONFIRMATION
  // ===============================================

  return (
    <section className="space-y-5 rounded-xl border border-red-500/30 bg-[#18181F] p-5 text-gray-100 sm:p-6">

      <div className="flex items-start gap-3">

        <div className="rounded-lg bg-red-500/10 p-3 text-red-400">
          <Trash2 size={25} />
        </div>

        <div className="min-w-0">

          <h2 className="break-words text-xl font-semibold">
            {product.name}
          </h2>

          <p className="mt-1 text-sm text-gray-400">
            Product code: {product.code}
          </p>

        </div>

      </div>

      <div className="space-y-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4">

        <h3 className="flex items-center gap-2 text-sm font-semibold text-red-300">
          <AlertTriangle size={18} />
          Permanent deletion
        </h3>

        <p className="text-sm leading-relaxed text-gray-300">
          Deleting this product permanently removes
          its catalog information, variants, pricing,
          descriptions, inventory records, collection
          assignments and associated product images.
        </p>

        <p className="text-sm leading-relaxed text-gray-300">
          Historical orders and other protected records
          will not be deleted. If protected records
          exist, this operation will be blocked.
        </p>

        <p className="text-sm font-semibold text-red-300">
          This action cannot be undone.
        </p>

      </div>

      {renderStatus()}

      <form
        onSubmit={handleDelete}
        className="space-y-4"
      >

        <div className="space-y-2">

          <label
            htmlFor="product-deletion-code"
            className="block text-sm font-medium"
          >
            Type{" "}
            <span className="font-bold text-red-300">
              {product.code}
            </span>
            {" "}to confirm deletion.
          </label>

          <input
            id="product-deletion-code"
            type="text"
            value={confirmationCode}
            onChange={(event) =>
              setConfirmationCode(event.target.value)
            }
            disabled={busy || refreshRequired}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={128}
            placeholder="Enter product code"
            className="min-h-12 w-full rounded-lg border border-[#494951] bg-[#22222B] px-4 py-3 text-base text-white outline-none focus:border-red-400 focus:ring-2 focus:ring-red-500/20 disabled:opacity-50"
          />

        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">

          {!busy && (
            <Link
              href={`/admin/products/${productId}`}
              className={secondaryButton}
            >
              Cancel
            </Link>
          )}

          <button
            type="submit"
            disabled={
              busy ||
              refreshRequired ||
              !confirmationMatches
            }
            className={dangerButton}
          >

            {pending === "delete" ? (
              <Loader2
                size={17}
                className="animate-spin"
              />
            ) : (
              <Trash2 size={17} />
            )}

            {pending === "delete"
              ? "Deleting Product..."
              : "Permanently Delete Product"}

          </button>

        </div>

      </form>

      {pending === "delete" && (
        <p
          role="status"
          className="text-sm text-purple-300"
        >
          Removing product records and checking image
          storage. Keep this page open.
        </p>
      )}

      {refreshRequired && (
        <a
          href={`/admin/products/delete/${productId}`}
          className={secondaryButton}
        >
          <RefreshCw size={16} />
          Refresh Deletion Status
        </a>
      )}

    </section>
  );
}
