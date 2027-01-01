import {
  createElement,
  type ReactNode,
} from "react";

import {
  parseProductHtml,
  type ProductHtmlNode,
} from "@/lib/products/safe-description-html";


// =================================================
// PHARMATIDE LABS
// SHARED PRODUCT DESCRIPTION RENDERER
//
// Supports:
// - Plain text
// - Markdown
// - Validated HTML
// - Automatic HTTPS hyperlinks
//
// Never executes arbitrary HTML.
// =================================================

export type ProductContentFormat =
  | "plain_text"
  | "markdown_v1"
  | "html_v1";

interface ProductDescriptionRendererProps {
  content: string;
  format?: ProductContentFormat;
  className?: string;
  emptyMessage?: string;
  showValidationErrors?: boolean;
}


// =================================================
// SHARED DARK MODE STYLING
// =================================================

const paragraphClass =
  "min-w-0 whitespace-pre-wrap break-words " +
  "text-sm leading-7 text-[#D4D4D8]";

const linkClass =
  "break-all font-medium transition-opacity " +
  "hover:opacity-80 focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-violet-400";

const linkStyle = {
  color: "#C084FC",
  textDecoration: "underline",
  textUnderlineOffset: "3px",
};

const tableClass =
  "w-full border-collapse text-left text-sm";

const tableHeaderClass =
  "border border-[#494951] bg-[#302044] " +
  "p-3 font-semibold text-violet-200";

const tableCellClass =
  "border border-[#494951] p-3 align-top " +
  "text-[#D4D4D8]";


// =================================================
// SAFE HTTPS LINK VALIDATION
//
// Reject unsupported protocols, credentials,
// control characters and malformed URLs.
// =================================================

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
// REUSABLE EXTERNAL LINK
//
// Explicit inline styling prevents the global
// anchor CSS from removing link visibility.
// =================================================

function ExternalLink({
  href,
  title,
  children,
}: {
  href: string;
  title?: string;
  children: ReactNode;
}) {

  const validatedHref = safeHref(href);

  if (!validatedHref) {
    return <>{children}</>;
  }

  return (

    <a
      href={validatedHref}
      title={title || "Opens in a new tab"}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClass}
      style={linkStyle}
    >

      {children}

    </a>

  );

}


// =================================================
// SEPARATE TRAILING SENTENCE PUNCTUATION
//
// Keep punctuation outside the clickable URL.
// Preserve balanced parentheses within URLs.
// =================================================

function splitUrlPunctuation(value: string): {
  url: string;
  suffix: string;
} {

  let url = value;
  let suffix = "";

  const pairs: Record<string, string> = {
    ")": "(",
    "]": "[",
    "}": "{",
  };

  while (url.length > 0) {

    const last = url.slice(-1);

    if (/[.,;:!?]/.test(last)) {

      suffix = last + suffix;
      url = url.slice(0, -1);

      continue;

    }

    const opening = pairs[last];

    if (opening) {

      const characters = Array.from(url);

      const openingCount = characters.filter(
        (character) => character === opening
      ).length;

      const closingCount = characters.filter(
        (character) => character === last
      ).length;

      if (closingCount > openingCount) {

        suffix = last + suffix;
        url = url.slice(0, -1);

        continue;

      }

    }

    break;

  }

  return {
    url,
    suffix,
  };

}


// =================================================
// AUTOMATIC URL DETECTION
//
// Convert HTTPS URLs inside ordinary text into
// clickable React links.
//
// Original text remains unchanged in Supabase.
// =================================================

