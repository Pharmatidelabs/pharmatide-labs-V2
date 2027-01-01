"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

import {
  Image as ImageIcon,
  ImagePlus,
  ImageOff,
  Upload,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Info,
  EyeOff,
  Star,
  Pencil,
  ExternalLink,
  Save,
  X,
  Trash2,
  GripVertical,
  ChevronUp,
  ChevronDown,
} from "lucide-react";

import {
  manageProductImagesAction,
} from "@/app/admin/products/media-management-actions";

import type {
  ManageProductImagesInput,
  MediaOperation,
} from "@/app/admin/products/media-management-actions";

import {
  retryProductImageCleanupAction,
} from "@/app/admin/products/media-deletion-actions";

// =================================================
// PHARMATIDE LABS
// FLEXIBLE PRODUCT MEDIA MANAGER
//
// Optional alternative text.
// Primary and last-image deletion.
// Automatic primary image reassignment.
// Desktop drag-and-drop ordering.
// Mobile directional ordering.
// Secure uploads and WebP optimization.
// =================================================

const API_URL = "/admin/api/product-images";

const UPLOAD_URL =
  "/admin/api/product-images/upload";

const MAX_FILE_BYTES = 4 * 1024 * 1024;

const MAX_ALT_TEXT_LENGTH = 300;

const UUID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const ALLOWED_MIME_TYPES = new Set([
  "image/webp",
  "image/png",
  "image/jpeg",
]);

const ALLOWED_EXTENSION =
  /\.(webp|png|jpg|jpeg)$/i;

// =================================================
// TYPES
// =================================================

interface ProductImage {
  imageId: string;
  productId: string;
  altText: string;
  approved: boolean;
  isPrimary: boolean;
  displayOrder: number;
  createdAt: string;
  storageFileExists: boolean;
  previewUrl: string | null;
}

interface ProductImageResponse {
  success: true;
  productId: string;
  productName: string;
  productVisible: boolean;
  reviewStatus: string;
  imageCount: number;
  images: ProductImage[];
}

interface OptimizationResult {
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  optimizedWidth: number;
  optimizedHeight: number;
  optimizedBytes: number;
  format: string;
}

interface UploadResult {
  fileName: string;
  success: boolean;
  message: string;
  optimization?: OptimizationResult;
  warnings?: string[];
}

interface UploadProgress {
  current: number;
  total: number;
  fileName: string;
}

interface MediaMessage {
  type: "success" | "error" | "warning";
  text: string;
}

interface AltEditor {
  imageId: string;
  text: string;
}

type PendingOperation =
  | MediaOperation
  | "cleanup"
  | "upload";

type MediaChange = Omit<
  ManageProductImagesInput,
  "productId" | "expectedImages"
>;

// =================================================
// SHARED STYLING
// =================================================

const primaryButton =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg bg-violet-600 px-4 py-2 " +
  "text-sm font-semibold text-white transition " +
  "hover:bg-violet-500 focus-visible:ring-2 " +
  "focus-visible:ring-violet-400 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const secondaryButton =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg border border-[#494951] " +
  "bg-[#22222B] px-3 py-2 text-xs font-medium " +
  "text-[#D4D4D8] transition hover:bg-[#34343F] " +
  "focus-visible:ring-2 focus-visible:ring-violet-400 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const purpleButton =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg border border-violet-500/40 " +
  "bg-violet-500/10 px-3 py-2 text-xs font-medium " +
  "text-violet-200 hover:bg-violet-500/20 " +
  "focus-visible:ring-2 focus-visible:ring-violet-400 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

const dangerButton =
  "inline-flex min-h-11 items-center justify-center " +
  "gap-2 rounded-lg border border-red-500/30 " +
  "bg-red-500/10 px-3 py-2 text-xs font-medium " +
  "text-red-300 hover:bg-red-500/20 " +
  "focus-visible:ring-2 focus-visible:ring-red-400 " +
  "disabled:cursor-not-allowed disabled:opacity-40";

// =================================================
// VALIDATION AND FORMATTING
// =================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function friendlyMessage(message: string): string {
  return message
    .replace(/\b4 MiB\b/g, "approximately 4 MB")
    .replace(/\b5 MiB\b/g, "approximately 5 MB")
    .replace(/\bMiB\b/g, "MB")
    .replace(/\bKiB\b/g, "KB");
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1000000) {
    return `${(bytes / 1000000).toFixed(2)} MB`;
  }

  if (bytes >= 1000) {
    return `${Math.round(bytes / 1000)} KB`;
  }

  return `${bytes} bytes`;
}

function validateFile(file: File): string | null {
  if (file.size <= 0) {
    return "The selected file is empty.";
  }

  if (file.size > MAX_FILE_BYTES) {
    return "Maximum upload size is approximately 4 MB.";
  }

  if (
    !ALLOWED_EXTENSION.test(file.name) ||
    (
      file.type &&
      !ALLOWED_MIME_TYPES.has(file.type)
    )
  ) {
    return "Supported formats are WebP, PNG, JPG and JPEG.";
  }

  return null;
}

function createSnapshot(images: ProductImage[]) {
  return Object.fromEntries(
    images.map((image) => [
      image.imageId,
      {
        altText: image.altText,
        approved: image.approved,
        isPrimary: image.isPrimary,
        displayOrder: image.displayOrder,
      },
    ])
  );
}

// =================================================
// VALIDATE IMAGE GALLERY RESPONSE
// =================================================

function isProductImageResponse(
  value: unknown,
  productId: string
): value is ProductImageResponse {

  if (!isRecord(value)) {
    return false;
  }

  if (
    value.success !== true ||
    value.productId !== productId ||
    typeof value.productName !== "string" ||
    typeof value.productVisible !== "boolean" ||
    typeof value.reviewStatus !== "string" ||
    ![
      "verified",
      "pending_review",
      "rejected",
    ].includes(value.reviewStatus) ||
    !Array.isArray(value.images) ||
    value.imageCount !== value.images.length
  ) {
    return false;
  }

  const seen = new Set<string>();

  let primaryCount = 0;

  return value.images.every((image) => {

    if (
      !isRecord(image) ||
      typeof image.imageId !== "string" ||
      !UUID_PATTERN.test(image.imageId) ||
      seen.has(image.imageId) ||
      image.productId !== productId ||
      typeof image.altText !== "string" ||
      typeof image.approved !== "boolean" ||
      typeof image.isPrimary !== "boolean" ||
      typeof image.displayOrder !== "number" ||
      !Number.isSafeInteger(image.displayOrder) ||
      image.displayOrder < 0 ||
      image.displayOrder > 2147483647 ||
      typeof image.createdAt !== "string" ||
      !Number.isFinite(Date.parse(image.createdAt)) ||
      typeof image.storageFileExists !== "boolean"
    ) {
      return false;
    }

    if (image.isPrimary) {
      primaryCount += 1;

      if (!image.approved || primaryCount > 1) {
        return false;
      }
    }

    const expectedPreview =
      `${API_URL}?${new URLSearchParams({
        productId,
        imageId: image.imageId,
      }).toString()}`;

    if (
      image.storageFileExists
        ? image.previewUrl !== expectedPreview
        : image.previewUrl !== null
    ) {
      return false;
    }

    seen.add(image.imageId);

    return true;
  });
}

