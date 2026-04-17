import crypto from 'crypto';

interface WebhookPayload {
    requestId: string;
    handle: string;
    status: string;
    respondedAt: string;
    purpose?: string | null;
    verificationLevel?: string;
}

const RETRY_DELAYS = [1000, 5000, 25000]; // 1s, 5s, 25s

/**
 * Deliver a webhook payload to a vendor's callback URL with HMAC-SHA256 signature.
 * Retries up to 3 times with exponential backoff. Fire-and-forget — never throws.
 */
export async function deliverWebhook(
    callbackUrl: string,
    payload: WebhookPayload,
    secret: string,
): Promise<void> {
    const body = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');

    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
        try {
            const response = await fetch(callbackUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-AmHuman-Signature': `sha256=${signature}`,
                },
                body,
                signal: AbortSignal.timeout(10000),
            });

            if (response.ok) {
                console.log(`[webhook] Delivered to ${callbackUrl} (attempt ${attempt + 1})`);
                return;
            }

            console.warn(`[webhook] ${callbackUrl} returned ${response.status} (attempt ${attempt + 1})`);
        } catch (error) {
            console.warn(`[webhook] Failed to deliver to ${callbackUrl} (attempt ${attempt + 1}):`, error);
        }

        if (attempt < RETRY_DELAYS.length) {
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[attempt]));
        }
    }

    console.error(`[webhook] All retries exhausted for ${callbackUrl}`);
}