function renderLinkedText(
  value: string,
  keyPrefix: string
): ReactNode[] {

  const pattern =
    /https:\/\/[^\s<>"'`]+/gi;

  const output: ReactNode[] = [];

  let previousIndex = 0;
  let linkIndex = 0;

  for (const match of value.matchAll(pattern)) {

    const index = match.index ?? 0;

    if (index > previousIndex) {

      output.push(
        value.slice(previousIndex, index)
      );

    }

    const original = match[0];

    // Prefer the exact URL when it is the entire
    // line. Otherwise trim sentence punctuation.

    const lineStart =
      value.lastIndexOf("\n", index - 1) + 1;

    const nextLineBreak =
      value.indexOf("\n", index);

    const lineEnd =
      nextLineBreak === -1
        ? value.length
        : nextLineBreak;

    const standaloneUrl =
      value.slice(lineStart, lineEnd).trim() ===
      original;

    const parts = standaloneUrl
      ? {
          url: original,
          suffix: "",
        }
      : splitUrlPunctuation(original);

    const href = safeHref(parts.url);

    if (href) {

      output.push(

        <ExternalLink
          key={`${keyPrefix}-url-${linkIndex}`}
          href={href}
        >

          {parts.url}

        </ExternalLink>

      );

      if (parts.suffix) {

        output.push(parts.suffix);

      }

    } else {

      output.push(original);

    }

    linkIndex += 1;

    previousIndex =
      index + original.length;

  }

  if (previousIndex < value.length) {

    output.push(
      value.slice(previousIndex)
    );

  }

  return output;

}


// =================================================
// PLAIN TEXT RENDERER
//
// Used by:
// - Scientific references
// - Short descriptions
// - Research highlights
// - Research FAQ
// - Legacy plain-text descriptions
// =================================================

function renderPlainText(
  content: string
): ReactNode {

  const paragraphs = content

    .replace(/\r\n?/g, "\n")

    .split(/\n\s*\n/)

    .filter(
      (paragraph) => paragraph.trim()
    );

  return (

    <div className="min-w-0 space-y-3">

      {paragraphs.map(
        (paragraph, index) => (

          <p
            key={`plain-${index}`}
            className={paragraphClass}
          >

            {renderLinkedText(
              paragraph,
              `plain-${index}`
            )}

          </p>

        )
      )}

    </div>

  );

}


// =================================================
// MARKDOWN INLINE FORMATTING
//
// Supports the existing limited Markdown syntax:
// - Bold
// - Italic
// - Named HTTPS links
// - Automatic bare HTTPS links
// =================================================

function renderMarkdownInline(
  value: string,
  keyPrefix: string
): ReactNode[] {

  const pattern =
    /(\[([^\]\r\n]+)\]\(([^)\s]+)\)|\*\*([^*\r\n]+)\*\*|\*([^*\r\n]+)\*)/g;

  const output: ReactNode[] = [];

  let previousIndex = 0;
  let partIndex = 0;

  for (const match of value.matchAll(pattern)) {

    const index = match.index ?? 0;

    output.push(
      ...renderLinkedText(
        value.slice(previousIndex, index),
        `${keyPrefix}-text-${partIndex}`
      )
    );

    const key =
      `${keyPrefix}-format-${partIndex}`;

    // Named Markdown hyperlink.

    if (
      match[2] !== undefined &&
      match[3] !== undefined
    ) {

      const href = safeHref(match[3]);

      if (href) {

        output.push(

          <ExternalLink
            key={key}
            href={href}
          >

            {match[2]}

          </ExternalLink>

        );

      } else {

        output.push(match[0]);

      }

    // Bold formatting.

    } else if (match[4] !== undefined) {

      output.push(

        <strong
          key={key}
          className="font-semibold text-white"
        >

          {renderLinkedText(
            match[4],
            `${key}-bold`
          )}

        </strong>

      );

    // Italic formatting.

    } else if (match[5] !== undefined) {

      output.push(

        <em key={key}>

          {renderLinkedText(
            match[5],
            `${key}-italic`
          )}

        </em>

      );

    } else {

      output.push(match[0]);

    }

    previousIndex =
      index + match[0].length;

    partIndex += 1;

  }

  output.push(
    ...renderLinkedText(
      value.slice(previousIndex),
      `${keyPrefix}-remaining`
    )
  );

  return output;

}


// =================================================
// MARKDOWN BLOCK RENDERER
// =================================================

