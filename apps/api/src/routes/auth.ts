import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { prisma } from '@amhuman/db';
import { Prisma } from '@amhuman/db';
import {
    registerSchema,
    claimStartSchema,
    claimCompleteSchema,
    loginSchema,
    loginFinalizeSchema,
    AUTH_LOGIN_TTL_SECONDS,
    VENDOR_PK_PREFIX,
    VENDOR_PK_TEST_PREFIX,
    VENDOR_SK_PREFIX,
    formatHandle,
    validateHandle,
} from '@amhuman/shared';
import { signToken } from '../lib/jwt';
import { AppError } from '../lib/errors';
import { validate } from '../lib/validate';
import { authMiddleware } from '../middleware/auth';
import { setVerificationTTL } from '../lib/redis';
import { generalLimiter } from '../middleware/rateLimiter';
import type { AuthRequest } from '../middleware/auth';
import {
    deleteProvisionalUser,
    purgeStaleProvisionalUsers,
    PROVISIONAL_HANDLE_PREFIX,
} from '../lib/claim-cleanup';

export const authRoutes = Router();

const AUTH_VENDOR_EMAIL = 'auth-login@amhuman.local';
const AUTH_VENDOR_NAME = 'AmHuman Auth';
const LOGIN_REQUEST_PURPOSE = 'auth_login';

function generateProvisionalHandle(): string {
    const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    return `${PROVISIONAL_HANDLE_PREFIX}${suffix}`;
}

function hashLoginNonce(nonce: string): string {
    return crypto.createHash('sha256').update(nonce).digest('hex');
}

