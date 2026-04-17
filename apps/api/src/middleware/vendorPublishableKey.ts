import type { Request, Response, NextFunction } from 'express';
import { prisma } from '@amhuman/db';
import { VENDOR_PK_PREFIX, VENDOR_PK_TEST_PREFIX } from '@amhuman/shared';

export interface PublishableKeyRequest extends Request {
    vendorId?: string;
    isTestMode?: boolean;
}

/**
 * Middleware to validate vendor publishable keys (iah_pk_ or iah_pk_test_).
 * Checks the Origin header against the vendor's allowedDomains.
 * Test keys (iah_pk_test_) bypass Origin checks.
 */
export async function vendorPublishableKey(
    req: PublishableKeyRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    const clientKey = req.headers['x-client-key'] as string | undefined;

    if (!clientKey) {
        res.status(401).json({ success: false, error: 'Client key required. Pass it as X-Client-Key header.' });
        return;
    }

    if (!clientKey.startsWith(VENDOR_PK_PREFIX) && !clientKey.startsWith(VENDOR_PK_TEST_PREFIX)) {
        res.status(401).json({ success: false, error: 'Invalid client key format' });
        return;
    }

    try {
        const vendor = await prisma.vendor.findFirst({
            where: {
                OR: [
                    { publishableKey: clientKey },
                    { testPublishableKey: clientKey },
                ],
            },
            select: {
                id: true,
                publishableKey: true,
                testPublishableKey: true,
                allowedDomains: true,
            },
        });

        if (!vendor) {
            res.status(401).json({ success: false, error: 'Invalid client key' });
            return;
        }

        const isTestMode = clientKey === vendor.testPublishableKey;

        // Origin validation: strict for live keys, relaxed for test keys
        if (!isTestMode && vendor.allowedDomains.length > 0) {
            const origin = req.headers.origin;

            if (!origin) {
                res.status(403).json({
                    success: false,
                    error: 'Origin header required for publishable key requests',
                });
                return;
            }

            try {
                const originUrl = new URL(origin);
                const allowed = vendor.allowedDomains.some((domain) => {
                    try {
                        // Compare full origins (protocol + host + port)
                        const domainUrl = new URL(domain.startsWith('http') ? domain : `https://${domain}`);
                        return originUrl.hostname === domainUrl.hostname;
                    } catch {
                        // Plain domain string comparison fallback
                        return originUrl.hostname === domain;
                    }
                });

                if (!allowed) {
                    res.status(403).json({ success: false, error: 'Origin not allowed' });
                    return;
                }
            } catch {
                res.status(403).json({ success: false, error: 'Invalid Origin header' });
                return;
            }
        }

        req.vendorId = vendor.id;
        req.isTestMode = isTestMode;
        next();
    } catch {
        res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
