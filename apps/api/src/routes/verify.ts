import { Router } from 'express';
import type { Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '@amhuman/db';
import {
    VERIFICATION_LEVEL_TTL,
    VERIFICATION_TOKEN_PREFIX,
    VERIFICATION_TOKEN_TTL,
    TEST_HANDLES,
    verifyRequestSchema,
    verifyRespondSchema,
    verifyInitiateSchema,
    verifyValidateSchema,
    webhookRegisterSchema,
} from '@amhuman/shared';
import type { VerificationLevel } from '@amhuman/shared';
import { AppError } from '../lib/errors';
import { validate } from '../lib/validate';
import {
    setVerificationTTL,
    getVerificationStatus,
    deleteVerificationKey,
    checkCooldown,
    setCooldown,
    setVerificationToken,
    getAndDeleteVerificationToken,
} from '../lib/redis';
import { incrementVendorUsage } from '../lib/vendor-usage';
import { deliverWebhook } from '../lib/webhook';
import { vendorApiKey } from '../middleware/vendorApiKey';
import type { VendorRequest } from '../middleware/vendorApiKey';
import { authMiddleware } from '../middleware/auth';
import type { AuthRequest } from '../middleware/auth';
import { vendorPublishableKey } from '../middleware/vendorPublishableKey';
import type { PublishableKeyRequest } from '../middleware/vendorPublishableKey';
import { vendorLimiter } from '../middleware/rateLimiter';

export const verifyRoutes = Router();

const LOGIN_REQUEST_PURPOSE = 'auth_login';

function buildStatusMetadata(verificationRequest: {
    vendor: { name: string };
    user: { handle: string };
    purpose: string | null;
}) {
    if (verificationRequest.purpose === LOGIN_REQUEST_PURPOSE) {
        return {};
    }

    return {
        vendorName: verificationRequest.vendor.name,
        purpose: verificationRequest.purpose,
        handle: verificationRequest.user.handle,
    };
}

async function resolvePendingVerificationStatus(verificationRequest: {
    id: string;
    vendorId: string;
    status: string;
    expiresAt: Date;
}): Promise<'pending' | 'expired'> {
    if (verificationRequest.status !== 'pending') {
        return verificationRequest.status === 'expired' ? 'expired' : 'pending';
    }

    const now = Date.now();
    const expiresAtMs = verificationRequest.expiresAt.getTime();

    if (now >= expiresAtMs) {
        await prisma.verificationRequest.update({
            where: { id: verificationRequest.id },
            data: { status: 'expired' },
        });
        await deleteVerificationKey(verificationRequest.id);
        incrementVendorUsage(verificationRequest.vendorId, 'expireCount').catch(() => {});
        return 'expired';
    }

    const redisStatus = await getVerificationStatus(verificationRequest.id);

    if (redisStatus.redisAvailable && redisStatus.status === null) {
        const remainingSeconds = Math.max(1, Math.ceil((expiresAtMs - now) / 1000));
        await setVerificationTTL(verificationRequest.id, remainingSeconds);
    }

    return 'pending';
}

/**
 * POST /api/verify/request
 * Vendor initiates a verification ping to a user.
 */
verifyRoutes.post('/request', vendorApiKey, vendorLimiter, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        const data = validate(verifyRequestSchema, req.body);

        if (!req.vendorId) {
            throw new AppError('Vendor ID not found', 401);
        }

        // Look up user by handle
        const user = await prisma.user.findUnique({
            where: { handle: data.handle },
            select: { id: true, handle: true, status: true },
        });

        if (!user) {
            throw new AppError('Handle not found', 404);
        }

        if (user.status !== 'active') {
            throw new AppError('User account is not active', 403);
        }

        // Resolve verification level: per-request > vendor default > "ping"
        const vendor = await prisma.vendor.findUnique({
            where: { id: req.vendorId },
            select: { defaultVerificationLevel: true },
        });

        const verificationLevel = (data.verificationLevel
            ?? vendor?.defaultVerificationLevel
            ?? 'ping') as VerificationLevel;

        const ttlSeconds = VERIFICATION_LEVEL_TTL[verificationLevel];
        const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

        const verificationRequest = await prisma.verificationRequest.create({
            data: {
                userId: user.id,
                vendorId: req.vendorId,
                purpose: data.purpose,
                status: 'pending',
                verificationLevel,
                expiresAt,
            },
        });

        // Set Redis TTL for expiry tracking
        await setVerificationTTL(verificationRequest.id, ttlSeconds);

        // Track usage
        incrementVendorUsage(req.vendorId, 'requestCount').catch(() => {});

        // TODO: Send push notification to user's device (O1)

        // Build widget URL for biometric/full levels (actual widget page built in S10)
        const widgetUrl = verificationLevel !== 'ping'
            ? `${process.env.WEB_URL ?? 'http://localhost:3000'}/widget/verify/${verificationRequest.id}`
            : undefined;

        res.status(201).json({
            success: true,
            data: {
                requestId: verificationRequest.id,
                status: 'pending',
                expiresAt: expiresAt.toISOString(),
                ttlSeconds,
                verificationLevel,
                ...(widgetUrl && { widgetUrl }),
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/verify/status/:requestId
 * Poll verification status. Public endpoint (vendors poll this).
 */
verifyRoutes.get('/status/:requestId', async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        const requestId = req.params.requestId as string;

        const verificationRequest = await prisma.verificationRequest.findUnique({
            where: { id: requestId },
            include: {
                vendor: { select: { name: true } },
                user: { select: { handle: true } },
            },
        });

        if (!verificationRequest) {
            throw new AppError('Verification request not found', 404);
        }

        const level = verificationRequest.verificationLevel as VerificationLevel;
        const widgetUrl = level !== 'ping'
            ? `${process.env.WEB_URL ?? 'http://localhost:3000'}/widget/verify/${requestId}`
            : undefined;

        const pendingStatus = await resolvePendingVerificationStatus(verificationRequest);
        if (pendingStatus === 'expired') {
            res.json({
                success: true,
                data: {
                    requestId,
                    status: 'expired',
                    respondedAt: null,
                    verificationLevel: level,
                    expiresAt: verificationRequest.expiresAt.toISOString(),
                    ...buildStatusMetadata(verificationRequest),
                    ...(widgetUrl && { widgetUrl }),
                },
            });
            return;
        }

        res.json({
            success: true,
            data: {
                requestId,
                status: verificationRequest.status === 'pending' ? pendingStatus : verificationRequest.status,
                respondedAt: verificationRequest.respondedAt?.toISOString() ?? null,
                verificationLevel: level,
                expiresAt: verificationRequest.expiresAt.toISOString(),
                ...buildStatusMetadata(verificationRequest),
                ...(
                    verificationRequest.status === 'confirmed'
                    && verificationRequest.token
                    && verificationRequest.purpose !== LOGIN_REQUEST_PURPOSE
                    && { token: verificationRequest.token }
                ),
                ...(widgetUrl && { widgetUrl }),
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/verify/respond/:requestId
 * User approves or denies a verification request.
 * Test mode requests (isTest: true) bypass auth — they use the system test user.
 */
verifyRoutes.post('/respond/:requestId', async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const requestId = req.params.requestId as string;
        const data = validate(verifyRespondSchema, req.body);

        // Peek at the request to check if it's a test request before enforcing auth
        const verificationRequest = await prisma.verificationRequest.findUnique({
            where: { id: requestId },
            include: {
                vendor: {
                    select: { callbackUrl: true, webhookSecret: true },
                },
            },
        });

        if (!verificationRequest) {
            throw new AppError('Verification request not found', 404);
        }

        // Test mode requests bypass auth — they use the system test user
        if (!verificationRequest.isTest) {
            // Real requests require authentication
            if (!req.userId) {
                // Try to authenticate — call auth middleware inline
                await new Promise<void>((resolve, reject) => {
                    authMiddleware(req, res, (err?: unknown) => {
                        if (err) reject(err);
                        else resolve();
                    });
                });
                // If authMiddleware sent a response (401), stop here
                if (res.headersSent) return;
                if (!req.userId) {
                    throw new AppError('Authentication required', 401);
                }
            }

            // Verify this request belongs to the authenticated user
            if (verificationRequest.userId !== req.userId) {
                throw new AppError('Not authorized to respond to this request', 403);
            }
        } else {
            // Test mode: use the test user's ID as the acting user
            req.userId = verificationRequest.userId;
        }

        // Check request is still pending
        if (verificationRequest.status !== 'pending') {
            throw new AppError(`Request already ${verificationRequest.status}`, 409);
        }

        // Check not expired
        if (new Date() > verificationRequest.expiresAt) {
            await prisma.verificationRequest.update({
                where: { id: requestId },
                data: { status: 'expired' },
            });
            await deleteVerificationKey(requestId);
            incrementVendorUsage(verificationRequest.vendorId, 'expireCount').catch(() => {});
            throw new AppError('Verification request has expired', 410);
        }

        // Biometric gate: for non-ping levels, require a passed biometric session before confirming
        const level = verificationRequest.verificationLevel as VerificationLevel;

        if (data.action === 'confirm' && level !== 'ping') {
            if (!data.biometricSessionId) {
                throw new AppError(
                    `Verification level "${level}" requires completing a biometric challenge. ` +
                    'Include biometricSessionId in your request after the user passes the challenge.',
                    400,
                );
            }

            const biometricSession = await prisma.biometricChallenge.findFirst({
                where: { sessionId: data.biometricSessionId },
                select: { userId: true, status: true },
            });

            if (!biometricSession) {
                throw new AppError('Biometric session not found', 404);
            }

            if (biometricSession.userId !== req.userId) {
                throw new AppError('Biometric session does not belong to this user', 403);
            }

            if (biometricSession.status !== 'passed') {
                throw new AppError(
                    `Biometric challenge must be passed before confirming. Current status: ${biometricSession.status}`,
                    422,
                );
            }

            if (level === 'full') {
                // Device attestation check will be added when D3 (Liveness Validators) is complete
                console.warn(
                    `[verify] Full-level verification for request ${requestId} — ` +
                    'device attestation check skipped (not yet implemented)',
                );
            }
        }

        // Check cooldown for confirm actions (skip for test requests)
        if (data.action === 'confirm' && !verificationRequest.isTest) {
            const cooldown = await checkCooldown(req.userId);
            if (cooldown.onCooldown) {
                throw new AppError(
                    `Please wait ${cooldown.remainingSeconds} seconds before confirming another request`,
                    429,
                );
            }
        }

        const newStatus = data.action === 'confirm' ? 'confirmed' : 'denied';
        const respondedAt = new Date();

        // Update the request
        // Generate one-time verification token for V2 Tier 2 validation
        let verificationToken: string | undefined;
        if (data.action === 'confirm' && verificationRequest.purpose !== LOGIN_REQUEST_PURPOSE) {
            verificationToken = VERIFICATION_TOKEN_PREFIX + crypto.randomBytes(32).toString('hex');
        }

        await prisma.verificationRequest.update({
            where: { id: requestId },
            data: {
                status: newStatus,
                respondedAt,
                ...(verificationToken && { token: verificationToken }),
            },
        });

        // Clean up Redis TTL key
        await deleteVerificationKey(requestId);

        // Set cooldown if confirmed (skip for test requests)
        if (data.action === 'confirm' && !verificationRequest.isTest) {
            await setCooldown(req.userId);
        }

        // Store token in Redis for single-use validation
        if (verificationToken) {
            await setVerificationToken(verificationToken, {
                requestId,
                handle: req.handle ?? '',
                purpose: verificationRequest.purpose ?? null,
                verifiedAt: respondedAt.toISOString(),
                verificationLevel: level,
            }, VERIFICATION_TOKEN_TTL);
        }

        // Create verification log
        await prisma.verificationLog.create({
            data: {
                userId: req.userId,
                type: level === 'ping' ? 'vendor_ping' : 'liveness_check',
                result: data.action === 'confirm' ? 'pass' : 'fail',
            },
        });

        // Track usage
        const usageField = data.action === 'confirm' ? 'confirmCount' : 'denyCount';
        incrementVendorUsage(verificationRequest.vendorId, usageField).catch(() => {});

        // Deliver webhook if vendor has a callback URL
        if (verificationRequest.vendor.callbackUrl && verificationRequest.vendor.webhookSecret) {
            // Fire-and-forget — don't await
            deliverWebhook(
                verificationRequest.vendor.callbackUrl,
                {
                    requestId,
                    handle: req.handle ?? '',
                    status: newStatus,
                    respondedAt: respondedAt.toISOString(),
                    purpose: verificationRequest.purpose,
                    verificationLevel: level,
                },
                verificationRequest.vendor.webhookSecret,
            ).catch(() => {});
        }

        res.json({
            success: true,
            data: {
                requestId,
                status: newStatus,
                respondedAt: respondedAt.toISOString(),
                ...(verificationToken && { token: verificationToken }),
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/verify/validate
 * Vendor validates a one-time verification token (Tier 2 flow).
 * Token is single-use — deleted after first successful validation.
 */
verifyRoutes.post('/validate', vendorApiKey, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        const data = validate(verifyValidateSchema, req.body);

        const payload = await getAndDeleteVerificationToken(data.token);

        if (!payload) {
            res.json({
                success: true,
                data: { valid: false },
            });
            return;
        }

        res.json({
            success: true,
            data: {
                valid: true,
                handle: payload.handle,
                purpose: payload.purpose,
                verifiedAt: payload.verifiedAt,
                verificationLevel: payload.verificationLevel,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/verify/history
 * Returns recent verification requests for the authenticated user.
 */
verifyRoutes.get('/history', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.userId) {
            throw new AppError('Authentication required', 401);
        }

        const verifications = await prisma.verificationRequest.findMany({
            where: { userId: req.userId },
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: {
                vendor: {
                    select: { name: true },
                },
            },
        });

        const history = await Promise.all(
            verifications.map(async (v) => {
                let status = v.status as 'pending' | 'confirmed' | 'denied' | 'expired';

                if (status === 'pending') {
                    status = await resolvePendingVerificationStatus(v);
                }

                return {
                    requestId: v.id,
                    vendorName: v.vendor.name,
                    purpose: v.purpose,
                    status,
                    verificationLevel: v.verificationLevel,
                    createdAt: v.createdAt.toISOString(),
                    respondedAt: v.respondedAt?.toISOString() ?? null,
                    expiresAt: v.expiresAt.toISOString(),
                };
            }),
        );

        res.json({
            success: true,
            data: history,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/verify/widget/:requestId
 * Returns widget-specific data for rendering the embedded verification iframe.
 * Public endpoint — returns only display-safe fields (no userId or sensitive data).
 */
verifyRoutes.get('/widget/:requestId', async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        const requestId = req.params.requestId as string;

        const verificationRequest = await prisma.verificationRequest.findUnique({
            where: { id: requestId },
            include: {
                vendor: {
                    select: { name: true, allowedDomains: true },
                },
                user: {
                    select: { handle: true },
                },
            },
        });

        if (!verificationRequest) {
            throw new AppError('Verification request not found', 404);
        }

        const pendingStatus = await resolvePendingVerificationStatus(verificationRequest);
        if (pendingStatus === 'expired') {
            res.json({
                success: true,
                data: {
                    requestId,
                    status: 'expired',
                    verificationLevel: verificationRequest.verificationLevel,
                    expiresAt: verificationRequest.expiresAt.toISOString(),
                    vendorName: verificationRequest.vendor.name,
                    purpose: verificationRequest.purpose,
                    handle: verificationRequest.user.handle,
                    ...(verificationRequest.isTest && { isTest: true }),
                },
            });
            return;
        }

        res.json({
            success: true,
            data: {
                requestId,
                status: verificationRequest.status === 'pending' ? pendingStatus : verificationRequest.status,
                verificationLevel: verificationRequest.verificationLevel,
                expiresAt: verificationRequest.expiresAt.toISOString(),
                vendorName: verificationRequest.vendor.name,
                purpose: verificationRequest.purpose,
                handle: verificationRequest.user.handle,
                respondedAt: verificationRequest.respondedAt?.toISOString() ?? null,
                ...(verificationRequest.isTest && { isTest: true }),
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/verify/webhook/register
 * Vendor registers a webhook callback URL for push-based results.
 */
verifyRoutes.post('/webhook/register', vendorApiKey, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        const data = validate(webhookRegisterSchema, req.body);

        if (!req.vendorId) {
            throw new AppError('Vendor ID not found', 401);
        }

        // Require HTTPS for webhook URLs
        if (!data.callbackUrl.startsWith('https://')) {
            throw new AppError('Webhook URL must use HTTPS', 400);
        }

        // Get or generate webhook secret
        const vendor = await prisma.vendor.findUnique({
            where: { id: req.vendorId },
            select: { webhookSecret: true },
        });

        const webhookSecret = vendor?.webhookSecret ?? crypto.randomBytes(32).toString('hex');

        await prisma.vendor.update({
            where: { id: req.vendorId },
            data: {
                callbackUrl: data.callbackUrl,
                webhookSecret,
            },
        });

        res.status(201).json({
            success: true,
            data: {
                callbackUrl: data.callbackUrl,
                status: 'active',
                webhookSecret,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/verify/initiate
 * V2 endpoint — vendor frontend initiates verification using a publishable key.
 * No secret key required. Origin is validated by the publishable key middleware.
 */
verifyRoutes.post('/initiate', vendorPublishableKey, vendorLimiter, async (req: PublishableKeyRequest, res: Response, next: NextFunction) => {
    try {
        const data = validate(verifyInitiateSchema, req.body);

        if (!req.vendorId) {
            throw new AppError('Vendor ID not found', 401);
        }

        const isTestMode = req.isTestMode ?? false;
        const testHandleValues = Object.values(TEST_HANDLES) as string[];
        const isTestHandle = isTestMode && testHandleValues.includes(data.handle);

        let userId: string;

        if (isTestHandle) {
            // Test mode: upsert a system test user for FK integrity
            const testUser = await prisma.user.upsert({
                where: { handle: '__amhuman_test__' },
                update: {},
                create: {
                    handle: '__amhuman_test__',
                    email: 'test@amhuman.internal',
                    status: 'active',
                    biometricHash: 'test_placeholder_hash',
                    salt: 'test_placeholder_salt',
                },
                select: { id: true },
            });
            userId = testUser.id;
        } else {
            // Real user lookup
            const user = await prisma.user.findUnique({
                where: { handle: data.handle },
                select: { id: true, handle: true, status: true },
            });

            if (!user) {
                throw new AppError('Handle not found', 404);
            }

            if (user.status !== 'active') {
                throw new AppError('User account is not active', 403);
            }

            userId = user.id;
        }

        // Use vendor's default verification level
        const vendor = await prisma.vendor.findUnique({
            where: { id: req.vendorId },
            select: { defaultVerificationLevel: true },
        });

        const verificationLevel = (vendor?.defaultVerificationLevel ?? 'ping') as VerificationLevel;
        const ttlSeconds = VERIFICATION_LEVEL_TTL[verificationLevel];
        const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

        const verificationRequest = await prisma.verificationRequest.create({
            data: {
                userId,
                vendorId: req.vendorId,
                purpose: data.purpose ?? null,
                status: 'pending',
                verificationLevel,
                expiresAt,
                ...(isTestHandle && { isTest: true }),
            },
        });

        // Set Redis TTL for expiry tracking
        await setVerificationTTL(verificationRequest.id, ttlSeconds);

        // Track usage (skip for test requests)
        if (!isTestHandle) {
            incrementVendorUsage(req.vendorId, 'requestCount').catch(() => {});
        }

        // Auto-respond for test handles after a short delay
        if (isTestHandle && data.handle !== TEST_HANDLES.EXPIRE) {
            const autoAction = data.handle === TEST_HANDLES.APPROVE ? 'confirm' : 'deny';
            const autoDelay = 3000; // 3 seconds

            setTimeout(async () => {
                try {
                    const newStatus = autoAction === 'confirm' ? 'confirmed' : 'denied';
                    const respondedAt = new Date();

                    let verificationToken: string | undefined;
                    if (autoAction === 'confirm') {
                        verificationToken = VERIFICATION_TOKEN_PREFIX + crypto.randomBytes(32).toString('hex');
                    }

                    await prisma.verificationRequest.update({
                        where: { id: verificationRequest.id },
                        data: {
                            status: newStatus,
                            respondedAt,
                            ...(verificationToken && { token: verificationToken }),
                        },
                    });

                    await deleteVerificationKey(verificationRequest.id);

                    if (verificationToken) {
                        await setVerificationToken(verificationToken, {
                            requestId: verificationRequest.id,
                            handle: data.handle,
                            purpose: data.purpose ?? null,
                            verifiedAt: respondedAt.toISOString(),
                            verificationLevel,
                        }, VERIFICATION_TOKEN_TTL);
                    }

                    console.log(`[verify] Test handle "${data.handle}" auto-${newStatus} request ${verificationRequest.id}`);
                } catch (err) {
                    console.error(`[verify] Test auto-respond failed for ${verificationRequest.id}:`, err);
                }
            }, autoDelay);
        }

        const webUrl = process.env.WEB_URL ?? 'http://localhost:3000';
        const approveUrl = `${webUrl}/approve/${verificationRequest.id}`;

        res.status(201).json({
            success: true,
            data: {
                requestId: verificationRequest.id,
                status: 'pending',
                expiresAt: expiresAt.toISOString(),
                ttlSeconds,
                verificationLevel,
                approveUrl,
                ...(isTestHandle && { isTest: true, testHandle: data.handle }),
            },
        });
    } catch (error) {
        next(error);
    }
});
