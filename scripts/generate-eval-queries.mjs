// One-off generator for src/fixtures/eval-queries.json -- the 50-query
// evaluation fixture the BRD calls for: "Build the 50-query evaluation set
// ... and run it in CI." Run with `node scripts/generate-eval-queries.mjs`
// to regenerate; the committed JSON is the thing consumers (RequirementAgent
// / NormaliseAgent tests, later) actually read. Deterministic (fixed seed,
// no Date.now/Math.random) so re-running produces byte-identical output.

import { writeFileSync } from "node:fs";

// A tiny seeded PRNG (mulberry32) so the fixture is reproducible without a
// dependency -- this script is not part of the app's runtime.
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261130);
function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}
function int(min, max) {
  return Math.floor(min + rng() * (max - min + 1));
}

const PRODUCT_TYPES = [
  { value: "WOVEN_HDPE_BAG", label: "HDPE woven bags", gsmRange: [60, 120] },
  { value: "WOVEN_PP_BAG", label: "PP woven bags", gsmRange: [70, 140] },
  { value: "LDPE_LINER", label: "LDPE liners", gsmRange: [40, 90] },
  { value: "BOPP_BAG", label: "BOPP laminated bags", gsmRange: [50, 100] },
];

const CITIES = [
  "Indore",
  "Bhopal",
  "Ahmedabad",
  "Rajkot",
  "Ludhiana",
  "Coimbatore",
  "Kanpur",
  "Surat",
  "Nagpur",
  "Hyderabad",
];

const QTY_UOMS = ["KG", "PIECES", "BAG"];

// Phrasing templates, several in a Hinglish-leaning register (mirrors the
// BRD's own reference voice note), several in plain English -- buyers write
// both ways in the real WhatsApp/Telegram transcripts this project is built
// from.
const TEMPLATES = [
  ({ qty, uom, product, city }) =>
    `Bhai mujhe ${qty} ${uom.toLowerCase()} ${product} chahiye, ${city} delivery, jaldi bhejo rate`,
  ({ qty, uom, product, city, gsm }) =>
    `Need ${qty} ${uom.toLowerCase()} of ${product}, ${gsm} GSM, delivered to ${city}. Please quote ex-works and freight separately.`,
  ({ qty, product }) =>
    `${qty} chahiye ${product} ka, grade thoda strong wala, price batao`,
  ({ qty, uom, product, city }) =>
    `Looking for a regular supplier of ${product} -- ${qty} ${uom.toLowerCase()} per month, ${city} based preferred, 30 days credit.`,
  ({ product, city }) =>
    `${product} ka sample bhejo pehle, ${city} se agar ho to, phir bulk order karenge`,
  ({ qty, uom, product }) =>
    `Urgent requirement: ${qty} ${uom.toLowerCase()} ${product}, need within a week, standard grade is fine`,
];

const queries = [];
for (let i = 0; i < 50; i++) {
  const pt = pick(PRODUCT_TYPES);
  const uom = pick(QTY_UOMS);
  const qty = uom === "KG" ? int(200, 5000) : int(500, 20000);
  const city = pick(CITIES);
  const gsm = int(pt.gsmRange[0], pt.gsmRange[1]);
  // Roughly a third of queries deliberately omit a field (uom, city, or
  // gsm) -- these are the ones NormaliseAgent is meant to flag as
  // {assumed: true} rather than silently invent a confident-looking number.
  const omitGsm = i % 3 === 0;
  const omitCity = i % 7 === 0;

  const template = pick(TEMPLATES);
  const text = template({
    qty,
    uom,
    product: pt.label,
    city: omitCity ? "" : city,
    gsm,
  }).replace(/,\s*delivery/, omitCity ? "" : ", delivery");

  queries.push({
    id: `eval-${String(i + 1).padStart(2, "0")}`,
    rawText: text.replace(/\s+/g, " ").trim(),
    expected: {
      productType: pt.value,
      quantity: { value: qty, uom, assumed: false },
      gsm: omitGsm ? { value: null, assumed: true } : { value: gsm, assumed: false },
      city: omitCity ? { value: null, assumed: true } : { value: city, assumed: false },
    },
  });
}

writeFileSync(
  new URL("../src/fixtures/eval-queries.json", import.meta.url),
  JSON.stringify(queries, null, 2) + "\n"
);
console.log(`Wrote ${queries.length} queries to src/fixtures/eval-queries.json`);
