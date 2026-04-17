import { Router } from 'express';
import type { Response, NextFunction } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { prisma } from '@amhuman/db';
import {
    BIOMETRIC_THRESHOLDS,
    challengeSessionRequestSchema,
    challengeVerifyRequestSchema,
    biometricProcessEnrollmentSchema,
    biometricDedupCheckSchema,
} from '@amhuman/shared';
import {
    generateHumanityTest,
    validateChallengeSession,
    ChallengeType,
    computeLSH,
    hashEmbeddingSHA256,
    combineModalityHashes,
    checkDuplicate,
    compareLSH,
} from '@amhuman/biometrics';
import type { ChallengeAction } from '@amhuman/biometrics';
import { AppError } from '../lib/errors';
import { deleteProvisionalUser } from '../lib/claim-cleanup';
import {
    EmbeddingsServiceError,
    fetchFaceEmbedding,
    fetchVoiceEmbedding,
    buildBiometricEmbedResponse,
} from '../lib/embeddings-client';
import { validate } from '../lib/validate';
import { authMiddleware } from '../middleware/auth';
import type { AuthRequest } from '../middleware/auth';
import { biometricEmbedLimiter } from '../middleware/rateLimiter';

export const biometricRoutes = Router();

const FACE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const VOICE_AUDIO_MAX_BYTES = 5 * 1024 * 1024;

const ALLOWED_FACE_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
]);

const ALLOWED_VOICE_MIME_TYPES = new Set([
    'audio/wav',
    'audio/x-wav',
    'audio/webm',
    'video/webm',
    'audio/ogg',
    'application/ogg',
    'audio/mp4',
    'video/mp4',
]);

const EXTENSION_TO_VOICE_MIME = new Map<string, string>([
    ['wav', 'audio/wav'],
    ['webm', 'audio/webm'],
    ['ogg', 'audio/ogg'],
    ['mp4', 'audio/mp4'],
]);

function normalizeMimeType(value: string | undefined | null): string {
    if (!value) {
        return '';
    }

    const [base] = value.split(';', 1);
    return base.trim().toLowerCase();
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        files: 6,
        fileSize: VOICE_AUDIO_MAX_BYTES,
    },
});

function remapFileValidationError(error: unknown): never {
    if (error instanceof AppError && (error.statusCode === 413 || error.statusCode === 415)) {
        throw new AppError(error.message, 400);
    }
    throw error;
}

function uploadEmbedFiles(req: AuthRequest, res: Response, next: NextFunction): void {
    upload.fields([
        { name: 'faceImage', maxCount: 1 },
        { name: 'voiceAudio', maxCount: 1 },
    ])(req, res, (error: unknown) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                next(new AppError('Uploaded file exceeds size limit', 413));
                return;
            }
            next(new AppError(error.message, 400));
            return;
        }
        next(error);
    });
}

function uploadEnrollmentFiles(req: AuthRequest, res: Response, next: NextFunction): void {
    upload.fields([
        { name: 'faceImages', maxCount: 5 },
        { name: 'voiceAudio', maxCount: 1 },
    ])(req, res, (error: unknown) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                next(new AppError('Uploaded file exceeds size limit', 413));
                return;
            }
            next(new AppError(error.message, 400));
            return;
        }
        next(error);
    });
}

function getUploadedFile(req: AuthRequest, field: 'faceImage' | 'voiceAudio'): Express.Multer.File {
    const files = req.files as { [key: string]: Express.Multer.File[] } | undefined;
    const file = files?.[field]?.[0];

    if (!file) {
        throw new AppError(`Missing required file: ${field}`, 400);
    }

    return file;
}

function getUploadedFiles(req: AuthRequest, fieldName: string): Express.Multer.File[] {
    const files = (req.files as Record<string, Express.Multer.File[]> | undefined)?.[fieldName];
    if (!files || files.length === 0) {
        throw new AppError(`Missing required file field: ${fieldName}`, 400);
    }
    return files;
}

function validateFaceFile(file: Express.Multer.File): void {
    if (file.size === 0 || file.buffer.length === 0) {
        throw new AppError('Uploaded faceImage file is empty', 422);
    }
    if (!ALLOWED_FACE_MIME_TYPES.has(file.mimetype)) {
        throw new AppError('faceImage must be a JPEG or PNG file', 415);
    }
    if (file.size > FACE_IMAGE_MAX_BYTES) {
        throw new AppError('faceImage exceeds 2MB size limit', 413);
    }
}

