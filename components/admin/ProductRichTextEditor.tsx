"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  EditorContent,
  useEditor,
} from "@tiptap/react";

import StarterKit from "@tiptap/starter-kit";

import { TableKit } from "@tiptap/extension-table";

import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  Link2,
  Unlink,
  Undo2,
  Redo2,
  Code2,
  Type,
  Table2,
  Quote,
  AlertCircle,
} from "lucide-react";

import {
  parseProductHtml,
  type ProductHtmlNode,
} from "@/lib/products/safe-description-html";

import ProductDescriptionRenderer, {
  type ProductContentFormat,
} from "@/components/shared/ProductDescriptionRenderer";


// =================================================
// PHARMATIDE LABS
// VISUAL PRODUCT DESCRIPTION EDITOR
//
// One underlying HTML document.
// Visual editing and HTML source editing.
//
// No raw HTML execution.
// =================================================

const MAX_LENGTH = 20000;

interface RichMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface RichNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: RichMark[];
  content?: RichNode[];
}

interface ProductRichTextEditorProps {
  html: string;
  onChange: (html: string) => void;
  disabled?: boolean;
}

const EMPTY_DOCUMENT: RichNode = {
  type: "doc",
  content: [
    {
      type: "paragraph",
    },
  ],
};


// =================================================
// SAFE HTML UTILITIES
// =================================================

function escapeHtml(value: string): string {

  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

}

function characterCount(value: string): number {

  return Array.from(value).length;

}

function safeHref(value: unknown): string | null {

  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();

  if (
    !/^https:\/\//i.test(normalized) ||
    normalized.length > 2048 ||
    /[\s\\\u0000-\u001f\u007f-\u009f]/.test(
      normalized
    )
  ) {
    return null;
  }

  try {

    const url = new URL(normalized);

    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.href.length > 2048
    ) {
      return null;
    }

    return url.href;

  } catch {

    return null;

  }

}


// =================================================
// CONVERT EXISTING MARKDOWN AND PLAIN TEXT
//
// Conversion is used for the visual editing view.
// Original stored content remains unchanged until
// the owner actually edits the description.
// =================================================

function inlineMarkdownToHtml(value: string): string {

  const pattern =
    /(\[([^\]\r\n]+)\]\(([^)\s]+)\)|\*\*([^*\r\n]+)\*\*|\*([^*\r\n]+)\*)/g;

  let output = "";

  let previousIndex = 0;

  for (const match of value.matchAll(pattern)) {

    const index = match.index ?? 0;

    output += escapeHtml(
      value.slice(previousIndex, index)
    );

    if (
      match[2] !== undefined &&
      match[3] !== undefined
    ) {

      const href = safeHref(match[3]);

      output += href
        ? `<a href="${escapeHtml(href)}">${escapeHtml(match[2])}</a>`
        : escapeHtml(match[0]);

    } else if (match[4] !== undefined) {

      output +=
        `<strong>${escapeHtml(match[4])}</strong>`;

    } else if (match[5] !== undefined) {

      output +=
        `<em>${escapeHtml(match[5])}</em>`;

    } else {

      output += escapeHtml(match[0]);

    }

    previousIndex =
      index + match[0].length;

  }

  return output +
    escapeHtml(value.slice(previousIndex));

}


