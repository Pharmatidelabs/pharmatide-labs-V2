"use client";

import { useId } from "react";

import type { NewProductContent } from
  "@/app/admin/products/create-actions";

import type { ProductContentFormat } from
  "@/components/shared/ProductDescriptionRenderer";

import ProductRichTextEditor, {
  descriptionToHtml,
} from "@/components/admin/ProductRichTextEditor";


// =================================================
// PHARMATIDE LABS
// SHARED PRODUCT CONTENT AND SEO EDITOR
//
// Visual rich-text description.
// HTML source editing.
// Existing research and SEO/AEO fields retained.
// =================================================

interface ProductDraftFieldsProps {
  content: NewProductContent;

  onChange: (
    content: NewProductContent
  ) => void;

  productName: string;

  productSlug: string;

  contentFormat?: ProductContentFormat;

  onContentFormatChange?: (
    format: ProductContentFormat
  ) => void;

  disabled?: boolean;
}

type ContentField = keyof NewProductContent;

interface FieldConfiguration {
  field: ContentField;
  label: string;
  placeholder: string;
  maxLength: number;
  rows?: number;
  helpText?: string;
  recommendedMin?: number;
  recommendedMax?: number;
}


// =================================================
// DARK MODE STYLING
// =================================================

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

const sectionClassName =
  "min-w-0 rounded-xl border border-[#34343F] " +
  "bg-[#18181F] p-4 sm:p-6";

const labelClassName =
  "block text-sm font-semibold text-[#F4F4F5]";

const helpClassName =
  "text-xs leading-relaxed text-[#A1A1AA]";


// =================================================
// CONTENT FIELD CONFIGURATION
// =================================================

const shortDescriptionField: FieldConfiguration = {

  field: "short_description",

  label: "Short description",

  placeholder:
    "Enter a brief summary of the product...",

  maxLength: 1000,

  rows: 3,

  helpText:
    "A concise summary for product listings and introductions.",

};


const researchFields: FieldConfiguration[] = [

  {
    field: "product_highlights",

    label: "Research highlights",

    placeholder:
      "Enter documented research characteristics, one per line...",

    maxLength: 4000,

    rows: 5,

    helpText:
      "Use factual and verifiable research information.",
  },

  {
    field: "research_faq",

    label: "Frequently asked questions",

    placeholder:
      "Question: Enter a research-related question\nAnswer: Enter a factual, referenced answer",

    maxLength: 10000,

    rows: 8,

    helpText:
      "Separate each question and answer pair with a blank line.",
  },

  {
    field: "scientific_references",

    label: "Scientific references",

    placeholder:
      "Enter study titles, PubMed URLs, DOI references or authoritative scientific sources...",

    maxLength: 10000,

    rows: 6,

    helpText:
      "References must be genuine and reviewed before publication.",
  },

];


const imageAltField: FieldConfiguration = {

  field: "image_alt_text",

  label: "Image alternative text",

  placeholder:
    "Describe the actual product image...",

  maxLength: 300,

  rows: 2,

  helpText:
    "Provide an accurate description for accessibility and image search.",

};


const seoFields: FieldConfiguration[] = [

  {
    field: "seo_title",

    label: "Page title",

    placeholder:
      "Enter the search engine page title...",

    maxLength: 200,

    recommendedMin: 50,

    recommendedMax: 60,

    helpText:
      "Write an accurate title identifying the product.",
  },

  {
    field: "meta_description",

    label: "Meta description",

    placeholder:
      "Enter a concise search engine description...",

    maxLength: 500,

    recommendedMin: 150,

    recommendedMax: 160,

    rows: 4,

    helpText:
      "Summarize the page without unsupported claims or keyword stuffing.",
  },

];


// =================================================
// SHARED UTILITIES
// =================================================

function characterCount(value: string): number {

  return Array.from(value).length;

}

function truncatePreview(
  value: string,
  maximum: number
): string {

  const characters = Array.from(value);

  return characters.length <= maximum

    ? value

    : characters
        .slice(0, maximum - 1)
        .join("")
        .trimEnd() + "…";

}

function validPreviewSlug(value: string): string {

  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)

    ? value

    : "product-name";

}


// =================================================
// REUSABLE PRODUCT CONTENT FIELD
// =================================================

