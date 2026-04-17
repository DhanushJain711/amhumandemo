import type { Request, Response, NextFunction } from 'express';
import { createPublicKey } from 'crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '@amhuman/db';
import { decodeToken } from '../lib/jwt';

export interface AuthRequest extends Request {
    userId?: string;
    handle?: string;
}

// ── Supabase JWKS key cache ─────────────────────────
// Fetched once from Supabase's JWKS endpoint, then reused for all requests.
let cachedVerifyKey: string | null = null;
let cachedAlgorithm: jwt.Algorithm = 'HS256';
let jwksFetched = false;

async function getSupabaseVerifyKey(): Promise<{ key: string | Buffer; algorithms: jwt.Algorithm[] }> {
    const supabaseJwtSecret = process.env.SUPABASE_JWT_SECRET;

    // If we already resolved the key, return it
    if (jwksFetched && cachedVerifyKey) {
        return { key: cachedVerifyKey, algorithms: [cachedAlgorithm] };
    }

    // Try fetching the JWKS public key from Supabase (for ES256 / ECC keys)
    const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (supabaseUrl && !jwksFetched) {
        jwksFetched = true;
        try {
            const jwksUrl = `${supabaseUrl}/auth/v1/.well-known/jwks.json`;
            const resp = await fetch(jwksUrl);
            if (resp.ok) {
                const jwks = await resp.json() as {
                    keys: Array<{ kty: string; crv?: string; x?: string; y?: string; alg?: string; use?: string; kid?: string }>;
                };
                const signingKey = jwks.keys.find(k => k.use === 'sig');
                if (signingKey && signingKey.kty === 'EC') {
                    const publicKey = createPublicKey({ key: signingKey, format: 'jwk' });
                    cachedVerifyKey = publicKey.export({ type: 'spki', format: 'pem' }) as string;
                    cachedAlgorithm = (signingKey.alg as jwt.Algorithm) ?? 'ES256';
                    console.log('[auth] Loaded Supabase JWKS public key, algorithm:', cachedAlgorithm);
                    return { key: cachedVerifyKey, algorithms: [cachedAlgorithm] };
                }
            }
        } catch (err) {
            console.warn('[auth] Failed to fetch JWKS:', (err as Error).message);
        }
    }

    // Fallback: use the JWT secret directly (HS256 / legacy)
    if (!supabaseJwtSecret) {
        throw new Error('SUPABASE_JWT_SECRET not set and JWKS fetch failed');
    }
    cachedVerifyKey = supabaseJwtSecret;
    cachedAlgorithm = 'HS256';
    return { key: supabaseJwtSecret, algorithms: ['HS256'] };
}

/**
 * Middleware to verify authentication tokens.
 * Accepts TWO token types:
 * 1. Custom JWT (from POST /api/auth/register or /api/auth/claim-start) — signed with JWT_SECRET
 * 2. Supabase JWT (from Supabase Auth login) — verified via JWKS public key (ES256) or JWT secret (HS256)
 *
 * For Supabase JWTs, the user is looked up by email in the Prisma User table.
 */
export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
        const token = req.headers.authorization?.replace('Bearer ', '');

        if (!token) {
            res.status(401).json({ success: false, error: 'Authentication required' });
            return;
        }

        // Try custom JWT first (fast path — no DB lookup required)
        try {
            const decoded = decodeToken(token);
            req.userId = decoded.userId;
            req.handle = decoded.handle;
            next();
            return;
        } catch {
            // Not a custom JWT — try Supabase JWT
        }

        // Try Supabase JWT
        try {
            const { key, algorithms } = await getSupabaseVerifyKey();

            const decoded = jwt.verify(token, key, { algorithms }) as {
                sub: string;
                email?: string;
                user_metadata?: { role?: string };
            };

            // Look up user by email
            if (decoded.email) {
                const user = await prisma.user.findUnique({
                    where: { email: decoded.email },
                    select: { id: true, handle: true },
                });

                if (user) {
                    req.userId = user.id;
                    req.handle = user.handle;
                    next();
                    return;
                }
            }

            // User exists in Supabase but not in our User table
            res.status(401).json({
                success: false,
                error: 'Account not fully set up. Complete the claim flow at /claim to activate your profile.',
            });
        } catch (err) {
            console.error('[auth] JWT verify failed:', (err as Error).message);
            res.status(401).json({ success: false, error: 'Invalid or expired token' });
        }
    } catch (err) {
        console.error('[auth] Unexpected error:', (err as Error).message);
        res.status(401).json({ success: false, error: 'Invalid or expired token' });
    }
}