export function descriptionToHtml(
  value: string,
  format: ProductContentFormat
): string {

  if (format === "html_v1") {
    return value;
  }

  if (!value.trim()) {
    return "";
  }

  if (format === "plain_text") {

    return value
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .filter((paragraph) => paragraph.trim())
      .map(
        (paragraph) =>
          `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`
      )
      .join("\n");

  }

  const lines = value
    .replace(/\r\n?/g, "\n")
    .split("\n");

  const blocks: string[] = [];

  let index = 0;

  while (index < lines.length) {

    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (/^##\s+/.test(line)) {

      blocks.push(
        `<h2>${inlineMarkdownToHtml(
          line.replace(/^##\s+/, "")
        )}</h2>`
      );

      index += 1;
      continue;
    }

    if (/^###\s+/.test(line)) {

      blocks.push(
        `<h3>${inlineMarkdownToHtml(
          line.replace(/^###\s+/, "")
        )}</h3>`
      );

      index += 1;
      continue;
    }

    const bullet =
      /^\s*[-*]\s+/.test(line);

    const numbered =
      /^\s*\d+\.\s+/.test(line);

    if (bullet || numbered) {

      const tag = bullet ? "ul" : "ol";

      const pattern = bullet
        ? /^\s*[-*]\s+/
        : /^\s*\d+\.\s+/;

      const items: string[] = [];

      while (
        index < lines.length &&
        pattern.test(lines[index])
      ) {

        items.push(
          `<li>${inlineMarkdownToHtml(
            lines[index].replace(pattern, "")
          )}</li>`
        );

        index += 1;

      }

      blocks.push(
        `<${tag}>${items.join("")}</${tag}>`
      );

      continue;

    }

    blocks.push(
      `<p>${inlineMarkdownToHtml(line)}</p>`
    );

    index += 1;

  }

  return blocks.join("\n");

}


// =================================================
// CONVERT VALIDATED HTML TO VISUAL EDITOR NODES
//
// Use our existing validated HTML structure.
// Unsupported structures remain in source mode
// instead of silently removing their contents.
// =================================================

const INLINE_MARKS: Record<string, string> = {
  strong: "bold",
  b: "bold",
  em: "italic",
  i: "italic",
  u: "underline",
  s: "strike",
};

const INLINE_TAGS = new Set([
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "a",
  "br",
]);


function inlineNodes(
  nodes: ProductHtmlNode[],
  marks: RichMark[] = []
): RichNode[] {

  const result: RichNode[] = [];

  for (const node of nodes) {

    if (node.type === "text") {

      if (node.value.length) {

        result.push({
          type: "text",
          text: node.value,
          ...(marks.length
            ? { marks }
            : {}),
        });

      }

      continue;

    }

    if (node.tag === "br") {

      result.push({
        type: "hardBreak",
        ...(marks.length
          ? { marks }
          : {}),
      });

      continue;

    }

    if (node.tag === "span") {

      result.push(
        ...inlineNodes(node.children, marks)
      );

      continue;

    }

    if (node.tag === "a") {

      const href = safeHref(node.href);

      if (!href || node.title !== undefined) {

        throw new Error(
          "This hyperlink uses information that must be edited in HTML source mode."
        );

      }

      result.push(
        ...inlineNodes(
          node.children,
          [
            ...marks,
            {
              type: "link",
              attrs: { href },
            },
          ]
        )
      );

      continue;

    }

    const markType = INLINE_MARKS[node.tag];

    if (!markType) {

      throw new Error(
        `Unsupported visual formatting: ${node.tag}.`
      );

    }

    const nextMarks = marks.some(
      (mark) => mark.type === markType
    )
      ? marks
      : [...marks, { type: markType }];

    result.push(
      ...inlineNodes(node.children, nextMarks)
    );

  }

  return result;

}


function paragraph(
  content: RichNode[] = []
): RichNode {

  return {
    type: "paragraph",
    ...(content.length
      ? { content }
      : {}),
  };

}