function resolveVoiceMimeType(file: Express.Multer.File): string {
    const normalizedMimeType = normalizeMimeType(file.mimetype);
    if (normalizedMimeType && normalizedMimeType !== 'application/octet-stream') {
        return normalizedMimeType;
    }

    const originalName = file.originalname ?? '';
    const extension = originalName.split('.').pop()?.toLowerCase() ?? '';
    return EXTENSION_TO_VOICE_MIME.get(extension) ?? '';
}

function validateVoiceFile(file: Express.Multer.File): void {
    if (file.size === 0 || file.buffer.length === 0) {
        throw new AppError('Uploaded voiceAudio file is empty', 422);
    }
    const resolvedMimeType = resolveVoiceMimeType(file);

    if (!ALLOWED_VOICE_MIME_TYPES.has(resolvedMimeType)) {
        throw new AppError('voiceAudio must be WAV/WebM/OGG/MP4', 415);
    }
    if (file.size > VOICE_AUDIO_MAX_BYTES) {
        throw new AppError('voiceAudio exceeds 5MB size limit', 413);
    }
}


function getResolvedVoiceContentType(file: Express.Multer.File): string {
    const resolvedMimeType = resolveVoiceMimeType(file);
    if (resolvedMimeType) {
        return resolvedMimeType;
    }
    return normalizeMimeType(file.mimetype) || 'audio/webm';
}

function remapEmbeddingsServiceError(error: EmbeddingsServiceError, upstreamStatus: number): AppError {
    if (error.statusCode === 400 || error.statusCode === 415 || error.statusCode === 422) {
        return new AppError(error.message, 422);
    }
    return new AppError(error.message || 'Embedding service request failed', upstreamStatus);
}

const DEDUP_COMPOSITE_MIN = (BIOMETRIC_THRESHOLDS as { DEDUP_COMPOSITE_MIN?: number }).DEDUP_COMPOSITE_MIN ?? 0.78;
const DEDUP_FACE_FLOOR = (BIOMETRIC_THRESHOLDS as { DEDUP_FACE_FLOOR?: number }).DEDUP_FACE_FLOOR ?? 0.65;
const DEDUP_VOICE_FLOOR = (BIOMETRIC_THRESHOLDS as { DEDUP_VOICE_FLOOR?: number }).DEDUP_VOICE_FLOOR ?? 0.65;
const FACE_DEDUP_WEIGHT = (BIOMETRIC_THRESHOLDS as { FACE_DEDUP_WEIGHT?: number }).FACE_DEDUP_WEIGHT ?? 0.6;
const VOICE_DEDUP_WEIGHT = (BIOMETRIC_THRESHOLDS as { VOICE_DEDUP_WEIGHT?: number }).VOICE_DEDUP_WEIGHT ?? 0.4;
const LSH_NUM_BITS = BIOMETRIC_THRESHOLDS.LSH_NUM_BITS ?? 128;

interface LshEntry {
    faceLSH: string;
    voiceLSH: string;
}

const BINARY_HASH_REGEX = /^[01]+$/;

function countThresholdMatches(newHashes: LshEntry, entries: LshEntry[]): number {
    if (
        !BINARY_HASH_REGEX.test(newHashes.faceLSH) ||
        !BINARY_HASH_REGEX.test(newHashes.voiceLSH)
    ) {
        return 0;
    }

    const faceLength = newHashes.faceLSH.length;
    const voiceLength = newHashes.voiceLSH.length;
    let count = 0;
    for (const entry of entries) {
        if (
            !BINARY_HASH_REGEX.test(entry.faceLSH) ||
            !BINARY_HASH_REGEX.test(entry.voiceLSH) ||
            entry.faceLSH.length !== faceLength ||
            entry.voiceLSH.length !== voiceLength
        ) {
            continue;
        }
        const faceSim = compareLSH(newHashes.faceLSH, entry.faceLSH).similarity;
        const voiceSim = compareLSH(newHashes.voiceLSH, entry.voiceLSH).similarity;
        const composite = faceSim * FACE_DEDUP_WEIGHT + voiceSim * VOICE_DEDUP_WEIGHT;
        if (
            composite >= DEDUP_COMPOSITE_MIN &&
            faceSim >= DEDUP_FACE_FLOOR &&
            voiceSim >= DEDUP_VOICE_FLOOR
        ) {
            count += 1;
        }
    }
    return count;
}

