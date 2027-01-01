
"use client";

import {
  useActionState,
  useEffect,
  useState,
} from "react";

import {
  getSchema,
  type JSONContent,
} from "@tiptap/core";

import {
  useEditor,
  EditorContent,
} from "@tiptap/react";

import StarterKit from "@tiptap/starter-kit";

import {
  FileText,
  Search,
  Save,
  BookOpen,
  Globe,
  Bold,
  Italic,
  Underline,
  Heading2,
  Heading3,
  Pilcrow,
  List,
  ListOrdered,
  Undo2,
  Redo2,
} from "lucide-react";


// =================================================
// EXISTING CONTENT CONTRACTS
// =================================================

export interface ContentFields {
  short_description: string;
  product_description: string;
  product_highlights: string;
  research_faq: string;
  scientific_references: string;
  image_alt_text: string;
  seo_title: string;
  meta_description: string;
}

export interface ProductContentDraft
  extends ContentFields {

  product_id: string;
  product_name: string;
  slug: string;
  published: boolean;
  revision: number;
  updated_at: string | null;
}

export interface DraftSaveState {
  status: "idle" | "saved" | "error";
  message: string;
  revision: number;
}

interface EditorProps {

  products: ProductContentDraft[];

  saveDraft: (
    previous: DraftSaveState,
    formData: FormData
  ) => Promise<DraftSaveState>;
}


// =================================================
// CONFIGURATION
// =================================================

const DESCRIPTION_LIMIT = 20000;

const RICH_TEXT_PREFIX = "PL_RICH_TEXT_V1:";

const FIELD_NAMES: (keyof ContentFields)[] = [
  "short_description",
  "product_description",
  "product_highlights",
  "research_faq",
  "scientific_references",
  "image_alt_text",
  "seo_title",
  "meta_description",
];

const inputClass =
  "min-h-12 w-full min-w-0 rounded-lg " +
  "border border-gray-300 bg-white px-3 " +
  "py-3 text-base text-gray-900 " +
  "focus-visible:outline-none " +
  "focus-visible:ring-2 " +
  "focus-visible:ring-purple-500";

const sectionClass =
  "min-w-0 space-y-4 rounded-xl " +
  "border border-gray-200 bg-white p-4 sm:p-6";

const editorExtensions = [
  StarterKit.configure({
    heading: {
      levels: [2, 3],
    },

    link: false,
    code: false,
    codeBlock: false,
    blockquote: false,
    horizontalRule: false,
    strike: false,
  }),
];


// =================================================
// DESCRIPTION STORAGE AND COMPATIBILITY
// =================================================

function parseDescription(
  value: string
): JSONContent | null {

  try {

    const schema = getSchema(editorExtensions);

    let document: JSONContent;

    if (value.startsWith(RICH_TEXT_PREFIX)) {

      const parsed: unknown = JSON.parse(
        value.slice(RICH_TEXT_PREFIX.length)
      );

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        !("type" in parsed) ||
        parsed.type !== "doc"
      ) {
        return null;
      }

      document = parsed as JSONContent;

    } else {

      // Preserve existing plain-text descriptions.
      // Existing text is never interpreted as HTML.

      document = {
        type: "doc",

        content: value
          .replace(/\r\n?/g, "\n")
          .split("\n")
          .map((line) => ({
            type: "paragraph",

            ...(line
              ? {
                  content: [
                    {
                      type: "text",
                      text: line,
                    },
                  ],
                }
              : {}),
          })),
      };
    }

    const node = schema.nodeFromJSON(document);

    if (node.type !== schema.topNodeType) {
      return null;
    }

    node.check();

    return node.toJSON() as JSONContent;

  } catch {

    return null;
  }
}

function getContentFields(
  product: ProductContentDraft
): ContentFields {

  return {
    short_description: product.short_description,
    product_description: product.product_description,
    product_highlights: product.product_highlights,
    research_faq: product.research_faq,
    scientific_references: product.scientific_references,
    image_alt_text: product.image_alt_text,
    seo_title: product.seo_title,
    meta_description: product.meta_description,
  };
}


