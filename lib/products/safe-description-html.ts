
// =================================================
// PHARMATIDE LABS
// SAFE PRODUCT DESCRIPTION HTML VALIDATOR
//
// Shared between administrative and server code.
//
// This is a restricted HTML parser, not a general
// purpose HTML sanitizer.
//
// It returns validated structured nodes.
// It never executes or renders raw HTML.
// =================================================

export const PRODUCT_HTML_MAX_LENGTH = 20000;

const MAX_NODES = 2500;
const MAX_DEPTH = 32;
const MAX_URL_LENGTH = 2048;


// =================================================
// SUPPORTED HTML ELEMENTS
// =================================================

const SUPPORTED_TAGS = [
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
] as const;

export type ProductHtmlTag =
  (typeof SUPPORTED_TAGS)[number];

const allowedTags = new Set<string>(
  SUPPORTED_TAGS
);

const voidTags = new Set<string>([
  "br",
  "hr",
]);

const inlineTags = new Set<string>([
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "br",
  "a",
]);

const flowTags = new Set<string>([
  ...inlineTags,
  "div",
  "p",
  "h2",
  "h3",
  "h4",
  "hr",
  "ul",
  "ol",
  "blockquote",
  "table",
]);

const structuralTags = new Set<string>([
  "ul",
  "ol",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
]);


// =================================================
// VALIDATED NODE TYPES
//
// Only explicitly supported properties are
// included. Arbitrary HTML attributes are
// never passed to the renderer.
// =================================================

export interface ProductHtmlTextNode {
  type: "text";
  value: string;
}

export interface ProductHtmlElementNode {
  type: "element";
  tag: ProductHtmlTag;
  children: ProductHtmlNode[];
  href?: string;
  title?: string;
}

export type ProductHtmlNode =
  | ProductHtmlTextNode
  | ProductHtmlElementNode;

export type ProductHtmlParseResult =
  | {
      valid: true;
      nodes: ProductHtmlNode[];
    }
  | {
      valid: false;
      message: string;
      line: number;
    };


// =================================================
// VALIDATION ERROR
// =================================================

class ProductHtmlValidationError extends Error {

  readonly offset: number;

  constructor(
    message: string,
    offset: number
  ) {

    super(message);

    this.name =
      "ProductHtmlValidationError";

    this.offset = offset;

  }

}


// =================================================
// HTML ENTITY SUPPORT
//
// Supports common named entities and numeric
// character references.
//
// Decoded text remains text. It is never parsed
// again as executable HTML.
// =================================================

const namedEntities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
  ndash: "\u2013",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201C",
  rdquo: "\u201D",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\u00B7",
  copy: "\u00A9",
  reg: "\u00AE",
  trade: "\u2122",
  deg: "\u00B0",
  micro: "\u00B5",
  times: "\u00D7",
  divide: "\u00F7",
  plusmn: "\u00B1",
  sup2: "\u00B2",
  sup3: "\u00B3",
  alpha: "\u03B1",
  beta: "\u03B2",
  gamma: "\u03B3",
};


// =================================================
// CHARACTER VALIDATION
// =================================================

function containsInvalidControls(
  value: string
): boolean {

  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/.test(
    value
  );

}

function decodeEntities(
  value: string,
  offset: number
): string {

  return value.replace(

    /&#(?:x[0-9a-f]+|[0-9]+);|&[a-z][a-z0-9]*;/gi,

    (entity: string, entityOffset: number) => {

      const body = entity.slice(1, -1);

      if (body.startsWith("#")) {

        const hexadecimal =
          body[1]?.toLowerCase() === "x";

        const numericValue = Number.parseInt(
          body.slice(hexadecimal ? 2 : 1),
          hexadecimal ? 16 : 10
        );

        if (
          !Number.isSafeInteger(numericValue) ||
          numericValue <= 0 ||
          numericValue > 0x10ffff ||
          (
            numericValue >= 0xd800 &&
            numericValue <= 0xdfff
          )
        ) {

          throw new ProductHtmlValidationError(
            "Invalid numeric HTML character reference.",
            offset + entityOffset
          );

        }

        const character =
          String.fromCodePoint(numericValue);

        if (containsInvalidControls(character)) {

          throw new ProductHtmlValidationError(
            "Unsupported control character in HTML entity.",
            offset + entityOffset
          );

        }

        return character;

      }

      if (
        Object.prototype.hasOwnProperty.call(
          namedEntities,
          body
        )
      ) {

        return namedEntities[body];

      }

      throw new ProductHtmlValidationError(
        "Unsupported HTML entity. Use the actual character instead.",
        offset + entityOffset
      );

    }

  );

}


// =================================================
// SECURE HTTPS LINK VALIDATION
//
// Does not verify the scientific accuracy
// or reputation of the destination website.
// =================================================

function validateHttpsUrl(
  value: string
): string | null {

  const normalized = value.trim();

  if (
    normalized.length === 0 ||
    normalized.length > MAX_URL_LENGTH ||
    !/^https:\/\//i.test(normalized) ||
    /[\s\\]/.test(normalized) ||
    containsInvalidControls(normalized)
  ) {

    return null;

  }

  try {

    const url = new URL(normalized);

    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    ) {

      return null;

    }

    if (url.href.length > MAX_URL_LENGTH) {

      return null;

    }

    return url.href;

  } catch {

    return null;

  }

}