function blockNodes(
  nodes: ProductHtmlNode[]
): RichNode[] {

  const output: RichNode[] = [];

  let pendingInline: ProductHtmlNode[] = [];


  function flushInline() {

    if (
      pendingInline.some(
        (node) =>
          node.type === "element" ||
          node.value.trim().length > 0
      )
    ) {

      output.push(
        paragraph(inlineNodes(pendingInline))
      );

    }

    pendingInline = [];

  }


  for (const node of nodes) {

    if (
      node.type === "text" ||
      INLINE_TAGS.has(node.tag)
    ) {

      pendingInline.push(node);
      continue;

    }

    flushInline();

    switch (node.tag) {

      case "div":

        output.push(
          ...blockNodes(node.children)
        );

        break;

      case "p":

        output.push(
          paragraph(inlineNodes(node.children))
        );

        break;

      case "h2":
      case "h3":
      case "h4":

        output.push({
          type: "heading",
          attrs: {
            level: Number(node.tag[1]),
          },
          content: inlineNodes(node.children),
        });

        break;

      case "hr":

        output.push({
          type: "horizontalRule",
        });

        break;

      case "blockquote": {

        const children = blockNodes(
          node.children
        );

        output.push({
          type: "blockquote",
          content: children.length
            ? children
            : [paragraph()],
        });

        break;

      }

      case "ul":
      case "ol": {

        const items: RichNode[] = [];

        for (const child of node.children) {

          if (child.type === "text") {
            continue;
          }

          if (child.tag !== "li") {

            throw new Error(
              "Unsupported list structure."
            );

          }

          const blocks = blockNodes(
            child.children
          );

          if (blocks[0]?.type !== "paragraph") {
            blocks.unshift(paragraph());
          }

          items.push({
            type: "listItem",
            content: blocks,
          });

        }

        if (!items.length) {

          throw new Error(
            "Empty lists must be corrected in HTML source mode."
          );

        }

        output.push({
          type: node.tag === "ul"
            ? "bulletList"
            : "orderedList",
          content: items,
        });

        break;

      }

      case "table": {

        const rows: RichNode[] = [];

        let columnCount: number | null = null;

        for (const section of node.children) {

          if (section.type === "text") {
            continue;
          }

          if (
            section.tag !== "thead" &&
            section.tag !== "tbody"
          ) {

            throw new Error(
              "Table captions and footer sections must be edited in HTML source mode."
            );

          }

          for (const row of section.children) {

            if (row.type === "text") {
              continue;
            }

            if (row.tag !== "tr") {

              throw new Error(
                "Unsupported table row structure."
              );

            }

            const cells: RichNode[] = [];

            for (const cell of row.children) {

              if (cell.type === "text") {
                continue;
              }

              if (
                cell.tag !== "th" &&
                cell.tag !== "td"
              ) {

                throw new Error(
                  "Unsupported table cell structure."
                );

              }

              const blocks = blockNodes(
                cell.children
              );

              cells.push({
                type: cell.tag === "th"
                  ? "tableHeader"
                  : "tableCell",
                content: blocks.length
                  ? blocks
                  : [paragraph()],
              });

            }

            if (
              !cells.length ||
              (
                columnCount !== null &&
                cells.length !== columnCount
              )
            ) {

              throw new Error(
                "Visual editing requires a table with equal column counts in every row."
              );

            }

            columnCount = cells.length;

            rows.push({
              type: "tableRow",
              content: cells,
            });

          }

        }

        if (!rows.length) {

          throw new Error(
            "Empty tables must be corrected in HTML source mode."
          );

        }

        output.push({
          type: "table",
          content: rows,
        });

        break;

      }

      default:

        throw new Error(
          `The ${node.tag} element requires HTML source editing.`
        );

    }

  }

  flushInline();

  return output;

}


function htmlToDocument(html: string): RichNode {

  const parsed = parseProductHtml(html);

  if (!parsed.valid) {

    throw new Error(
      `Line ${parsed.line}: ${parsed.message}`
    );

  }

  const blocks = blockNodes(parsed.nodes);

  return {
    type: "doc",
    content: blocks.length
      ? blocks
      : [paragraph()],
  };

}


// =================================================
// SERIALIZE VISUAL EDITOR CONTENT
//
// Generate only HTML accepted by our validator.
//
// Do not save Tiptap's internal CSS, table wrappers,
// column widths, or arbitrary HTML attributes.
// =================================================