// =================================================
// RICH TEXT EDITOR
// =================================================

interface RichTextEditorProps {
  initialContent: JSONContent;
  disabled: boolean;
  onChange: (value: string) => void;
}

function RichTextEditor({
  initialContent,
  disabled,
  onChange,
}: RichTextEditorProps) {

  const editor = useEditor({

    extensions: editorExtensions,

    content: initialContent,

    immediatelyRender: false,

    shouldRerenderOnTransaction: true,

    editable: !disabled,

    enableContentCheck: true,

    editorProps: {

      attributes: {
        role: "textbox",
        "aria-label": "Full product description",
        "aria-multiline": "true",

        class:
          "min-h-[240px] max-w-none " +
          "break-words px-4 py-4 " +
          "text-base leading-relaxed " +
          "text-gray-900 outline-none",
      },
    },

    onUpdate: ({ editor }) => {

      const value = editor.isEmpty
        ? ""
        : RICH_TEXT_PREFIX +
          JSON.stringify(editor.getJSON());

      onChange(value);
    },
  });

  useEffect(() => {

    if (!editor) {
      return;
    }

    editor.setEditable(!disabled, false);

  }, [editor, disabled]);

  if (!editor) {

    return (

      <div
        role="status"
        className="rounded-lg border border-gray-300 bg-white p-4 text-sm text-gray-600"
      >
        Loading description editor...
      </div>

    );
  }

  const tools = [

    {
      label: "Paragraph",
      icon: Pilcrow,
      active: editor.isActive("paragraph"),
      run: () =>
        editor.chain().focus().setParagraph().run(),
    },

    {
      label: "Heading 2",
      icon: Heading2,
      active: editor.isActive("heading", {
        level: 2,
      }),
      run: () =>
        editor
          .chain()
          .focus()
          .toggleHeading({ level: 2 })
          .run(),
    },

    {
      label: "Heading 3",
      icon: Heading3,
      active: editor.isActive("heading", {
        level: 3,
      }),
      run: () =>
        editor
          .chain()
          .focus()
          .toggleHeading({ level: 3 })
          .run(),
    },

    {
      label: "Bold",
      icon: Bold,
      active: editor.isActive("bold"),
      run: () =>
        editor.chain().focus().toggleBold().run(),
    },

    {
      label: "Italic",
      icon: Italic,
      active: editor.isActive("italic"),
      run: () =>
        editor.chain().focus().toggleItalic().run(),
    },

    {
      label: "Underline",
      icon: Underline,
      active: editor.isActive("underline"),
      run: () =>
        editor
          .chain()
          .focus()
          .toggleUnderline()
          .run(),
    },

    {
      label: "Bullet list",
      icon: List,
      active: editor.isActive("bulletList"),
      run: () =>
        editor
          .chain()
          .focus()
          .toggleBulletList()
          .run(),
    },

    {
      label: "Numbered list",
      icon: ListOrdered,
      active: editor.isActive("orderedList"),
      run: () =>
        editor
          .chain()
          .focus()
          .toggleOrderedList()
          .run(),
    },

  ];

  return (

    <div className="overflow-hidden rounded-xl border border-gray-300 bg-white focus-within:ring-2 focus-within:ring-purple-500">

      {/* FORMATTING TOOLBAR */}

      <div
        role="group"
        aria-label="Text formatting"
        className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50 p-2"
      >

        {tools.map((tool) => {

          const Icon = tool.icon;

          return (

            <button
              key={tool.label}
              type="button"
              title={tool.label}
              aria-label={tool.label}
              aria-pressed={tool.active}
              disabled={disabled}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={tool.run}

              className={
                "flex h-11 w-11 shrink-0 " +
                "items-center justify-center " +
                "rounded-lg transition-colors " +
                "disabled:cursor-not-allowed " +
                "disabled:opacity-40 " +
                (
                  tool.active
                    ? "bg-purple-100 text-purple-700"
                    : "text-gray-700 hover:bg-gray-200"
                )
              }
            >

              <Icon
                size={19}
                aria-hidden="true"
              />

            </button>
          );
        })}

        <div
          aria-hidden="true"
          className="mx-1 h-7 w-px bg-gray-300"
        />

        <button
          type="button"
          title="Undo"
          aria-label="Undo"
          disabled={
            disabled ||
            !editor.can().undo()
          }
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            editor.chain().focus().undo().run();
          }}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-200 disabled:opacity-40"
        >
          <Undo2 size={19} />
        </button>

        <button
          type="button"
          title="Redo"
          aria-label="Redo"
          disabled={
            disabled ||
            !editor.can().redo()
          }
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            editor.chain().focus().redo().run();
          }}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-200 disabled:opacity-40"
        >
          <Redo2 size={19} />
        </button>

      </div>

      {/* EDITABLE CONTENT */}

      <EditorContent
        editor={editor}
        className={
          "min-w-0 " +
          "[&_p]:my-2 " +
          "[&_h2]:mb-2 [&_h2]:mt-5 " +
          "[&_h2]:text-xl [&_h2]:font-bold " +
          "[&_h3]:mb-2 [&_h3]:mt-4 " +
          "[&_h3]:text-lg [&_h3]:font-semibold " +
          "[&_ul]:my-3 [&_ul]:list-disc " +
          "[&_ul]:pl-6 " +
          "[&_ol]:my-3 [&_ol]:list-decimal " +
          "[&_ol]:pl-6 " +
          "[&_li]:my-1 " +
          "[&_strong]:font-bold " +
          "[&_em]:italic " +
          "[&_u]:underline"
        }
      />

      <div className="border-t border-gray-200 bg-gray-50 px-4 py-2 text-right text-xs text-gray-500">

        {editor.getText().length.toLocaleString()}

        {" text characters"}

      </div>

    </div>
  );
}