// =================================================
// HTML NESTING RULES
//
// Prevent invalid structures such as:
// - Paragraphs containing other paragraphs
// - List items outside lists
// - Table cells outside table rows
// - Nested hyperlinks
// =================================================

function childAllowed(
  parent: ProductHtmlTag | undefined,
  child: ProductHtmlTag
): boolean {

  if (parent === undefined) {

    return flowTags.has(child);

  }

  if (
    parent === "ul" ||
    parent === "ol"
  ) {

    return child === "li";

  }

  if (parent === "table") {

    return (
      child === "caption" ||
      child === "thead" ||
      child === "tbody" ||
      child === "tfoot"
    );

  }

  if (
    parent === "thead" ||
    parent === "tbody" ||
    parent === "tfoot"
  ) {

    return child === "tr";

  }

  if (parent === "tr") {

    return (
      child === "th" ||
      child === "td"
    );

  }

  if (
    parent === "p" ||
    parent === "h2" ||
    parent === "h3" ||
    parent === "h4" ||
    parent === "caption" ||
    inlineTags.has(parent)
  ) {

    return inlineTags.has(child);

  }

  if (voidTags.has(parent)) {

    return false;

  }

  return flowTags.has(child);

}


// =================================================
// MAIN HTML PARSER
//
// Every supported tag is converted into
// a validated node.
//
// Unsupported elements, unsafe attributes,
// malformed nesting and invalid hyperlinks
// cause the entire validation to fail.
//
// No partial unsafe result is returned.
// =================================================