function serializeMarks(
  value: string,
  marks: RichMark[] = []
): string {

  let result = value;

  for (const mark of [...marks].reverse()) {

    switch (mark.type) {

      case "bold":
        result = `<strong>${result}</strong>`;
        break;

      case "italic":
        result = `<em>${result}</em>`;
        break;

      case "underline":
        result = `<u>${result}</u>`;
        break;

      case "strike":
        result = `<s>${result}</s>`;
        break;

      case "link": {

        const href = safeHref(
          mark.attrs?.href
        );

        if (!href) {

          throw new Error(
            "Only valid HTTPS hyperlinks are supported."
          );

        }

        result =
          `<a href="${escapeHtml(href)}">${result}</a>`;

        break;

      }

      default:

        throw new Error(
          "Unsupported text formatting."
        );

    }

  }

  return result;

}


function serializeNode(node: RichNode): string {

  const children = () =>
    (node.content ?? [])
      .map(serializeNode)
      .join("");

  switch (node.type) {

    case "doc":

      return (node.content ?? [])
        .map(serializeNode)
        .join("\n");

    case "text":

      return serializeMarks(
        escapeHtml(node.text ?? ""),
        node.marks
      );

    case "hardBreak":

      return serializeMarks(
        "<br>",
        node.marks
      );

    case "paragraph":

      return `<p>${children()}</p>`;

    case "heading": {

      const level = node.attrs?.level;

      if (
        level !== 2 &&
        level !== 3 &&
        level !== 4
      ) {

        throw new Error(
          "Only H2, H3 and H4 headings are supported."
        );

      }

      return `<h${level}>${children()}</h${level}>`;

    }

    case "bulletList":

      return `<ul>${children()}</ul>`;

    case "orderedList":

      if (
        node.attrs?.start !== undefined &&
        node.attrs.start !== 1
      ) {

        throw new Error(
          "Numbered lists must begin at 1."
        );

      }

      return `<ol>${children()}</ol>`;

    case "listItem":

      return `<li>${children()}</li>`;

    case "blockquote":

      return `<blockquote>${children()}</blockquote>`;

    case "horizontalRule":

      return "<hr>";

    case "table":

      return `<table><tbody>${children()}</tbody></table>`;

    case "tableRow":

      return `<tr>${children()}</tr>`;

    case "tableHeader":
    case "tableCell": {

      if (
        (
          node.attrs?.colspan !== undefined &&
          node.attrs.colspan !== 1
        ) ||
        (
          node.attrs?.rowspan !== undefined &&
          node.attrs.rowspan !== 1
        )
      ) {

        throw new Error(
          "Merged table cells are not currently supported."
        );

      }

      const tag = node.type === "tableHeader"
        ? "th"
        : "td";

      return `<${tag}>${children()}</${tag}>`;

    }

    default:

      throw new Error(
        "Unsupported visual editor content."
      );

  }

}


function documentToHtml(document: RichNode): string {

  const html = serializeNode(document);

  return html === "<p></p>"
    ? ""
    : html;

}


// =================================================
// DARK MODE TOOLBAR
// =================================================

const toolbarButtonClass = [
  "inline-flex min-h-10 min-w-10",
  "items-center justify-center gap-1.5",
  "rounded-md px-2.5 py-2",
  "text-sm text-[#E4E4E7]",
  "transition hover:bg-[#34343F]",
  "focus-visible:outline-none",
  "focus-visible:ring-2",
  "focus-visible:ring-violet-400",
  "disabled:cursor-not-allowed",
  "disabled:opacity-40",
].join(" ");


// =================================================
// MAIN RICH TEXT EDITOR
// =================================================

