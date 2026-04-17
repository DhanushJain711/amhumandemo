// ────────────────────────────────────────────────────────────
// User
// ────────────────────────────────────────────────────────────

export type UserStatus = 'active' | 'suspended' | 'unverified';

export interface User {
    id: string;
    handle: string;
    email?: string | null;
    phone?: string | null;
    humanSince: Date;
    isVerified: boolean;
    deviceId?: string | null;
    biometricHash: string;
    faceHash?: string | null;
    voiceHash?: string | null;
    palmHash?: string | null;
    enrollmentMeta?: Record<string, unknown> | null;
    salt: string;
    compositeHash?: string | null;
    status: UserStatus;
    passwordHash?: string | null;
    supabaseId?: string | null;
    lastVerifiedAt?: Date | null;
    deviceFingerprints: string[];
    faceLSH?: string | null;
    voiceLSH?: string | null;
    palmLSH?: string | null;
    createdAt: Date;
    updatedAt: Date;
}

// ────────────────────────────────────────────────────────────
// Vendor
// ────────────────────────────────────────────────────────────

export type VendorTier = 'free' | 'starter' | 'pro' | 'enterprise';

export interface Vendor {
    id: string;
    name: string;
    apiKey: string;
    apiSecret: string;
    callbackUrl?: string | null;
    defaultVerificationLevel: VerificationLevel;
    tier: VendorTier;
    email: string;
    passwordHash: string;
    reputation: number;
    webhookSecret?: string | null;
    supabaseId?: string | null;
    createdAt: Date;
    updatedAt: Date;
}

// ────────────────────────────────────────────────────────────
// Verification
// ────────────────────────────────────────────────────────────

export type VerificationLevel = 'ping' | 'biometric' | 'full';
export type VerificationStatus = 'pending' | 'confirmed' | 'denied' | 'expired';

export interface VerificationRequest {
    id: string;
    userId: string;
    vendorId: string;
    purpose?: string | null;
    status: VerificationStatus;
    expiresAt: Date;
    respondedAt?: Date | null;
    requireRecheck: boolean;
    verificationLevel: VerificationLevel;
    createdAt: Date;
}

export type VerificationLogType = 'enrollment' | 're-verify' | 'liveness_check' | 'vendor_ping';
export type VerificationLogResult = 'pass' | 'fail' | 'expired';
export type ChallengeModalityType = 'face' | 'voice' | 'palm' | 'multi';

export interface VerificationLog {
    id: string;
    userId: string;
    type: VerificationLogType;
    result: VerificationLogResult;
    livenessScore?: number | null;
    challengeType?: ChallengeModalityType | null;
    deviceMeta?: Record<string, unknown> | null;
    createdAt: Date;
}

// ────────────────────────────────────────────────────────────
// Biometric Challenge
// ────────────────────────────────────────────────────────────

export type BiometricChallengeStatus = 'pending' | 'in_progress' | 'passed' | 'failed';

export interface ChallengePrompt {
    type: 'face' | 'voice' | 'palm';
    action: string;
}

export interface BiometricChallenge {
    id: string;
    sessionId: string;
    challenges: ChallengePrompt[];
    status: BiometricChallengeStatus;
    expiresAt: Date;
    createdAt: Date;
}

// ────────────────────────────────────────────────────────────
// Anomaly Flag
// ────────────────────────────────────────────────────────────

export type AnomalyFlagType =
    | 'rapid_approval'
    | 'time_anomaly'
    | 'uniform_response'
    | 'vendor_concentration'
    | 'geo_impossible';

export type AnomalySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface AnomalyFlag {
    id: string;
    userId: string;
    flagType: AnomalyFlagType;
    details?: Record<string, unknown> | null;
    severity: AnomalySeverity;
    resolved: boolean;
    resolvedAt?: Date | null;
    createdAt: Date;
}

// ────────────────────────────────────────────────────────────
// Vendor Usage
// ────────────────────────────────────────────────────────────

export interface VendorUsage {
    id: string;
    vendorId: string;
    date: Date;
    requestCount: number;
    confirmCount: number;
    denyCount: number;
    expireCount: number;
}

// ────────────────────────────────────────────────────────────
// API Response Types
// ────────────────────────────────────────────────────────────

export interface ApiResponse<T = unknown> {
    success: boolean;
    data?: T;
    error?: string;
    message?: string;
}

export interface HandleLookupResponse {
    handle: string;
    verified: boolean;
    humanSince: string;
}

export interface HandleCheckResponse {
    available: boolean;
    suggestions?: string[];
}

export interface VerifyRequestPayload {
    handle: string;
    vendorId: string;
    vendorName: string;
    purpose: string;
    callbackUrl?: string;
    verificationLevel?: VerificationLevel;
}

export interface VerifyRequestResponse {
    requestId: string;
    status: VerificationStatus;
    expiresAt: string;
    verificationLevel: VerificationLevel;
    ttlSeconds: number;
    widgetUrl?: string;
}

export interface VerifyStatusResponse {
    requestId: string;
    status: VerificationStatus;
    respondedAt?: string | null;
    verificationLevel: VerificationLevel;
    widgetUrl?: string;
}

// ────────────────────────────────────────────────────────────
// Biometric Embeddings
// ────────────────────────────────────────────────────────────

type SharedConstants = typeof import('../constants');

export interface BiometricEmbeddingVectors {
    faceEmbedding: number[];
    faceDimensions: SharedConstants['FACE_EMBEDDING_DIMENSION'];
    faceModel: SharedConstants['FACE_EMBEDDING_MODEL'];
    voiceEmbedding: number[];
    voiceDimensions: SharedConstants['VOICE_EMBEDDING_DIMENSION'];
    voiceModel: SharedConstants['VOICE_EMBEDDING_MODEL'];
}

export interface BiometricEmbeddingRequestMeta {
    sessionId: string;
    capturedAt: string;
    captureMethod?: 'playground' | 'claim_flow' | 'mobile' | string;
}