export function parseProductHtml(
  source: string
): ProductHtmlParseResult {

  if (typeof source !== "string") {

    return {
      valid: false,
      message: "HTML content must be text.",
      line: 1,
    };

  }

  if (
    source.length >
      PRODUCT_HTML_MAX_LENGTH * 2 ||
    Array.from(source).length >
      PRODUCT_HTML_MAX_LENGTH
  ) {

    return {
      valid: false,
      message:
        "HTML exceeds the 20,000 character limit.",
      line: 1,
    };

  }

  if (containsInvalidControls(source)) {

    return {
      valid: false,
      message:
        "HTML contains unsupported control characters.",
      line: 1,
    };

  }

  const input = source.replace(
    /\r\n?/g,
    "\n"
  );

  const root: ProductHtmlNode[] = [];

  const stack: ProductHtmlElementNode[] = [];

  let cursor = 0;

  let nodeCount = 0;


  // ===============================================
  // INTERNAL VALIDATION HELPERS
  // ===============================================

  function fail(
    message: string,
    offset: number = cursor
  ): never {

    throw new ProductHtmlValidationError(
      message,
      offset
    );

  }

  function currentParent():
    ProductHtmlElementNode | undefined {

    return stack[stack.length - 1];

  }

  function append(
    node: ProductHtmlNode
  ): void {

    nodeCount += 1;

    if (nodeCount > MAX_NODES) {

      fail(
        "HTML contains too many elements. Simplify the description."
      );

    }

    const parent = currentParent();

    if (parent) {

      parent.children.push(node);

    } else {

      root.push(node);

    }

  }


  // ===============================================
  // PARSE THE HTML FRAGMENT
  // ===============================================

  try {

    while (cursor < input.length) {

      const remaining =
        input.slice(cursor);


      // ===========================================
      // TEXT CONTENT
      // ===========================================

      if (!remaining.startsWith("<")) {

        const nextTag = input.indexOf(
          "<",
          cursor
        );

        const end =
          nextTag === -1
            ? input.length
            : nextTag;

        const rawText = input.slice(
          cursor,
          end
        );

        const text = decodeEntities(
          rawText,
          cursor
        );

        const parent = currentParent();

        if (
          parent &&
          structuralTags.has(parent.tag)
        ) {

          if (text.trim()) {

            fail(
              "Text is not allowed directly inside this list or table element."
            );

          }

          // Ignore formatting whitespace
          // inside structural elements.

        } else if (text.length > 0) {

          append({
            type: "text",
            value: text,
          });

        }

        cursor = end;

        continue;

      }


      // ===========================================
      // BLOCK COMMENTS AND DECLARATIONS
      // ===========================================

      if (
        remaining.startsWith("<!") ||
        remaining.startsWith("<?")
      ) {

        fail(
          "HTML comments, declarations and document wrappers are not supported."
        );

      }


      // ===========================================
      // CLOSING TAG
      // ===========================================

      if (remaining.startsWith("</")) {

        const closing = remaining.match(
          /^<\/([a-zA-Z][a-zA-Z0-9]*)\s*>/
        );

        if (!closing) {

          fail("Malformed closing HTML tag.");

        }

        const closingTag =
          closing[1].toLowerCase();

        const parent =
          currentParent();

        if (
          !parent ||
          parent.tag !== closingTag
        ) {

          fail(
            "HTML tags are incorrectly nested or missing their matching opening tag."
          );

        }

        stack.pop();

        cursor += closing[0].length;

        continue;

      }


      // ===========================================
      // OPENING TAG
      // ===========================================

      const opening = remaining.match(
        /^<([a-zA-Z][a-zA-Z0-9]*)(?=[\s/>])/
      );

      if (!opening) {

        fail(
          "Invalid HTML markup. Use &lt; for a literal less-than symbol."
        );

      }

      const rawTag =
        opening[1].toLowerCase();

      if (!allowedTags.has(rawTag)) {

        fail(
          `The HTML element <${rawTag}> is not supported.`
        );

      }

      const tag =
        rawTag as ProductHtmlTag;

      const parent =
        currentParent();

      if (!childAllowed(parent?.tag, tag)) {

        fail(
          `The <${tag}> element is not permitted in this position.`
        );

      }

      if (
        tag === "a" &&
        stack.some(
          (node) => node.tag === "a"
        )
      ) {

        fail(
          "Hyperlinks cannot contain other hyperlinks."
        );

      }

      const tagOffset = cursor;

      cursor += opening[0].length;


      // ===========================================
      // READ ALLOWED HTML ATTRIBUTES
      //
      // Only href and title are permitted.
      // Both are restricted to hyperlinks.
      //
      // All arbitrary attributes are rejected.
      // ===========================================

      const attributes =
        new Set<string>();

      let href: string | undefined;

      let title: string | undefined;

      let selfClosing = false;

      let tagClosed = false;


      while (cursor < input.length) {

        const tagRemainder =
          input.slice(cursor);

        const terminator =
          tagRemainder.match(
            /^\s*(\/?)>/
          );

        if (terminator) {

          selfClosing =
            terminator[1] === "/";

          cursor += terminator[0].length;

          tagClosed = true;

          break;

        }

        const attribute =
          tagRemainder.match(
            /^\s+([a-zA-Z][a-zA-Z0-9:_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/
          );

        if (!attribute) {

          fail(
            "Malformed or unsupported HTML attribute. Attribute values must use quotation marks."
          );

        }

        const name =
          attribute[1].toLowerCase();

        if (attributes.has(name)) {

          fail(
            "Duplicate HTML attributes are not supported."
          );

        }

        attributes.add(name);

        const rawValue =
          attribute[2] ??
          attribute[3] ??
          "";

        if (rawValue.includes("<")) {

          fail(
            "HTML attribute values cannot contain raw markup."
          );

        }

        const value = decodeEntities(
          rawValue,
          cursor
        );

        if (
          tag === "a" &&
          name === "href"
        ) {

          const validatedUrl =
            validateHttpsUrl(value);

          if (!validatedUrl) {

            fail(
              "Reference links must contain a valid HTTPS URL without embedded credentials."
            );

          }

          href = validatedUrl;

        } else if (
          tag === "a" &&
          name === "title"
        ) {

          if (
            Array.from(value).length > 300 ||
            containsInvalidControls(value)
          ) {

            fail(
              "Invalid hyperlink title."
            );

          }

          title = value;

        } else {

          fail(
            `The HTML attribute "${name}" is not supported. Remove it before saving.`
          );

        }

        cursor += attribute[0].length;

      }


      // ===========================================
      // VALIDATE COMPLETED OPENING TAG
      // ===========================================

      if (!tagClosed) {

        fail(
          "An opening HTML tag is incomplete.",
          tagOffset
        );

      }

      if (
        selfClosing &&
        !voidTags.has(tag)
      ) {

        fail(
          `The <${tag}> element requires a matching closing tag.`,
          tagOffset
        );

      }

      if (
        tag === "a" &&
        !href
      ) {

        fail(
          "Every hyperlink requires a valid HTTPS destination.",
          tagOffset
        );

      }

      if (
        !voidTags.has(tag) &&
        stack.length >= MAX_DEPTH
      ) {

        fail(
          "HTML is nested too deeply. Simplify the description.",
          tagOffset
        );

      }


      // ===========================================
      // CREATE VALIDATED ELEMENT NODE
      // ===========================================

      const node: ProductHtmlElementNode = {
        type: "element",
        tag,
        children: [],
      };

      if (href !== undefined) {

        node.href = href;

      }

      if (title !== undefined) {

        node.title = title;

      }

      append(node);

      if (!voidTags.has(tag)) {

        stack.push(node);

      }

    }


    // =============================================
    // VERIFY ALL ELEMENTS WERE CLOSED
    // =============================================

    if (stack.length > 0) {

      const unclosed =
        stack[stack.length - 1];

      fail(
        `The <${unclosed.tag}> element is missing a closing tag.`
      );

    }


    // =============================================
    // RETURN VALIDATED STRUCTURED CONTENT
    // =============================================

    return {
      valid: true,
      nodes: root,
    };

  } catch (error) {

    if (
      error instanceof
      ProductHtmlValidationError
    ) {

      const line =
        input
          .slice(0, error.offset)
          .split("\n")
          .length;

      return {
        valid: false,
        message: error.message,
        line,
      };

    }

    return {
      valid: false,
      message:
        "HTML could not be safely validated.",
      line: 1,
    };

  }

}
