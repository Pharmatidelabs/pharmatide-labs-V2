"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Save,
  FileText,
  Globe,
  Loader2,
  CheckCircle2,
  AlertCircle,
  EyeOff,
  RotateCcw,
} from "lucide-react";

import ProductDraftFields from
  "@/components/admin/ProductDraftFields";

import type { NewProductContent } from
  "@/app/admin/products/create-actions";

import {
  saveProductDraftAction,
} from "@/app/admin/products/draft-actions";

import {
  publishProductContentAction,
} from "@/app/admin/products/publication-actions";

import type {
  ProductContentFormat,
} from "@/components/shared/ProductDescriptionRenderer";

import {
  parseProductHtml,
} from "@/lib/products/safe-description-html";


// =================================================
// PHARMATIDE LABS
// PRODUCT CONTENT MANAGEMENT
//
// Save Draft:
//   Private content only.
//
// Save:
//   Save and approve content for publication.
//
// Product visibility remains independent.
// Checkout authorization remains independent.
// =================================================


// =================================================
// PRODUCT CONTENT TYPES
// =================================================

export interface ProductContentDraft
  extends NewProductContent {

  product_id: string;

  product_name: string;

  slug: string;

  published: boolean;

  content_format: ProductContentFormat;

  revision: number;

  updated_at: string | null;

}


interface FormatAwareProductContentEditorProps {

  products: ProductContentDraft[];

}


interface SavedSnapshot {

  content: NewProductContent;

  format: ProductContentFormat;

  revision: number;

}


type SaveMode = "draft" | "publish";


interface EditorMessage {

  type: "success" | "error" | "warning";

  text: string;

}


// =================================================
// DARK MODE STYLING
// =================================================

const primaryButtonClass = [

  "inline-flex min-h-11 items-center",

  "justify-center gap-2 rounded-lg",

  "bg-violet-600 px-5 py-2.5",

  "text-sm font-semibold text-white",

  "transition hover:bg-violet-500",

  "focus-visible:outline-none",

  "focus-visible:ring-2",

  "focus-visible:ring-violet-400",

  "disabled:cursor-not-allowed",

  "disabled:opacity-50",

].join(" ");


const secondaryButtonClass = [

  "inline-flex min-h-11 items-center",

  "justify-center gap-2 rounded-lg",

  "border border-violet-500/40",

  "bg-violet-500/10 px-4 py-2.5",

  "text-sm font-semibold text-violet-200",

  "transition hover:bg-violet-500/20",

  "focus-visible:outline-none",

  "focus-visible:ring-2",

  "focus-visible:ring-violet-400",

  "disabled:cursor-not-allowed",

  "disabled:opacity-50",

].join(" ");


const neutralButtonClass = [

  "inline-flex min-h-11 items-center",

  "justify-center gap-2 rounded-lg",

  "border border-[#494951]",

  "bg-[#22222B] px-4 py-2.5",

  "text-sm font-medium text-[#D4D4D8]",

  "transition hover:bg-[#34343F]",

  "focus-visible:outline-none",

  "focus-visible:ring-2",

  "focus-visible:ring-violet-400",

  "disabled:cursor-not-allowed",

  "disabled:opacity-50",

].join(" ");


// =================================================
// EXTRACT ONLY EDITABLE CONTENT FIELDS
//
// Product identity and publication status must
// never become part of the content payload.
// =================================================

function extractContent(

  product: ProductContentDraft

): NewProductContent {

  return {

    short_description:
      product.short_description,

    product_description:
      product.product_description,

    product_highlights:
      product.product_highlights,

    research_faq:
      product.research_faq,

    scientific_references:
      product.scientific_references,

    image_alt_text:
      product.image_alt_text,

    seo_title:
      product.seo_title,

    meta_description:
      product.meta_description,

  };

}


// =================================================
// INDIVIDUAL PRODUCT EDITOR
// =================================================