function parseOptimization(
  value: unknown
): OptimizationResult | undefined {

  if (!isRecord(value)) {
    return undefined;
  }

  const fields = [
    "originalWidth",
    "originalHeight",
    "originalBytes",
    "optimizedWidth",
    "optimizedHeight",
    "optimizedBytes",
  ];

  if (
    value.format !== "webp" ||
    fields.some((field) => {
      const entry = value[field];

      return (
        typeof entry !== "number" ||
        !Number.isSafeInteger(entry) ||
        entry <= 0
      );
    })
  ) {
    return undefined;
  }

  return {
    originalWidth: value.originalWidth as number,
    originalHeight: value.originalHeight as number,
    originalBytes: value.originalBytes as number,
    optimizedWidth: value.optimizedWidth as number,
    optimizedHeight: value.optimizedHeight as number,
    optimizedBytes: value.optimizedBytes as number,
    format: "webp",
  };
}

// =================================================
// IMAGE PREVIEW
// =================================================

function ImagePreview({
  image,
  version = 0,
}: {
  image: ProductImage;
  version?: number;
}) {

  const [failed, setFailed] = useState(false);

  if (
    !image.previewUrl ||
    !image.storageFileExists ||
    failed
  ) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">

        <ImageOff
          size={30}
          className="text-[#71717A]"
          aria-hidden="true"
        />

        <p className="text-xs text-[#A1A1AA]">
          {image.storageFileExists
            ? "Preview unavailable"
            : "Image file unavailable"}
        </p>

      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={`${image.previewUrl}&v=${version}`}
      alt={image.altText || "Product image preview"}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-contain p-3"
    />
  );
}

// =================================================
// UPLOAD OPTIMIZATION RESULTS
// =================================================

function UploadResultCard({
  result,
}: {
  result: UploadResult;
}) {

  const optimization = result.optimization;

  const reduction = optimization
    ? Math.round(
        (
          1 -
          optimization.optimizedBytes /
            optimization.originalBytes
        ) * 100
      )
    : null;

  return (
    <div
      className={`rounded-lg border p-4 ${
        result.success
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-red-500/30 bg-red-500/10"
      }`}
    >

      <div className="flex items-start gap-3">

        {result.success ? (
          <CheckCircle2
            size={19}
            className="shrink-0 text-emerald-400"
          />
        ) : (
          <AlertCircle
            size={19}
            className="shrink-0 text-red-400"
          />
        )}

        <div className="min-w-0 flex-1">

          <p className="break-all text-sm font-semibold">
            {result.fileName}
          </p>

          <p className="mt-1 text-xs leading-relaxed text-[#D4D4D8]">
            {friendlyMessage(result.message)}
          </p>

        </div>
      </div>

      {optimization && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">

          <div className="rounded-lg border border-[#34343F] bg-[#22222B] p-3">

            <p className="text-xs text-[#A1A1AA]">
              Original image
            </p>

            <p className="mt-1 text-sm font-medium">
              {optimization.originalWidth}
              {" × "}
              {optimization.originalHeight}
              {" px"}
            </p>

            <p className="mt-1 text-xs text-[#D4D4D8]">
              {formatFileSize(optimization.originalBytes)}
            </p>

          </div>

          <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-3">

            <p className="text-xs text-violet-300">
              Optimized WebP
            </p>

            <p className="mt-1 text-sm font-medium">
              {optimization.optimizedWidth}
              {" × "}
              {optimization.optimizedHeight}
              {" px"}
            </p>

            <p className="mt-1 text-xs text-violet-200">
              {formatFileSize(optimization.optimizedBytes)}
            </p>

            {reduction !== null && reduction > 0 && (
              <p className="mt-2 text-xs font-medium text-emerald-300">
                {reduction}% smaller file
              </p>
            )}

          </div>

        </div>
      )}

      {result.warnings?.map((warning, index) => (
        <div
          key={index}
          className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-amber-300"
        >
          <Info size={14} className="shrink-0" />
          {friendlyMessage(warning)}
        </div>
      ))}

    </div>
  );
}

// =================================================
// OWNER-FACING IMAGE SPECIFICATIONS
// =================================================

function ImageSpecifications() {

  const specifications = [
    ["Recommended dimensions", "2048 × 2048 pixels"],
    ["Recommended aspect ratio", "1:1 (square)"],
    ["Minimum recommended resolution", "800 × 800 pixels"],
    ["Maximum accepted dimensions", "4096 × 4096 pixels"],
    ["Preferred file format", "WebP"],
    ["Accepted formats", "WebP, PNG, JPG, JPEG"],
    ["Recommended file size", "Under 500 KB"],
    ["Maximum upload size", "Approximately 4 MB"],
    ["Recommended background", "Transparent or branded"],
  ];

  return (
    <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-4">

      <h3 className="flex items-center gap-2 text-sm font-semibold text-violet-200">

        <Info size={18} className="text-violet-400" />

        Recommended Image Specifications

      </h3>

      <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">

        {specifications.map(([label, value]) => (
          <div key={label}>

            <dt className="text-xs text-[#A1A1AA]">
              {label}
            </dt>

            <dd className="mt-1 text-sm font-medium">
              {value}
            </dd>

          </div>
        ))}

      </dl>

      <div className="mt-4 space-y-2 border-t border-violet-500/20 pt-4 text-xs leading-relaxed">

        <p className="text-violet-200">
          Images are automatically converted to WebP
          and resized to fit within 2048 × 2048 pixels.
        </p>

        <p className="text-[#A1A1AA]">
          Original proportions and transparency are
          preserved. Images are not cropped or enlarged.
        </p>

        <p className="text-[#A1A1AA]">
          Keep the complete product and label visible.
          Use accurate product photographs and consistent
          backgrounds.
        </p>

      </div>

    </div>
  );
}

