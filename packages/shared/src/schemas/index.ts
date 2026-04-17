import { z } from 'zod';
import {
    FACE_EMBEDDING_DIMENSION,
    VOICE_EMBEDDING_DIMENSION,
    FACE_EMBEDDING_MODEL,
    VOICE_EMBEDDING_MODEL,
    MAX_POST_LENGTH,
    FEED_DEFAULT_LIMIT,
    FEED_MAX_LIMIT,
} from '../constants';

// ────────────────────────────────────────────────────────────
// Handle Validation
// ────────────────────────────────────────────────────────────

export const handleSchema = z
    .string()
    .min(3, 'Handle must be at least 3 characters')
    .max(30, 'Handle must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Handle can only contain letters, numbers, and underscores');

/**
 * Schema for handle param in URL — stricter than handleSchema.
 * Enforces 3-20 chars, lowercase, alphanumeric + underscores only.
 */
export const handleParamSchema = z
    .string()
    .min(3, 'Handle must be at least 3 characters')
    .max(20, 'Handle must be at most 20 characters')
    .regex(/^[a-z0-9_]+$/, 'Handle must be lowercase alphanumeric and underscores only');

// ────────────────────────────────────────────────────────────
// Auth Schemas
// ────────────────────────────────────────────────────────────

export const registerSchema = z.object({
    handle: handleSchema,
    email: z.string().email().optional(),
    phone: z.string().optional(),
    biometricHash: z.string().min(1),
    faceHash: z.string().optional(),
    voiceHash: z.string().optional(),
    palmHash: z.string().optional(),
    salt: z.string().min(1),
    compositeHash: z.string().optional(),
    deviceId: z.string().optional(),
    deviceFingerprint: z.string().optional(),
    enrollmentMeta: z.record(z.unknown()).optional(),
});

export const claimStartSchema = z.object({}).strict();

export const claimCompleteSchema = z.object({
    handle: handleSchema,
    email: z.string().email(),
}).strict();

export const loginSchema = z
    .object({
        handle: handleSchema,
    })
    .strict();

export const loginFinalizeSchema = z
    .object({
        requestId: z.string().cuid(),
        nonce: z.string().uuid(),
    })
    .strict();

// ────────────────────────────────────────────────────────────
// Social Feed Schemas
// ────────────────────────────────────────────────────────────

export const feedQuerySchema = z
    .object({
        cursor: z.string().min(1).optional(),
        limit: z.coerce.number().int().min(1).max(FEED_MAX_LIMIT).default(FEED_DEFAULT_LIMIT),
        authorHandle: handleParamSchema.optional(),
    })
    .strict();

export const createPostSchema = z
    .object({
        content: z
            .string()
            .min(1, 'Post content cannot be empty')
            .max(MAX_POST_LENGTH, `Post content must be ${MAX_POST_LENGTH} characters or fewer`),
        parentId: z.string().cuid().optional(),
        imageBase64: z.string().min(1).optional(),
    })
    .strict();

export const replyQuerySchema = z
    .object({
        cursor: z.string().min(1).optional(),
        limit: z.coerce.number().int().min(1).max(FEED_MAX_LIMIT).default(FEED_DEFAULT_LIMIT),
    })
    .strict();

export const postIdParamSchema = z
    .object({
        postId: z.string().cuid(),
    })
    .strict();

export const nodToggleSchema = z.object({}).strict();

// ────────────────────────────────────────────────────────────
// Verification Schemas
// ────────────────────────────────────────────────────────────

export const verificationLevelSchema = z.enum(['ping', 'biometric', 'full']);

export const verifyRequestSchema = z.object({
    handle: handleSchema,
    vendorId: z.string().cuid(),
    vendorName: z.string().min(1),
    purpose: z.string().min(1),
    callbackUrl: z.string().url().optional(),
    verificationLevel: verificationLevelSchema.optional(),
});

export const verifyRespondSchema = z.object({
    action: z.enum(['confirm', 'deny']),
    biometricSessionId: z.string().optional(),
});

export const webhookRegisterSchema = z.object({
    callbackUrl: z.string().url(),
});

// ────────────────────────────────────────────────────────────
// Biometric Schemas
// ────────────────────────────────────────────────────────────

export const biometricEnrollSchema = z.object({
    faceEmbedding: z.array(z.number()).optional(),
    voiceEmbedding: z.array(z.number()).optional(),
    palmEmbedding: z.array(z.number()).optional(),
    deviceId: z.string(),
    deviceMeta: z.record(z.unknown()).optional(),
});

