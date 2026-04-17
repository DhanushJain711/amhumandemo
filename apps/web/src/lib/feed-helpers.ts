export interface FeedJwtPayload {
    exp?: number;
    handle?: string;
    userId?: string;
}

export interface FeedListItem {
    id: string;
    createdAt: string;
}

function decodeBase64Url(value: string): string | null {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));

    try {
        if (typeof window !== 'undefined' && typeof window.atob === 'function') {
            return window.atob(normalized + padding);
        }

        return Buffer.from(normalized + padding, 'base64').toString('utf8');
    } catch {
        return null;
    }
}

export function decodeJwtPayload(token: string | null | undefined): FeedJwtPayload | null {
    if (!token) return null;

    const [, payload] = token.split('.');
    if (!payload) return null;

    const decoded = decodeBase64Url(payload);
    if (!decoded) return null;

    try {
        return JSON.parse(decoded) as FeedJwtPayload;
    } catch {
        return null;
    }
}

export function getJwtExpiryTimestamp(token: string | null | undefined): number | null {
    const payload = decodeJwtPayload(token);
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
}

export function getHandleFromToken(token: string | null | undefined): string | null {
    const payload = decodeJwtPayload(token);
    return payload?.handle ?? null;
}

export function isJwtExpired(token: string | null | undefined, now = Date.now()): boolean {
    const expiry = getJwtExpiryTimestamp(token);
    if (!expiry) return true;
    return expiry <= now;
}

export function normalizeFeedHandle(handle: string): string {
    return handle.trim().replace(/^@+/, '').toLowerCase();
}

export function mergeFeedItems<T extends FeedListItem>(existing: T[], incoming: T[]): T[] {
    const byId = new Map<string, T>();

    for (const item of existing) {
        byId.set(item.id, item);
    }

    for (const item of incoming) {
        byId.set(item.id, item);
    }

    return Array.from(byId.values()).sort((left, right) => {
        const timeDiff = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
        if (timeDiff !== 0) return timeDiff;
        return right.id.localeCompare(left.id);
    });
}

export function formatFeedTimestamp(iso: string, now = Date.now()): string {
    const timestamp = new Date(iso).getTime();
    const diffMs = Math.max(now - timestamp, 0);
    const minutes = Math.floor(diffMs / 60_000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;

    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d`;

    return new Date(iso).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}
