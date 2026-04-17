import { Router } from 'express';
import type { Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { prisma } from '@amhuman/db';
import {
    vendorRegisterSchema,
    vendorSettingsSchema,
    vendorRegenerateKeySchema,
    VENDOR_SK_PREFIX,
    VENDOR_PK_PREFIX,
    VENDOR_PK_TEST_PREFIX,
} from '@amhuman/shared';
import { AppError } from '../lib/errors';
import { validate } from '../lib/validate';
import { vendorApiKey } from '../middleware/vendorApiKey';
import type { VendorRequest } from '../middleware/vendorApiKey';
import { generalLimiter } from '../middleware/rateLimiter';

export const vendorRoutes = Router();

/**
 * POST /api/vendor/register
 * Register a new vendor account. Returns API key and secret (secret shown only once).
 */
vendorRoutes.post('/register', generalLimiter, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        const data = validate(vendorRegisterSchema, req.body);

        // Check if vendor with this email already exists
        const existing = await prisma.vendor.findUnique({ where: { email: data.email } });
        if (existing) {
            throw new AppError('A vendor with this email already exists', 409);
        }

        // Hash password
        const passwordHash = await bcrypt.hash(data.password, 12);

        // Generate all vendor keys
        const apiKey = VENDOR_SK_PREFIX + crypto.randomBytes(24).toString('hex');
        const apiSecret = crypto.randomBytes(32).toString('hex');
        const publishableKey = VENDOR_PK_PREFIX + crypto.randomBytes(24).toString('hex');
        const testPublishableKey = VENDOR_PK_TEST_PREFIX + crypto.randomBytes(24).toString('hex');

        const vendor = await prisma.vendor.create({
            data: {
                name: data.name,
                email: data.email,
                passwordHash,
                apiKey,
                apiSecret,
                publishableKey,
                testPublishableKey,
                tier: 'free',
                callbackUrl: data.callbackUrl ?? null,
            },
            select: {
                id: true,
                name: true,
                email: true,
                tier: true,
            },
        });

        res.status(201).json({
            success: true,
            data: {
                vendor,
                apiKey,
                apiSecret,
                publishableKey,
                testPublishableKey,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/vendor/dashboard
 * Returns vendor profile and usage stats for last 30 days.
 * Requires API key auth.
 */
vendorRoutes.get('/dashboard', vendorApiKey, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.vendorId) {
            throw new AppError('Vendor ID not found', 401);
        }

        const vendor = await prisma.vendor.findUnique({
            where: { id: req.vendorId },
            select: {
                id: true,
                name: true,
                email: true,
                tier: true,
                callbackUrl: true,
                defaultVerificationLevel: true,
                allowedDomains: true,
                publishableKey: true,
                testPublishableKey: true,
                createdAt: true,
            },
        });

        if (!vendor) {
            throw new AppError('Vendor not found', 404);
        }

        // Get usage stats for last 30 days
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const usage = await prisma.vendorUsage.findMany({
            where: {
                vendorId: req.vendorId,
                date: { gte: thirtyDaysAgo },
            },
            orderBy: { date: 'asc' },
        });

        // Compute totals
        const totals = usage.reduce(
            (acc, day) => ({
                totalRequests: acc.totalRequests + day.requestCount,
                totalConfirmed: acc.totalConfirmed + day.confirmCount,
                totalDenied: acc.totalDenied + day.denyCount,
                totalExpired: acc.totalExpired + day.expireCount,
            }),
            { totalRequests: 0, totalConfirmed: 0, totalDenied: 0, totalExpired: 0 },
        );

        res.json({
            success: true,
            data: {
                vendor,
                usage,
                totals,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/vendor/keys
 * Regenerate a vendor key. Body: { keyType: "secret" | "publishable" | "testPublishable" }
 * Defaults to "secret" for backward compatibility.
 * Requires existing API key auth.
 */
vendorRoutes.post('/keys', vendorApiKey, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.vendorId) {
            throw new AppError('Vendor ID not found', 401);
        }

        const { keyType } = validate(vendorRegenerateKeySchema, req.body);

        const keyBytes = crypto.randomBytes(24).toString('hex');

        switch (keyType) {
            case 'secret': {
                const newApiKey = VENDOR_SK_PREFIX + keyBytes;
                await prisma.vendor.update({
                    where: { id: req.vendorId },
                    data: { apiKey: newApiKey },
                });
                res.json({ success: true, data: { apiKey: newApiKey } });
                break;
            }
            case 'publishable': {
                const newPublishableKey = VENDOR_PK_PREFIX + keyBytes;
                await prisma.vendor.update({
                    where: { id: req.vendorId },
                    data: { publishableKey: newPublishableKey },
                });
                res.json({ success: true, data: { publishableKey: newPublishableKey } });
                break;
            }
            case 'testPublishable': {
                const newTestKey = VENDOR_PK_TEST_PREFIX + keyBytes;
                await prisma.vendor.update({
                    where: { id: req.vendorId },
                    data: { testPublishableKey: newTestKey },
                });
                res.json({ success: true, data: { testPublishableKey: newTestKey } });
                break;
            }
            default:
                throw new AppError('Invalid keyType. Must be "secret", "publishable", or "testPublishable"', 400);
        }
    } catch (error) {
        next(error);
    }
});

/**
 * PUT /api/vendor/settings
 * Update vendor settings. Supports partial updates (name, callbackUrl, defaultVerificationLevel).
 * Requires API key auth.
 */
vendorRoutes.put('/settings', vendorApiKey, async (req: VendorRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.vendorId) {
            throw new AppError('Vendor ID not found', 401);
        }

        const data = validate(vendorSettingsSchema, req.body);

        const updateData: Record<string, unknown> = {};
        if (data.name !== undefined) updateData.name = data.name;
        if (data.callbackUrl !== undefined) updateData.callbackUrl = data.callbackUrl;
        if (data.defaultVerificationLevel !== undefined) {
            updateData.defaultVerificationLevel = data.defaultVerificationLevel;
        }
        if (data.allowedDomains !== undefined) {
            updateData.allowedDomains = data.allowedDomains;
        }

        const vendor = await prisma.vendor.update({
            where: { id: req.vendorId },
            data: updateData,
            select: {
                id: true,
                name: true,
                callbackUrl: true,
                defaultVerificationLevel: true,
                allowedDomains: true,
                tier: true,
                updatedAt: true,
            },
        });

        res.json({
            success: true,
            data: { vendor },
        });
    } catch (error) {
        next(error);
    }
});