// =================================================
// INDIVIDUAL PRODUCT CONTENT FORM
// =================================================

interface EditorFormProps {

  product: ProductContentDraft;

  saveDraft: EditorProps["saveDraft"];

  onDirty: (dirty: boolean) => void;

  onBusy: (busy: boolean) => void;

  onSaved: (
    product: ProductContentDraft
  ) => void;

  dirty: boolean;
}

function EditorForm({
  product,
  saveDraft,
  onDirty,
  onBusy,
  onSaved,
  dirty,
}: EditorFormProps) {

  const [fields, setFields] =
    useState<ContentFields>(
      () => getContentFields(product)
    );

  const [initialDocument] = useState(
    () =>
      parseDescription(
        product.product_description
      )
  );

  const [state, formAction, pending] =
    useActionState(

      async (
        previous: DraftSaveState,
        formData: FormData
      ): Promise<DraftSaveState> => {

        onBusy(true);

        try {

          const result = await saveDraft(
            previous,
            formData
          );

          if (result.status === "saved") {

            const savedFields =
              {} as ContentFields;

            for (const field of FIELD_NAMES) {

              const value = formData.get(field);

              savedFields[field] =
                typeof value === "string"
                  ? value.trim()
                  : "";
            }

            setFields(savedFields);

            onSaved({
              ...product,
              ...savedFields,
              revision: result.revision,
            });

            onDirty(false);
          }

          return result;

        } catch {

          return {
            status: "error",
            message:
              "Your draft could not be saved. Please try again.",
            revision: previous.revision,
          };

        } finally {

          onBusy(false);
        }
      },

      {
        status: "idle",
        message: "",
        revision: product.revision,
      } as DraftSaveState
    );

  function updateField(
    field: keyof ContentFields,
    value: string
  ) {

    setFields((current) => ({
      ...current,
      [field]: value,
    }));

    onDirty(true);
  }

  function renderField(
    field: keyof ContentFields,
    label: string,
    limit: number,
    placeholder: string,
    rows = 1
  ) {

    const id =
      `${product.product_id}-${field}`;

    return (

      <div className="min-w-0 space-y-2">

        <label
          htmlFor={id}
          className="block text-sm font-semibold text-gray-800"
        >
          {label}
        </label>

        {rows > 1 ? (

          <textarea
            id={id}
            name={field}
            rows={rows}
            maxLength={limit}
            value={fields[field]}
            onChange={(event) =>
              updateField(
                field,
                event.target.value
              )
            }
            placeholder={placeholder}
            className={`${inputClass} resize-y`}
          />

        ) : (

          <input
            id={id}
            name={field}
            type="text"
            maxLength={limit}
            value={fields[field]}
            onChange={(event) =>
              updateField(
                field,
                event.target.value
              )
            }
            placeholder={placeholder}
            className={inputClass}
          />

        )}

      </div>
    );
  }

  const descriptionTooLong =
    fields.product_description.length >
    DESCRIPTION_LIMIT;

  const invalidDescription =
    initialDocument === null;

  const previewTitle =
    fields.seo_title.trim() ||
    `${product.product_name} | Pharmatide Labs`;

  const previewDescription =
    fields.meta_description.trim() ||
    fields.short_description.trim() ||
    "Enter a page description to see the search preview.";

  const productUrl =
    `https://pharmatidelabs.com/products/${product.slug}`;

  return (

    <form
      action={formAction}
      onSubmit={(event) => {

        if (
          pending ||
          descriptionTooLong ||
          invalidDescription
        ) {
          event.preventDefault();
          return;
        }

        onBusy(true);
      }}
      className="min-w-0 space-y-5"
    >

      <input
        type="hidden"
        name="productId"
        value={product.product_id}
      />

      <input
        type="hidden"
        name="expectedRevision"
        value={state.revision}
      />

      <input
        type="hidden"
        name="product_description"
        value={fields.product_description}
      />

      {/* PRODUCT HEADER */}

      <div className={sectionClass}>

        <div className="flex flex-wrap items-start justify-between gap-3">

          <div className="min-w-0">

            <h3 className="break-words text-xl font-bold text-gray-900">
              {product.product_name}
            </h3>

            <p className="mt-1 break-all text-xs text-gray-500">
              /products/{product.slug}
            </p>

          </div>

          <span
            className={
              "rounded-full px-3 py-1 " +
              "text-xs font-semibold " +
              (
                product.published
                  ? "bg-green-100 text-green-800"
                  : "bg-gray-100 text-gray-700"
              )
            }
          >
            {
              product.published
                ? "Published product"
                : "Hidden product"
            }
          </span>

        </div>

        <p className="text-sm text-gray-600">
          Changes made here are saved privately
          as product content drafts.
        </p>

      </div>

      <fieldset
        disabled={pending}
        className="min-w-0 space-y-5 disabled:opacity-70"
      >

        {/* PRODUCT DESCRIPTION */}

        <section className={sectionClass}>

          <div className="flex items-center gap-2">

            <FileText
              size={21}
              className="text-purple-700"
              aria-hidden="true"
            />

            <h3 className="text-lg font-semibold text-gray-900">
              Product Description
            </h3>

          </div>

          <p className="text-sm leading-relaxed text-gray-600">
            Write verified product information
            and supporting research context.
          </p>

          {renderField(
            "short_description",
            "Short description",
            1000,
            "Enter a concise product overview.",
            3
          )}

          <div className="min-w-0 space-y-2">

            <p className="text-sm font-semibold text-gray-800">
              Full product description
            </p>

            {initialDocument ? (

              <RichTextEditor
                initialContent={initialDocument}
                disabled={pending}
                onChange={(value) =>
                  updateField(
                    "product_description",
                    value
                  )
                }
              />

            ) : (

              <div className="space-y-3">

                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  This saved description could not
                  be safely opened. Saving has been
                  disabled to protect the original
                  content.
                </p>

                <textarea
                  readOnly
                  value={fields.product_description}
                  rows={8}
                  aria-label="Original saved description"
                  className={inputClass}
                />

              </div>

            )}

            <p
              className={
                "text-right text-xs " +
                (
                  descriptionTooLong
                    ? "font-semibold text-red-600"
                    : "text-gray-500"
                )
              }
            >
              {
                fields.product_description.length
                  .toLocaleString()
              }

              {" / 20,000 stored characters"}
            </p>

            <p className="text-xs text-gray-500">
              Formatting uses part of the
              available description storage.
            </p>

            {descriptionTooLong && (

              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                This formatted description exceeds
                the storage limit. Shorten the
                description before saving.
              </p>

            )}

          </div>

          {renderField(
            "product_highlights",
            "Product highlights",
            4000,
            "Enter one verified product characteristic per line.",
            5
          )}

          {renderField(
            "image_alt_text",
            "Product image alt text",
            300,
            "Describe the product image accurately."
          )}

        </section>

        {/* RESEARCH AND AEO CONTENT */}

        <section className={sectionClass}>

          <div className="flex items-center gap-2">

            <BookOpen
              size={21}
              className="text-purple-700"
              aria-hidden="true"
            />

            <h3 className="text-lg font-semibold text-gray-900">
              Research Information & AEO
            </h3>

          </div>

          <p className="text-sm leading-relaxed text-gray-600">
            Add factual questions, concise answers
            and verifiable scientific references.
            Do not include unsupported claims
            or fabricated research findings.
          </p>

          {renderField(
            "research_faq",
            "Frequently asked questions",
            10000,
            "Enter research-related questions and factual answers.",
            8
          )}

          {renderField(
            "scientific_references",
            "Scientific references",
            10000,
            "Enter study titles, PubMed links, DOI references and supporting sources.",
            6
          )}

        </section>

        {/* SEARCH ENGINE OPTIMIZATION */}

        <section className={sectionClass}>

          <div className="flex items-center gap-2">

            <Search
              size={21}
              className="text-purple-700"
              aria-hidden="true"
            />

            <h3 className="text-lg font-semibold text-gray-900">
              Search Engine Listing
            </h3>

          </div>

          <p className="text-sm text-gray-600">
            Preview how this product could appear
            in Google search results.
          </p>

          {/* LIVE GOOGLE PREVIEW */}

          <div className="min-w-0 space-y-2 rounded-lg border border-gray-200 bg-white p-4">

            <div className="flex items-center gap-3">

              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-purple-100">

                <Globe
                  size={20}
                  className="text-purple-700"
                  aria-hidden="true"
                />

              </div>

              <div className="min-w-0">

                <p className="text-sm font-medium text-[#202124]">
                  Pharmatide Labs
                </p>

                <p className="break-all text-xs text-[#4d5156]">
                  pharmatidelabs.com › products ›
                  {" "}{product.slug}
                </p>

              </div>

            </div>

            <p className="line-clamp-2 break-words text-xl leading-snug text-[#1a0dab]">
              {previewTitle}
            </p>

            <p className="line-clamp-3 break-words text-sm leading-relaxed text-[#4d5156]">
              {previewDescription}
            </p>

          </div>

          <p className="text-xs text-gray-500">
            Google may display a different title
            or description in actual search results.
            Saving this draft does not change
            indexing permissions.
          </p>

          {renderField(
            "seo_title",
            "SEO page title",
            200,
            `${product.product_name} | Pharmatide Labs`
          )}

          <div className="space-y-2">

            <div className="flex flex-wrap justify-between gap-2 text-xs">

              <span className="text-gray-500">
                Suggested: 50–60 characters
              </span>

              <span
                className={
                  fields.seo_title.length > 60
                    ? "font-semibold text-amber-700"
                    : "text-gray-600"
                }
              >
                {fields.seo_title.length}
                {" characters"}
              </span>

            </div>

            <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">

              <div
                className={
                  "h-full rounded-full transition-all " +
                  (
                    fields.seo_title.length > 60
                      ? "bg-amber-500"
                      : "bg-purple-600"
                  )
                }
                style={{
                  width: `${Math.min(
                    100,
                    fields.seo_title.length / 60 * 100
                  )}%`,
                }}
              />

            </div>

          </div>

          {renderField(
            "meta_description",
            "Meta description",
            500,
            "Enter an accurate summary of the product page.",
            4
          )}

          <div className="space-y-2">

            <div className="flex flex-wrap justify-between gap-2 text-xs">

              <span className="text-gray-500">
                Suggested: 140–160 characters
              </span>

              <span
                className={
                  fields.meta_description.length > 160
                    ? "font-semibold text-amber-700"
                    : "text-gray-600"
                }
              >
                {fields.meta_description.length}
                {" characters"}
              </span>

            </div>

            <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">

              <div
                className={
                  "h-full rounded-full transition-all " +
                  (
                    fields.meta_description.length > 160
                      ? "bg-amber-500"
                      : "bg-purple-600"
                  )
                }
                style={{
                  width: `${Math.min(
                    100,
                    fields.meta_description.length / 160 * 100
                  )}%`,
                }}
              />

            </div>

          </div>

          {/* PRODUCT URL */}

          <div className="space-y-2">

            <label
              htmlFor={`url-${product.product_id}`}
              className="block text-sm font-semibold text-gray-800"
            >
              Product URL
            </label>

            <input
              id={`url-${product.product_id}`}
              readOnly
              value={productUrl}
              className={`${inputClass} bg-gray-50`}
            />

            <p className="text-xs text-gray-500">
              URL editing will be enabled once
              permanent redirects are implemented.
            </p>

          </div>

        </section>

      </fieldset>

      {/* SAVE FEEDBACK */}

      {state.message &&
        (
          state.status !== "saved" ||
          !dirty
        ) && (

          <p
            role={
              state.status === "error"
                ? "alert"
                : "status"
            }
            className={
              "rounded-lg border p-4 text-sm " +
              (
                state.status === "saved"
                  ? "border-green-200 bg-green-50 text-green-800"
                  : "border-red-200 bg-red-50 text-red-800"
              )
            }
          >
            {state.message}
          </p>

        )}

      {/* SAVE CONTROLS */}

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">

        <div className="text-sm text-gray-600">

          {
            pending
              ? "Saving your changes..."
              : dirty
                ? "You have unsaved changes."
                : "No unsaved changes."
          }

        </div>

        <button
          type="submit"
          disabled={
            pending ||
            descriptionTooLong ||
            invalidDescription
          }
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#7544ce] px-5 py-3 text-sm font-semibold text-white hover:bg-[#6535bc] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >

          <Save
            size={18}
            aria-hidden="true"
          />

          {
            pending
              ? "Saving..."
              : "Save Draft"
          }

        </button>

      </div>

    </form>
  );
}


