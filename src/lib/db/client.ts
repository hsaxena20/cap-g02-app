import { PrismaClient } from "@/generated/prisma/client";

// Standard Next.js dev-mode singleton: without this, hot reload creates a
// fresh PrismaClient (and a fresh connection pool) on every file change.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
