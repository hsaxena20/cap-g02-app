// Seed script -- npm run seed. Builds a demo dataset: 40 suppliers across
// the four BRD product types, 6 buyers, one SpecTemplate for flexible
// packaging, and ~25 historical orders with enough variety (a few
// disputed, a spread of response times) to give RecordService real history
// to compute from. This script is the one place in the codebase allowed to
// write directly via Prisma with no canAccess check -- per
// src/lib/auth/types.ts's own comment, a SEEDER actor is never
// constructible from a request-handling path, and this file is not one.

import { randomUUID } from "node:crypto";
import { PrismaClient } from "../src/generated/prisma/client";
import { formatOnlyVerificationAdapter } from "../src/lib/adapters/verification/format-only";
import { createRecordService } from "../src/lib/services/record/record-service";
import { prismaRecordRepo } from "../src/lib/db/prisma-record-repo";

const prisma = new PrismaClient();

// --- fixed demo data -------------------------------------------------------

const PRODUCT_TYPES = [
  "WOVEN_HDPE_BAG",
  "WOVEN_PP_BAG",
  "LDPE_LINER",
  "BOPP_BAG",
] as const;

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

const STATE_CODES: Record<string, string> = {
  Indore: "23",
  Bhopal: "23",
  Ahmedabad: "24",
  Rajkot: "24",
  Ludhiana: "03",
  Coimbatore: "33",
  Kanpur: "09",
  Surat: "24",
  Nagpur: "27",
  Hyderabad: "36",
};

const SUPPLIER_BUSINESS_NAMES = [
  "Shree Packaging",
  "National Poly Industries",
  "Balaji Woven Sacks",
  "Om Sai Plastics",
  "Vishal Polymers",
  "Krishna Bag Industries",
  "Ganesh Flexipack",
  "Jai Durga Poly",
  "Sunrise Packaging Co",
  "Maharaja Sack Mills",
];

const BUYER_BUSINESS_NAMES = [
  "Annapurna Agro Traders",
  "Bharat Cement Supplies",
  "Shubham Rice Mills",
  "Patel Fertilizers Pvt Ltd",
  "Green Valley Foods",
  "Royal Grain Exporters",
];

const PERSON_NAMES = [
  "Rakesh", "Suresh", "Mahesh", "Dinesh", "Ramesh", "Naresh", "Umesh", "Hitesh",
  "Priya", "Pooja", "Neha", "Kavita", "Sunita", "Anita", "Rekha", "Geeta",
  "Amit", "Sumit", "Vikram", "Deepak", "Manish", "Rohit", "Ajay", "Sanjay",
];

function deterministicRng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = deterministicRng(70120260);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
const int = (min: number, max: number) => Math.floor(min + rng() * (max - min + 1));

function makeGstin(city: string): string {
  const stateCode = STATE_CODES[city] ?? "23";
  const letters = () =>
    String.fromCharCode(65 + Math.floor(rng() * 26));
  const digits = () => String(Math.floor(rng() * 10));
  const pan =
    letters() + letters() + letters() + letters() + letters() +
    digits() + digits() + digits() + digits() +
    letters();
  const entityCode = String(int(1, 9));
  const checksum = letters();
  const gstin = `${stateCode}${pan}${entityCode}Z${checksum}`;
  return gstin;
}

function phoneFor(index: number, prefix: string): string {
  return `+91${prefix}${String(index).padStart(5, "0")}`;
}

async function clear() {
  // Reverse-FK order.
  await prisma.agentRun.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.trackRecord.deleteMany();
  await prisma.dispute.deleteMany();
  await prisma.hold.deleteMany();
  await prisma.order.deleteMany();
  await prisma.message.deleteMany();
  await prisma.quote.deleteMany();
  await prisma.rfqInvite.deleteMany();
  await prisma.rfq.deleteMany();
  await prisma.supplierProfile.deleteMany();
  await prisma.buyerProfile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.specTemplate.deleteMany();
}

async function seedSpecTemplate() {
  await prisma.specTemplate.create({
    data: {
      category: "flexible_packaging",
      fields: [
        { name: "productType", type: "enum", values: PRODUCT_TYPES },
        { name: "quantity", type: "quantity", uoms: ["KG", "PIECES", "BAG"] },
        { name: "gsm", type: "number" },
        { name: "printColors", type: "number" },
        { name: "deliveryBasis", type: "enum", values: ["EX_WORKS", "FOR_DESTINATION", "DELIVERED"] },
        { name: "city", type: "string" },
      ],
    },
  });
}