// ────────────────────────────────────────────────────────────
// POST /api/biometric/challenge
// Generate a new 6-challenge biometric session
// ────────────────────────────────────────────────────────────

biometricRoutes.post('/challenge', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.userId;
        if (!userId) {
            throw new AppError('User ID not found in auth context', 401);
        }

        // Validate request body (currently optional fields only, but enforces no extra keys)
        validate(challengeSessionRequestSchema, req.body ?? {});

        // Expire any existing pending sessions for this user
        await prisma.biometricChallenge.updateMany({
            where: { userId, status: 'pending' },
            data: { status: 'expired' },
        });

        // Generate the 6-challenge humanity test
        const humanityTest = generateHumanityTest();

        // Create session ID
        const sessionId = `ses_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
        const expiresAt = new Date(Date.now() + BIOMETRIC_THRESHOLDS.SESSION_EXPIRY_SECONDS * 1000);

        // Store in database (challenges stored as-is for server-side validation)
        await prisma.biometricChallenge.create({
            data: {
                sessionId,
                userId,
                challenges: JSON.parse(JSON.stringify(humanityTest.challenges)),
                status: 'pending',
                expiresAt,
            },
        });

        // Transform challenges for the client response — strip detectionCriteria
        // (server-side thresholds like minAngleDegrees, minConfidence should not be
        // exposed to the client to prevent crafted-result attacks)
        const challenges = humanityTest.challenges.map((action: ChallengeAction) => {
            const challenge: Record<string, unknown> = {
                id: action.id,
                type: action.type,
                instruction: action.instruction,
                timeLimitSeconds: action.timeLimit,
            };

            // Include targetPhrase for voice challenges so the client knows what to display
            if (action.type === ChallengeType.VOICE_PHRASE) {
                const criteria = action.detectionCriteria as { targetPhrase: string };
                challenge['targetPhrase'] = criteria.targetPhrase;
            } else if (action.type === ChallengeType.VOICE_REPEAT) {
                const criteria = action.detectionCriteria as { targetContent: string };
                challenge['targetPhrase'] = criteria.targetContent;
            }

            return challenge;
        });

        res.status(201).json({
            success: true,
            data: {
                sessionId,
                expiresAt: expiresAt.toISOString(),
                challenges,
            },
        });
    } catch (error) {
        next(error);
    }
});

// ────────────────────────────────────────────────────────────
// POST /api/biometric/verify
// Accept completed test results and compute server-side verdict
// ────────────────────────────────────────────────────────────

biometricRoutes.post('/verify', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const userId = req.userId;
        if (!userId) {
            throw new AppError('User ID not found in auth context', 401);
        }

        const body = validate(challengeVerifyRequestSchema, req.body);

        // Atomically claim the session: update status from 'pending' to 'in_progress'
        // only if it belongs to this user and is still pending. This prevents TOCTOU
        // race conditions where two concurrent requests both see 'pending'.
        const claimed = await prisma.biometricChallenge.updateMany({
            where: {
                sessionId: body.sessionId,
                userId,
                status: 'pending',
            },
            data: { status: 'in_progress' },
        });

        if (claimed.count === 0) {
            // Determine the specific error reason
            const session = await prisma.biometricChallenge.findUnique({
                where: { sessionId: body.sessionId },
                select: { userId: true, status: true, expiresAt: true },
            });

            if (!session) {
                throw new AppError('Challenge session not found', 404);
            }
            if (session.userId !== userId) {
                throw new AppError('Session does not belong to this user', 403);
            }
            if (session.status === 'expired' || new Date() > session.expiresAt) {
                throw new AppError('Challenge session has expired', 410);
            }
            // Already processed (passed, failed, or in_progress)
            throw new AppError(`Session already ${session.status}`, 409);
        }

        // Fetch the full session data for validation
        const session = await prisma.biometricChallenge.findUnique({
            where: { sessionId: body.sessionId },
        });

        if (!session) {
            throw new AppError('Challenge session not found after claim', 500);
        }

        // Run server-side validation
        const storedChallenges = session.challenges as unknown as ChallengeAction[];

        const validationResult = validateChallengeSession({
            storedChallenges,
            submittedResults: body.challengeResults,
            deviceIntegrity: body.deviceIntegrity,
            livenessSignals: body.livenessSignals,
            sessionExpiresAt: session.expiresAt,
        });

        // Update session status based on verdict
        const finalStatus = validationResult.passed ? 'passed' : 'failed';
        await prisma.biometricChallenge.update({
            where: { sessionId: body.sessionId },
            data: { status: finalStatus },
        });

        // Create verification log for audit trail
        await prisma.verificationLog.create({
            data: {
                userId,
                type: 'liveness_check',
                result: validationResult.passed ? 'pass' : 'fail',
                livenessScore: validationResult.verdict.livenessScore,
                challengeType: 'multi',
                sessionId: body.sessionId,
                integrityScore: validationResult.verdict.integrityScore,
                challengesPassed: validationResult.verdict.challengesPassed,
                failureReason: validationResult.failureReason ?? null,
                rawResults: JSON.parse(JSON.stringify(validationResult)),
                deviceMeta: JSON.parse(JSON.stringify(body.deviceIntegrity)),
            },
        });

        // Build response
        if (validationResult.passed) {
            res.json({
                success: true,
                data: {
                    sessionId: body.sessionId,
                    passed: true,
                    verdict: validationResult.verdict,
                },
            });
        } else {
            res.json({
                success: true,
                data: {
                    sessionId: body.sessionId,
                    passed: false,
                    verdict: validationResult.verdict,
                    failureReason: validationResult.failureReason,
                    failedSteps: validationResult.failedSteps,
                    marginNotes: validationResult.marginNotes,
                },
            });
        }
    } catch (error) {
        next(error);
    }
});

// ────────────────────────────────────────────────────────────
// POST /api/biometric/embed
// Extract face + voice embeddings via internal Python service
// ────────────────────────────────────────────────────────────

export async function embedBiometricHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.userId) {
            throw new AppError('User ID not found in auth context', 401);
        }

        const faceImage = getUploadedFile(req, 'faceImage');
        const voiceAudio = getUploadedFile(req, 'voiceAudio');

        validateFaceFile(faceImage);
        validateVoiceFile(voiceAudio);

        const [faceResult, voiceResult] = await Promise.all([
            fetchFaceEmbedding({
                buffer: faceImage.buffer,
                filename: faceImage.originalname || 'face.jpg',
                contentType: faceImage.mimetype,
            }),
            fetchVoiceEmbedding({
                buffer: voiceAudio.buffer,
                filename: voiceAudio.originalname || 'voice.webm',
                contentType: getResolvedVoiceContentType(voiceAudio),
            }),
        ]);

        const payload = buildBiometricEmbedResponse({
            faceEmbedding: faceResult.embedding,
            faceDimensions: faceResult.dimensions,
            faceModel: faceResult.model,
            voiceEmbedding: voiceResult.embedding,
            voiceDimensions: voiceResult.dimensions,
            voiceModel: voiceResult.model,
        });

        res.json({
            success: true,
            data: payload,
        });
    } catch (error) {
        if (error instanceof EmbeddingsServiceError) {
            next(remapEmbeddingsServiceError(error, 502));
            return;
        }
        next(error);
    }
}

biometricRoutes.post(
    '/embed',
    authMiddleware,
    biometricEmbedLimiter,
    uploadEmbedFiles,
    embedBiometricHandler,
);

function cosineSimilarity(a: number[], b: number[]): number {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
}

function selectBestEmbedding(embeddings: number[][]): number[] {
    if (embeddings.length === 1) return embeddings[0];

    let bestIndex = 0;
    let bestAvgSim = -1;

    for (let i = 0; i < embeddings.length; i++) {
        let totalSim = 0;
        for (let j = 0; j < embeddings.length; j++) {
            if (i !== j) {
                totalSim += cosineSimilarity(embeddings[i], embeddings[j]);
            }
        }
        const avgSim = totalSim / (embeddings.length - 1);
        if (avgSim > bestAvgSim) {
            bestAvgSim = avgSim;
            bestIndex = i;
        }
    }

    return embeddings[bestIndex];
}

// ────────────────────────────────────────────────────────────
// POST /api/biometric/process-enrollment
// Handles post-liveness biometric hashing, deduplication, and enrollment finalization
// ────────────────────────────────────────────────────────────

export async function processEnrollmentHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        const userId = req.userId;
        if (!userId) {
            throw new AppError('Authentication required', 401);
        }

        const body = validate(biometricProcessEnrollmentSchema, req.body ?? {});

        const existingUser = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, handle: true, status: true, isVerified: true },
        });
        if (!existingUser) {
            throw new AppError('User not found', 404);
        }

        const session = await prisma.biometricChallenge.findUnique({
            where: { sessionId: body.livenessSessionId },
            select: { sessionId: true, userId: true, status: true, expiresAt: true, enrolled: true },
        });

        if (!session || session.userId !== userId) {
            throw new AppError('Liveness session is invalid or expired', 410);
        }

        const now = new Date();
        if (session.expiresAt < now) {
            await prisma.biometricChallenge.update({
                where: { sessionId: session.sessionId },
                data: { status: 'expired' },
            }).catch(() => undefined);
            throw new AppError('Liveness session has expired', 410);
        }

        if (session.status !== 'passed') {
            throw new AppError('Liveness session has not passed validation', 410);
        }

        if (session.enrolled) {
            throw new AppError('Liveness session already used for enrollment', 410);
        }

        const faceFiles = (() => {
            try {
                const files = getUploadedFiles(req, 'faceImages');
                for (const file of files) {
                    validateFaceFile(file);
                }
                return files;
            } catch (error) {
                remapFileValidationError(error);
            }
        })();

        const voiceFile = (() => {
            try {
                const file = getUploadedFile(req, 'voiceAudio');
                validateVoiceFile(file);
                return file;
            } catch (error) {
                remapFileValidationError(error);
            }
        })();

        let faceEmbeddings: (number[] | null)[];
        let voiceResult;
        try {
            const facePromises = faceFiles.map((file) =>
                fetchFaceEmbedding({
                    buffer: file.buffer,
                    filename: file.originalname || 'face.jpg',
                    contentType: file.mimetype,
                }).then((r) => r.embedding).catch(() => null),
            );

            [faceEmbeddings, voiceResult] = await Promise.all([
                Promise.all(facePromises),
                fetchVoiceEmbedding({
                    buffer: voiceFile.buffer,
                    filename: voiceFile.originalname || 'voice.webm',
                    contentType: getResolvedVoiceContentType(voiceFile),
                }),
            ]);
        } catch (error) {
            if (error instanceof EmbeddingsServiceError) {
                throw remapEmbeddingsServiceError(error, 502);
            }
            throw error;
        }

        const validFaceEmbeddings = faceEmbeddings.filter((e): e is number[] => e !== null);

        if (validFaceEmbeddings.length < 2) {
            throw new AppError(
                'Could not detect a clear face in enough frames. Please ensure good lighting and try again.',
                422,
            );
        }

        const faceEmbedding = selectBestEmbedding(validFaceEmbeddings);
        const voiceEmbedding = voiceResult.embedding;

        const salt = crypto.randomBytes(16).toString('hex');
        const faceLSH = computeLSH(faceEmbedding, LSH_NUM_BITS);
        const voiceLSH = computeLSH(voiceEmbedding, LSH_NUM_BITS);
        const faceHashSHA = hashEmbeddingSHA256(faceEmbedding, salt);
        const voiceHashSHA = hashEmbeddingSHA256(voiceEmbedding, salt);
        const compositeHash = combineModalityHashes({ faceHash: faceHashSHA, voiceHash: voiceHashSHA });

        // Immediately discard embeddings after hashing to avoid lingering sensitive data
        validFaceEmbeddings.length = 0;
        voiceResult.embedding.length = 0;

        const existingEntriesRaw = await prisma.user.findMany({
            where: {
                id: { not: userId },
                faceLSH: { not: null },
                voiceLSH: { not: null },
            },
            select: {
                id: true,
                faceLSH: true,
                voiceLSH: true,
            },
        });

        const dedupEntries = existingEntriesRaw.flatMap((entry) => {
            if (!entry.faceLSH || !entry.voiceLSH) {
                return [];
            }
            return [
                {
                    userId: entry.id,
                    faceLSH: entry.faceLSH,
                    voiceLSH: entry.voiceLSH,
                },
            ];
        });

        const dedupResult = checkDuplicate(
            { faceLSH, voiceLSH },
            dedupEntries,
        );

        await prisma.verificationLog.create({
            data: {
                userId,
                type: 'enrollment_dedup_check',
                result: dedupResult.isDuplicate ? 'fail' : 'pass',
                sessionId: session.sessionId,
                rawResults: {
                    closestMatch: {
                        userId: dedupResult.matchedUserId,
                        faceSimilarity: dedupResult.faceSimilarity,
                        voiceSimilarity: dedupResult.voiceSimilarity,
                        compositeSimilarity: dedupResult.compositeSimilarity,
                    },
                    suspicious: dedupResult.isSuspicious,
                    totalEnrollmentsCompared: dedupEntries.length,
                },
            },
        });

        if (dedupResult.isDuplicate) {
            await deleteProvisionalUser(userId).catch((error) => {
                console.warn('[process-enrollment] Failed to delete provisional user after duplicate:', (error as Error).message);
            });
            res.status(409).json({
                success: false,
                error: 'duplicate_identity',
                message: 'A handle already exists for this biometric identity.',
            });
            return;
        }

        const enrollmentTimestamp = new Date();
        const isProvisionalAccount = existingUser.handle.startsWith('pending_');

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { id: userId },
                data: {
                    biometricHash: compositeHash,
                    faceHash: faceHashSHA,
                    voiceHash: voiceHashSHA,
                    salt,
                    compositeHash,
                    faceLSH,
                    voiceLSH,
                    faceHashSHA,
                    voiceHashSHA,
                    hashSalt: salt,
                    enrolledAt: enrollmentTimestamp,
                    status: isProvisionalAccount ? 'unverified' : existingUser.status,
                    isVerified: isProvisionalAccount ? false : existingUser.isVerified,
                    lastVerifiedAt: enrollmentTimestamp,
                },
            });

            const claimed = await tx.biometricChallenge.updateMany({
                where: {
                    sessionId: session.sessionId,
                    enrolled: false,
                },
                data: { enrolled: true },
            });

            if (claimed.count === 0) {
                throw new AppError('Liveness session already used for enrollment', 410);
            }

            await tx.verificationLog.create({
                data: {
                    userId,
                    type: 'enrollment',
                    result: 'pass',
                    sessionId: session.sessionId,
                    challengeType: 'multi',
                },
            });
        });

        res.status(201).json({
            success: true,
            data: {
                enrolledAt: enrollmentTimestamp.toISOString(),
                claimReady: true,
            },
        });
    } catch (error) {
        if (error instanceof EmbeddingsServiceError) {
            if (error.statusCode === 422 || error.statusCode === 400) {
                next(new AppError(error.message, 422));
                return;
            }
            next(new AppError('Embedding service request failed', 500));
            return;
        }
        next(error);
    }
}

biometricRoutes.post(
    '/process-enrollment',
    authMiddleware,
    biometricEmbedLimiter,
    uploadEnrollmentFiles,
    processEnrollmentHandler,
);

// ────────────────────────────────────────────────────────────
// POST /api/biometric/check-dedup (admin/debug only)
// ────────────────────────────────────────────────────────────

export async function checkDedupHandler(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        if (process.env.NODE_ENV === 'production') {
            res.status(404).json({ success: false, error: 'Not found' });
            return;
        }

        const debugKey = process.env.BIOMETRIC_DEBUG_KEY;
        const headerKey = req.headers['x-admin-debug-key'];
        const headerValue = Array.isArray(headerKey) ? headerKey[0] : headerKey;

        if (debugKey) {
            if (headerValue !== debugKey) {
                throw new AppError('Admin debug key required', 403);
            }
        } else if (req.handle !== 'admin') {
            throw new AppError('Admin access required', 403);
        }

        const payload = validate(biometricDedupCheckSchema, req.body ?? {});
        const existingEntriesRaw = await prisma.user.findMany({
            where: {
                faceLSH: { not: null },
                voiceLSH: { not: null },
            },
            select: {
                faceLSH: true,
                voiceLSH: true,
                id: true,
            },
        });

        const entries = existingEntriesRaw.flatMap((entry) => {
            if (!entry.faceLSH || !entry.voiceLSH) {
                return [];
            }
            return [
                {
                    userId: entry.id,
                    faceLSH: entry.faceLSH,
                    voiceLSH: entry.voiceLSH,
                },
            ];
        });

        const dedupResult = checkDuplicate(
            { faceLSH: payload.faceLSH, voiceLSH: payload.voiceLSH },
            entries,
        );

        const matchCount = countThresholdMatches(
            { faceLSH: payload.faceLSH, voiceLSH: payload.voiceLSH },
            entries,
        );

        res.json({
            success: true,
            data: {
                isUnique: !dedupResult.isDuplicate,
                matchCount,
                closestMatch: dedupResult.isDuplicate
                    ? { similarity: dedupResult.compositeSimilarity }
                    : null,
            },
        });
    } catch (error) {
        next(error);
    }
}

biometricRoutes.post('/check-dedup', authMiddleware, checkDedupHandler);