function DraftField({

  configuration,

  value,

  onChange,

  disabled,

}: {

  configuration: FieldConfiguration;

  value: string;

  onChange: (value: string) => void;

  disabled: boolean;

}) {

  const id = useId();

  const count = characterCount(value);

  const exceedsRecommended =

    configuration.recommendedMax !== undefined &&

    count > configuration.recommendedMax;

  const exceedsLimit =

    count > configuration.maxLength;


  function handleChange(nextValue: string) {

    if (

      characterCount(nextValue) <=

      configuration.maxLength

    ) {

      onChange(nextValue);

    }

  }


  return (

    <div className="min-w-0 space-y-2">

      <label
        htmlFor={`${id}-input`}
        className={labelClassName}
      >

        {configuration.label}

      </label>


      {configuration.rows ? (

        <textarea
          id={`${id}-input`}
          value={value}
          rows={configuration.rows}
          disabled={disabled}
          placeholder={configuration.placeholder}
          aria-describedby={`${id}-help ${id}-count`}
          aria-invalid={exceedsLimit}
          onChange={(event) =>
            handleChange(event.target.value)
          }
          className={`${inputClassName} resize-y leading-relaxed`}
        />

      ) : (

        <input
          id={`${id}-input`}
          type="text"
          value={value}
          disabled={disabled}
          placeholder={configuration.placeholder}
          aria-describedby={`${id}-help ${id}-count`}
          aria-invalid={exceedsLimit}
          onChange={(event) =>
            handleChange(event.target.value)
          }
          className={inputClassName}
        />

      )}


      <div className="flex flex-wrap items-start justify-between gap-2">

        <div
          id={`${id}-help`}
          className={`min-w-0 flex-1 ${helpClassName}`}
        >

          {configuration.helpText}

          {configuration.recommendedMin !== undefined &&
            configuration.recommendedMax !== undefined && (

              <span className="mt-1 block">

                Recommended target:{" "}

                {configuration.recommendedMin}

                {"–"}

                {configuration.recommendedMax}

                {" characters."}

              </span>

            )}

        </div>


        <span
          id={`${id}-count`}
          className={[
            "shrink-0 text-xs tabular-nums",
            exceedsLimit
              ? "text-red-400"
              : exceedsRecommended
                ? "text-amber-300"
                : "text-[#A1A1AA]",
          ].join(" ")}
        >

          {count.toLocaleString("en-US")}

          {" / "}

          {(
            configuration.recommendedMax ??
            configuration.maxLength
          ).toLocaleString("en-US")}

        </span>

      </div>


      {exceedsLimit && (

        <p className="text-xs text-red-400">

          This field exceeds its character limit.

        </p>

      )}

    </div>

  );

}


// =================================================
// DARK MODE GOOGLE SEARCH PREVIEW
// =================================================

function SearchPreview({

  productName,

  productSlug,

  seoTitle,

  metaDescription,

}: {

  productName: string;

  productSlug: string;

  seoTitle: string;

  metaDescription: string;

}) {

  const previewTitle =

    seoTitle.trim() ||

    `${productName.trim() || "Product Name"} | Pharmatide Labs`;

  const previewDescription =

    metaDescription.trim() ||

    "Your product's search engine description will appear here.";


  return (

    <div className="space-y-3">

      <h3 className="text-sm font-semibold text-[#F4F4F5]">

        Google search result preview

      </h3>


      <div className="min-w-0 rounded-xl border border-[#34343F] bg-[#202124] p-4 sm:p-5">

        <div className="flex min-w-0 items-center gap-3">

          <div
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-xs font-bold text-violet-300"
          >

            PL

          </div>


          <div className="min-w-0 flex-1">

            <div className="text-sm font-medium text-[#E8EAED]">

              Pharmatide Labs

            </div>


            <div className="mt-0.5 break-all text-xs text-[#BDC1C6]">

              pharmatidelabs.com

              {" › products › "}

              {validPreviewSlug(productSlug)}

            </div>

          </div>

        </div>


        <div className="mt-3 break-words text-xl leading-snug text-[#8AB4F8]">

          {truncatePreview(previewTitle, 65)}

        </div>


        <div className="mt-1.5 break-words text-sm leading-relaxed text-[#BDC1C6]">

          {truncatePreview(
            previewDescription,
            165
          )}

        </div>

      </div>


      <p className={helpClassName}>

        Illustrative preview only. Search engines may
        rewrite titles, descriptions and displayed URLs.
        Preview truncation does not modify saved content.

      </p>

    </div>

  );

}


// =================================================
// REUSABLE SECTION HEADER
// =================================================

function SectionHeader({

  title,

  description,

}: {

  title: string;

  description: string;

}) {

  return (

    <div className="mb-5 border-b border-[#34343F] pb-4">

      <h2 className="text-lg font-semibold text-[#F4F4F5]">

        {title}

      </h2>


      <p className="mt-1 text-sm leading-relaxed text-[#A1A1AA]">

        {description}

      </p>

    </div>

  );

}


// =================================================
// MAIN PRODUCT CONTENT COMPONENT
//
// Visual mode and HTML source mode share the
// same description data.
//
// Older content formats are preserved until the
// owner actually changes the description.
// =================================================

