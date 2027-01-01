import "server-only";

import { cache } from "react";
import { createClient } from "@supabase/supabase-js";

export interface StorefrontCollection {
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
  productCount: number | null;
}

type CollectionsResult =
  | {
      status: "success";
      collections: StorefrontCollection[];
    }
  | {
      status: "unavailable";
    };

const staticCollections: StorefrontCollection[] = [

  {
    name: "Recovery Research",
    slug: "recovery-research",
    description: null,
    displayOrder: 0,
    productCount: null,
  },

  {
    name: "GLP Research",
    slug: "glp-research",
    description: null,
    displayOrder: 1,
    productCount: null,
  },

  {
    name: "Growth Research",
    slug: "growth-research",
    description: null,
    displayOrder: 2,
    productCount: null,
  },

  {
    name: "Metabolic Research",
    slug: "metabolic-research",
    description: null,
    displayOrder: 3,
    productCount: null,
  },

  {
    name: "Cognitive & Stress Research",
    slug: "cognitive-stress-research",
    description: null,
    displayOrder: 4,
    productCount: null,
  },

  {
    name: "Skin & Cellular Research",
    slug: "skin-cellular-research",
    description: null,
    displayOrder: 5,
    productCount: null,
  },

];

function parseCollection(
  value: unknown
): StorefrontCollection | null {

  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return null;
  }

  const record =
    value as Record<string, unknown>;

  if (
    typeof record.name !== "string" ||

    record.name.trim().length === 0 ||

    typeof record.slug !== "string" ||

    !/^[a-z0-9][a-z0-9-]*$/.test(record.slug) ||

    (
      record.description !== null &&
      typeof record.description !== "string"
    ) ||

    typeof record.display_order !== "number" ||

    !Number.isSafeInteger(record.display_order) ||

    typeof record.product_count !== "number" ||

    !Number.isSafeInteger(record.product_count) ||

    record.product_count < 0
  ) {
    return null;
  }

  return {
    name: record.name,

    slug: record.slug,

    description: record.description,

    displayOrder: record.display_order,

    productCount: record.product_count,
  };
}

export const getStorefrontCollections = cache(

  async (): Promise<CollectionsResult> => {

    const mode =
      process.env.PL_CATALOG_SOURCE ?? "static";

    if (mode === "static" || mode === "") {

      return {
        status: "success",
        collections: staticCollections,
      };

    }

    if (mode !== "database") {

      return {
        status: "unavailable",
      };

    }

    try {

      const url =
        process.env.NEXT_PUBLIC_SUPABASE_URL ||
        process.env.SUPABASE_URL;

      const key =
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.SUPABASE_ANON_KEY;

      if (!url || !key) {

        return {
          status: "unavailable",
        };

      }

      const supabase = createClient(url, key, {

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

      const { data, error } = await supabase.rpc(
        "pl_get_public_research_collections"
      );

      if (error || !Array.isArray(data)) {

        return {
          status: "unavailable",
        };

      }

      const collections: StorefrontCollection[] = [];

      const seen = new Set<string>();

      for (const record of data) {

        const collection =
          parseCollection(record);

        if (
          !collection ||
          seen.has(collection.slug)
        ) {

          return {
            status: "unavailable",
          };

        }

        seen.add(collection.slug);

        collections.push(collection);
      }

      return {
        status: "success",
        collections,
      };

    } catch {

      return {
        status: "unavailable",
      };

    }

  }

);
