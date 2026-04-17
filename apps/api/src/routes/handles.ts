import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { prisma } from '@amhuman/db';
import {
    handleParamSchema,
    formatHandle,
    validateHandle,
    formatDateShort,
    RESERVED_HANDLES,
} from '@amhuman/shared';
import { AppError } from '../lib/errors';
import { validate } from '../lib/validate';
import { generalLimiter, handleCheckLimiter } from '../middleware/rateLimiter';

export const handleRoutes = Router();

/**
 * Generate handle suggestions by appending random numbers or underscores.
 */
function generateSuggestions(handle: string, count: number): string[] {
    const suggestions: Set<string> = new Set();
    const maxAttempts = count * 10;
    let attempts = 0;

    while (suggestions.size < count && attempts < maxAttempts) {
        attempts++;
        const variant = Math.random();

        let suggestion: string;
        if (variant < 0.4) {
            const num = Math.floor(Math.random() * 90) + 10;
            suggestion = `${handle}${num}`;
        } else if (variant < 0.7) {
            const num = Math.floor(Math.random() * 900) + 100;
            suggestion = `${handle}${num}`;
        } else if (variant < 0.85) {
            const num = Math.floor(Math.random() * 10);
            suggestion = `${handle}_${num}`;
        } else {
            const num = Math.floor(Math.random() * 90) + 10;
            suggestion = `${handle}_${num}`;
        }

        if (suggestion.length <= 20) {
            suggestions.add(suggestion);
        }
    }

    return Array.from(suggestions);
}

/**
 * GET /api/handles/check/:handle
 * Check handle availability and get suggestions if taken.
 * Rate limit: 30 req/min per IP.
 */
handleRoutes.get('/check/:handle', handleCheckLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const rawHandle = formatHandle(req.params.handle ?? '');

        // Validate handle format (3-20 chars, lowercase, alphanumeric + underscores)
        const handle = validate(handleParamSchema, rawHandle);

        // Check if handle is reserved
        if ((RESERVED_HANDLES as readonly string[]).includes(handle)) {
            res.json({
                success: true,
                data: {
                    available: false,
                    suggestions: generateSuggestions(handle, 3),
                },
            });
            return;
        }

        // Check syntactic validity
        const handleError = validateHandle(handle);
        if (handleError) {
            throw new AppError(handleError, 400);
        }

        // Check database availability
        const existingUser = await prisma.user.findUnique({
            where: { handle },
            select: { handle: true },
        });

        const available = !existingUser;

        const data: { available: boolean; suggestions?: string[] } = { available };

        if (!available) {
            data.suggestions = generateSuggestions(handle, 3);
        }

        res.json({
            success: true,
            data,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/handles/:handle
 * Public handle lookup — returns verification status.
 * Rate limit: generalLimiter (100 req/min).
 */
handleRoutes.get('/:handle', generalLimiter, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const handle = formatHandle(req.params.handle ?? '');

        const user = await prisma.user.findUnique({
            where: { handle },
            select: {
                handle: true,
                isVerified: true,
                humanSince: true,
            },
        });

        if (!user) {
            throw new AppError('Handle not found', 404);
        }

        res.json({
            success: true,
            data: {
                handle: user.handle,
                verified: user.isVerified,
                humanSince: formatDateShort(user.humanSince),
            },
        });
    } catch (error) {
        next(error);
    }
});