export default function ProductDraftFields({

  content,

  onChange,

  productName,

  productSlug,

  contentFormat = "markdown_v1",

  onContentFormatChange,

  disabled = false,

}: ProductDraftFieldsProps) {


  function updateField(
    field: ContentField,
    value: string
  ) {

    if (disabled) {
      return;
    }

    onChange({

      ...content,

      [field]: value,

    });

  }


  // ===============================================
  // NORMALIZE DESCRIPTION FOR VISUAL EDITING
  //
  // This is a derived editing representation.
  // Simply opening the page does not save or
  // convert the original stored description.
  // ===============================================

  const editorHtml = descriptionToHtml(

    content.product_description,

    contentFormat

  );


  function updateDescription(html: string) {

    if (
      disabled ||
      !onContentFormatChange
    ) {
      return;
    }

    onChange({

      ...content,

      product_description: html,

    });

    // Visual and source changes are both stored
    // as HTML, regardless of the current view.

    if (contentFormat !== "html_v1") {

      onContentFormatChange("html_v1");

    }

  }


  function renderField(
    configuration: FieldConfiguration
  ) {

    return (

      <DraftField
        key={configuration.field}
        configuration={configuration}
        value={content[configuration.field]}
        disabled={disabled}
        onChange={(value) =>

          updateField(
            configuration.field,
            value
          )

        }
      />

    );

  }


  return (

    <div className="min-w-0 space-y-6 text-[#F4F4F5] [color-scheme:dark]">


      {/* =========================================
          VISUAL PRODUCT DESCRIPTION EDITOR
          ========================================= */}

      <section className={sectionClassName}>

        <SectionHeader
          title="Product description"
          description="Write and format product descriptions using the visual editor or HTML source."
        />


        <div className="space-y-6">

          {onContentFormatChange ? (

            <ProductRichTextEditor
              html={editorHtml}
              onChange={updateDescription}
              disabled={disabled}
            />

          ) : (

            <div className="space-y-2">

              <p className="text-xs text-amber-300">

                Format-aware editing is unavailable
                in this form.

              </p>

              <textarea
                aria-label="Product description"
                value={content.product_description}
                rows={12}
                disabled={disabled}
                onChange={(event) => {

                  const value = event.target.value;

                  if (
                    characterCount(value) <= 20000
                  ) {

                    updateField(
                      "product_description",
                      value
                    );

                  }

                }}
                className={`${inputClassName} resize-y`}
              />

            </div>

          )}


          {renderField(shortDescriptionField)}

        </div>

      </section>


      {/* =========================================
          RESEARCH INFORMATION AND AEO
          ========================================= */}

      <section className={sectionClassName}>

        <SectionHeader
          title="Research information & AEO"
          description="Organize documented research information, questions, answers and scientific references."
        />


        <div className="space-y-6">

          {researchFields.map(renderField)}

        </div>


        <div className="mt-5 rounded-lg border border-violet-500/30 bg-violet-500/10 p-3">

          <p className="text-xs leading-relaxed text-violet-200">

            Research information must be accurate,
            appropriately referenced and suitable
            for research-use-only publication.
            Saving a draft does not verify scientific
            accuracy or approve public display.

          </p>

        </div>

      </section>


      {/* =========================================
          IMAGE ACCESSIBILITY
          ========================================= */}

      <section className={sectionClassName}>

        <SectionHeader
          title="Image accessibility & SEO"
          description="Describe the actual product image for accessibility and search engines."
        />


        {renderField(imageAltField)}

      </section>


      {/* =========================================
          SEARCH ENGINE LISTING
          ========================================= */}

      <section className={sectionClassName}>

        <SectionHeader
          title="Search engine listing"
          description="Customize the proposed page title and search engine description."
        />


        <div className="space-y-6">

          {seoFields.map(renderField)}


          <div className="space-y-2">

            <p className={labelClassName}>

              Canonical URL preview

            </p>


            <div className="break-all rounded-lg border border-[#34343F] bg-[#22222B] px-3 py-3 text-sm text-violet-300">

              {`https://pharmatidelabs.com/products/${validPreviewSlug(productSlug)}`}

            </div>


            <p className={helpClassName}>

              Generated from the product URL handle.
              The final canonical URL is determined
              by the storefront publication system.

            </p>

          </div>


          <div className="border-t border-[#34343F] pt-5">

            <SearchPreview
              productName={productName}
              productSlug={productSlug}
              seoTitle={content.seo_title}
              metaDescription={content.meta_description}
            />

          </div>

        </div>

      </section>


      {/* PRIVATE DRAFT NOTICE */}

      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">

        <p className="text-sm font-semibold text-amber-300">

          Private product content draft

        </p>


        <p className="mt-1 text-xs leading-relaxed text-amber-200">

          Save through the product form. Saving a
          private draft does not automatically publish
          descriptions, scientific references or
          SEO metadata.

        </p>

      </div>

    </div>

  );

}
