import { Router } from 'express';
import type { Response, NextFunction } from 'express';
import { prisma } from '@amhuman/db';
import { AppError } from '../lib/errors';
import { authMiddleware } from '../middleware/auth';
import type { AuthRequest } from '../middleware/auth';

export const userRoutes = Router();

/**
 * GET /api/user/profile
 * Returns authenticated user's profile (no biometric data).
 */
userRoutes.get('/profile', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.userId) {
            throw new AppError('Authentication required', 401);
        }

        const user = await prisma.user.findUnique({
            where: { id: req.userId },
            select: {
                handle: true,
                email: true,
                humanSince: true,
                isVerified: true,
                status: true,
            },
        });

        if (!user) {
            throw new AppError('User not found', 404);
        }

        res.json({
            success: true,
            data: {
                handle: user.handle,
                email: user.email,
                humanSince: user.humanSince.toISOString(),
                isVerified: user.isVerified,
                status: user.status,
            },
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/user/stats
 * Returns verification stats: total count, approval rate, avg response time.
 */
userRoutes.get('/stats', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        if (!req.userId) {
            throw new AppError('Authentication required', 401);
        }

        const verifications = await prisma.verificationRequest.findMany({
            where: { userId: req.userId },
            select: {
                status: true,
                createdAt: true,
                respondedAt: true,
            },
        });

        const totalVerifications = verifications.length;

        const confirmedCount = verifications.filter((v) => v.status === 'confirmed').length;
        const approvalRate = totalVerifications > 0 ? confirmedCount / totalVerifications : 0;

        // Average response time in seconds for confirmed requests
        const confirmedRequests = verifications.filter(
            (v) => v.status === 'confirmed' && v.respondedAt !== null,
        );
        let avgResponseTime: number | null = null;
        if (confirmedRequests.length > 0) {
            const totalSeconds = confirmedRequests.reduce((sum, v) => {
                const diff = (v.respondedAt!.getTime() - v.createdAt.getTime()) / 1000;
                return sum + diff;
            }, 0);
            avgResponseTime = Math.round((totalSeconds / confirmedRequests.length) * 100) / 100;
        }

        // TODO: Implement reverification policy in V2
        const nextReverifyDate = null;

        res.json({
            success: true,
            data: {
                totalVerifications,
                approvalRate,
                avgResponseTime,
                nextReverifyDate,
            },
        });
    } catch (error) {
        next(error);
    }
});
