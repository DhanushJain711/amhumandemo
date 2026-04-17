import type { Request, Response, NextFunction } from 'express';
import { prisma } from '@amhuman/db';
import { VENDOR_SK_PREFIX, VENDOR_LEGACY_PREFIX } from '@amhuman/shared';

export interface VendorRequest extends Request {
    vendorId?: string;
}

/**
 * Middleware to validate vendor secret API keys.
 * Accepts both new iah_sk_ prefix and legacy iah_ prefix.
 * Looks up the API key in the database, verifies it is valid,
 * and attaches the vendor ID to the request.
 */
export async function vendorApiKey(req: VendorRequest, res: Response, next: NextFunction): Promise<void> {
    const apiKey = req.headers['x-api-key'] as string | undefined;

    if (!apiKey) {
        res.status(401).json({ success: false, error: 'API key required. Pass it as X-API-Key header.' });
        return;
    }

    // Accept both new iah_sk_ and legacy iah_ prefixes
    if (!apiKey.startsWith(VENDOR_SK_PREFIX) && !apiKey.startsWith(VENDOR_LEGACY_PREFIX)) {
        res.status(401).json({ success: false, error: 'Invalid API key format' });
        return;
    }

    try {
        const vendor = await prisma.vendor.findUnique({ where: { apiKey } });

        if (!vendor) {
            res.status(401).json({ success: false, error: 'Invalid API key' });
            return;
        }

        req.vendorId = vendor.id;
        next();
    } catch {
        res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
