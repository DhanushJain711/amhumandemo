-- Reconcile Vendor.allowedDomains for databases created before widget-domain support shipped.
ALTER TABLE "Vendor"
ADD COLUMN IF NOT EXISTS "allowedDomains" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "Vendor"
SET "allowedDomains" = ARRAY[]::TEXT[]
WHERE "allowedDomains" IS NULL;

ALTER TABLE "Vendor"
ALTER COLUMN "allowedDomains" SET DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Vendor"
ALTER COLUMN "allowedDomains" SET NOT NULL;