async function seedBuyers() {
  const buyers: { id: string }[] = [];
  for (let i = 0; i < BUYER_BUSINESS_NAMES.length; i++) {
    const city = pick(CITIES);
    const user = await prisma.user.create({
      data: {
        role: "BUYER",
        name: pick(PERSON_NAMES),
        phone: phoneFor(i, "90001"),
        email: `buyer${i + 1}@example.com`,
        buyerProfile: {
          create: {
            businessName: BUYER_BUSINESS_NAMES[i],
            city,
            gstin: makeGstin(city),
          },
        },
      },
      select: { id: true },
    });
    buyers.push(user);
  }
  return buyers;
}

async function seedSuppliers() {
  const suppliers: { id: string; productTypes: typeof PRODUCT_TYPES[number][] }[] = [];
  for (let i = 0; i < 40; i++) {
    const city = pick(CITIES);
    const productTypes = Array.from(
      new Set([pick(PRODUCT_TYPES), ...(rng() > 0.6 ? [pick(PRODUCT_TYPES)] : [])])
    );
    const gstin = makeGstin(city);
    const check = await formatOnlyVerificationAdapter.verifyGstin(gstin);
    if (!check.valid) {
      throw new Error(`seed: generated an invalid GSTIN for supplier ${i}: ${check.reason}`);
    }
    const user = await prisma.user.create({
      data: {
        role: "SUPPLIER",
        name: pick(PERSON_NAMES),
        phone: phoneFor(i, "90100"),
        email: rng() > 0.3 ? `supplier${i + 1}@example.com` : null,
        supplierProfile: {
          create: {
            businessName: `${pick(SUPPLIER_BUSINESS_NAMES)} ${i + 1}`,
            city,
            gstin,
            productTypes,
            minOrderQty: int(50, 1000),
            autonomy: {
              acknowledge: rng() > 0.3,
              shareCatalogue: rng() > 0.5,
              confirmStock: rng() > 0.4,
              followUp: rng() > 0.6,
              resendQuote: rng() > 0.7,
            },
          },
        },
      },
      select: { id: true },
    });
    suppliers.push({ id: user.id, productTypes: productTypes as typeof PRODUCT_TYPES[number][] });
  }
  return suppliers;
}

/**
 * One full historical RFQ -> invite -> quote -> order -> hold, already
 * closed out, so RecordService has real rows to compute from. `outcome`
 * drives the variety the BRD's evaluation needs: a spread of response
 * times and a handful of disputes, not a uniformly happy path.
 */
