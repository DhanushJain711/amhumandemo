import Redis from 'ioredis';
import { VERIFICATION_TTL_SECONDS } from '@amhuman/shared';

// ── Redis Client ──────────────────────────────────────
// Redis is initialized lazily via initRedis() called from index.ts
// after dotenv has loaded environment variables.

let redis: Redis | null = null;
let redisAvailable = false;

function handleRedisError(context: string, error: unknown): void {
    redisAvailable = false;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[redis:${context}]`, message);
}

export function initRedis(): void {
    const REDIS_URL = process.env.REDIS_URL;

    if (!REDIS_URL) {
        console.warn('REDIS_URL not set — Redis features disabled (TTL, cooldowns, rate limits will use safe defaults)');
        return;
    }

    const isTLS = REDIS_URL.startsWith('rediss://');

    redis = new Redis(REDIS_URL, {
        maxRetriesPerRequest: 3,
        lazyConnect: true,
        // Azure Cache for Redis requires TLS; ioredis detects rediss:// but
        // we must explicitly allow Azure's managed certificate.
        ...(isTLS ? { tls: { rejectUnauthorized: false } } : {}),
        retryStrategy(times) {
            // Exponential backoff capped at 30s, give up after 5 attempts
            if (times > 5) return null;
            return Math.min(times * 1000, 30000);
        },
    });

    redis.on('connect', () => {
        redisAvailable = true;
        console.log('Redis connected');
    });

    redis.on('error', (err: Error) => {
        redisAvailable = false;
        // Log once, not on every retry
        if (err.message.includes('ECONNREFUSED')) return;
        console.error('Redis error:', err.message);
    });

    redis.on('close', () => {
        redisAvailable = false;
    });

    redis.connect().catch((err: Error) => {
        console.warn('Redis unavailable at startup:', err.message);
    });
}

// ── Key Prefixes ──────────────────────────────────────
const VERIFY_PREFIX = 'verify:';
const COOLDOWN_PREFIX = 'cooldown:';
const ENROLL_IP_PREFIX = 'enroll_ip:';
const ENROLL_SUCCESS_PREFIX = 'enroll_success_ip:';

// ── Default TTLs (seconds) ────────────────────────────
const DEFAULT_VERIFICATION_TTL = VERIFICATION_TTL_SECONDS; // 90s
const DEFAULT_COOLDOWN_TTL = 180; // 3 minutes
const ENROLLMENT_RATE_WINDOW = 3600; // 1 hour
const MAX_ENROLLMENTS_PER_HOUR = 3;
const DAILY_ENROLLMENT_TTL = 86400; // 24 hours

// ── Verification TTL Helpers ──────────────────────────

export interface VerificationStatusLookup {
    status: string | null;
    redisAvailable: boolean;
}

/**
 * Create a verification request key with a TTL.
 * Stores "pending" status that auto-expires.
 */
export async function setVerificationTTL(
    requestId: string,
    ttlSeconds: number = DEFAULT_VERIFICATION_TTL,
): Promise<void> {
    if (!redis || !redisAvailable) return;
    try {
        await redis.set(`${VERIFY_PREFIX}${requestId}`, 'pending', 'EX', ttlSeconds);
    } catch (error) {
        handleRedisError('setVerificationTTL', error);
    }
}

/** Lookup Redis-backed verification status with availability signal. */
export async function getVerificationStatus(
    requestId: string,
): Promise<VerificationStatusLookup> {
    if (!redis || !redisAvailable) {
        return { status: null, redisAvailable: false };
    }

    try {
        const status = await redis.get(`${VERIFY_PREFIX}${requestId}`);
        return { status, redisAvailable: true };
    } catch (error) {
        handleRedisError('getVerificationStatus', error);
        return { status: null, redisAvailable: false };
    }
}

/**
 * Delete a verification request key (e.g., after approval/denial).
 */
export async function deleteVerificationKey(
    requestId: string,
): Promise<void> {
    if (!redis || !redisAvailable) return;
    try {
        await redis.del(`${VERIFY_PREFIX}${requestId}`);
    } catch (error) {
        handleRedisError('deleteVerificationKey', error);
    }
}

// ── Verification Token Helpers (V2 one-time tokens) ──

const VTOK_PREFIX = 'vtok:';

export interface VerificationTokenPayload {
    requestId: string;
    handle: string;
    purpose: string | null;
    verifiedAt: string;
    verificationLevel: string;
}

/**
 * Store a one-time verification token in Redis.
 * Vendors validate this token to confirm a user approved a request.
 */
export async function setVerificationToken(
    token: string,
    payload: VerificationTokenPayload,
    ttlSeconds: number = 300,
): Promise<void> {
    if (!redis || !redisAvailable) return;
    try {
        await redis.set(`${VTOK_PREFIX}${token}`, JSON.stringify(payload), 'EX', ttlSeconds);
    } catch (error) {
        handleRedisError('setVerificationToken', error);
    }
}

/**
 * Retrieve and delete a one-time verification token (single-use).
 * Returns null if the token doesn't exist, expired, or Redis is unavailable.
 */
export async function getAndDeleteVerificationToken(
    token: string,
): Promise<VerificationTokenPayload | null> {
    if (!redis || !redisAvailable) return null;
    const key = `${VTOK_PREFIX}${token}`;

    try {
        const raw = await redis.get(key);
        if (!raw) return null;
        await redis.del(key);
        return JSON.parse(raw) as VerificationTokenPayload;
    } catch (error) {
        handleRedisError('getAndDeleteVerificationToken', error);
        return null;
    }
}

// ── Approval Cooldown Helpers ─────────────────────────

/**
 * Set a cooldown period after a user approves a verification.
 * Prevents rapid-fire approvals.
 */
export async function setCooldown(
    userId: string,
    seconds: number = DEFAULT_COOLDOWN_TTL,
): Promise<void> {
    if (!redis || !redisAvailable) return;
    try {
        await redis.set(`${COOLDOWN_PREFIX}${userId}`, '1', 'EX', seconds);
    } catch (error) {
        handleRedisError('setCooldown', error);
    }
}

/**
 * Check whether a user is currently in a cooldown period.
 * Returns safe defaults (no cooldown) if Redis is unavailable.
 */
export async function checkCooldown(
    userId: string,
): Promise<{ onCooldown: boolean; remainingSeconds: number }> {
    if (!redis || !redisAvailable) {
        return { onCooldown: false, remainingSeconds: 0 };
    }

    try {
        const ttl = await redis.ttl(`${COOLDOWN_PREFIX}${userId}`);

        // ttl returns -2 if key doesn't exist, -1 if no expiry set
        if (ttl <= 0) {
            return { onCooldown: false, remainingSeconds: 0 };
        }

        return { onCooldown: true, remainingSeconds: ttl };
    } catch (error) {
        handleRedisError('checkCooldown', error);
        return { onCooldown: false, remainingSeconds: 0 };
    }
}

// ── Enrollment Rate Limiting Helpers ──────────────────

/**
 * Check and increment the hourly enrollment attempt counter for an IP.
 * Returns { allowed: false } if the IP has exceeded MAX_ENROLLMENTS_PER_HOUR.
 */
export async function checkEnrollmentRateLimit(
    ip: string,
): Promise<{ allowed: boolean; attemptsUsed: number }> {
    if (!redis || !redisAvailable) {
        return { allowed: true, attemptsUsed: 0 };
    }

    const key = `${ENROLL_IP_PREFIX}${ip}`;

    try {
        const count = await redis.incr(key);

        // Set expiry on first increment
        if (count === 1) {
            await redis.expire(key, ENROLLMENT_RATE_WINDOW);
        }

        if (count > MAX_ENROLLMENTS_PER_HOUR) {
            return { allowed: false, attemptsUsed: count };
        }

        return { allowed: true, attemptsUsed: count };
    } catch (error) {
        handleRedisError('checkEnrollmentRateLimit', error);
        return { allowed: true, attemptsUsed: 0 };
    }
}

/**
 * Check if an IP has already successfully enrolled today.
 * Returns true if the IP is blocked (already enrolled).
 */
export async function checkDailyEnrollmentLimit(
    ip: string,
): Promise<boolean> {
    if (!redis || !redisAvailable) return false;

    try {
        const exists = await redis.exists(`${ENROLL_SUCCESS_PREFIX}${ip}`);
        return exists === 1;
    } catch (error) {
        handleRedisError('checkDailyEnrollmentLimit', error);
        return false;
    }
}

/**
 * Mark an IP as having successfully enrolled.
 * Blocks further enrollments from this IP for 24 hours.
 */
export async function setDailyEnrollmentLimit(
    ip: string,
): Promise<void> {
    if (!redis || !redisAvailable) return;
    try {
        await redis.set(`${ENROLL_SUCCESS_PREFIX}${ip}`, '1', 'EX', DAILY_ENROLLMENT_TTL);
    } catch (error) {
        handleRedisError('setDailyEnrollmentLimit', error);
    }
}