// =================================================
// MAIN MEDIA EDITOR
// =================================================

function MediaEditor({
  productId,
}: {
  productId: string;
}) {

  const inputRef =
    useRef<HTMLInputElement>(null);

  const editorRef =
    useRef<HTMLDivElement>(null);

  const deleteDialogRef =
    useRef<HTMLDialogElement>(null);

  const mounted = useRef(false);

  const locked = useRef(false);

  const listRequest =
    useRef<AbortController | null>(null);

  const dragImageRef =
    useRef<string | null>(null);

  const [product, setProduct] =
    useState<ProductImageResponse | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [pending, setPending] =
    useState<PendingOperation | null>(null);

  const [message, setMessage] =
    useState<MediaMessage | null>(null);

  const [refreshRequired, setRefreshRequired] =
    useState(false);

  const [previewVersion, setPreviewVersion] =
    useState(0);

  const [editingAlt, setEditingAlt] =
    useState<AltEditor | null>(null);

  const [deleteImageId, setDeleteImageId] =
    useState<string | null>(null);

  const [dragImageId, setDragImageId] =
    useState<string | null>(null);

  const [dropTargetId, setDropTargetId] =
    useState<string | null>(null);

  const [uploadDragging, setUploadDragging] =
    useState(false);

  const [progress, setProgress] =
    useState<UploadProgress | null>(null);

  const [results, setResults] =
    useState<UploadResult[]>([]);

  const [cleanupPending, setCleanupPending] =
    useState(false);

  const images = product?.images ?? [];

  const approvedImages = images.filter(
    (image) => image.approved
  );

  const privateImages = images.filter(
    (image) => !image.approved
  );

  const busy = loading || pending !== null;

  const controlsDisabled =
    busy ||
    refreshRequired ||
    product === null;

  const galleryDisabled =
    controlsDisabled ||
    editingAlt !== null ||
    deleteImageId !== null;

  const selectedImage = images.find(
    (image) => image.imageId === editingAlt?.imageId
  );

  const imageToDelete = images.find(
    (image) => image.imageId === deleteImageId
  );

  const dirtyAltText =
    editingAlt !== null &&
    selectedImage !== undefined &&
    editingAlt.text !== selectedImage.altText;

  // ===============================================
  // LOAD SAVED PRODUCT IMAGES
  // ===============================================

  const loadImages = useCallback(async () => {

    listRequest.current?.abort();

    const controller = new AbortController();

    listRequest.current = controller;

    setLoading(true);

    try {

      const params = new URLSearchParams({
        productId,
      });

      const response = await fetch(
        `${API_URL}?${params.toString()}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        }
      );

      const data: unknown = await response.json();

      if (
        !response.ok ||
        !isProductImageResponse(data, productId)
      ) {
        throw new Error(
          isRecord(data) &&
          typeof data.message === "string"
            ? data.message
            : "Product images could not be retrieved."
        );
      }

      if (
        controller.signal.aborted ||
        !mounted.current
      ) {
        return false;
      }

      setProduct(data);

      setPreviewVersion(
        (previous) => previous + 1
      );

      setRefreshRequired(false);

      return true;

    } catch (error) {

      if (
        controller.signal.aborted ||
        !mounted.current
      ) {
        return false;
      }

      setMessage({
        type: "error",
        text:
          error instanceof Error
            ? friendlyMessage(error.message)
            : "Product images could not be retrieved.",
      });

      setRefreshRequired(true);

      return false;

    } finally {

      if (
        !controller.signal.aborted &&
        mounted.current
      ) {
        setLoading(false);
      }
    }

  }, [productId]);

  useEffect(() => {

    mounted.current = true;

    void loadImages();

    return () => {
      mounted.current = false;
      listRequest.current?.abort();
    };

  }, [loadImages]);

  // ===============================================
  // WARN BEFORE LEAVING WITH UNSAVED CHANGES
  // ===============================================

  useEffect(() => {

    if (pending === null && !dirtyAltText) {
      return;
    }

    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      beforeUnload
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        beforeUnload
      );
    };

  }, [pending, dirtyAltText]);

  const editingImageId = editingAlt?.imageId;

  useEffect(() => {

    if (editingImageId) {
      editorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }

  }, [editingImageId]);

  // ===============================================
  // DELETE CONFIRMATION DIALOG
  // ===============================================

  useEffect(() => {

    const dialog = deleteDialogRef.current;

    if (!dialog) {
      return;
    }

    if (deleteImageId && !dialog.open) {
      dialog.showModal();
    }

    if (!deleteImageId && dialog.open) {
      dialog.close();
    }

  }, [deleteImageId]);

  // ===============================================
  // REFRESH MEDIA
  // ===============================================

  async function refreshMedia() {

    if (busy || locked.current) {
      return;
    }

    if (
      dirtyAltText &&
      !window.confirm(
        "Discard unsaved alternative text?"
      )
    ) {
      return;
    }

    setEditingAlt(null);
    setDeleteImageId(null);
    setMessage(null);

    await loadImages();
  }

  // ===============================================
  // UNIFIED IMAGE MANAGEMENT
  // ===============================================

  async function runChange(change: MediaChange) {

    if (
      !product ||
      controlsDisabled ||
      locked.current
    ) {
      return;
    }

    locked.current = true;

    setPending(change.operation);
    setMessage(null);

    try {

      const result =
        await manageProductImagesAction({
          ...change,
          productId,
          expectedImages: createSnapshot(product.images),
        });

      if (!mounted.current) {
        return;
      }

      if (!result.success) {

        setMessage({
          type: "error",
          text: friendlyMessage(result.message),
        });

        setRefreshRequired(result.refreshRequired);

        setDeleteImageId(null);

        return;
      }

      if (
        result.productId !== productId ||
        result.operation !== change.operation ||
        result.imageId !== (change.imageId ?? null) ||
        result.imageRemoved !==
          (change.operation === "remove")
      ) {
        throw new Error("Unverified image update.");
      }

      if (result.storageCleanupPending) {
        setCleanupPending(true);
      }

      setEditingAlt(null);
      setDeleteImageId(null);

      // Apply confirmed gallery changes locally.
      // The subsequent GET retrieves the latest
      // authoritative database records.

      setProduct((previous) => {

        if (!previous) {
          return previous;
        }

        const updated = previous.images
          .filter((image) =>
            Object.prototype.hasOwnProperty.call(
              result.images,
              image.imageId
            )
          )
          .map((image) => ({
            ...image,
            ...result.images[image.imageId],
          }))
          .sort(
            (first, second) =>
              Number(second.isPrimary) -
                Number(first.isPrimary) ||
              first.displayOrder -
                second.displayOrder
          );

        return {
          ...previous,
          productVisible: result.productVisible,
          images: updated,
          imageCount: updated.length,
        };
      });

      const refreshed = await loadImages();

      if (!mounted.current) {
        return;
      }

      if (!refreshed) {

        setRefreshRequired(true);

        setMessage({
          type: "warning",
          text:
            result.message +
            " Refresh Media before making another change.",
        });

        return;
      }

      setMessage({
        type:
          result.cacheRefreshConfirmed &&
          !result.storageCleanupPending
            ? "success"
            : "warning",
        text: friendlyMessage(result.message),
      });

    } catch {

      if (mounted.current) {

        setDeleteImageId(null);
        setRefreshRequired(true);

        setMessage({
          type: "error",
          text:
            "The image change could not be confirmed. Refresh Media before trying again.",
        });
      }

    } finally {

      locked.current = false;

      if (mounted.current) {
        setPending(null);
      }
    }
  }

  // ===============================================
  // OPTIONAL ALTERNATIVE TEXT
  // ===============================================

  function openAltEditor(image: ProductImage) {

    if (galleryDisabled || locked.current) {
      return;
    }

    setMessage(null);

    setEditingAlt({
      imageId: image.imageId,
      text: image.altText,
    });
  }

  function cancelAltEditor() {

    if (locked.current) {
      return;
    }

    if (
      dirtyAltText &&
      !window.confirm(
        "Discard unsaved alternative text?"
      )
    ) {
      return;
    }

    setEditingAlt(null);
  }

  async function saveAltText() {

    if (
      !editingAlt ||
      !selectedImage ||
      controlsDisabled ||
      !dirtyAltText
    ) {
      return;
    }

    const text = editingAlt.text.trim();

    if (
      Array.from(text).length > MAX_ALT_TEXT_LENGTH ||
      text.includes("\u0000")
    ) {
      setMessage({
        type: "error",
        text:
          "Alternative text must not exceed 300 characters.",
      });

      return;
    }

    // An empty string is allowed for any image.

    await runChange({
      operation: "set_alt_text",
      imageId: selectedImage.imageId,
      altText: text,
    });
  }

  // ===============================================
  // IMAGE APPROVAL AND PRIMARY SELECTION
  // ===============================================

  async function approveImage(image: ProductImage) {

    if (
      galleryDisabled ||
      image.approved ||
      !image.storageFileExists ||
      product?.reviewStatus !== "verified"
    ) {
      return;
    }

    if (!window.confirm(
      "Approve this image?\n\n" +
      "Confirm that this photograph accurately represents the actual product and that its packaging has been reviewed.\n\n" +
      "The image will become eligible for storefront display."
    )) {
      return;
    }

    await runChange({
      operation: "approve",
      imageId: image.imageId,
      confirmed: true,
    });
  }

  async function makePrivate(image: ProductImage) {

    if (galleryDisabled || !image.approved) {
      return;
    }

    const warning = image.isPrimary

      ? "\n\nThe next approved image will become primary. If none remain, the product will have no approved image."

      : "";

    if (!window.confirm(
      "Make this image private?" + warning
    )) {
      return;
    }

    await runChange({
      operation: "unapprove",
      imageId: image.imageId,
    });
  }

  async function setPrimary(image: ProductImage) {

    if (
      galleryDisabled ||
      !image.approved ||
      image.isPrimary ||
      !image.storageFileExists ||
      product?.reviewStatus !== "verified"
    ) {
      return;
    }

    await runChange({
      operation: "set_primary",
      imageId: image.imageId,
    });
  }

  // ===============================================
  // IMAGE ORDERING
  //
  // Approved and private images are ordered
  // independently.
  //
  // Approved images remain first.
  // Reordering does not approve private images.
  // ===============================================

  async function moveImage(
    sourceId: string,
    targetId: string
  ) {

    if (
      galleryDisabled ||
      locked.current ||
      sourceId === targetId
    ) {
      return;
    }

    const source = images.find(
      (image) => image.imageId === sourceId
    );

    const target = images.find(
      (image) => image.imageId === targetId
    );

    if (
      !source ||
      !target ||
      source.approved !== target.approved
    ) {
      return;
    }

    const group = source.approved
      ? approvedImages
      : privateImages;

    const order = group.map(
      (image) => image.imageId
    );

    const fromIndex = order.indexOf(sourceId);
    const toIndex = order.indexOf(targetId);

    if (fromIndex < 0 || toIndex < 0) {
      return;
    }

    order.splice(fromIndex, 1);
    order.splice(toIndex, 0, sourceId);

    const fullOrder = source.approved

      ? [
          ...order,
          ...privateImages.map(
            (image) => image.imageId
          ),
        ]

      : [
          ...approvedImages.map(
            (image) => image.imageId
          ),
          ...order,
        ];

    await runChange({
      operation: "reorder",
      order: fullOrder,
    });
  }

  function moveDirection(
    image: ProductImage,
    direction: -1 | 1
  ) {

    const group = image.approved
      ? approvedImages
      : privateImages;

    const index = group.findIndex(
      (item) => item.imageId === image.imageId
    );

    const target = group[index + direction];

    if (index < 0 || !target) {
      return;
    }

    void moveImage(
      image.imageId,
      target.imageId
    );
  }

  // ===============================================
  // DESKTOP DRAG-AND-DROP
  // ===============================================

  function clearDragState() {

    dragImageRef.current = null;

    setDragImageId(null);
    setDropTargetId(null);
  }

  function startImageDrag(
    event: DragEvent<HTMLSpanElement>,
    image: ProductImage
  ) {

    if (galleryDisabled || locked.current) {
      event.preventDefault();
      return;
    }

    dragImageRef.current = image.imageId;

    setDragImageId(image.imageId);

    event.dataTransfer.effectAllowed = "move";

    event.dataTransfer.setData(
      "text/plain",
      image.imageId
    );
  }

  function canDropOn(image: ProductImage) {

    const source = images.find(
      (item) =>
        item.imageId === dragImageRef.current
    );

    return (
      !galleryDisabled &&
      source !== undefined &&
      source.imageId !== image.imageId &&
      source.approved === image.approved
    );
  }

  function handleImageDrop(
    event: DragEvent<HTMLElement>,
    target: ProductImage
  ) {

    if (!dragImageRef.current) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const sourceId = dragImageRef.current;

    const allowed = canDropOn(target);

    clearDragState();

    if (allowed) {
      void moveImage(
        sourceId,
        target.imageId
      );
    }
  }

  // ===============================================
  // DELETE ANY IMAGE
  //
  // Primary and final images are allowed.
  // The database handles primary reassignment.
  // ===============================================

  function openDeleteDialog(image: ProductImage) {

    if (galleryDisabled || locked.current) {
      return;
    }

    setMessage(null);
    setDeleteImageId(image.imageId);
  }

  async function confirmDeleteImage() {

    if (
      !imageToDelete ||
      controlsDisabled ||
      locked.current
    ) {
      return;
    }

    await runChange({
      operation: "remove",
      imageId: imageToDelete.imageId,
      confirmed: true,
    });
  }

  // ===============================================
  // STORAGE CLEANUP RETRIES
  // ===============================================

  async function retryCleanup() {

    if (
      galleryDisabled ||
      locked.current
    ) {
      return;
    }

    locked.current = true;

    setPending("cleanup");
    setMessage(null);

    try {

      const result =
        await retryProductImageCleanupAction(productId);

      if (!mounted.current) {
        return;
      }

      if (!result.success) {

        setMessage({
          type: "error",
          text: result.message,
        });

        setRefreshRequired(result.refreshRequired);

        return;
      }

      if (
        result.productId !== productId ||
        !Number.isSafeInteger(result.pendingCount) ||
        result.pendingCount < 0 ||
        !Number.isSafeInteger(result.completedCount) ||
        result.completedCount < 0
      ) {
        throw new Error("Unverified cleanup response.");
      }

      setCleanupPending(
        result.pendingCount > 0
      );

      setMessage({
        type: result.pendingCount === 0
          ? "success"
          : "warning",
        text: result.message,
      });

    } catch {

      if (mounted.current) {

        setRefreshRequired(true);

        setMessage({
          type: "error",
          text:
            "Storage cleanup could not be confirmed. Refresh Media before retrying.",
        });
      }

    } finally {

      locked.current = false;

      if (mounted.current) {
        setPending(null);
      }
    }
  }

  // ===============================================
  // SEQUENTIAL IMAGE UPLOADS
  // ===============================================

  async function uploadFiles(files: File[]) {

    if (
      galleryDisabled ||
      locked.current ||
      files.length === 0
    ) {
      return;
    }

    locked.current = true;

    setPending("upload");
    setMessage(null);
    setResults([]);
    setUploadDragging(false);

    let uncertainResult = false;

    function addResult(result: UploadResult) {

      if (mounted.current) {

        setResults((previous) => [
          ...previous,
          result,
        ]);
      }
    }

    try {

      for (
        let index = 0;
        index < files.length;
        index += 1
      ) {

        if (!mounted.current) {
          break;
        }

        const file = files[index];

        setProgress({
          current: index + 1,
          total: files.length,
          fileName: file.name,
        });

        const validationError =
          validateFile(file);

        if (validationError) {

          addResult({
            fileName: file.name,
            success: false,
            message: validationError,
          });

          continue;
        }

        const form = new FormData();

        form.append("productId", productId);
        form.append("image", file, file.name);

        // Alternative text is optional.

        form.append("altText", "");

        try {

          const response = await fetch(
            UPLOAD_URL,
            {
              method: "POST",
              credentials: "same-origin",
              cache: "no-store",
              body: form,
            }
          );

          const data: unknown =
            await response.json();

          if (!isRecord(data)) {
            throw new Error("Unverified upload response.");
          }

          if (
            response.ok &&
            data.success === true &&
            isRecord(data.image) &&
            typeof data.image.imageId === "string" &&
            UUID_PATTERN.test(data.image.imageId) &&
            data.image.productId === productId &&
            data.image.approved === false &&
            data.image.isPrimary === false
          ) {

            const warnings =
              Array.isArray(data.warnings)

                ? data.warnings.filter(
                    (warning): warning is string =>
                      typeof warning === "string"
                  )

                : [];

            addResult({
              fileName: file.name,
              success: true,
              message:
                "Image uploaded and optimized successfully.",
              optimization: parseOptimization(
                data.optimization
              ),
              warnings,
            });

            continue;
          }

          addResult({
            fileName: file.name,
            success: false,
            message:
              typeof data.message === "string"

                ? friendlyMessage(data.message)

                : "The image could not be uploaded.",
          });

          if (
            data.refreshRequired === true ||
            response.status >= 500 ||
            response.status === 401 ||
            response.status === 403 ||
            response.ok
          ) {

            uncertainResult = true;

            break;
          }

        } catch {

          addResult({
            fileName: file.name,
            success: false,
            message:
              "The upload could not be confirmed. Refresh Media before retrying.",
          });

          uncertainResult = true;

          break;
        }

      }

      if (mounted.current) {

        const refreshed = await loadImages();

        if (!refreshed || uncertainResult) {

          setRefreshRequired(true);

          setMessage({
            type: "warning",
            text:
              "Review the existing images and refresh Media before retrying any unconfirmed uploads.",
          });
        }
      }

    } finally {

      locked.current = false;

      if (mounted.current) {

        setPending(null);
        setProgress(null);

        if (inputRef.current) {
          inputRef.current.value = "";
        }
      }
    }
  }

  function handleFileSelection(
    event: ChangeEvent<HTMLInputElement>
  ) {

    const files = Array.from(
      event.target.files ?? []
    );

    event.target.value = "";

    void uploadFiles(files);
  }

  // ===============================================
  // RENDER PRODUCT IMAGE CARD
  // ===============================================

  function renderImageCard(
    image: ProductImage,
    index: number,
    groupLength: number
  ) {

    const verified =
      product?.reviewStatus === "verified";

    return (
      <article
        key={`${image.imageId}-${previewVersion}`}
        onDragOver={(event) => {

          if (canDropOn(image)) {

            event.preventDefault();

            event.dataTransfer.dropEffect = "move";

            setDropTargetId(image.imageId);
          }
        }}
        onDragLeave={(event) => {

          if (
            !event.currentTarget.contains(
              event.relatedTarget as Node | null
            )
          ) {
            setDropTargetId((previous) =>
              previous === image.imageId
                ? null
                : previous
            );
          }
        }}
        onDrop={(event) =>
          handleImageDrop(event, image)
        }
        className={`min-w-0 overflow-hidden rounded-xl border bg-[#22222B] transition ${
          dropTargetId === image.imageId

            ? "border-violet-400 ring-2 ring-violet-500/50"

            : image.isPrimary

              ? "border-violet-500/70"

              : "border-[#34343F]"
        } ${
          dragImageId === image.imageId
            ? "opacity-50"
            : ""
        }`}
      >

        {/* IMAGE PREVIEW */}

        <div className="relative aspect-square overflow-hidden bg-[#17121F]">

          <ImagePreview
            image={image}
            version={previewVersion}
          />

          {image.isPrimary && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-violet-600 px-2 py-1 text-[11px] font-semibold text-white">

              <Star size={12} />

              Primary

            </span>
          )}

          {image.previewUrl && (
            <a
              href={image.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View full-size image"
              title="View full-size image"
              className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-lg border border-[#494951] bg-[#18181F]/90 text-violet-200 hover:bg-[#302044]"
            >
              <ExternalLink size={17} />
            </a>
          )}

        </div>

        {/* IMAGE ORDER CONTROLS */}

        <div className="flex items-center justify-between gap-2 border-b border-[#34343F] p-2">

          <div className="flex min-w-0 items-center gap-1">

            <span
              draggable={
                !galleryDisabled &&
                groupLength > 1
              }
              onDragStart={(event) =>
                startImageDrag(event, image)
              }
              onDragEnd={clearDragState}
              title="Drag to rearrange image"
              aria-hidden="true"
              className={`hidden rounded-md p-2 text-[#A1A1AA] md:block ${
                galleryDisabled || groupLength < 2

                  ? "cursor-not-allowed opacity-40"

                  : "cursor-grab hover:bg-[#34343F] active:cursor-grabbing"
              }`}
            >
              <GripVertical size={19} />
            </span>

            <span className="text-xs text-[#A1A1AA]">

              Position {index + 1}

            </span>

          </div>

          <div className="flex shrink-0 gap-1">

            <button
              type="button"
              disabled={galleryDisabled || index === 0}
              onClick={() => moveDirection(image, -1)}
              aria-label="Move image earlier"
              title="Move earlier"
              className={secondaryButton}
            >
              <ChevronUp size={18} />
            </button>

            <button
              type="button"
              disabled={
                galleryDisabled ||
                index === groupLength - 1
              }
              onClick={() => moveDirection(image, 1)}
              aria-label="Move image later"
              title="Move later"
              className={secondaryButton}
            >
              <ChevronDown size={18} />
            </button>

          </div>

        </div>

        {/* STATUS AND IMAGE ACTIONS */}

        <div className="space-y-3 p-3">

          {image.approved ? (
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
              <CheckCircle2 size={14} />
              Approved
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <EyeOff size={14} />
              Private draft
            </div>
          )}

          <p className="break-words text-xs leading-relaxed text-[#A1A1AA]">
            {image.altText || "No alt text (optional)"}
          </p>

          <div className="grid gap-2">

            <button
              type="button"
              disabled={galleryDisabled}
              onClick={() => openAltEditor(image)}
              className={secondaryButton}
            >
              <Pencil size={14} />
              Edit Alt Text
            </button>

            {!image.approved && (
              <button
                type="button"
                disabled={
                  galleryDisabled ||
                  !verified ||
                  !image.storageFileExists
                }
                onClick={() => void approveImage(image)}
                className={purpleButton}
              >
                <CheckCircle2 size={14} />
                Approve Image
              </button>
            )}

            {image.approved && !image.isPrimary && (
              <button
                type="button"
                disabled={
                  galleryDisabled ||
                  !verified ||
                  !image.storageFileExists
                }
                onClick={() => void setPrimary(image)}
                className={purpleButton}
              >
                <Star size={14} />
                Set as Primary
              </button>
            )}

            {image.approved && (
              <button
                type="button"
                disabled={galleryDisabled}
                onClick={() => void makePrivate(image)}
                className={secondaryButton}
              >
                <EyeOff size={14} />
                Make Private
              </button>
            )}

            {/* ALL IMAGES CAN BE DELETED */}

            <button
              type="button"
              disabled={galleryDisabled}
              onClick={() => openDeleteDialog(image)}
              className={dangerButton}
            >
              <Trash2 size={14} />
              Delete Image
            </button>

          </div>

          {!image.approved && !verified && (
            <p className="text-xs leading-relaxed text-amber-300">
              Product verification is required
              before approving images.
            </p>
          )}

        </div>

      </article>
    );
  }

  // ===============================================
  // MAIN INTERFACE
  // ===============================================

  return (
    <section
      id="product-media"
      aria-label="Product media management"
      aria-busy={busy}
      className="min-w-0 space-y-5 rounded-xl border border-[#34343F] bg-[#18181F] p-4 text-[#F4F4F5] sm:p-5 [color-scheme:dark]"
    >

      {/* HEADER */}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">

        <div className="min-w-0">

          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <ImageIcon
              size={20}
              className="text-violet-400"
            />
            Product Media
          </h2>

          <p className="mt-1 text-sm text-[#A1A1AA]">

            {product

              ? `${product.imageCount} ${
                  product.imageCount === 1
                    ? "product image"
                    : "product images"
                }`

              : "Manage product images."}

          </p>

        </div>

        <button
          type="button"
          disabled={busy || deleteImageId !== null}
          onClick={() => void refreshMedia()}
          className={secondaryButton}
        >
          <RefreshCw
            size={16}
            className={loading ? "animate-spin" : ""}
          />
          Refresh Media
        </button>

      </div>

      {/* HIDDEN PRODUCT NOTICE */}

      {product && !product.productVisible && (
        <div className="flex items-start gap-2 rounded-lg border border-[#494951] bg-[#22222B] p-3 text-xs leading-relaxed text-[#D4D4D8]">

          <EyeOff size={16} className="shrink-0" />

          This product is hidden. Its images remain
          privately accessible in the admin.

        </div>
      )}

      {/* STATUS MESSAGES */}

      {message && (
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
            <CheckCircle2 size={19} className="shrink-0" />
          ) : (
            <AlertCircle size={19} className="shrink-0" />
          )}

          <p className="min-w-0 flex-1">
            {message.text}
          </p>

        </div>
      )}

      {refreshRequired && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">

          Refresh Media before making additional changes.

        </p>
      )}

      {loading && product === null && (
        <div
          role="status"
          className="flex min-h-36 items-center justify-center gap-2 rounded-lg bg-[#22222B] text-sm text-[#A1A1AA]"
        >
          <Loader2
            size={20}
            className="animate-spin text-violet-400"
          />
          Loading product images...
        </div>
      )}

      {/* MEDIA ORDERING INSTRUCTIONS */}

      {images.length > 0 && (
        <div className="flex items-start gap-3 rounded-lg border border-violet-500/25 bg-violet-500/5 p-3">

          <GripVertical
            size={20}
            className="shrink-0 text-violet-400"
          />

          <div className="space-y-1 text-xs leading-relaxed">

            <p className="font-medium text-violet-200">
              Arrange your product images
            </p>

            <p className="text-[#D4D4D8]">
              Drag images using the handle, or use
              the directional buttons to change
              their order.
            </p>

            <p className="text-[#A1A1AA]">
              The first approved image is the
              primary product image. Changes save
              automatically.
            </p>

          </div>

        </div>
      )}

      {/* APPROVED IMAGE GROUP */}

      {approvedImages.length > 0 && (
        <div className="space-y-3">

          <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <CheckCircle2 size={16} />
            Approved Images ({approvedImages.length})
          </h3>

          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">

            {approvedImages.map((image, index) =>
              renderImageCard(
                image,
                index,
                approvedImages.length
              )
            )}

          </div>

        </div>
      )}

      {/* PRIVATE IMAGE GROUP */}

      {privateImages.length > 0 && (
        <div className="space-y-3">

          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <EyeOff size={16} />
            Private Images ({privateImages.length})
          </h3>

          <p className="text-xs text-[#A1A1AA]">
            Approve an image to make it eligible
            for storefront display.
          </p>

          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">

            {privateImages.map((image, index) =>
              renderImageCard(
                image,
                index,
                privateImages.length
              )
            )}

          </div>

        </div>
      )}

      {/* EMPTY APPROVED IMAGE STATE */}

      {product && approvedImages.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-[#34343F] bg-[#22222B] p-6 text-center">

          <ImageOff
            size={32}
            className="text-[#71717A]"
          />

          <p className="text-sm font-medium">

            {images.length === 0
              ? "No product images yet"
              : "No approved product images"}

          </p>

          <p className="text-xs leading-relaxed text-[#A1A1AA]">

            Upload or approve an image to
            establish the primary product image.

          </p>

        </div>
      )}

      {/* OPTIONAL ALTERNATIVE TEXT EDITOR */}

      {editingAlt && selectedImage && (
        <div
          ref={editorRef}
          className="scroll-mt-24 space-y-4 rounded-xl border border-violet-500/40 bg-[#22222B] p-4"
        >

          <div className="flex items-center justify-between gap-3">

            <h3 className="flex items-center gap-2 text-sm font-semibold">

              <Pencil
                size={17}
                className="text-violet-400"
              />

              Edit Image Alt Text

            </h3>

            <button
              type="button"
              disabled={busy}
              onClick={cancelAltEditor}
              aria-label="Close alt text editor"
              className={secondaryButton}
            >
              <X size={16} />
            </button>

          </div>

          <div className="flex flex-col gap-4 sm:flex-row">

            <div className="aspect-square w-28 shrink-0 overflow-hidden rounded-lg border border-[#494951] bg-[#17121F]">

              <ImagePreview
                key={selectedImage.imageId}
                image={selectedImage}
              />

            </div>

            <div className="min-w-0 flex-1 space-y-2">

              <label
                htmlFor={`image-alt-${selectedImage.imageId}`}
                className="block text-sm font-medium"
              >

                Alternative text (optional)

              </label>

              <textarea
                id={`image-alt-${selectedImage.imageId}`}
                value={editingAlt.text}
                maxLength={MAX_ALT_TEXT_LENGTH}
                rows={3}
                disabled={controlsDisabled}
                placeholder="Describe this image, or leave blank..."
                onChange={(event) => {

                  const text = event.target.value;

                  setEditingAlt((previous) =>
                    previous
                      ? { ...previous, text }
                      : null
                  );
                }}
                className="block w-full resize-y rounded-lg border border-[#494951] bg-[#18181F] p-3 text-base text-white outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 disabled:opacity-50"
              />

              <div className="flex flex-wrap justify-between gap-2 text-xs text-[#A1A1AA]">

                <p>
                  Optional. Recommended for
                  accessibility and image SEO.
                </p>

                <p>
                  {editingAlt.text.length}/300
                </p>

              </div>

            </div>

          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">

            <button
              type="button"
              disabled={busy}
              onClick={cancelAltEditor}
              className={secondaryButton}
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={
                controlsDisabled ||
                !dirtyAltText
              }
              onClick={() => void saveAltText()}
              className={primaryButton}
            >

              {pending === "set_alt_text" ? (
                <Loader2
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <Save size={17} />
              )}

              {pending === "set_alt_text"
                ? "Saving..."
                : "Save Alt Text"}

            </button>

          </div>

        </div>
      )}

      {/* DELETE IMAGE CONFIRMATION */}

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-image-title"
        onCancel={(event) => {

          event.preventDefault();

          if (!locked.current) {
            setDeleteImageId(null);
          }
        }}
        className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-[#494951] bg-[#18181F] p-0 text-[#F4F4F5] shadow-2xl backdrop:bg-black/75 [color-scheme:dark]"
      >

        {imageToDelete && (
          <div className="space-y-4 p-5 sm:p-6">

            <div className="flex items-center gap-3">

              <div className="rounded-lg bg-red-500/10 p-3 text-red-400">
                <Trash2 size={23} />
              </div>

              <div className="min-w-0 flex-1">

                <h3
                  id="delete-image-title"
                  className="text-lg font-semibold"
                >
                  Delete Product Image?
                </h3>

                <p className="mt-1 text-xs text-[#A1A1AA]">
                  {product?.productName}
                </p>

              </div>

            </div>

            <div className="aspect-video max-h-44 overflow-hidden rounded-lg border border-[#34343F] bg-[#17121F]">

              <ImagePreview
                key={imageToDelete.imageId}
                image={imageToDelete}
              />

            </div>

            <p className="text-sm leading-relaxed text-[#D4D4D8]">
              This image will be permanently removed
              from the product gallery and its stored
              file will be submitted for deletion.
            </p>

            {imageToDelete.isPrimary && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">

                {approvedImages.length > 1

                  ? "This is the primary image. The next approved image will automatically become primary."

                  : "This is the last approved image. The product will have no approved image until another is approved."}

              </p>
            )}

            {images.length === 1 && (
              <p className="text-xs leading-relaxed text-amber-300">
                This is the last image in the gallery.
                The product itself will not be deleted.
              </p>
            )}

            <p className="text-sm font-medium text-red-300">
              This action cannot be undone.
            </p>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">

              <button
                type="button"
                autoFocus
                disabled={pending === "remove"}
                onClick={() => setDeleteImageId(null)}
                className={secondaryButton}
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => void confirmDeleteImage()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-40"
              >

                {pending === "remove" ? (
                  <Loader2
                    size={17}
                    className="animate-spin"
                  />
                ) : (
                  <Trash2 size={17} />
                )}

                {pending === "remove"
                  ? "Deleting..."
                  : "Delete Image"}

              </button>

            </div>

          </div>
        )}

      </dialog>

      {/* GENERAL OPERATION PROGRESS */}

      {pending && pending !== "upload" && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-violet-500/30 bg-violet-500/10 p-4 text-sm text-violet-200"
        >

          <Loader2
            size={19}
            className="animate-spin"
          />

          {pending === "remove"

            ? "Deleting image and confirming storage cleanup..."

            : pending === "reorder"

              ? "Saving image order..."

              : pending === "cleanup"

                ? "Checking image storage..."

                : "Saving image changes..."}

        </div>
      )}

      {/* UPLOAD INPUT */}

      <input
        ref={inputRef}
        type="file"
        accept="image/webp,image/png,image/jpeg,.webp,.png,.jpg,.jpeg"
        multiple
        disabled={galleryDisabled}
        onChange={handleFileSelection}
        className="hidden"
      />

      {/* UPLOAD AREA */}

      <div
        onDragOver={(event) => {

          event.preventDefault();

          if (
            !galleryDisabled &&
            !dragImageRef.current &&
            Array.from(
              event.dataTransfer.types
            ).includes("Files")
          ) {

            event.dataTransfer.dropEffect = "copy";

            setUploadDragging(true);
          }
        }}
        onDragLeave={() => setUploadDragging(false)}
        onDrop={(event) => {

          event.preventDefault();

          setUploadDragging(false);

          if (
            !galleryDisabled &&
            !dragImageRef.current
          ) {

            void uploadFiles(
              Array.from(event.dataTransfer.files)
            );
          }
        }}
        className={`rounded-xl border-2 border-dashed p-6 text-center transition sm:p-8 ${
          uploadDragging && !galleryDisabled

            ? "border-violet-400 bg-violet-500/15"

            : "border-[#494951] bg-[#22222B]"
        }`}
      >

        <ImagePlus
          size={36}
          className="mx-auto mb-3 text-violet-400"
        />

        <p className="text-sm font-semibold">
          Add product images
        </p>

        <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
          Drag and drop images here,
          or select files from your device.
        </p>

        <button
          type="button"
          disabled={galleryDisabled}
          onClick={() => inputRef.current?.click()}
          className={`${primaryButton} mt-4`}
        >
          <Upload size={17} />
          Add Images
        </button>

        <p className="mt-3 text-xs leading-relaxed text-[#A1A1AA]">
          WebP, PNG, JPG, JPEG.
          Maximum approximately 4 MB per image.
        </p>

        <p className="mt-1 text-xs text-[#A1A1AA]">
          Alternative text is optional.
        </p>

      </div>

      {/* UPLOAD SPECIFICATIONS */}

      <ImageSpecifications />

      {/* UPLOAD PROGRESS */}

      {progress && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-4"
        >

          <div className="flex items-center gap-3">

            <Loader2
              size={20}
              className="shrink-0 animate-spin text-violet-400"
            />

            <div className="min-w-0 flex-1">

              <p className="text-sm font-semibold text-violet-200">

                {loading

                  ? "Refreshing media gallery..."

                  : `Processing image ${progress.current} of ${progress.total}`}

              </p>

              <p className="mt-1 break-all text-xs text-[#D4D4D8]">
                {progress.fileName}
              </p>

            </div>

          </div>

          <progress
            aria-label="Processed image files"
            max={progress.total}
            value={results.length}
            className="h-2 w-full accent-violet-500"
          />

          <p className="text-xs text-violet-200">
            Keep this page open during image processing.
          </p>

        </div>
      )}

      {/* UPLOAD RESULTS */}

      {results.length > 0 && (
        <div className="space-y-3">

          <h3 className="text-sm font-semibold">
            Upload Results
          </h3>

          {results.map((result, index) => (
            <UploadResultCard
              key={`${result.fileName}-${index}`}
              result={result}
            />
          ))}

        </div>
      )}

      {/* PENDING STORAGE CLEANUP */}

      {cleanupPending && (
        <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">

          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-200">

            <AlertCircle size={18} />

            Image storage cleanup pending

          </h3>

          <p className="text-xs leading-relaxed text-amber-200">
            An image was removed from the gallery,
            but its stored file deletion has not
            been confirmed.
          </p>

          <button
            type="button"
            disabled={galleryDisabled}
            onClick={() => void retryCleanup()}
            className={secondaryButton}
          >
            <RefreshCw size={15} />
            Retry Cleanup
          </button>

        </div>
      )}

      {/* STORAGE MAINTENANCE */}

      <details className="rounded-lg border border-[#34343F] bg-[#22222B] p-4">

        <summary className="cursor-pointer text-sm font-medium text-[#D4D4D8]">
          Image Storage Maintenance
        </summary>

        <div className="mt-3 space-y-3">

          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            Check and retry unfinished storage
            cleanup for previously deleted images.
            Active product images will not be deleted.
          </p>

          <button
            type="button"
            disabled={galleryDisabled}
            onClick={() => void retryCleanup()}
            className={secondaryButton}
          >

            <RefreshCw
              size={15}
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

      </details>

      {/* MEDIA MANAGEMENT NOTICES */}

      <div className="space-y-3 border-t border-[#34343F] pt-4">

        <div className="flex items-start gap-2">

          <Info
            size={17}
            className="shrink-0 text-violet-400"
          />

          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            Image changes save automatically.
            Product content, pricing, inventory and
            product visibility are managed separately.
          </p>

        </div>

        <div className="flex items-start gap-2">

          <EyeOff
            size={17}
            className="shrink-0 text-[#A1A1AA]"
          />

          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            New images remain private until approved.
            Only approve photographs that accurately
            represent the actual product and its
            reviewed packaging.
          </p>

        </div>

        <div className="flex items-start gap-2">

          <Star
            size={17}
            className="shrink-0 text-[#A1A1AA]"
          />

          <p className="text-xs leading-relaxed text-[#A1A1AA]">
            The first approved image is primary.
            Removing it automatically selects the
            next approved image, when available.
          </p>

        </div>

      </div>

    </section>
  );
}

// =================================================
// EXPORTED PRODUCT MEDIA COMPONENT
// =================================================

export default function ProductMediaManager({
  productId,
}: {
  productId: string;
}) {

  return (
    <MediaEditor
      key={productId}
      productId={productId}
    />
  );
}
