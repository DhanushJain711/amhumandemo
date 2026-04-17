const LOCAL_API_URL = 'http://localhost:4000';
const PRODUCTION_API_URL = 'https://amhuman-api.onrender.com';

function trimTrailingSlash(url: string): string {
    return url.replace(/\/+$/, '');
}

function isLocalhostHost(hostname: string): boolean {
    return hostname === 'localhost' || hostname === '127.0.0.1';
}

export function getApiBaseUrl(): string {
    const configuredUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
    if (configuredUrl) {
        return trimTrailingSlash(configuredUrl);
    }

    if (process.env.NODE_ENV !== 'production') {
        return LOCAL_API_URL;
    }

    if (typeof window !== 'undefined' && isLocalhostHost(window.location.hostname)) {
        return LOCAL_API_URL;
    }

    return PRODUCTION_API_URL;
}
