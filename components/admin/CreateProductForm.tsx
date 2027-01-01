"use client";

import Link from "next/link";

import { useRouter } from "next/navigation";

import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ArrowLeft,
  Package,
  ShieldCheck,
  EyeOff,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

import ProductDraftFields from
  "@/components/admin/ProductDraftFields";

import type { ProductContentFormat } from
  "@/components/shared/ProductDescriptionRenderer";

import {
  parseProductHtml,
} from "@/lib/products/safe-description-html";

import {
  createProductAction,
  type NewProductContent,
  type CreateProductResult,
} from "@/app/admin/products/create-actions";


// =================================================
// PHARMATIDE LABS
// FORMAT-AWARE DARK MODE PRODUCT CREATION FORM
// =================================================

const EMPTY_CONTENT: NewProductContent = {
  short_description: "",
  product_description: "",
  product_highlights: "",
  research_faq: "",
  scientific_references: "",
  image_alt_text: "",
  seo_title: "",
  meta_description: "",
};

const sectionClassName =
  "min-w-0 rounded-xl border border-[#34343F] " +
  "bg-[#18181F] p-4 sm:p-6";

const inputClassName = [
  "block w-full rounded-lg border",
  "border-[#34343F] bg-[#22222B]",
  "px-3 py-3 text-base text-[#F4F4F5]",
  "placeholder:text-[#A1A1AA]",
  "outline-none transition",
  "focus:border-violet-500",
  "focus:ring-2 focus:ring-violet-500/20",
  "disabled:cursor-not-allowed",
  "disabled:opacity-60",
  "[color-scheme:dark]",
].join(" ");

const labelClassName =
  "block text-sm font-semibold text-[#F4F4F5]";

const helpClassName =
  "text-xs leading-relaxed text-[#A1A1AA]";


// =================================================
// VALIDATION UTILITIES
// =================================================

