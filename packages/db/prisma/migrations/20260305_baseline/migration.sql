-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "humanSince" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "deviceId" TEXT,
    "biometricHash" TEXT NOT NULL,
    "faceHash" TEXT,
    "voiceHash" TEXT,
    "palmHash" TEXT,
    "faceHashSHA" TEXT,
    "voiceHashSHA" TEXT,
    "hashSalt" TEXT,
    "enrolledAt" TIMESTAMP(3),
    "enrollmentMeta" JSONB,
    "salt" TEXT NOT NULL,
    "compositeHash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "passwordHash" TEXT,
    "supabaseId" TEXT,
    "lastVerifiedAt" TIMESTAMP(3),
    "deviceFingerprints" TEXT[],
    "faceLSH" TEXT,
    "voiceLSH" TEXT,
    "palmLSH" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "apiKey" TEXT NOT NULL,
    "apiSecret" TEXT NOT NULL,
    "callbackUrl" TEXT,
    "tier" TEXT NOT NULL DEFAULT 'free',
    "defaultVerificationLevel" TEXT NOT NULL DEFAULT 'ping',
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "reputation" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "webhookSecret" TEXT,
    "supabaseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "purpose" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "requireRecheck" BOOLEAN NOT NULL DEFAULT false,
    "verificationLevel" TEXT NOT NULL DEFAULT 'ping',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "livenessScore" DOUBLE PRECISION,
    "challengeType" TEXT,
    "deviceMeta" JSONB,
    "sessionId" TEXT,
    "integrityScore" DOUBLE PRECISION,
    "challengesPassed" INTEGER,
    "failureReason" TEXT,
    "rawResults" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiometricChallenge" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "challenges" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "enrolled" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BiometricChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnomalyFlag" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "flagType" TEXT NOT NULL,
    "details" JSONB,
    "severity" TEXT NOT NULL DEFAULT 'low',
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnomalyFlag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorUsage" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "confirmCount" INTEGER NOT NULL DEFAULT 0,
    "denyCount" INTEGER NOT NULL DEFAULT 0,
    "expireCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "VendorUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "User_supabaseId_key" ON "User"("supabaseId");

-- CreateIndex
CREATE INDEX "User_biometricHash_idx" ON "User"("biometricHash");

-- CreateIndex
CREATE INDEX "User_faceHash_idx" ON "User"("faceHash");

-- CreateIndex
CREATE INDEX "User_voiceHash_idx" ON "User"("voiceHash");

-- CreateIndex
CREATE INDEX "User_palmHash_idx" ON "User"("palmHash");

-- CreateIndex
CREATE INDEX "User_status_idx" ON "User"("status");

-- CreateIndex
CREATE INDEX "User_compositeHash_idx" ON "User"("compositeHash");

-- CreateIndex
CREATE INDEX "User_faceLSH_idx" ON "User"("faceLSH");

-- CreateIndex
CREATE INDEX "User_voiceLSH_idx" ON "User"("voiceLSH");

-- CreateIndex
CREATE INDEX "User_palmLSH_idx" ON "User"("palmLSH");

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_apiKey_key" ON "Vendor"("apiKey");

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_email_key" ON "Vendor"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_supabaseId_key" ON "Vendor"("supabaseId");

-- CreateIndex
CREATE INDEX "Vendor_apiKey_idx" ON "Vendor"("apiKey");

-- CreateIndex
CREATE INDEX "VerificationRequest_userId_idx" ON "VerificationRequest"("userId");

-- CreateIndex
CREATE INDEX "VerificationRequest_vendorId_idx" ON "VerificationRequest"("vendorId");

-- CreateIndex
CREATE INDEX "VerificationRequest_status_idx" ON "VerificationRequest"("status");

-- CreateIndex
CREATE INDEX "VerificationRequest_expiresAt_idx" ON "VerificationRequest"("expiresAt");

-- CreateIndex
CREATE INDEX "VerificationLog_userId_idx" ON "VerificationLog"("userId");

-- CreateIndex
CREATE INDEX "VerificationLog_type_idx" ON "VerificationLog"("type");

-- CreateIndex
CREATE INDEX "VerificationLog_sessionId_idx" ON "VerificationLog"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "BiometricChallenge_sessionId_key" ON "BiometricChallenge"("sessionId");

-- CreateIndex
CREATE INDEX "BiometricChallenge_sessionId_idx" ON "BiometricChallenge"("sessionId");

-- CreateIndex
CREATE INDEX "BiometricChallenge_userId_idx" ON "BiometricChallenge"("userId");

-- CreateIndex
CREATE INDEX "BiometricChallenge_status_idx" ON "BiometricChallenge"("status");

-- CreateIndex
CREATE INDEX "AnomalyFlag_userId_idx" ON "AnomalyFlag"("userId");

-- CreateIndex
CREATE INDEX "AnomalyFlag_flagType_idx" ON "AnomalyFlag"("flagType");

-- CreateIndex
CREATE INDEX "VendorUsage_vendorId_idx" ON "VendorUsage"("vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorUsage_vendorId_date_key" ON "VendorUsage"("vendorId", "date");

-- AddForeignKey
ALTER TABLE "VerificationRequest" ADD CONSTRAINT "VerificationRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationRequest" ADD CONSTRAINT "VerificationRequest_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationLog" ADD CONSTRAINT "VerificationLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiometricChallenge" ADD CONSTRAINT "BiometricChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnomalyFlag" ADD CONSTRAINT "AnomalyFlag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorUsage" ADD CONSTRAINT "VendorUsage_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

