CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- AlterTable: Add publishable keys to Vendor
ALTER TABLE "Vendor" ADD COLUMN "publishableKey" TEXT;
ALTER TABLE "Vendor" ADD COLUMN "testPublishableKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_publishableKey_key" ON "Vendor"("publishableKey");
CREATE UNIQUE INDEX "Vendor_testPublishableKey_key" ON "Vendor"("testPublishableKey");
CREATE INDEX "Vendor_publishableKey_idx" ON "Vendor"("publishableKey");
CREATE INDEX "Vendor_testPublishableKey_idx" ON "Vendor"("testPublishableKey");

-- Backfill: Generate publishable keys for existing vendors that don't have them.
-- Uses gen_random_uuid() to generate unique keys. In production, you may want to
-- run this as a script that generates proper iah_pk_ prefixed keys with crypto random bytes.
UPDATE "Vendor"
SET "publishableKey" = 'iah_pk_' || encode(gen_random_bytes(24), 'hex'),
    "testPublishableKey" = 'iah_pk_test_' || encode(gen_random_bytes(24), 'hex')
WHERE "publishableKey" IS NULL;