function generateSlug(name: string): string {

  return name
    .trim()
    .toLowerCase()
    .replace(/\+/g, " plus ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

}

function validSlug(slug: string): boolean {

  return (
    slug.length >= 1 &&
    slug.length <= 150 &&
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
  );

}

function validQuantity(value: string): boolean {

  const normalized = value.trim();

  if (!/^\d{1,4}(\.\d{1,3})?$/.test(normalized)) {
    return false;
  }

  const quantity = Number(normalized);

  return (
    Number.isFinite(quantity) &&
    quantity > 0 &&
    quantity <= 9999.999
  );

}

type SuccessfulCreation = Extract<
  CreateProductResult,
  { success: true }
>;


// =================================================
// REUSABLE SAVE BUTTON
// =================================================

function SaveButton({
  disabled,
  saving,
  created,
}: {
  disabled: boolean;
  saving: boolean;
  created: boolean;
}) {

  return (
    <button
      type="submit"
      disabled={disabled}
      className={[
        "inline-flex min-h-12 items-center",
        "justify-center gap-2 rounded-lg",
        "bg-[#7C3AED] px-5 py-3",
        "text-sm font-semibold text-white",
        "transition hover:bg-[#6D28D9]",
        "focus:outline-none focus:ring-2",
        "focus:ring-violet-400",
        "disabled:cursor-not-allowed",
        "disabled:opacity-50",
        "w-full sm:w-auto",
      ].join(" ")}
    >

      {saving ? (
        <Loader2
          size={17}
          className="animate-spin"
          aria-hidden="true"
        />
      ) : (
        <Save size={17} aria-hidden="true" />
      )}

      {created
        ? "Product Created"
        : saving
          ? "Creating Product..."
          : "Save Product Draft"}

    </button>
  );
}


// =================================================
// MAIN PRODUCT CREATION FORM
// =================================================

export default function CreateProductForm() {

  const router = useRouter();

  const submittingRef = useRef(false);

  const [name, setName] = useState("");

  const [quantity, setQuantity] = useState("");

  const [customSlug, setCustomSlug] =
    useState("");

  const [content, setContent] =
    useState<NewProductContent>({
      ...EMPTY_CONTENT,
    });

  const [contentFormat, setContentFormat] =
    useState<ProductContentFormat>(
      "markdown_v1"
    );

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState("");

  const [created, setCreated] =
    useState<SuccessfulCreation | null>(null);


  // ===============================================
  // DERIVED PRODUCT FORM STATE
  // ===============================================

  const generatedSlug = generateSlug(name);

  const effectiveSlug =
    customSlug.trim().toLowerCase() ||
    generatedSlug;

  const nameIsValid =
    name.trim().length > 0 &&
    Array.from(name.trim()).length <= 150 &&
    !/[\u0000-\u001f\u007f-\u009f]/.test(
      name.trim()
    );

  const quantityIsValid =
    validQuantity(quantity);

  const slugIsValid =
    validSlug(effectiveSlug);


  // ===============================================
  // CLIENT-SIDE HTML VALIDATION
  //
  // The server independently validates HTML again.
  // ===============================================

  const htmlValidation = useMemo(() => {

    if (contentFormat !== "html_v1") {
      return null;
    }

    return parseProductHtml(
      content.product_description
    );

  }, [
    contentFormat,
    content.product_description,
  ]);

  const htmlIsValid =
    htmlValidation === null ||
    htmlValidation.valid;

  const formIsValid =
    nameIsValid &&
    quantityIsValid &&
    slugIsValid &&
    htmlIsValid;

  const formDisabled =
    saving || created !== null;

  const saveDisabled =
    formDisabled || !formIsValid;


  // ===============================================
  // SUBMIT SECURE PRODUCT CREATION REQUEST
  // ===============================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    if (
      submittingRef.current ||
      created !== null
    ) {
      return;
    }

    setError("");

    if (!nameIsValid) {
      setError(
        "Enter a valid product name between 1 and 150 characters."
      );
      return;
    }

    if (!quantityIsValid) {
      setError(
        "Enter a labeled quantity between 0.001 and 9999.999 mg."
      );
      return;
    }

    if (!slugIsValid) {
      setError(
        "Enter a valid URL handle using lowercase letters, numbers and single hyphens."
      );
      return;
    }

    if (htmlValidation && !htmlValidation.valid) {
      setError(
        `HTML validation failed on line ${htmlValidation.line}: ` +
        htmlValidation.message
      );
      return;
    }

    submittingRef.current = true;
    setSaving(true);

    let result: CreateProductResult;

    try {

      result = await createProductAction({
        name: name.trim(),
        labeledQuantityMg: quantity.trim(),
        slug: effectiveSlug,
        content,
        contentFormat,
      });

    } catch {

      setError(
        "Unable to confirm product creation. " +
        "Check the product list before submitting again."
      );

      setSaving(false);
      submittingRef.current = false;
      return;
    }

    if (!result.success) {

      setError(result.message);
      setSaving(false);
      submittingRef.current = false;
      return;

    }

    setCreated(result);
    setSaving(false);

    try {
      router.replace(result.redirectPath);
    } catch {
      // The product was already created.
      // The success panel provides a direct link.
    }
  }


  return (
    <form
      onSubmit={handleSubmit}
      aria-busy={saving}
      className="min-w-0 space-y-6 text-[#F4F4F5] [color-scheme:dark]"
    >

      {/* =========================================
          PAGE HEADER
          ========================================= */}

      <div className="space-y-4">

        <Link
          href="/admin/products"
          className="inline-flex items-center gap-2 text-sm font-medium text-violet-300 hover:text-violet-200"
        >
          <ArrowLeft size={16} />
          Back to Products
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

          <div className="min-w-0">

            <div className="flex flex-wrap items-center gap-3">

              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Add Product
              </h1>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">
                <EyeOff size={12} />
                Draft
              </span>

            </div>

            <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
              Create a research product and manage its
              description, HTML formatting, research
              information and search engine listing.
            </p>

          </div>

          <SaveButton
            disabled={saveDisabled}
            saving={saving}
            created={created !== null}
          />

        </div>

      </div>


      {/* OWNER ACCESS NOTICE */}

      <div className="flex items-start gap-3 rounded-xl border border-violet-500/25 bg-violet-500/10 p-4">

        <ShieldCheck
          size={20}
          className="mt-0.5 shrink-0 text-violet-300"
        />

        <div className="min-w-0">

          <p className="text-sm font-semibold text-violet-200">
            Secure owner access
          </p>

          <p className="mt-1 text-xs leading-relaxed text-violet-200/80">
            Products are created privately. Saving
            a draft does not publish the product
            or authorize customer purchases.
          </p>

        </div>

      </div>


      {/* ERROR MESSAGE */}

      {error && (

        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4"
        >

          <AlertCircle
            size={20}
            className="shrink-0 text-red-400"
          />

          <div className="min-w-0">

            <p className="text-sm font-semibold text-red-300">
              Product could not be confirmed
            </p>

            <p className="mt-1 break-words text-sm text-red-200">
              {error}
            </p>

            <Link
              href="/admin/products"
              className="mt-2 inline-block text-sm font-medium text-red-200 underline"
            >
              Check existing products
            </Link>

          </div>

        </div>

      )}


      {/* CONFIRMED CREATION */}

      {created && (

        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4"
        >

          <CheckCircle2
            size={20}
            className="shrink-0 text-emerald-400"
          />

          <div className="min-w-0">

            <p className="text-sm font-semibold text-emerald-300">
              Product draft created successfully
            </p>

            <p className="mt-1 text-sm text-emerald-200">
              {created.name}
              {" · "}
              {created.productCode}
            </p>

            <p className="mt-1 break-all text-xs text-emerald-200">
              SKU: {created.sku}
            </p>

            <p className="mt-1 text-xs text-emerald-200">
              Saved description format:{" "}
              {created.contentFormat === "html_v1"
                ? "HTML"
                : created.contentFormat === "markdown_v1"
                  ? "Markdown"
                  : "Plain text"}
            </p>

            <Link
              href={created.redirectPath}
              className="mt-3 inline-block text-sm font-semibold text-emerald-300 underline"
            >
              Continue editing product
            </Link>

          </div>

        </div>

      )}


      {/* =========================================
          MAIN CREATION LAYOUT
          ========================================= */}

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">

        <div className="min-w-0 space-y-6">

          <section className={sectionClassName}>

            <div className="mb-5 flex items-start gap-3 border-b border-[#34343F] pb-4">

              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/15">

                <Package
                  size={20}
                  className="text-violet-300"
                />

              </div>

              <div className="min-w-0">

                <h2 className="text-lg font-semibold">
                  Product information
                </h2>

                <p className="mt-1 text-sm text-[#A1A1AA]">
                  Enter the product identity and
                  labeled quantity.
                </p>

              </div>

            </div>

            <div className="space-y-6">

              {/* PRODUCT NAME */}

              <div className="space-y-2">

                <label
                  htmlFor="product-name"
                  className={labelClassName}
                >
                  Product name
                  <span className="ml-1 text-violet-300">
                    *
                  </span>
                </label>

                <input
                  id="product-name"
                  name="productName"
                  type="text"
                  required
                  value={name}
                  disabled={formDisabled}
                  maxLength={150}
                  autoComplete="off"
                  placeholder="Enter product name"
                  onChange={(event) =>
                    setName(event.target.value)
                  }
                  className={inputClassName}
                />

                <div className="flex items-center justify-between gap-3">

                  <p className={helpClassName}>
                    Enter the documented product name.
                  </p>

                  <span className="shrink-0 text-xs text-[#A1A1AA]">
                    {Array.from(name).length}/150
                  </span>

                </div>

              </div>


              {/* LABELED QUANTITY */}

              <div className="space-y-2">

                <label
                  htmlFor="product-quantity"
                  className={labelClassName}
                >
                  Labeled quantity
                  <span className="ml-1 text-violet-300">
                    *
                  </span>
                </label>

                <div className="relative">

                  <input
                    id="product-quantity"
                    name="labeledQuantityMg"
                    type="text"
                    inputMode="decimal"
                    required
                    value={quantity}
                    disabled={formDisabled}
                    maxLength={12}
                    autoComplete="off"
                    placeholder="Enter quantity"
                    aria-invalid={
                      quantity.length > 0 &&
                      !quantityIsValid
                    }
                    onChange={(event) =>
                      setQuantity(event.target.value)
                    }
                    className={`${inputClassName} pr-16`}
                  />

                  <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-[#A1A1AA]">
                    mg
                  </span>

                </div>

                <p className={helpClassName}>
                  Documented quantity stated on the
                  product label. Not a dosage recommendation.
                </p>

                {quantity.length > 0 &&
                  !quantityIsValid && (

                    <p className="text-xs text-red-400">
                      Enter a positive quantity with
                      no more than three decimal places.
                    </p>

                  )}

              </div>


              {/* URL HANDLE */}

              <div className="space-y-2">

                <label
                  htmlFor="product-slug"
                  className={labelClassName}
                >
                  URL handle
                </label>

                <input
                  id="product-slug"
                  name="productSlug"
                  type="text"
                  value={customSlug}
                  disabled={formDisabled}
                  maxLength={150}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={
                    generatedSlug || "product-name"
                  }
                  aria-invalid={
                    effectiveSlug.length > 0 &&
                    !slugIsValid
                  }
                  onChange={(event) =>
                    setCustomSlug(
                      event.target.value.toLowerCase()
                    )
                  }
                  className={inputClassName}
                />

                <p className={helpClassName}>
                  Automatically generated from the
                  product name unless customized.
                </p>

                <div className="break-all rounded-lg border border-[#34343F] bg-[#22222B] p-3 text-xs text-violet-300">
                  {`https://pharmatidelabs.com/products/${effectiveSlug || "product-name"}`}
                </div>

                {effectiveSlug.length > 0 &&
                  !slugIsValid && (

                    <p className="text-xs text-red-400">
                      Use lowercase letters, numbers
                      and single hyphens.
                    </p>

                  )}

                {customSlug !== "" && (

                  <button
                    type="button"
                    disabled={formDisabled}
                    onClick={() => setCustomSlug("")}
                    className="text-xs font-medium text-violet-300 hover:text-violet-200 disabled:opacity-50"
                  >
                    Restore automatically generated URL
                  </button>

                )}

              </div>

            </div>

          </section>


          {/* =====================================
              FORMAT-AWARE CONTENT EDITOR
              ===================================== */}

          <ProductDraftFields
            content={content}
            onChange={setContent}
            productName={name}
            productSlug={effectiveSlug}
            contentFormat={contentFormat}
            onContentFormatChange={setContentFormat}
            disabled={formDisabled}
          />

        </div>


        {/* =======================================
            PRODUCT ORGANIZATION
            ======================================= */}

        <aside className="min-w-0 space-y-6">

          <section className={sectionClassName}>

            <h2 className="text-base font-semibold">
              Product status
            </h2>

            <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3">

              <EyeOff
                size={17}
                className="shrink-0 text-amber-300"
              />

              <span className="text-sm font-medium text-amber-300">
                Unpublished draft
              </span>

            </div>

            <p className={`mt-3 ${helpClassName}`}>
              The product remains hidden until required
              verification and publication are completed.
            </p>

          </section>


          {/* PRODUCT IDENTIFIERS */}

          <section className={sectionClassName}>

            <h2 className="text-base font-semibold">
              Product identifiers
            </h2>

            <div className="mt-4 space-y-4">

              <div>

                <p className={helpClassName}>
                  Product code
                </p>

                <p className="mt-1 break-all text-sm font-medium text-violet-300">
                  {created
                    ? created.productCode
                    : "Automatically generated"}
                </p>

              </div>

              <div className="border-t border-[#34343F] pt-3">

                <p className={helpClassName}>
                  SKU
                </p>

                <p className="mt-1 break-all text-sm font-medium text-violet-300">
                  {created
                    ? created.sku
                    : "Automatically generated"}
                </p>

              </div>

              <div className="border-t border-[#34343F] pt-3">

                <p className={helpClassName}>
                  Initial variants
                </p>

                <p className="mt-1 text-sm font-medium">
                  1
                </p>

              </div>

              <div className="border-t border-[#34343F] pt-3">

                <p className={helpClassName}>
                  Description format
                </p>

                <p className="mt-1 text-sm font-medium text-violet-300">
                  {contentFormat === "html_v1"
                    ? "HTML"
                    : contentFormat === "plain_text"
                      ? "Plain text"
                      : "Markdown"}
                </p>

              </div>

            </div>

          </section>


          {/* REQUIRED INFORMATION */}

          <section className={sectionClassName}>

            <h2 className="text-base font-semibold">
              Required to create draft
            </h2>

            <div className="mt-4 space-y-3">

              {[
                {
                  label: "Product name",
                  complete: nameIsValid,
                },
                {
                  label: "Labeled quantity",
                  complete: quantityIsValid,
                },
                {
                  label: "Valid URL handle",
                  complete: slugIsValid,
                },
                ...(contentFormat === "html_v1"
                  ? [
                      {
                        label: "Valid HTML formatting",
                        complete: htmlIsValid,
                      },
                    ]
                  : []),
              ].map((item) => (

                <div
                  key={item.label}
                  className="flex items-center gap-2"
                >

                  {item.complete ? (

                    <CheckCircle2
                      size={16}
                      className="shrink-0 text-emerald-400"
                    />

                  ) : (

                    <div className="h-4 w-4 shrink-0 rounded-full border border-[#71717A]" />

                  )}

                  <span
                    className={
                      item.complete
                        ? "text-sm text-[#F4F4F5]"
                        : "text-sm text-[#A1A1AA]"
                    }
                  >
                    {item.label}
                  </span>

                </div>

              ))}

            </div>

            <p className={`mt-4 ${helpClassName}`}>
              Descriptions and SEO fields are optional
              when creating a draft. HTML must be valid
              when supplied in HTML mode. Publication
              requirements are evaluated separately.
            </p>

          </section>


          {/* ADDITIONAL CONFIGURATION */}

          <section className={sectionClassName}>

            <h2 className="text-base font-semibold">
              Additional configuration
            </h2>

            <p className={`mt-2 ${helpClassName}`}>
              After creation, the individual product
              editor opens for additional configuration.
            </p>

            <div className="mt-4 space-y-3">

              {[
                "Retail pricing",
                "Wholesale cost",
                "Inventory quantities",
                "Product images",
                "Research collections",
                "Certificates of analysis",
                "Publication verification",
              ].map((item) => (

                <div
                  key={item}
                  className="flex items-center gap-2 text-sm text-[#A1A1AA]"
                >
                  <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                  {item}
                </div>

              ))}

            </div>

            <p className={`mt-4 ${helpClassName}`}>
              Pricing and inventory use existing controls.
              Image uploads, collection assignments,
              certificates and publication management
              will be integrated in subsequent updates.
            </p>

          </section>

        </aside>

      </div>


      {/* INVALID HTML SAVE NOTICE */}

      {!htmlIsValid && (

        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
        >
          Correct the HTML validation errors in the
          product description before saving this draft.
        </div>

      )}


      {/* BOTTOM FORM ACTIONS */}

      <div className="flex flex-col-reverse gap-3 border-t border-[#34343F] pt-6 sm:flex-row sm:items-center sm:justify-between">

        <Link
          href="/admin/products"
          className="inline-flex min-h-12 items-center justify-center rounded-lg border border-[#34343F] bg-[#22222B] px-5 py-3 text-sm font-medium text-[#F4F4F5] hover:bg-[#30303B]"
        >
          Back to Products
        </Link>

        <div className="flex flex-col items-stretch gap-2 sm:items-end">

          <SaveButton
            disabled={saveDisabled}
            saving={saving}
            created={created !== null}
          />

          <p className="text-center text-xs text-[#A1A1AA] sm:text-right">
            Saves privately without publishing.
          </p>

        </div>

      </div>

    </form>
  );
}
