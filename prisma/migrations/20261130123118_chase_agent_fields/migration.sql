-- AlterTable
ALTER TABLE "rfq_invites" ADD COLUMN     "chaseCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastChasedAt" TIMESTAMP(3);