function EditorForm({

  product,

  onDirty,

  onBusy,

  onSaved,

}: {

  product: ProductContentDraft;

  onDirty: (dirty: boolean) => void;

  onBusy: (busy: boolean) => void;

  onSaved: (
    product: ProductContentDraft
  ) => void;

}) {


  // ===============================================
  // EDITOR STATE
  // ===============================================

  const [content, setContent] =
    useState<NewProductContent>(

      () => extractContent(product)

    );


  const [format, setFormat] =
    useState<ProductContentFormat>(

      product.content_format

    );


  const [saved, setSaved] =
    useState<SavedSnapshot>(() => ({

      content: extractContent(product),

      format: product.content_format,

      revision: product.revision,

    }));


  const [productVisible, setProductVisible] =
    useState(product.published);


  const [saving, setSaving] =
    useState<SaveMode | null>(null);


  const [message, setMessage] =
    useState<EditorMessage | null>(null);


  const [refreshRequired, setRefreshRequired] =
    useState(false);


  const [publishedRevision, setPublishedRevision] =
    useState<number | null>(null);


  const [publicationVersion, setPublicationVersion] =
    useState<number | null>(null);


  const requestInProgress = useRef(false);


  // ===============================================
  // DETECT UNSAVED CHANGES
  // ===============================================

  const dirty =

    format !== saved.format ||

    JSON.stringify(content) !==
      JSON.stringify(saved.content);


  // ===============================================
  // VALIDATE HTML
  // ===============================================

  const htmlValidation = useMemo(() => {

    if (format !== "html_v1") {
      return null;
    }

    return parseProductHtml(

      content.product_description

    );

  }, [format, content.product_description]);


  const invalidHtml =

    htmlValidation !== null &&

    !htmlValidation.valid;


  const busy = saving !== null;


  const controlsDisabled =

    busy || refreshRequired;


  const canSaveDraft =

    !controlsDisabled &&

    !invalidHtml &&

    dirty;


  // Save must work even when the current draft
  // has already been saved privately.

  const canPublish =

    !controlsDisabled &&

    !invalidHtml &&

    (
      dirty ||
      publishedRevision !== saved.revision
    );


  // ===============================================
  // UNSAVED CHANGE PROTECTION
  // ===============================================

  useEffect(() => {

    onDirty(dirty);

  }, [dirty, onDirty]);


  useEffect(() => {

    onBusy(busy);

  }, [busy, onBusy]);


  useEffect(() => {

    if (!dirty && !busy) {
      return;
    }


    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {

      event.preventDefault();

      event.returnValue = "";

    }


    window.addEventListener(

      "beforeunload",

      handleBeforeUnload

    );


    return () => {

      window.removeEventListener(

        "beforeunload",

        handleBeforeUnload

      );

    };

  }, [dirty, busy]);


  // ===============================================
  // CONTENT CHANGES
  // ===============================================

  function handleContentChange(

    nextContent: NewProductContent

  ) {

    if (
      requestInProgress.current ||
      refreshRequired
    ) {
      return;
    }

    setContent(nextContent);

    setMessage(null);

  }


  function handleFormatChange(

    nextFormat: ProductContentFormat

  ) {

    if (
      requestInProgress.current ||
      refreshRequired
    ) {
      return;
    }

    setFormat(nextFormat);

    setMessage(null);

  }


  // ===============================================
  // DISCARD UNSAVED CHANGES
  //
  // Restores the latest saved draft.
  // Does not roll back published content.
  // ===============================================

  function discardChanges() {

    if (

      requestInProgress.current ||

      refreshRequired ||

      !dirty

    ) {
      return;
    }


    const confirmed = window.confirm(

      "Discard your unsaved changes and restore " +
      "the last saved product content?"

    );


    if (!confirmed) {
      return;
    }


    setContent({
      ...saved.content,
    });


    setFormat(saved.format);


    setMessage({

      type: "success",

      text:
        "Unsaved changes discarded. The last saved content has been restored.",

    });

  }


  // ===============================================
  // SAVE DRAFT OR PUBLISH CONTENT
  // ===============================================

  async function saveContent(
    mode: SaveMode
  ) {

    if (

      requestInProgress.current ||

      refreshRequired ||

      invalidHtml

    ) {
      return;
    }


    if (mode === "draft" && !dirty) {
      return;
    }


    if (

      mode === "publish" &&

      !dirty &&

      publishedRevision === saved.revision

    ) {
      return;
    }


    // =============================================
    // PRE-PUBLICATION REQUIREMENTS
    // =============================================

    if (mode === "publish") {


      if (!content.product_description.trim()) {

        setMessage({

          type: "error",

          text:
            "A product description is required before publication.",

        });

        return;

      }


      if (!content.scientific_references.trim()) {

        setMessage({

          type: "error",

          text:
            "Add genuine scientific references before publishing this product content.",

        });

        return;

      }


      const visibilityNotice = productVisible

        ? "These approved changes will be eligible for display on the public product page."

        : "This product is currently hidden. Its content will be approved, but the product will remain hidden.";


      const confirmed = window.confirm(

        "Save and approve product content?\n\n" +

        visibilityNotice +

        "\n\nBy continuing, you confirm that you have reviewed the description, research information and supporting scientific references for accuracy."

      );


      if (!confirmed) {
        return;
      }

    }


    // =============================================
    // PREVENT DUPLICATE SAVE REQUESTS
    // =============================================

    requestInProgress.current = true;

    setSaving(mode);

    onBusy(true);

    setMessage(null);


    const submittedContent = {
      ...content,
    };


    const submittedFormat = format;


    try {


      const input = {

        productId:
          product.product_id,

        expectedRevision:
          saved.revision,

        expectedContentFormat:
          saved.format,

        contentFormat:
          submittedFormat,

        content:
          submittedContent,

      };


      let nextRevision: number;

      let nextFormat: ProductContentFormat;

      let nextVisibility = productVisible;

      let nextUpdatedAt = product.updated_at;

      let nextMessage: EditorMessage;


      // ===========================================
      // PRIVATE DRAFT SAVE
      // ===========================================

      if (mode === "draft") {


        const result =

          await saveProductDraftAction(input);


        if (!result.success) {

          setRefreshRequired(
            result.refreshRequired
          );


          setMessage({

            type: "error",

            text: result.message,

          });


          return;

        }


        if (

          result.productId !==
            product.product_id ||

          result.revision !==
            saved.revision + 1 ||

          result.contentFormat !==
            submittedFormat

        ) {

          setRefreshRequired(true);


          setMessage({

            type: "error",

            text:
              "The draft save response could not be confirmed. Refresh the editor before saving again.",

          });


          return;

        }


        nextRevision = result.revision;

        nextFormat = result.contentFormat;


        nextMessage = {

          type: "success",

          text:
            "Private draft saved. The public website has not been changed.",

        };

      } else {


        // =========================================
        // SAVE AND APPROVE FOR PUBLICATION
        // =========================================

        const result =

          await publishProductContentAction({

            ...input,

            reviewConfirmed: true,

          });


        if (!result.success) {

          setRefreshRequired(
            result.refreshRequired
          );


          setMessage({

            type: "error",

            text: result.message,

          });


          return;

        }


        if (

          result.productId !==
            product.product_id ||

          result.revision !==
            saved.revision + 1 ||

          result.contentFormat !==
            submittedFormat ||

          result.slug !== product.slug

        ) {

          setRefreshRequired(true);


          setMessage({

            type: "error",

            text:
              "The publication response could not be confirmed. Refresh the editor before saving again.",

          });


          return;

        }


        nextRevision = result.revision;

        nextFormat = result.contentFormat;

        nextVisibility = result.productVisible;

        nextUpdatedAt = result.approvedAt;


        setPublishedRevision(
          result.revision
        );


        setPublicationVersion(
          result.publicationVersion
        );


        nextMessage = {

          type: result.cacheRefreshConfirmed

            ? "success"

            : "warning",

          text: result.message,

        };

      }


      // ===========================================
      // UPDATE THE CONFIRMED SAVED SNAPSHOT
      //
      // Subsequent saves use the latest database
      // revision rather than the initial revision.
      // ===========================================

      setSaved({

        content: submittedContent,

        format: nextFormat,

        revision: nextRevision,

      });


      setContent(submittedContent);

      setFormat(nextFormat);

      setProductVisible(nextVisibility);

      setMessage(nextMessage);

      setRefreshRequired(false);

      onDirty(false);


      // Preserve confirmed changes when the
      // owner switches between products.

      onSaved({

        ...product,

        ...submittedContent,

        content_format: nextFormat,

        revision: nextRevision,

        published: nextVisibility,

        updated_at: nextUpdatedAt,

      });


    } catch {


      // A network interruption may occur after
      // the database has committed the operation.
      // Require a refresh to avoid stale retries.

      setRefreshRequired(true);


      setMessage({

        type: "error",

        text:
          "The save request could not be confirmed. Refresh the page to retrieve the latest saved content before trying again.",

      });


    } finally {


      requestInProgress.current = false;

      setSaving(null);

      onBusy(false);

    }

  }


  // ===============================================
  // SHARED SAVE CONTROLS
  //
  // Display the same controls at the top and
  // bottom of the product editor.
  // ===============================================

  function renderSaveControls() {

    return (

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">


        <button
          type="button"
          disabled={
            controlsDisabled || !dirty
          }
          onClick={discardChanges}
          className={neutralButtonClass}
        >

          <RotateCcw
            size={16}
            aria-hidden="true"
          />

          Discard Changes

        </button>


        <button
          type="button"
          disabled={!canSaveDraft}
          onClick={() => {

            void saveContent("draft");

          }}
          className={secondaryButtonClass}
        >

          {saving === "draft" ? (

            <Loader2
              size={17}
              className="animate-spin"
              aria-hidden="true"
            />

          ) : (

            <FileText
              size={17}
              aria-hidden="true"
            />

          )}

          {saving === "draft"

            ? "Saving Draft..."

            : "Save Draft"}

        </button>


        <button
          type="button"
          disabled={!canPublish}
          onClick={() => {

            void saveContent("publish");

          }}
          className={primaryButtonClass}
        >

          {saving === "publish" ? (

            <Loader2
              size={17}
              className="animate-spin"
              aria-hidden="true"
            />

          ) : (

            <Save
              size={17}
              aria-hidden="true"
            />

          )}

          {saving === "publish"

            ? "Saving..."

            : "Save"}

        </button>

      </div>

    );

  }


  // ===============================================
  // STATUS MESSAGE
  // ===============================================

  function renderMessage() {

    if (!message) {
      return null;
    }


    const messageClass =

      message.type === "success"

        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"

        : message.type === "warning"

          ? "border-amber-500/30 bg-amber-500/10 text-amber-300"

          : "border-red-500/30 bg-red-500/10 text-red-300";


    return (

      <div
        role={
          message.type === "error"
            ? "alert"
            : "status"
        }
        className={`flex items-start gap-3 rounded-lg border p-4 text-sm leading-relaxed ${messageClass}`}
      >

        {message.type === "success" ? (

          <CheckCircle2
            size={19}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

        ) : (

          <AlertCircle
            size={19}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

        )}

        <p className="min-w-0 flex-1">

          {message.text}

        </p>

      </div>

    );

  }


  // ===============================================
  // EDITOR INTERFACE
  // ===============================================

  return (

    <div
      className="min-w-0 space-y-5 text-[#F4F4F5] [color-scheme:dark]"
      aria-busy={busy}
    >


      {/* =========================================
          PRODUCT CONTENT HEADER
          ========================================= */}

      <div className="rounded-xl border border-[#34343F] bg-[#18181F] p-4 sm:p-5">


        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">


          <div className="min-w-0 flex-1">


            <h3 className="break-words text-xl font-semibold text-[#F4F4F5]">

              {product.product_name}

            </h3>


            <p className="mt-1 text-sm text-[#A1A1AA]">

              Manage product content and search
              engine information.

            </p>


            <div className="mt-3 flex flex-wrap items-center gap-2">


              <span className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-300">

                {format === "html_v1"

                  ? "HTML"

                  : format === "markdown_v1"

                    ? "Markdown"

                    : "Plain text"}

              </span>


              <span className="rounded-md border border-[#494951] bg-[#22222B] px-2.5 py-1 text-xs text-[#D4D4D8]">

                {saved.revision > 0

                  ? `Draft revision ${saved.revision}`

                  : "New content draft"}

              </span>


              {dirty && (

                <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">

                  Unsaved changes

                </span>

              )}


              {publicationVersion !== null && (

                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">

                  Approved version {publicationVersion}

                </span>

              )}

            </div>

          </div>


          {renderSaveControls()}


        </div>


        {/* PRODUCT VISIBILITY */}

        <div className="mt-4 border-t border-[#34343F] pt-4">


          {productVisible ? (

            <div className="flex items-start gap-2">

              <Globe
                size={18}
                className="mt-0.5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />

              <div>

                <p className="text-sm font-medium text-emerald-300">

                  Visible on storefront

                </p>

                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">

                  Save approves product content
                  for display on the public website.

                </p>

              </div>

            </div>

          ) : (

            <div className="flex items-start gap-2">

              <EyeOff
                size={18}
                className="mt-0.5 shrink-0 text-[#A1A1AA]"
                aria-hidden="true"
              />

              <div>

                <p className="text-sm font-medium text-[#D4D4D8]">

                  Hidden from storefront

                </p>

                <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">

                  Save approves the content
                  without making this product visible.

                </p>

              </div>

            </div>

          )}

        </div>


      </div>


      {/* SAVE RESULT */}

      {renderMessage()}


      {/* REFRESH REQUIRED NOTICE */}

      {refreshRequired && (

        <div className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">

          <p className="text-sm leading-relaxed text-amber-200">

            The latest saved revision must be
            retrieved before further editing.

          </p>

          <button
            type="button"
            onClick={() => {

              window.location.reload();

            }}
            className={neutralButtonClass}
          >

            <RotateCcw
              size={16}
              aria-hidden="true"
            />

            Refresh Editor

          </button>

        </div>

      )}


      {/* INVALID HTML NOTICE */}

      {invalidHtml && (

        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
        >

          Correct the HTML validation errors
          before saving or publishing.

        </div>

      )}


      {/* =========================================
          SHARED PRODUCT DESCRIPTION AND SEO FIELDS

          Retains the deployed Tiptap editor.
          ========================================= */}

      <ProductDraftFields

        content={content}

        onChange={handleContentChange}

        productName={product.product_name}

        productSlug={product.slug}

        contentFormat={format}

        onContentFormatChange={
          handleFormatChange
        }

        disabled={controlsDisabled}

      />


      {/* =========================================
          BOTTOM SAVE CONTROLS
          ========================================= */}

      <div className="space-y-4 rounded-xl border border-[#34343F] bg-[#18181F] p-4 sm:p-5">


        <div className="grid gap-3 md:grid-cols-2">


          <div className="rounded-lg border border-[#34343F] bg-[#22222B] p-4">

            <div className="flex items-center gap-2">

              <FileText
                size={18}
                className="text-violet-300"
                aria-hidden="true"
              />

              <p className="text-sm font-semibold text-[#F4F4F5]">

                Save Draft

              </p>

            </div>

            <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">

              Save your work privately.
              Existing public product content
              remains unchanged.

            </p>

          </div>


          <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-4">

            <div className="flex items-center gap-2">

              <Save
                size={18}
                className="text-violet-300"
                aria-hidden="true"
              />

              <p className="text-sm font-semibold text-[#F4F4F5]">

                Save

              </p>

            </div>

            <p className="mt-2 text-xs leading-relaxed text-violet-200">

              Save and approve reviewed product
              content. Visible products become
              eligible to display these changes
              on the website.

            </p>

          </div>


        </div>


        {renderMessage()}


        {renderSaveControls()}


        <p className="text-xs leading-relaxed text-[#A1A1AA]">

          Content publication does not change
          product visibility, pricing, inventory
          or checkout authorization.

        </p>


      </div>


    </div>

  );

}