function renderMarkdown(
  content: string
): ReactNode {

  const lines = content

    .replace(/\r\n?/g, "\n")

    .split("\n");

  const blocks: ReactNode[] = [];

  let index = 0;

  while (index < lines.length) {

    const line = lines[index];

    if (!line.trim()) {

      index += 1;
      continue;

    }

    const key = `markdown-${index}`;

    // Heading 2.

    if (/^##\s+/.test(line)) {

      blocks.push(

        <h2
          key={key}
          className="break-words text-xl font-semibold text-white"
        >

          {renderMarkdownInline(
            line.replace(/^##\s+/, ""),
            key
          )}

        </h2>

      );

      index += 1;
      continue;

    }

    // Heading 3.

    if (/^###\s+/.test(line)) {

      blocks.push(

        <h3
          key={key}
          className="break-words text-lg font-semibold text-white"
        >

          {renderMarkdownInline(
            line.replace(/^###\s+/, ""),
            key
          )}

        </h3>

      );

      index += 1;
      continue;

    }

    // Bulleted and numbered lists.

    const isBullet =
      /^\s*[-*]\s+/.test(line);

    const isNumbered =
      /^\s*\d+\.\s+/.test(line);

    if (isBullet || isNumbered) {

      const pattern = isBullet

        ? /^\s*[-*]\s+/

        : /^\s*\d+\.\s+/;

      const items: ReactNode[] = [];

      while (
        index < lines.length &&
        pattern.test(lines[index])
      ) {

        const itemKey =
          `${key}-item-${index}`;

        items.push(

          <li
            key={itemKey}
            className="break-words pl-1"
          >

            {renderMarkdownInline(
              lines[index].replace(pattern, ""),
              itemKey
            )}

          </li>

        );

        index += 1;

      }

      const listClass =

        "min-w-0 space-y-1 pl-6 " +
        "text-sm leading-7 text-[#D4D4D8]";

      blocks.push(

        isBullet ? (

          <ul
            key={key}
            className={`${listClass} list-disc`}
          >

            {items}

          </ul>

        ) : (

          <ol
            key={key}
            className={`${listClass} list-decimal`}
          >

            {items}

          </ol>

        )

      );

      continue;

    }

    // Ordinary Markdown paragraph.

    blocks.push(

      <p
        key={key}
        className={paragraphClass}
      >

        {renderMarkdownInline(line, key)}

      </p>

    );

    index += 1;

  }

  return (

    <div className="min-w-0 space-y-3">

      {blocks}

    </div>

  );

}


// =================================================
// SAFE HTML ELEMENT STYLING
//
// Only application-controlled classes.
// No user-supplied styles or arbitrary attributes.
// =================================================

const HTML_CLASSES: Record<string, string> = {

  div:
    "min-w-0 space-y-3",

  span:
    "break-words",

  p:
    paragraphClass,

  h2:
    "mt-4 mb-2 break-words text-xl font-semibold text-white",

  h3:
    "mt-3 mb-2 break-words text-lg font-semibold text-white",

  h4:
    "mt-3 mb-2 break-words text-base font-semibold text-white",

  strong:
    "font-semibold text-white",

  b:
    "font-semibold text-white",

  em:
    "italic",

  i:
    "italic",

  u:
    "underline underline-offset-2",

  s:
    "line-through",

  hr:
    "my-5 border-[#494951]",

  ul:
    "my-3 list-disc space-y-1 pl-6 text-sm leading-7",

  ol:
    "my-3 list-decimal space-y-1 pl-6 text-sm leading-7",

  li:
    "break-words pl-1",

  blockquote:
    "my-4 border-l-4 border-violet-500 pl-4 text-[#D4D4D8]",

  caption:
    "mb-3 text-left text-sm font-semibold text-[#D4D4D8]",

  thead:
    "bg-[#302044]",

  tbody:
    "text-[#D4D4D8]",

  tfoot:
    "border-t border-[#494951]",

  tr:
    "align-top",

  th:
    tableHeaderClass,

  td:
    tableCellClass,

};


const SAFE_HTML_TAGS = new Set([

  "div",
  "span",
  "p",
  "h2",
  "h3",
  "h4",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "br",
  "hr",
  "a",
  "ul",
  "ol",
  "li",
  "blockquote",
  "table",
  "caption",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",

]);


// =================================================
// SAFE HTML NODE RENDERER
//
// HTML is first parsed by our existing validator.
//
// React elements are created only from the
// approved node tree.
//
// Never use dangerouslySetInnerHTML.
// =================================================

function renderHtmlNode(
  node: ProductHtmlNode,
  key: string
): ReactNode {

  if (node.type === "text") {

    return node.value;

  }

  if (!SAFE_HTML_TAGS.has(node.tag)) {

    return null;

  }

  // Void elements must never contain children.

  if (node.tag === "br") {

    return <br key={key} />;

  }

  if (node.tag === "hr") {

    return (

      <hr
        key={key}
        className={HTML_CLASSES.hr}
      />

    );

  }

  const children = node.children.map(
    (child, index) =>
      renderHtmlNode(
        child,
        `${key}-${index}`
      )
  );

  // Existing named HTML hyperlinks.

  if (node.tag === "a") {

    const href = safeHref(node.href);

    if (!href) {

      return (

        <span key={key}>

          {children}

        </span>

      );

    }

    return (

      <ExternalLink
        key={key}
        href={href}
        title={node.title}
      >

        {children}

      </ExternalLink>

    );

  }

  // Responsive tables.
  //
  // Prevent tables from pushing the entire page
  // outside the mobile viewport.

  if (node.tag === "table") {

    return (

      <div
        key={key}
        className="my-4 max-w-full overflow-x-auto rounded-lg border border-[#494951]"
      >

        <table className={tableClass}>

          {children}

        </table>

      </div>

    );

  }

  // All remaining validated HTML elements.

  return createElement(

    node.tag,

    {
      key,
      className:
        HTML_CLASSES[node.tag] ?? "",
    },

    children

  );

}


// =================================================
// VALIDATED HTML DOCUMENT RENDERER
// =================================================

function renderHtml(
  content: string,
  showValidationErrors: boolean
): ReactNode {

  const validation = parseProductHtml(
    content
  );

  if (!validation.valid) {

    if (!showValidationErrors) {

      return null;

    }

    return (

      <div
        role="alert"
        className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm leading-relaxed text-red-300"
      >

        <p className="font-semibold">

          Invalid HTML formatting

        </p>

        <p className="mt-2">

          Line {validation.line}:{" "}

          {validation.message}

        </p>

      </div>

    );

  }

  return (

    <div className="min-w-0 space-y-3 text-sm leading-7 text-[#D4D4D8]">

      {validation.nodes.map(
        (node, index) =>
          renderHtmlNode(
            node,
            `html-${index}`
          )
      )}

    </div>

  );

}


// =================================================
// MAIN SHARED DESCRIPTION COMPONENT
// =================================================

export default function ProductDescriptionRenderer({

  content,

  format = "plain_text",

  className = "",

  emptyMessage,

  showValidationErrors = false,

}: ProductDescriptionRendererProps) {

  if (
    typeof content !== "string" ||
    !content.trim()
  ) {

    if (!emptyMessage) {

      return null;

    }

    return (

      <p
        className={`break-words text-sm leading-relaxed text-[#A1A1AA] ${className}`}
      >

        {emptyMessage}

      </p>

    );

  }

  let rendered: ReactNode;

  switch (format) {

    case "html_v1":

      rendered = renderHtml(
        content,
        showValidationErrors
      );

      break;

    case "markdown_v1":

      rendered = renderMarkdown(
        content
      );

      break;

    case "plain_text":

      rendered = renderPlainText(
        content
      );

      break;

    default:

      return null;

  }

  if (rendered === null) {

    return null;

  }

  return (

    <div
      className={`min-w-0 max-w-full break-words ${className}`}
    >

      {rendered}

    </div>

  );

}