export default function ProductRichTextEditor({
  html,
  onChange,
  disabled = false,
}: ProductRichTextEditorProps) {

  const id = useId();

  const sourceRef =
    useRef<HTMLTextAreaElement>(null);

  const onChangeRef = useRef(onChange);

  const lastLoadedHtml =
    useRef<string | null>(null);

  const lastValidDocument =
    useRef<RichNode>(EMPTY_DOCUMENT);

  const [sourceMode, setSourceMode] =
    useState(false);

  const [error, setError] =
    useState("");

  useEffect(() => {

    onChangeRef.current = onChange;

  }, [onChange]);


  // ===============================================
  // INITIALIZE TIPTAP
  // ===============================================

  const editor = useEditor({

    immediatelyRender: false,

    shouldRerenderOnTransaction: true,

    extensions: [

      StarterKit.configure({

        heading: {
          levels: [2, 3, 4],
        },

        code: false,

        codeBlock: false,

        link: {

          openOnClick: false,

          autolink: false,

          linkOnPaste: false,

          defaultProtocol: "https",

          isAllowedUri: (url, context) =>

            context.defaultValidate(url) &&
            safeHref(url) !== null,

        },

      }),

      TableKit.configure({

        table: {
          resizable: false,
        },

      }),

    ],

    content: EMPTY_DOCUMENT,

    editorProps: {

      attributes: {

        role: "textbox",

        "aria-label": "Visual product description",

        "aria-multiline": "true",

        class: [
          "min-h-[280px] min-w-0",
          "break-words p-4 text-base",
          "leading-relaxed text-[#F4F4F5]",
          "outline-none",
          "[&_p]:my-2",
          "[&_h2]:my-4",
          "[&_h2]:text-2xl",
          "[&_h2]:font-semibold",
          "[&_h3]:my-3",
          "[&_h3]:text-xl",
          "[&_h3]:font-semibold",
          "[&_h4]:my-3",
          "[&_h4]:text-lg",
          "[&_h4]:font-semibold",
          "[&_strong]:font-bold",
          "[&_ul]:list-disc",
          "[&_ul]:pl-6",
          "[&_ol]:list-decimal",
          "[&_ol]:pl-6",
          "[&_li]:my-1",
          "[&_a]:text-violet-300",
          "[&_a]:underline",
          "[&_blockquote]:my-4",
          "[&_blockquote]:border-l-4",
          "[&_blockquote]:border-violet-500",
          "[&_blockquote]:pl-4",
          "[&_hr]:my-4",
          "[&_hr]:border-[#494951]",
          "[&_table]:my-4",
          "[&_table]:w-full",
          "[&_table]:border-collapse",
          "[&_td]:border",
          "[&_td]:border-[#494951]",
          "[&_td]:p-2",
          "[&_th]:border",
          "[&_th]:border-[#494951]",
          "[&_th]:bg-[#302044]",
          "[&_th]:p-2",
          "[&_th]:text-left",
        ].join(" "),

      },

    },


    // =============================================
    // SAVE VISUAL CHANGES INTO UNDERLYING HTML
    // =============================================

    onUpdate: ({ editor: currentEditor }) => {

      try {

        const document =
          currentEditor.getJSON();

        const nextHtml =
          documentToHtml(document);

        const validated =
          parseProductHtml(nextHtml);

        if (!validated.valid) {

          throw new Error(
            `Line ${validated.line}: ${validated.message}`
          );

        }

        lastValidDocument.current =
          document;

        lastLoadedHtml.current =
          nextHtml;

        setError("");

        onChangeRef.current(nextHtml);

      } catch (cause) {

        // Restore the previous accepted document.
        // Do not send unsupported HTML to the parent.

        currentEditor.commands.setContent(

          lastValidDocument.current,

          {
            emitUpdate: false,
          }

        );

        setError(

          cause instanceof Error
            ? cause.message
            : "This formatting could not be preserved."

        );

      }

    },

  });


  // ===============================================
  // LOAD EXISTING SAVED HTML INTO VISUAL EDITOR
  //
  // Runs after opening a product or restoring an
  // externally changed description.
  //
  // Does not rewrite the stored source simply
  // because the product was opened.
  // ===============================================

  useEffect(() => {

    if (!editor || sourceMode) {
      return;
    }

    if (lastLoadedHtml.current === html) {
      return;
    }

    try {

      const document = htmlToDocument(html);

      const checkedDocument =
        editor.schema.nodeFromJSON(document);

      checkedDocument.check();

      const loaded = editor.commands.setContent(

        checkedDocument,

        {
          emitUpdate: false,
          errorOnInvalidContent: true,
        }

      );

      if (!loaded) {

        throw new Error(
          "Unable to load the visual document."
        );

      }

      lastValidDocument.current =
        editor.getJSON();

      lastLoadedHtml.current = html;

      setError("");

    } catch (cause) {

      setError(

        cause instanceof Error
          ? cause.message
          : "This description requires HTML source editing."

      );

      // Keep the original HTML available.
      // Never discard unsupported source content.

      setSourceMode(true);

    }

  }, [editor, html, sourceMode]);


  useEffect(() => {

    editor?.setEditable(
      !disabled && !sourceMode,
      false
    );

  }, [editor, disabled, sourceMode]);


  // ===============================================
  // SWITCH BETWEEN HTML AND VISUAL EDITING
  // ===============================================

  function toggleMode() {

    if (disabled || !editor) {
      return;
    }

    setError("");

    if (!sourceMode) {

      setSourceMode(true);

      requestAnimationFrame(() => {
        sourceRef.current?.focus();
      });

      return;

    }

    try {

      const document = htmlToDocument(html);

      const checkedDocument =
        editor.schema.nodeFromJSON(document);

      checkedDocument.check();

      const loaded = editor.commands.setContent(

        checkedDocument,

        {
          emitUpdate: false,
          errorOnInvalidContent: true,
        }

      );

      if (!loaded) {

        throw new Error(
          "Unable to restore the visual editor."
        );

      }

      lastValidDocument.current =
        editor.getJSON();

      lastLoadedHtml.current = html;

      setSourceMode(false);

      requestAnimationFrame(() => {

        if (!editor.isDestroyed) {

          editor.commands.focus();

        }

      });

    } catch (cause) {

      setError(

        cause instanceof Error
          ? cause.message
          : "Correct the HTML before switching to visual mode."

      );

    }

  }


  // ===============================================
  // LINK EDITING
  // ===============================================

  function editLink() {

    if (!editor || disabled) {
      return;
    }

    const previous =
      editor.getAttributes("link").href;

    if (
      editor.state.selection.empty &&
      !editor.isActive("link")
    ) {

      setError(
        "Select the text you want to turn into a link."
      );

      return;

    }

    const entered = window.prompt(

      "Enter a secure HTTPS reference URL:",

      typeof previous === "string"
        ? previous
        : "https://"

    );

    if (entered === null) {
      return;
    }

    const href = safeHref(entered);

    if (!href) {

      setError(
        "Enter a valid HTTPS URL."
      );

      return;

    }

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href })
      .run();

    setError("");

  }


  function toolButton(
    label: string,
    icon: React.ReactNode,
    action: () => void,
    active = false,
    unavailable = false
  ) {

    return (

      <button
        type="button"
        title={label}
        aria-label={label}
        aria-pressed={active}
        disabled={
          disabled ||
          !editor ||
          sourceMode ||
          unavailable
        }
        onMouseDown={(event) =>
          event.preventDefault()
        }
        onClick={action}
        className={[
          toolbarButtonClass,
          active
            ? "bg-violet-500/20 text-violet-300"
            : "",
        ].join(" ")}
      >

        {icon}

      </button>

    );

  }


  const validation =
    parseProductHtml(html);

  const valid = validation.valid;

  const count = characterCount(html);


  return (

    <div className="min-w-0 space-y-3">

      <div className="flex flex-wrap items-center justify-between gap-2">

        <label
          htmlFor={
            sourceMode ? `${id}-source` : undefined
          }
          className="text-sm font-semibold text-[#F4F4F5]"
        >

          Product description

        </label>

        <span className="text-xs font-medium text-violet-300">

          {sourceMode
            ? "HTML source editor"
            : "Visual editor"}

        </span>

      </div>


      <div className="overflow-hidden rounded-lg border border-[#34343F] bg-[#22222B] focus-within:border-violet-500">

        {/* MAIN FORMATTING TOOLBAR */}

        <div
          role="toolbar"
          aria-label="Product description formatting"
          className="flex flex-wrap items-center gap-1 border-b border-[#34343F] bg-[#25252F] p-2"
        >

          {!sourceMode && editor && (

            <>

              {toolButton(
                "Undo",
                <Undo2 size={17} />,
                () => editor.chain().focus().undo().run(),
                false,
                !editor.can().undo()
              )}

              {toolButton(
                "Redo",
                <Redo2 size={17} />,
                () => editor.chain().focus().redo().run(),
                false,
                !editor.can().redo()
              )}

              <select
                aria-label="Paragraph and heading styles"
                disabled={disabled}
                value={
                  editor.isActive("heading", { level: 2 })
                    ? "h2"
                    : editor.isActive("heading", { level: 3 })
                      ? "h3"
                      : editor.isActive("heading", { level: 4 })
                        ? "h4"
                        : "p"
                }
                onChange={(event) => {

                  const value = event.target.value;

                  if (value === "p") {

                    editor.chain().focus().setParagraph().run();

                  } else if (value === "h2") {

                    editor.chain().focus().setHeading({
                      level: 2,
                    }).run();

                  } else if (value === "h3") {

                    editor.chain().focus().setHeading({
                      level: 3,
                    }).run();

                  } else if (value === "h4") {

                    editor.chain().focus().setHeading({
                      level: 4,
                    }).run();

                  }

                }}
                className="min-h-10 rounded-md border border-[#494951] bg-[#22222B] px-2 text-sm text-[#F4F4F5] [color-scheme:dark]"
              >

                <option value="p">Paragraph</option>

                <option value="h2">Heading 2</option>

                <option value="h3">Heading 3</option>

                <option value="h4">Heading 4</option>

              </select>

              {toolButton(
                "Bold",
                <Bold size={17} />,
                () => editor.chain().focus().toggleBold().run(),
                editor.isActive("bold")
              )}

              {toolButton(
                "Italic",
                <Italic size={17} />,
                () => editor.chain().focus().toggleItalic().run(),
                editor.isActive("italic")
              )}

              {toolButton(
                "Underline",
                <Underline size={17} />,
                () => editor.chain().focus().toggleUnderline().run(),
                editor.isActive("underline")
              )}

              {toolButton(
                "Strikethrough",
                <Strikethrough size={17} />,
                () => editor.chain().focus().toggleStrike().run(),
                editor.isActive("strike")
              )}

              {toolButton(
                "Bulleted list",
                <List size={17} />,
                () => editor.chain().focus().toggleBulletList().run(),
                editor.isActive("bulletList")
              )}

              {toolButton(
                "Numbered list",
                <ListOrdered size={17} />,
                () => editor.chain().focus().toggleOrderedList().run(),
                editor.isActive("orderedList")
              )}

              {toolButton(
                "Blockquote",
                <Quote size={17} />,
                () => editor.chain().focus().toggleBlockquote().run(),
                editor.isActive("blockquote")
              )}

              {toolButton(
                "Insert or edit link",
                <Link2 size={17} />,
                editLink,
                editor.isActive("link")
              )}

              {toolButton(
                "Remove link",
                <Unlink size={17} />,
                () => editor.chain().focus().extendMarkRange("link").unsetLink().run(),
                false,
                !editor.isActive("link")
              )}

              {toolButton(
                "Insert table",
                <Table2 size={17} />,
                () => editor.chain().focus().insertTable({
                  rows: 3,
                  cols: 2,
                  withHeaderRow: true,
                }).run(),
                false,
                editor.isActive("table")
              )}

            </>

          )}


          {/* HTML SOURCE TOGGLE */}

          <button
            type="button"
            disabled={disabled || !editor}
            aria-pressed={sourceMode}
            onClick={toggleMode}
            className={[
              toolbarButtonClass,
              "ml-auto border border-violet-500/40",
              "bg-[#302044] text-violet-300",
            ].join(" ")}
          >

            {sourceMode ? (

              <>
                <Type size={17} />

                Visual Editor
              </>

            ) : (

              <>
                <Code2 size={17} />

                HTML
              </>

            )}

          </button>

        </div>


        {/* TABLE EDITING CONTROLS */}

        {!sourceMode &&
          editor?.isActive("table") && (

            <div className="flex flex-wrap gap-1 border-b border-[#34343F] bg-[#25252F] p-2">

              {toolButton(
                "Add row",
                "+ Row",
                () => editor.chain().focus().addRowAfter().run()
              )}

              {toolButton(
                "Remove row",
                "− Row",
                () => editor.chain().focus().deleteRow().run()
              )}

              {toolButton(
                "Add column",
                "+ Column",
                () => editor.chain().focus().addColumnAfter().run()
              )}

              {toolButton(
                "Remove column",
                "− Column",
                () => editor.chain().focus().deleteColumn().run()
              )}

              {toolButton(
                "Delete table",
                "Delete Table",
                () => {

                  if (window.confirm("Delete this table?")) {

                    editor.chain().focus().deleteTable().run();

                  }

                }
              )}

            </div>

          )}


        {/* HTML SOURCE OR VISUAL EDITOR */}

        {sourceMode ? (

          <textarea
            ref={sourceRef}
            id={`${id}-source`}
            value={html}
            rows={13}
            disabled={disabled}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-invalid={!valid}
            placeholder="<p>Enter your product description.</p>"
            onChange={(event) => {

              const value = event.target.value;

              if (
                characterCount(value) > MAX_LENGTH
              ) {

                setError(
                  "The HTML description cannot exceed 20,000 characters."
                );

                return;

              }

              setError("");

              onChange(value);

            }}
            className="block min-h-[280px] w-full resize-y bg-[#22222B] p-4 font-mono text-sm leading-relaxed text-violet-200 outline-none [color-scheme:dark]"
          />

        ) : (

          <div className="relative min-w-0 overflow-x-auto">

            {!editor ? (

              <p className="min-h-[280px] p-4 text-sm text-[#A1A1AA]">

                Loading visual editor...

              </p>

            ) : (

              <>

                {editor.isEmpty && (

                  <p className="pointer-events-none absolute left-4 top-6 text-base text-[#A1A1AA]">

                    Enter the product description...

                  </p>

                )}

                <EditorContent editor={editor} />

              </>

            )}

          </div>

        )}

      </div>


      {/* VALIDATION AND CHARACTER COUNT */}

      <div className="flex flex-wrap items-start justify-between gap-2">

        <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#A1A1AA]">

          {sourceMode
            ? "Edit the HTML source, then return to Visual Editor to continue typing normally."
            : "Type normally and use the toolbar to format your description. Select HTML to edit the underlying source."}

        </p>

        <span className="shrink-0 text-xs tabular-nums text-[#A1A1AA]">

          {count.toLocaleString("en-US")} / 20,000

        </span>

      </div>


      {error && (

        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300"
        >

          <AlertCircle
            size={17}
            className="shrink-0"
          />

          {error}

        </div>

      )}


      {!valid && (

        <p
          role="alert"
          className="text-sm text-red-400"
        >

          HTML validation failed on line {validation.line}:{" "}

          {validation.message}

        </p>

      )}


      {valid && html.trim() && (

        <p className="text-xs font-medium text-emerald-400">

          HTML formatting passed validation.

        </p>

      )}


      {/* SAFE FORMATTED PREVIEW */}

      <div className="min-w-0 rounded-xl border border-[#34343F] bg-[#141419] p-4 sm:p-5">

        <div className="mb-4 border-b border-[#34343F] pb-3">

          <h3 className="text-sm font-semibold text-violet-300">

            Formatted description preview

          </h3>

          <p className="mt-1 text-xs text-[#A1A1AA]">

            Preview the proposed product description.

          </p>

        </div>

        <ProductDescriptionRenderer
          content={html}
          format="html_v1"
          showValidationErrors
          emptyMessage="Your formatted description will appear here."
        />

      </div>

      <p className="text-xs leading-relaxed text-[#A1A1AA]">

        Use documented product information.
        Unsupported medical claims and human-use
        instructions must not be included.

      </p>

    </div>

  );

}
