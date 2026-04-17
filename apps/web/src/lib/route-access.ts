export type AppRole = 'user' | 'vendor' | null;

export interface RouteAccessDecision {
    action: 'allow' | 'redirect';
    destination?: string;
    includeRedirectParam?: boolean;
}

const USER_PROTECTED_PREFIXES = [
    '/dashboard',
    '/approve',
];

const VENDOR_PROTECTED_PREFIXES = [
    '/vendor/dashboard',
    '/vendor/onboarding',
];

const AUTH_PAGES = [
    '/login',
    '/vendor/login',
];

function matchesPathPrefix(pathname: string, prefix: string): boolean {
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function normalizeAppRole(role: unknown): AppRole {
    return role === 'user' || role === 'vendor' ? role : null;
}

export function getDashboardPathForRole(role: AppRole): string {
    return role === 'vendor' ? '/vendor/dashboard' : '/dashboard';
}

export function decideRouteAccess(pathname: string, role: AppRole): RouteAccessDecision {
    const isUserProtected = USER_PROTECTED_PREFIXES.some((prefix) => matchesPathPrefix(pathname, prefix));
    if (isUserProtected) {
        if (role === 'user') {
            return { action: 'allow' };
        }

        if (role === 'vendor') {
            return {
                action: 'redirect',
                destination: getDashboardPathForRole(role),
            };
        }

        return {
            action: 'redirect',
            destination: '/login',
            includeRedirectParam: true,
        };
    }

    const isVendorProtected = VENDOR_PROTECTED_PREFIXES.some((prefix) => matchesPathPrefix(pathname, prefix));
    if (isVendorProtected) {
        if (role === 'vendor') {
            return { action: 'allow' };
        }

        if (role === 'user') {
            return {
                action: 'redirect',
                destination: getDashboardPathForRole(role),
            };
        }

        return {
            action: 'redirect',
            destination: '/vendor/login',
            includeRedirectParam: true,
        };
    }

    if (AUTH_PAGES.includes(pathname) && role) {
        return {
            action: 'redirect',
            destination: getDashboardPathForRole(role),
        };
    }

    return { action: 'allow' };
}
