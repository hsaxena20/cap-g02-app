import rawQueries from "./eval-queries.json";

// The BRD's 50-query evaluation fixture: "Build the 50-query evaluation set
// ... and run it in CI." Regenerate with
// `node scripts/generate-eval-queries.mjs` (deterministic, fixed seed).
//
// `expected` is what NormaliseAgent (not yet built) should produce from
// `rawText` -- including the fields deliberately left ambiguous in the raw
// text, which are marked `assumed: true` rather than given a confident
// value, per the BRD's spec-card shape: every field is `{ value, assumed }`.

export interface EvalQueryField<T> {
  value: T | null;
  assumed: boolean;
}

export interface EvalQuery {
  id: string;
  rawText: string;
  expected: {
    productType: "WOVEN_HDPE_BAG" | "WOVEN_PP_BAG" | "LDPE_LINER" | "BOPP_BAG";
    quantity: EvalQueryField<number> & { uom: "KG" | "PIECES" | "BAG" };
    gsm: EvalQueryField<number>;
    city: EvalQueryField<string>;
  };
}

export const evalQueries = rawQueries as EvalQuery[];