export const livenessResultSchema = z.object({
    sessionId: z.string(),
    challengeResponses: z.array(
        z.object({
            type: z.enum(['face', 'voice', 'palm']),
            action: z.string(),
            passed: z.boolean(),
            confidence: z.number().min(0).max(1),
        }),
    ),
    deviceMeta: z.record(z.unknown()).optional(),
});

export const biometricDedupSchema = z.object({
    biometricHash: z.string().min(1),
    faceHash: z.string().optional(),
    voiceHash: z.string().optional(),
    palmHash: z.string().optional(),
    faceLSH: z.string().optional(),
    voiceLSH: z.string().optional(),
    palmLSH: z.string().optional(),
});

export const biometricProcessEnrollmentSchema = z.object({
    livenessSessionId: z.string().min(1, 'livenessSessionId is required'),
}).strict();

export const biometricDedupCheckSchema = z.object({
    faceLSH: z.string().min(1),
    voiceLSH: z.string().min(1),
}).strict();

// ────────────────────────────────────────────────────────────
// Vendor Schemas
// ────────────────────────────────────────────────────────────

export const vendorTierSchema = z.enum(['free', 'starter', 'pro', 'enterprise']);

export const userStatusSchema = z.enum(['active', 'suspended', 'unverified']);

export const anomalyFlagTypeSchema = z.enum([
    'rapid_approval',
    'time_anomaly',
    'uniform_response',
    'vendor_concentration',
    'geo_impossible',
]);

export const anomalySeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);

export const vendorRegisterSchema = z.object({
    name: z.string().min(1),
    email: z.string().email(),
    password: z.string().min(8),
    callbackUrl: z.string().url().optional(),
});

export const vendorSettingsSchema = z.object({
    name: z.string().min(1).max(100).optional(),
    callbackUrl: z.string().url().nullable().optional(),
    defaultVerificationLevel: verificationLevelSchema.optional(),
    allowedDomains: z.array(z.string().url()).max(10).optional(),
}).refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one setting must be provided' },
);

export const vendorKeyTypeSchema = z.enum(['secret', 'publishable', 'testPublishable']);

export const vendorRegenerateKeySchema = z.object({
    keyType: vendorKeyTypeSchema.default('secret'),
});

// ────────────────────────────────────────────────────────────
// User / Stats Response Schemas
// ────────────────────────────────────────────────────────────

export const userProfileResponseSchema = z.object({
    handle: z.string(),
    email: z.string().nullable(),
    humanSince: z.string(),
    isVerified: z.boolean(),
    status: userStatusSchema,
});

export const userStatsResponseSchema = z.object({
    totalVerifications: z.number(),
    approvalRate: z.number(),
    avgResponseTime: z.number().nullable(),
    nextReverifyDate: z.string().nullable(),
});

export const verifyHistoryItemSchema = z.object({
    requestId: z.string(),
    vendorName: z.string(),
    purpose: z.string().nullable(),
    status: z.enum(['pending', 'confirmed', 'denied', 'expired']),
    verificationLevel: verificationLevelSchema,
    createdAt: z.string(),
    respondedAt: z.string().nullable(),
    expiresAt: z.string(),
});

// ────────────────────────────────────────────────────────────
// Biometric Challenge Session Schemas
// ────────────────────────────────────────────────────────────

export const deviceIntegritySchema = z.object({
    webgl: z.object({
        score: z.number().min(0).max(1),
        renderer: z.string(),
        vendor: z.string(),
    }),
    automation: z.object({
        score: z.number().min(0).max(1),
        flags: z.array(z.string()),
    }),
    cameraSource: z.object({
        score: z.number().min(0).max(1),
        deviceLabel: z.string(),
        suspectedVirtual: z.boolean(),
    }),
    feedAuthenticity: z.object({
        score: z.number().min(0).max(1),
        avgFrameDiff: z.number(),
        possibleStatic: z.boolean(),
        possibleLoop: z.boolean(),
    }),
    canvasRendering: z.object({
        score: z.number().min(0).max(1),
        canvasReadable: z.boolean(),
    }),
});

export const challengeResultSchema = z.object({
    challengeId: z.string().min(1),
    passed: z.boolean(),
    confidence: z.number().min(0).max(1),
    reactionTimeMs: z.number().min(0),
    completedInMs: z.number().min(0),
    detectionData: z.record(z.unknown()),
});

