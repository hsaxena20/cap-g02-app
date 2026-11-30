// The spec-card field shape every agent in this directory reads or writes:
// { value, assumed: boolean }, per the BRD and schema.prisma's own comment
// on Rfq.specCard. Shared here so NormaliseAgent's output type and every
// other agent's input type for "the spec card" are the same type, not
// independently redeclared and liable to drift.

export interface SpecCardField<T> {
  value: T | null;
  assumed: boolean;
}

export type ProductType = "WOVEN_HDPE_BAG" | "WOVEN_PP_BAG" | "LDPE_LINER" | "BOPP_BAG";
export type QuantityUom = "KG" | "PIECES" | "BAG";

export interface NormalisedSpecCard {
  productType: ProductType;
  quantity: SpecCardField<number> & { uom: QuantityUom };
  gsm: SpecCardField<number>;
  city: SpecCardField<string>;
}

export const NORMALISED_SPEC_CARD_SCHEMA = {
  type: "object",
  properties: {
    productType: {
      type: "string",
      enum: ["WOVEN_HDPE_BAG", "WOVEN_PP_BAG", "LDPE_LINER", "BOPP_BAG"],
    },
    quantity: {
      type: "object",
      properties: {
        value: { type: ["number", "null"] },
        uom: { type: "string", enum: ["KG", "PIECES", "BAG"] },
        assumed: { type: "boolean" },
      },
      required: ["value", "uom", "assumed"],
      additionalProperties: false,
    },
    gsm: {
      type: "object",
      properties: {
        value: { type: ["number", "null"] },
        assumed: { type: "boolean" },
      },
      required: ["value", "assumed"],
      additionalProperties: false,
    },
    city: {
      type: "object",
      properties: {
        value: { type: ["string", "null"] },
        assumed: { type: "boolean" },
      },
      required: ["value", "assumed"],
      additionalProperties: false,
    },
  },
  required: ["productType", "quantity", "gsm", "city"],
  additionalProperties: false,
} as const;

/** True once every field on the spec card is a confirmed (non-assumed) value. */
export function isSpecCardComplete(specCard: NormalisedSpecCard): boolean {
  return (
    !specCard.quantity.assumed &&
    specCard.quantity.value !== null &&
    !specCard.gsm.assumed &&
    !specCard.city.assumed
  );
}
