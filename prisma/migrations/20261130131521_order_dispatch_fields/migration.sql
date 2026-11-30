-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "dispatchedAt" TIMESTAMP(3),
ADD COLUMN     "ewayBillNumber" TEXT,
ADD COLUMN     "invoiceNumber" TEXT;