// =================================================
// SEARCHABLE PRODUCT CONTENT MANAGEMENT
// =================================================

export default function ProductContentEditor({
  products,
  saveDraft,
}: EditorProps) {

  const [selectedId, setSelectedId] =
    useState(
      products[0]?.product_id ?? ""
    );

  const [search, setSearch] =
    useState("");

  const [dirty, setDirty] =
    useState(false);

  const [busy, setBusy] =
    useState(false);

  const [savedProducts, setSavedProducts] =
    useState<Record<string, ProductContentDraft>>({});

  const currentProducts =
    products.map((product) => {

      const saved =
        savedProducts[product.product_id];

      if (
        saved &&
        saved.revision > product.revision
      ) {
        return saved;
      }

      return product;
    });

  const selectedProduct =

    currentProducts.find(
      (product) =>
        product.product_id === selectedId
    ) ?? currentProducts[0];

  const query =
    search.trim().toLowerCase();

  const matchingProducts =
    currentProducts.filter((product) => {

      if (!query) {
        return true;
      }

      return (
        product.product_name
          .toLowerCase()
          .includes(query) ||

        product.slug
          .toLowerCase()
          .includes(query)
      );
    });

  const selectableProducts =
    selectedProduct &&
    !matchingProducts.some(
      (product) =>
        product.product_id ===
        selectedProduct.product_id
    )
      ? [
          selectedProduct,
          ...matchingProducts,
        ]
      : matchingProducts;

  // Warn before refreshing or closing the page
  // when unsaved content exists.

  useEffect(() => {

    if (!dirty) {
      return;
    }

    function beforeUnload(
      event: BeforeUnloadEvent
    ) {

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

  }, [dirty]);

  function handleSaved(
    product: ProductContentDraft
  ) {

    setSavedProducts((current) => ({
      ...current,
      [product.product_id]: product,
    }));
  }

  function selectProduct(
    productId: string
  ) {

    if (
      busy ||
      productId === selectedProduct?.product_id
    ) {
      return;
    }

    if (
      dirty &&
      !window.confirm(
        "You have unsaved changes. Switch products without saving?"
      )
    ) {
      return;
    }

    setSelectedId(productId);
    setDirty(false);
  }

  if (!selectedProduct) {

    return (

      <div className={sectionClass}>

        <p className="text-sm text-gray-600">
          No products are available to edit.
        </p>

      </div>
    );
  }

  return (

    <div className="min-w-0 space-y-5">

      {/* PRODUCT SEARCH AND SELECTION */}

      <div className={sectionClass}>

        <div>

          <h3 className="text-lg font-semibold text-gray-900">
            Select a Product
          </h3>

          <p className="mt-1 text-sm text-gray-500">
            Search for the product you want to edit.
          </p>

        </div>

        <div className="relative">

          <label
            htmlFor="content-product-search"
            className="sr-only"
          >
            Search products
          </label>

          <Search
            size={19}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />

          <input
            id="content-product-search"
            type="search"
            placeholder="Search products by name..."
            value={search}
            disabled={busy}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            className={`${inputClass} pl-10`}
          />

        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">

          <span>
            {matchingProducts.length}
            {" of "}
            {currentProducts.length}
            {" products"}
          </span>

          {search && (

            <button
              type="button"
              disabled={busy}
              onClick={() => setSearch("")}
              className="min-h-9 font-medium text-purple-700 hover:underline disabled:opacity-50"
            >
              Clear search
            </button>

          )}

        </div>

        {matchingProducts.length === 0 && (

          <p
            role="status"
            className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600"
          >
            No matching products.
            Your current product remains selected.
          </p>

        )}

        <label
          htmlFor="content-product-selector"
          className="block text-sm font-semibold text-gray-800"
        >
          Product
        </label>

        <select
          id="content-product-selector"
          value={selectedProduct.product_id}
          disabled={busy}
          onChange={(event) =>
            selectProduct(event.target.value)
          }
          className={inputClass}
        >

          {selectableProducts.map((product) => (

            <option
              key={product.product_id}
              value={product.product_id}
            >

              {product.product_name}

              {
                product.published
                  ? ""
                  : " (Hidden)"
              }

            </option>

          ))}

        </select>

        <p
          className={
            "text-xs " +
            (
              dirty
                ? "font-medium text-amber-700"
                : "text-gray-500"
            )
          }
        >

          {
            busy
              ? "Saving the selected product..."
              : dirty
                ? "You have unsaved changes."
                : "Product content drafts are stored privately."
          }

        </p>

      </div>

      {/* EXISTING PRODUCT CONTENT FORM */}

      <EditorForm
        key={selectedProduct.product_id}
        product={selectedProduct}
        saveDraft={saveDraft}
        onDirty={setDirty}
        onBusy={setBusy}
        onSaved={handleSaved}
        dirty={dirty}
      />

    </div>
  );
}