async function seedHistoricalOrder(
  buyerId: string,
  supplier: { id: string; productTypes: typeof PRODUCT_TYPES[number][] },
  outcome: "CLEAN" | "SLOW_RESPONSE" | "DISPUTED"
) {
  const productType = pick(supplier.productTypes);
  const qty = int(500, 5000);
  const ratePaise = int(80, 150) * 100;
  const amountPaise = qty * ratePaise;

  const invitedAt = new Date(Date.now() - int(60, 400) * 24 * 60 * 60 * 1000);
  const responseDelayHours = outcome === "SLOW_RESPONSE" ? int(30, 60) : int(1, 10);
  const respondedAt = new Date(invitedAt.getTime() + responseDelayHours * 60 * 60 * 1000);

  const rfq = await prisma.rfq.create({
    data: {
      buyerId,
      status: "CLOSED",
      // specCard shape must match NormalisedSpecCard (src/lib/agents/spec-card.ts):
      // productType is a bare string there, NOT wrapped in { value, assumed }
      // like every other field -- this historical generator used to get
      // that wrong, which crashed the buyer dashboard's productType(rfq)
      // the first time it ever rendered against real seeded history in a
      // browser (`r.replaceAll is not a function`, caught by the
      // Playwright demo-script test).
      specCard: {
        productType,
        quantity: { value: qty, uom: "KG", assumed: false },
      },
      createdAt: invitedAt,
      closedAt: respondedAt,
    },
  });

  const invite = await prisma.rfqInvite.create({
    data: {
      rfqId: rfq.id,
      supplierId: supplier.id,
      status: "ACCEPTED",
      rankReason: "seed: historical order",
      invitedAt,
      viewedAt: new Date(invitedAt.getTime() + 60 * 60 * 1000),
      respondedAt,
    },
  });

  const quote = await prisma.quote.create({
    data: {
      rfqInviteId: invite.id,
      ratePaise,
      rateUom: "KG",
      freightAmountPaise: int(1000, 5000) * 100,
      freightBasis: "FOR_DESTINATION",
      paymentTermsDays: pick([0, 15, 30]),
      gstBasisPoints: 1800,
      validUntil: new Date(respondedAt.getTime() + 7 * 24 * 60 * 60 * 1000),
      status: "ACCEPTED",
      createdAt: respondedAt,
    },
  });

  const order = await prisma.order.create({
    data: {
      rfqId: rfq.id,
      quoteId: quote.id,
      buyerId,
      supplierId: supplier.id,
      poNumber: `PO-${randomUUID().slice(0, 8).toUpperCase()}`,
      amountPaise,
      status: outcome === "DISPUTED" ? "DISPUTED" : "CLOSED",
      createdAt: respondedAt,
    },
  });

  await prisma.hold.create({
    data: {
      orderId: order.id,
      amountPaise,
      state: outcome === "DISPUTED" ? "DISPUTED" : "RELEASED",
      fundedAt: respondedAt,
      releasedAt: outcome === "DISPUTED" ? null : new Date(respondedAt.getTime() + 3 * 24 * 60 * 60 * 1000),
    },
  });

  if (outcome === "DISPUTED") {
    await prisma.dispute.create({
      data: {
        orderId: order.id,
        raisedByUserId: buyerId,
        specField: "gsm",
        description: "Seed data: delivered GSM lower than quoted.",
        state: "OPEN",
      },
    });
  }
}

async function seedHistory(buyers: { id: string }[], suppliers: Awaited<ReturnType<typeof seedSuppliers>>) {
  const outcomes: Array<"CLEAN" | "SLOW_RESPONSE" | "DISPUTED"> = [];
  for (let i = 0; i < 25; i++) {
    if (i % 8 === 7) outcomes.push("DISPUTED");
    else if (i % 3 === 0) outcomes.push("SLOW_RESPONSE");
    else outcomes.push("CLEAN");
  }

  const touchedParties = new Set<string>();
  for (let i = 0; i < 25; i++) {
    const buyer = pick(buyers);
    const supplier = pick(suppliers);
    await seedHistoricalOrder(buyer.id, supplier, outcomes[i]);
    touchedParties.add(buyer.id);
    touchedParties.add(supplier.id);
  }
  return touchedParties;
}

/**
 * Exported (not just run below) so the one-shot
 * POST /api/demo/seed route -- gated the same way as every other
 * src/app/api/demo/* route, DEMO_MODE-only, 404 otherwise -- can call this
 * exact function against a fresh deployment's database without a shell.
 * This keeps the actual seeding logic in one place; the route is just a
 * remote trigger for it.
 */
export async function main() {
  console.log("Clearing existing data...");
  await clear();

  console.log("Seeding SpecTemplate...");
  await seedSpecTemplate();

  console.log("Seeding 6 buyers...");
  const buyers = await seedBuyers();

  console.log("Seeding 40 suppliers...");
  const suppliers = await seedSuppliers();

  console.log("Seeding ~25 historical orders...");
  const touchedParties = await seedHistory(buyers, suppliers);

  console.log("Computing TrackRecords via RecordService (production code, not seed-only logic)...");
  const recordService = createRecordService(prismaRecordRepo);
  for (const partyId of touchedParties) {
    await recordService.recompute(partyId);
  }

  console.log(
    `Done. ${buyers.length} buyers, ${suppliers.length} suppliers, 25 historical orders, ` +
      `${touchedParties.size} TrackRecord rows computed.`
  );
}

// Only auto-run when this file is actually the CLI entry point (`tsx
// prisma/seed.ts`), not when the route above imports `main` from it --
// otherwise every cold start of that route would re-seed (and the route's
// own prisma connection would get disconnected out from under it by the
// .finally() below, which is scoped to this script's own PrismaClient).
const isCliEntryPoint = process.argv[1] !== undefined && import.meta.url === `file://${process.argv[1]}`;
if (isCliEntryPoint) {
  main()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
