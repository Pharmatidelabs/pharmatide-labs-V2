
export type ProductReviewStatus =
  | "pending_review"
  | "verified"
  | "rejected";

export interface ProductVariantDraft {
  id: string;
  sku: string;
  labeledQuantityMg: number;
  imagePath: string;
  reviewStatus: ProductReviewStatus;
  published: boolean;
}

export interface ProductDraft {
  id: string;
  name: string;
  slug: string;
  labeledQuantityMg: number;
  descriptionReceived: boolean;
  reviewStatus: ProductReviewStatus;
  published: boolean;
  variants: readonly ProductVariantDraft[];
}

type BaseProductDraft = Omit<
  ProductDraft,
  "variants"
>;

const baseProducts: readonly BaseProductDraft[] = [
  {
    id: "PL-001",
    name: "AOD-9604",
    slug: "aod-9604",
    labeledQuantityMg: 5,
    descriptionReceived: false,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-002",
    name: "BPC-157 / TB-500",
    slug: "bpc-157-tb-500",
    labeledQuantityMg: 20,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-003",
    name: "CJC-1295 / IPA (No DAC)",
    slug: "cjc-1295-ipamorelin",
    labeledQuantityMg: 10,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-004",
    name: "GHK-Cu",
    slug: "ghk-cu",
    labeledQuantityMg: 100,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-005",
    name: "GLP-3R",
    slug: "glp-3r",
    labeledQuantityMg: 20,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-006",
    name: "IGF-1 LR3",
    slug: "igf-1-lr3",
    labeledQuantityMg: 1,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-007",
    name: "KLOW",
    slug: "klow",
    labeledQuantityMg: 80,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-008",
    name: "MOTS-C",
    slug: "mots-c",
    labeledQuantityMg: 20,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-009",
    name: "NAD+",
    slug: "nad-plus",
    labeledQuantityMg: 500,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-010",
    name: "Selank",
    slug: "selank",
    labeledQuantityMg: 10,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-011",
    name: "Semaglutide",
    slug: "semaglutide",
    labeledQuantityMg: 20,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-012",
    name: "Semax",
    slug: "semax",
    labeledQuantityMg: 10,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-013",
    name: "Tesamorelin",
    slug: "tesamorelin",
    labeledQuantityMg: 10,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
  {
    id: "PL-014",
    name: "Tirzepatide",
    slug: "tirzepatide",
    labeledQuantityMg: 20,
    descriptionReceived: true,
    reviewStatus: "pending_review",
    published: false,
  },
];

export const products: readonly ProductDraft[] =
  baseProducts.map((product) => {
    const variantSku =
      `${product.id}-${product.labeledQuantityMg}MG`;

    return {
      ...product,
      variants: [
        {
          id: variantSku,
          sku: variantSku,
          labeledQuantityMg:
            product.labeledQuantityMg,
          imagePath:
            `/images/products/${product.slug}.webp`,
          reviewStatus: product.reviewStatus,
          published: product.published,
        },
      ],
    };
  });

export function getProductBySlug(
  slug: string
): ProductDraft | undefined {
  return products.find(
    (product) => product.slug === slug
  );
}

export function getProductById(
  id: string
): ProductDraft | undefined {
  return products.find(
    (product) => product.id === id
  );
}

export function getProductVariantBySku(
  sku: string
): ProductVariantDraft | undefined {
  for (const product of products) {
    const variant = product.variants.find(
      (item) => item.sku === sku
    );

    if (variant) {
      return variant;
    }
  }

  return undefined;
}
