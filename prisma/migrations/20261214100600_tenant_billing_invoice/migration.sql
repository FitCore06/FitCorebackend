-- AlterTable
ALTER TABLE "tenants" ADD COLUMN "billing_legal_name" TEXT,
ADD COLUMN "billing_address_line" TEXT,
ADD COLUMN "billing_gstin" TEXT,
ADD COLUMN "invoice_prefix" TEXT NOT NULL DEFAULT 'ATH';