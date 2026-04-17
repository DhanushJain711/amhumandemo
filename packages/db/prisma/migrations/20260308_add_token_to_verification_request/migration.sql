-- AlterTable: Add token column to VerificationRequest for polling-based token retrieval
ALTER TABLE "VerificationRequest" ADD COLUMN "token" TEXT;
