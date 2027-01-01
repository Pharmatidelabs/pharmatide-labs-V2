import "server-only";

import { cache } from "react";

import { createClient } from "@supabase/supabase-js";

import {
  parseProductHtml,
  type ProductHtmlNode,
} from "@/lib/products/safe-description-html";

import type { ProductContentFormat } from
  "@/components/shared/ProductDescriptionRenderer";

// =================================================
// PHARMATIDE LABS
// PUBLIC APPROVED PRODUCT CONTENT
//
// Reads approved content only.
//
// Never reads private drafts.
// Never uses administrator credentials.
// Never changes product visibility.
// Never enables checkout.
// =================================================

export interface PublicProductContent {
  product_code: string;
  product_name: string;
  slug: string;

  short_description: string;
  product_description: string;
  product_highlights: string;
  research_faq: string;
  scientific_references: string;
  image_alt_text: string;

  seo_title: string;
  meta_description: string;

  content_format: ProductContentFormat;
  content_updated_at: string;
}

export type PublicProductContentResult =
  | {
      status: "found";
      content: PublicProductContent;
    }
  | {
      status: "missing";
    }
  | {
      status: "unavailable";
    };

// =================================================
// VALIDATION CONFIGURATION
// =================================================

const SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const PRODUCT_CODE_PATTERN =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const CONTENT_FORMATS = new Set<string>([
  "plain_text",
  "markdown_v1",
  "html_v1",
]);

const CONTENT_LIMITS = {
  short_description: 1000,
  product_description: 20000,
  product_highlights: 4000,
  research_faq: 10000,
  scientific_references: 10000,
  image_alt_text: 300,
  seo_title: 200,
  meta_description: 500,
} as const;

// =================================================
// VALIDATION UTILITIES
// =================================================

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function characterCount(value: string): number {
  return Array.from(value).length;
}

function validSlug(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 150 &&
    SLUG_PATTERN.test(value)
  );
}

function validFormat(
  value: unknown
): value is ProductContentFormat {
  return (
    typeof value === "string" &&
    CONTENT_FORMATS.has(value)
  );
}

function validText(
  value: unknown,
  maximum: number
): value is string {
  return (
    typeof value === "string" &&
    !value.includes("\u0000") &&
    characterCount(value) <= maximum
  );
}

function hasMeaningfulText(value: string): boolean {
  return (
    value.replace(
      /[\s\u200B-\u200D\uFEFF]/g,
      ""
    ).length > 0
  );
}

function hasMeaningfulHtml(
  nodes: ProductHtmlNode[]
): boolean {
  return nodes.some((node) => {
    if (node.type === "text") {
      return hasMeaningfulText(node.value);
    }

    return hasMeaningfulHtml(node.children);
  });
}

// =================================================
// VALIDATE THE PUBLIC DATABASE RESPONSE
//
// Published content is independently validated
// before being returned to the storefront.
//
// Administrative approval alone does not make
// arbitrary HTML safe to render.
// =================================================

function parsePublicContent(
  value: unknown,
  requestedSlug: string
): PublicProductContent | null {

  if (!isRecord(value)) {
    return null;
  }

  // Validate product identity.

  if (
    typeof value.product_code !== "string" ||
    !PRODUCT_CODE_PATTERN.test(value.product_code)
  ) {
    return null;
  }

  if (
    !validText(value.product_name, 150) ||
    !value.product_name.trim()
  ) {
    return null;
  }

  if (
    !validSlug(value.slug) ||
    value.slug !== requestedSlug
  ) {
    return null;
  }

  // Validate content format.

  if (!validFormat(value.content_format)) {
    return null;
  }

  // Validate publication timestamp.

  if (
    typeof value.content_updated_at !== "string" ||
    !Number.isFinite(
      Date.parse(value.content_updated_at)
    )
  ) {
    return null;
  }

  // Validate all eight approved content fields.

  for (const [field, maximum] of Object.entries(
    CONTENT_LIMITS
  )) {
    if (!validText(value[field], maximum)) {
      return null;
    }
  }

  // Reconstruct an explicit public response.
  //
  // Do not spread arbitrary database properties
  // into the result.

  const content: PublicProductContent = {
    product_code:
      value.product_code,

    product_name:
      value.product_name,

    slug:
      value.slug,

    short_description:
      value.short_description as string,

    product_description:
      value.product_description as string,

    product_highlights:
      value.product_highlights as string,

    research_faq:
      value.research_faq as string,

    scientific_references:
      value.scientific_references as string,

    image_alt_text:
      value.image_alt_text as string,

    seo_title:
      value.seo_title as string,

    meta_description:
      value.meta_description as string,

    content_format:
      value.content_format,

    content_updated_at:
      value.content_updated_at,
  };

  // Require meaningful approved content.

  if (
    !hasMeaningfulText(content.product_description) ||
    !hasMeaningfulText(content.scientific_references)
  ) {
    return null;
  }

  // Independently validate HTML before exposing it
  // to the public product rendering component.

  if (content.content_format === "html_v1") {

    const validation = parseProductHtml(
      content.product_description
    );

    if (!validation.valid) {
      return null;
    }

    if (!hasMeaningfulHtml(validation.nodes)) {
      return null;
    }
  }

  return content;
}

// =================================================
// PUBLIC SUPABASE CONNECTION
//
// Uses the public publishable or anonymous key.
//
// No owner session.
// No service-role credentials.
// No access to private content tables.
// =================================================

function getPublicContentClient() {

  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL;

  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    return null;
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },

    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
        }),
    },
  });
}

// =================================================
// LOAD APPROVED PRODUCT CONTENT
//
// The existing Supabase function only returns
// approved content for visible, verified products.
//
// Result states:
//
// found:
// Approved and validated content is available.
//
// missing:
// No public approved content exists.
//
// unavailable:
// Connection, database, or validation failure.
// =================================================

async function loadPublicProductContent(
  slug: string
): Promise<PublicProductContentResult> {

  if (!validSlug(slug)) {
    return {
      status: "missing",
    };
  }

  try {

    const supabase = getPublicContentClient();

    if (!supabase) {
      return {
        status: "unavailable",
      };
    }

    const { data, error } = await supabase.rpc(
      "pl_get_public_product_content",
      {
        p_slug: slug,
      }
    );

    if (error) {
      return {
        status: "unavailable",
      };
    }

    // The database returns null when no approved
    // publicly visible content exists.

    if (data === null) {
      return {
        status: "missing",
      };
    }

    const content = parsePublicContent(
      data,
      slug
    );

    if (!content) {
      return {
        status: "unavailable",
      };
    }

    return {
      status: "found",
      content,
    };

  } catch {

    return {
      status: "unavailable",
    };

  }
}

// =================================================
// REQUEST-SCOPED MEMOIZATION
//
// Allows product metadata and page rendering to
// share the same content lookup during a server
// rendering request.
//
// Database fetches remain uncached across requests.
// =================================================

export const getPublicProductContent = cache(
  loadPublicProductContent
);