async function getOrCreateAuthVendor(): Promise<{ id: string }> {
    const existingVendor = await prisma.vendor.findUnique({
        where: { email: AUTH_VENDOR_EMAIL },
        select: { id: true },
    });

    if (existingVendor) {
        return existingVendor;
    }

    const passwordHash = await bcrypt.hash(crypto.randomUUID(), 12);

    try {
        return await prisma.vendor.create({
            data: {
                name: AUTH_VENDOR_NAME,
                email: AUTH_VENDOR_EMAIL,
                passwordHash,
                apiKey: `${VENDOR_SK_PREFIX}${crypto.randomBytes(24).toString('hex')}`,
                apiSecret: crypto.randomBytes(32).toString('hex'),
                publishableKey: `${VENDOR_PK_PREFIX}${crypto.randomBytes(24).toString('hex')}`,
                testPublishableKey: `${VENDOR_PK_TEST_PREFIX}${crypto.randomBytes(24).toString('hex')}`,
                tier: 'free',
                defaultVerificationLevel: 'ping',
            },
            select: { id: true },
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            const vendor = await prisma.vendor.findUnique({
                where: { email: AUTH_VENDOR_EMAIL },
                select: { id: true },
            });

            if (vendor) {
                return vendor;
            }
        }

        throw error;
    }
}

/**
 * POST /api/auth/claim-start
 * Creates a provisional user + JWT so claim biometrics can run before final sign up.
 */
authRoutes.post('/claim-start', generalLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        validate(claimStartSchema, req.body ?? {});

        await purgeStaleProvisionalUsers().catch((error) => {
            console.warn('[claim-start] Failed to purge stale provisional users:', (error as Error).message);
        });

        let user: { id: string; handle: string } | null = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
            try {
                const provisionalHandle = generateProvisionalHandle();
                user = await prisma.user.create({
                    data: {
                        handle: provisionalHandle,
                        biometricHash: `pending_${crypto.randomBytes(16).toString('hex')}`,
                        salt: crypto.randomBytes(16).toString('hex'),
                        status: 'unverified',
                        isVerified: false,
                    },
                    select: {
                        id: true,
                        handle: true,
                    },
                });
                break;
            } catch (error) {
                if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                    continue;
                }
                throw error;
            }
        }

        if (!user) {
            throw new AppError('Failed to initialize claim session. Please try again.', 500);
        }

        const token = signToken({ userId: user.id, handle: user.handle });

        res.status(201).json({
            success: true,
            data: {
                token,
            },
            message: 'Claim session started',
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/claim-abort
 * Deletes the provisional account when the claim flow ends in a terminal failure.
 */
authRoutes.post('/claim-abort', generalLimiter, authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const authReq = req as AuthRequest;
        const userId = authReq.userId;
        if (!userId) {
            throw new AppError('Authentication required', 401);
        }

        const removed = await deleteProvisionalUser(userId);
        if (!removed) {
            res.status(409).json({
                success: false,
                error: 'claim_not_provisional',
                message: 'Claim session has already been finalized.',
            });
            return;
        }

        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/register
 * Register a new user after biometric enrollment.
 */
authRoutes.post('/register', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const data = validate(registerSchema, req.body);

        // Format and validate handle
        const handle = formatHandle(data.handle);
        const handleError = validateHandle(handle);
        if (handleError) {
            throw new AppError(handleError, 409);
        }

        // Check handle availability
        const existingHandle = await prisma.user.findUnique({
            where: { handle },
        });
        if (existingHandle) {
            throw new AppError('Handle is already taken', 409);
        }

        // Check email uniqueness (if provided)
        if (data.email) {
            const existingEmail = await prisma.user.findUnique({
                where: { email: data.email },
            });
            if (existingEmail) {
                throw new AppError('Email is already registered', 409);
            }
        }

        // Create user record
        let user;
        try {
            user = await prisma.user.create({
                data: {
                    handle,
                    email: data.email ?? null,
                    phone: data.phone ?? null,
                    biometricHash: data.biometricHash,
                    faceHash: data.faceHash ?? null,
                    voiceHash: data.voiceHash ?? null,
                    palmHash: data.palmHash ?? null,
                    salt: data.salt,
                    compositeHash: data.compositeHash ?? null,
                    deviceId: data.deviceId ?? null,
                    deviceFingerprints: data.deviceFingerprint ? [data.deviceFingerprint] : [],
                    enrollmentMeta: data.enrollmentMeta ?? undefined,
                    status: 'active',
                    isVerified: true,
                },
            });
        } catch (error) {
            // Handle unique constraint race conditions
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                const target = (error.meta?.target as string[]) ?? [];
                if (target.includes('handle')) {
                    throw new AppError('Handle is already taken', 409);
                }
                if (target.includes('email')) {
                    throw new AppError('Email is already registered', 409);
                }
            }
            throw error;
        }

        // Generate JWT
        const token = signToken({ userId: user.id, handle: user.handle });

        res.status(201).json({
            success: true,
            data: {
                user: {
                    id: user.id,
                    handle: user.handle,
                    email: user.email,
                    humanSince: user.humanSince,
                    isVerified: user.isVerified,
                },
                token,
            },
            message: 'Registration successful',
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/claim-complete
 * Finalize account setup after liveness + enrollment has succeeded.
 */
authRoutes.post('/claim-complete', generalLimiter, authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const authReq = req as AuthRequest;
        const userId = authReq.userId;
        if (!userId) {
            throw new AppError('Authentication required', 401);
        }

        const payload = validate(claimCompleteSchema, req.body ?? {});
        const handle = formatHandle(payload.handle);
        const handleError = validateHandle(handle);
        if (handleError) {
            throw new AppError(handleError, 400);
        }

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                handle: true,
                biometricHash: true,
                enrolledAt: true,
            },
        });

        if (!user) {
            throw new AppError('User not found', 404);
        }

        if (!user.enrolledAt || user.biometricHash.startsWith('pending_')) {
            throw new AppError('Complete biometric verification before creating your account', 409);
        }

        const isProvisional = user.handle.startsWith(PROVISIONAL_HANDLE_PREFIX);
        if (!isProvisional) {
            throw new AppError('Claim is already complete for this account', 409);
        }

        const existingHandle = await prisma.user.findUnique({
            where: { handle },
            select: { id: true },
        });
        if (existingHandle && existingHandle.id !== userId) {
            throw new AppError('Handle is already taken', 409);
        }

        const existingEmail = await prisma.user.findUnique({
            where: { email: payload.email },
            select: { id: true },
        });
        if (existingEmail && existingEmail.id !== userId) {
            throw new AppError('Email is already registered', 409);
        }

        let updatedUser;
        try {
            updatedUser = await prisma.user.update({
                where: { id: userId },
                data: {
                    handle,
                    email: payload.email,
                    status: 'active',
                    isVerified: true,
                    lastVerifiedAt: new Date(),
                },
            });
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                const target = (error.meta?.target as string[]) ?? [];
                if (target.includes('handle')) {
                    throw new AppError('Handle is already taken', 409);
                }
                if (target.includes('email')) {
                    throw new AppError('Email is already registered', 409);
                }
            }
            throw error;
        }

        const token = signToken({ userId: updatedUser.id, handle: updatedUser.handle });

        res.json({
            success: true,
            data: {
                user: {
                    id: updatedUser.id,
                    handle: updatedUser.handle,
                    email: updatedUser.email,
                    humanSince: updatedUser.humanSince,
                    isVerified: updatedUser.isVerified,
                },
                token,
            },
            message: 'Claim completed successfully',
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/login
 * Initiate a device verification ping for login.
 */
authRoutes.post('/login', generalLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { handle } = validate(loginSchema, req.body ?? {});

        const formattedHandle = formatHandle(handle);
        const user = await prisma.user.findUnique({
            where: { handle: formattedHandle },
            select: {
                id: true,
                handle: true,
                status: true,
            },
        });

        if (!user) {
            throw new AppError('Handle not found', 404);
        }

        if (user.status !== 'active') {
            throw new AppError('Account is not active', 403);
        }

        const vendor = await getOrCreateAuthVendor();
        const ttlSeconds = AUTH_LOGIN_TTL_SECONDS;
        const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
        const nonce = crypto.randomUUID();

        const verificationRequest = await prisma.verificationRequest.create({
            data: {
                userId: user.id,
                vendorId: vendor.id,
                purpose: LOGIN_REQUEST_PURPOSE,
                status: 'pending',
                verificationLevel: 'ping',
                expiresAt,
                token: hashLoginNonce(nonce),
            },
            select: {
                id: true,
                expiresAt: true,
            },
        });

        await setVerificationTTL(verificationRequest.id, ttlSeconds);

        res.status(202).json({
            success: true,
            data: {
                requestId: verificationRequest.id,
                status: 'pending',
                expiresAt: verificationRequest.expiresAt.toISOString(),
                ttlSeconds,
                nonce,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/login/finalize
 * Exchange a confirmed login request for a 6-hour JWT.
 */
authRoutes.post('/login/finalize', generalLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { requestId, nonce } = validate(loginFinalizeSchema, req.body ?? {});
        const verificationRequest = await prisma.verificationRequest.findUnique({
            where: { id: requestId },
            include: {
                user: {
                    select: {
                        id: true,
                        handle: true,
                        email: true,
                        humanSince: true,
                        isVerified: true,
                        status: true,
                    },
                },
            },
        });

        if (!verificationRequest || verificationRequest.purpose !== LOGIN_REQUEST_PURPOSE) {
            throw new AppError('Login request not found', 404);
        }

        if (new Date() > verificationRequest.expiresAt) {
            await prisma.verificationRequest.update({
                where: { id: requestId },
                data: {
                    status: 'expired',
                    token: null,
                },
            });
            throw new AppError('Login request has expired', 410);
        }

        if (verificationRequest.status === 'pending') {
            throw new AppError('Login request is still pending confirmation', 409);
        }

        if (verificationRequest.status !== 'confirmed') {
            throw new AppError(`Login request is ${verificationRequest.status}`, 409);
        }

        if (!verificationRequest.token) {
            throw new AppError('Login request has already been completed', 409);
        }

        const expectedHash = hashLoginNonce(nonce);
        if (!crypto.timingSafeEqual(Buffer.from(verificationRequest.token), Buffer.from(expectedHash))) {
            throw new AppError('Invalid login nonce', 401);
        }

        if (verificationRequest.user.status !== 'active') {
            throw new AppError('Account is not active', 403);
        }

        await prisma.$transaction([
            prisma.verificationRequest.update({
                where: { id: requestId },
                data: { token: null },
            }),
            prisma.user.update({
                where: { id: verificationRequest.user.id },
                data: { lastVerifiedAt: new Date() },
            }),
        ]);

        const token = signToken({
            userId: verificationRequest.user.id,
            handle: verificationRequest.user.handle,
        });

        res.json({
            success: true,
            data: {
                user: {
                    id: verificationRequest.user.id,
                    handle: verificationRequest.user.handle,
                    email: verificationRequest.user.email,
                    humanSince: verificationRequest.user.humanSince,
                    isVerified: verificationRequest.user.isVerified,
                },
                token,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/refresh
 * Refresh an existing JWT token.
 * Requires a valid JWT in the Authorization header.
 */
authRoutes.post('/refresh', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const authReq = req as AuthRequest;
        const userId = authReq.userId;

        if (!userId) {
            throw new AppError('Authentication required', 401);
        }

        // Verify user still exists and is not suspended
        const user = await prisma.user.findUnique({
            where: { id: userId },
        });

        if (!user) {
            throw new AppError('User not found', 404);
        }

        if (user.status === 'suspended') {
            throw new AppError('Account is suspended', 403);
        }

        // Generate fresh JWT
        const token = signToken({ userId: user.id, handle: user.handle });

        res.json({
            success: true,
            data: { token },
        });
    } catch (error) {
        next(error);
    }
});