export const livenessSignalsSchema = z.object({
    microMovement: z.object({
        score: z.number().min(0).max(1),
        variance: z.number().min(0),
    }),
    reactionTime: z.object({
        score: z.number().min(0).max(1),
        times: z.array(z.number()),
        stdDev: z.number().min(0),
    }),
    depthParallax: z.object({
        score: z.number().min(0).max(1),
        ratio: z.number(),
    }),
    lightingGradient: z.object({
        score: z.number().min(0).max(1),
        variance: z.number().min(0),
    }),
    avSync: z.object({
        score: z.number().min(0).max(1),
        correlation: z.number(),
    }),
});

export const challengeSessionRequestSchema = z.object({
    purpose: z.string().max(200).optional(),
}).strict();

export const challengeVerifyRequestSchema = z.object({
    sessionId: z.string().min(1),
    deviceIntegrity: deviceIntegritySchema,
    challengeResults: z.array(challengeResultSchema),
    livenessSignals: livenessSignalsSchema,
});

export const biometricEmbeddingResponseSchema = z.object({
    faceEmbedding: z.array(z.number()).length(FACE_EMBEDDING_DIMENSION),
    faceDimensions: z.literal(FACE_EMBEDDING_DIMENSION),
    faceModel: z.literal(FACE_EMBEDDING_MODEL),
    voiceEmbedding: z.array(z.number()).length(VOICE_EMBEDDING_DIMENSION),
    voiceDimensions: z.literal(VOICE_EMBEDDING_DIMENSION),
    voiceModel: z.literal(VOICE_EMBEDDING_MODEL),
});

// ────────────────────────────────────────────────────────────
// Vendor V2 — Initiate & Validate
// ────────────────────────────────────────────────────────────

/** Schema for POST /api/verify/initiate (publishable key flow) */
export const verifyInitiateSchema = z.object({
    handle: handleSchema,
    purpose: z.string().min(1).max(200).optional(),
});

/** Schema for POST /api/verify/validate (one-time token validation) */
export const verifyValidateSchema = z.object({
    token: z.string().startsWith('amh_vtok_'),
});

// ────────────────────────────────────────────────────────────
// Inferred Types
// ────────────────────────────────────────────────────────────

export type DeviceIntegrityInput = z.infer<typeof deviceIntegritySchema>;
export type ChallengeResultInput = z.infer<typeof challengeResultSchema>;
export type LivenessSignalsInput = z.infer<typeof livenessSignalsSchema>;
export type ChallengeVerifyRequestInput = z.infer<typeof challengeVerifyRequestSchema>;
export type BiometricEmbeddingResponse = z.infer<typeof biometricEmbeddingResponseSchema>;

export type RegisterInput = z.infer<typeof registerSchema>;
export type ClaimStartInput = z.infer<typeof claimStartSchema>;
export type ClaimCompleteInput = z.infer<typeof claimCompleteSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type LoginFinalizeInput = z.infer<typeof loginFinalizeSchema>;
export type FeedQueryInput = z.infer<typeof feedQuerySchema>;
export type CreatePostInput = z.infer<typeof createPostSchema>;
export type ReplyQueryInput = z.infer<typeof replyQuerySchema>;
export type PostIdParamInput = z.infer<typeof postIdParamSchema>;
export type NodToggleInput = z.infer<typeof nodToggleSchema>;
export type VerifyRequestInput = z.infer<typeof verifyRequestSchema>;
export type BiometricEnrollInput = z.infer<typeof biometricEnrollSchema>;
export type LivenessResultInput = z.infer<typeof livenessResultSchema>;
export type BiometricDedupInput = z.infer<typeof biometricDedupSchema>;
export type BiometricProcessEnrollmentInput = z.infer<typeof biometricProcessEnrollmentSchema>;
export type BiometricDedupCheckInput = z.infer<typeof biometricDedupCheckSchema>;
export type VerifyRespondInput = z.infer<typeof verifyRespondSchema>;
export type VendorRegisterInput = z.infer<typeof vendorRegisterSchema>;
export type VendorSettingsInput = z.infer<typeof vendorSettingsSchema>;
export type VendorRegenerateKeyInput = z.infer<typeof vendorRegenerateKeySchema>;
export type VerifyInitiateInput = z.infer<typeof verifyInitiateSchema>;
export type VerifyValidateInput = z.infer<typeof verifyValidateSchema>;
export type UserProfileResponse = z.infer<typeof userProfileResponseSchema>;
export type UserStatsResponse = z.infer<typeof userStatsResponseSchema>;
export type VerifyHistoryItem = z.infer<typeof verifyHistoryItemSchema>;
