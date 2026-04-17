import rateLimit from 'express-rate-limit';
import { DEFAULT_VENDOR_RATE_LIMIT } from '@amhuman/shared';

/**
 * General API rate limiter.
 */
export const generalLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100,
    message: { success: false, error: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});

/**
 * Handle availability check rate limiter — 30 req/min per IP.
 */
export const handleCheckLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 30,
    message: { success: false, error: 'Too many handle check requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});

/**
 * Vendor API rate limiter — stricter limits based on tier.
 *
 * TODO: Implement per-vendor rate limits based on vendor tier.
 */
export const vendorLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: DEFAULT_VENDOR_RATE_LIMIT,
    message: { success: false, error: 'Rate limit exceeded for vendor API' },
    standardHeaders: true,
    legacyHeaders: false,
});

/**
 * Biometric embedding endpoint limiter.
 * Embedding extraction is CPU-heavy, so keep this tighter than general API routes.
 */
export const biometricEmbedLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    message: { success: false, error: 'Too many embedding requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});