// =================================================
// MAIN FORMAT-AWARE PRODUCT CONTENT EDITOR
//
// Supports both:
// 1. Individual product administration pages.
// 2. Multi-product content management panels.
// =================================================

export default function FormatAwareProductContentEditor({

  products,

}: FormatAwareProductContentEditorProps) {


  const [selectedId, setSelectedId] =
    useState(

      products[0]?.product_id ?? ""

    );


  const [dirty, setDirty] =
    useState(false);


  const [busy, setBusy] =
    useState(false);


  const [localProducts, setLocalProducts] =
    useState<
      Record<string, ProductContentDraft>
    >({});


  // Use the locally confirmed saved revision
  // if it is newer than the incoming server data.

  const effectiveProducts = products.map(

    (product) => {


      const local =

        localProducts[product.product_id];


      if (

        local &&

        local.revision > product.revision

      ) {

        return local;

      }


      return product;

    }

  );


  const selectedProduct =

    effectiveProducts.find(

      (product) =>

        product.product_id === selectedId

    ) ??

    effectiveProducts[0];


  // ===============================================
  // CHANGE SELECTED PRODUCT
  // ===============================================

  function selectProduct(
    nextId: string
  ) {

    if (

      busy ||

      nextId === selectedProduct?.product_id

    ) {
      return;
    }


    if (

      !effectiveProducts.some(

        (product) =>
          product.product_id === nextId

      )

    ) {
      return;
    }


    if (dirty) {

      const confirmed = window.confirm(

        "This product has unsaved changes. " +

        "Switching products will discard those changes. Continue?"

      );


      if (!confirmed) {
        return;
      }

    }


    setDirty(false);

    setSelectedId(nextId);

  }


  // ===============================================
  // CACHE CONFIRMED PRODUCT SAVES
  // ===============================================

  function handleSaved(

    product: ProductContentDraft

  ) {

    setLocalProducts((previous) => ({

      ...previous,

      [product.product_id]: product,

    }));

  }


  // ===============================================
  // EMPTY PRODUCT STATE
  // ===============================================

  if (!selectedProduct) {

    return (

      <div className="rounded-xl border border-[#34343F] bg-[#18181F] p-5">

        <p className="text-sm text-[#A1A1AA]">

          No products are available for
          content editing.

        </p>

      </div>

    );

  }


  // ===============================================
  // MAIN INTERFACE
  // ===============================================

  return (

    <div className="min-w-0 space-y-5">


      {/* PRODUCT SELECTOR */}

      {effectiveProducts.length > 1 && (

        <div className="space-y-2 rounded-xl border border-[#34343F] bg-[#18181F] p-4">

          <label
            htmlFor="product-content-selector"
            className="block text-sm font-semibold text-[#F4F4F5]"
          >

            Select Product

          </label>


          <select

            id="product-content-selector"

            value={selectedProduct.product_id}

            disabled={busy}

            onChange={(event) => {

              selectProduct(
                event.target.value
              );

            }}

            className="block min-h-12 w-full rounded-lg border border-[#494951] bg-[#22222B] px-3 py-3 text-base text-[#F4F4F5] outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 disabled:opacity-50 [color-scheme:dark]"

          >


            {effectiveProducts.map(

              (product) => (

                <option

                  key={product.product_id}

                  value={product.product_id}

                >

                  {product.product_name}

                  {product.published

                    ? ""

                    : " (Hidden)"}

                </option>

              )

            )}


          </select>

        </div>

      )}


      {/* INDIVIDUAL PRODUCT EDITOR */}

      <EditorForm

        key={selectedProduct.product_id}

        product={selectedProduct}

        onDirty={setDirty}

        onBusy={setBusy}

        onSaved={handleSaved}

      />


    </div>

  );

}
