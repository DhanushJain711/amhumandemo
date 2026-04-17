'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    CONTACT_EMAIL_ADDRESS,
    CONTACT_EMAIL_HREF,
    CONTACT_PHONE_DISPLAY,
    CONTACT_PHONE_HREF,
} from '@amhuman/ui';
import { useAuth } from '@/providers/AuthProvider';
import { getDashboardPathForRole, normalizeAppRole, type AppRole } from '@/lib/route-access';

export interface PublicAction {
    href: string;
    label: string;
}

export interface PublicFooterContent {
    productLinks: PublicAction[];
    secondaryTitle: string;
    secondaryLinks: PublicAction[];
    supportLinks: PublicAction[];
    ctaTitle: string;
    ctaBody: string;
    ctaLink: PublicAction;
}

export interface PublicViewerContext {
    role: 'anonymous' | 'user' | 'vendor';
    appRole: AppRole;
    handle: string | null;
    dashboard: PublicAction;
    profile: PublicAction | null;
}

export interface NavbarActions {
    auth: PublicAction | null;
    secondary: PublicAction;
    primary: PublicAction;
    showSignOut: boolean;
}

function makeAction(href: string, label: string): PublicAction {
    return { href, label };
}

function renameAction(action: PublicAction, label: string): PublicAction {
    return { ...action, label };
}

function getUserProfileAction(context: PublicViewerContext, label: string, fallbackHref = '/how-it-works', fallbackLabel = 'How It Works'): PublicAction {
    return context.profile ? renameAction(context.profile, label) : makeAction(fallbackHref, fallbackLabel);
}

function getContactActions(): PublicAction[] {
    return [
        makeAction(CONTACT_EMAIL_HREF, CONTACT_EMAIL_ADDRESS),
        makeAction(CONTACT_PHONE_HREF, CONTACT_PHONE_DISPLAY),
    ];
}

function getSupportActions(context: PublicViewerContext): PublicAction[] {
    const contactLinks = getContactActions();

    if (context.role === 'vendor') {
        return [makeAction(context.dashboard.href, 'Vendor Dashboard'), ...contactLinks];
    }

    if (context.role === 'user') {
        return [makeAction(context.dashboard.href, context.dashboard.label), ...contactLinks];
    }

    return contactLinks;
}

export function createPublicViewerContext(role: AppRole, handle: string | null): PublicViewerContext {
    const normalizedHandle = typeof handle === 'string' && handle.trim().length > 0 ? handle.trim() : null;

    if (role === 'vendor') {
        return {
            role: 'vendor',
            appRole: role,
            handle: normalizedHandle,
            dashboard: makeAction(getDashboardPathForRole(role), 'Vendor Dashboard'),
            profile: null,
        };
    }

    if (role === 'user') {
        return {
            role: 'user',
            appRole: role,
            handle: normalizedHandle,
            dashboard: makeAction(getDashboardPathForRole(role), 'Dashboard'),
            profile: normalizedHandle ? makeAction(`/@${normalizedHandle}`, 'Public Profile') : null,
        };
    }

    return {
        role: 'anonymous',
        appRole: null,
        handle: null,
        dashboard: makeAction('/login?redirect=/dashboard', 'Sign In'),
        profile: null,
    };
}

export function inferPublicViewerRole({
    explicitRole,
    hasAuthenticatedUser,
    companyName,
    hasVendorState,
}: {
    explicitRole: AppRole;
    hasAuthenticatedUser: boolean;
    companyName: string | null;
    hasVendorState: boolean;
}): AppRole {
    if (explicitRole) {
        return explicitRole;
    }

    if (!hasAuthenticatedUser) {
        return null;
    }

    if (companyName || hasVendorState) {
        return 'vendor';
    }

    return 'user';
}

export function resolveNavbarActions(context: PublicViewerContext, pathname: string): NavbarActions {
    if (context.role === 'user') {
        return {
            auth: null,
            secondary: getUserProfileAction(context, 'Public Profile'),
            primary: makeAction(context.dashboard.href, 'Go to Dashboard'),
            showSignOut: true,
        };
    }

    if (context.role === 'vendor') {
        return {
            auth: null,
            secondary: makeAction('/vendor/docs', 'Docs'),
            primary: makeAction(context.dashboard.href, 'Open Dashboard'),
            showSignOut: true,
        };
    }

    return {
        auth: context.dashboard,
        secondary: pathname === '/vendors' ? makeAction('/vendor/login', 'Vendor Portal') : makeAction('/vendors', 'For Businesses'),
        primary: makeAction('/claim', 'Claim Handle'),
        showSignOut: false,
    };
}

export function resolveHeroActions(context: PublicViewerContext): { primary: PublicAction; secondary: PublicAction } {
    if (context.role === 'user') {
        return {
            primary: makeAction(context.dashboard.href, 'Go to Dashboard'),
            secondary: getUserProfileAction(context, 'View Public Profile'),
        };
    }

    if (context.role === 'vendor') {
        return {
            primary: makeAction(context.dashboard.href, 'Open Dashboard'),
            secondary: makeAction('/vendor/docs', 'View Docs'),
        };
    }

    return {
        primary: makeAction('/claim', 'Claim Your Handle'),
        secondary: makeAction('/vendors', 'For Businesses'),
    };
}

export function resolveVendorSectionActions(context: PublicViewerContext): { primary: PublicAction; secondary: PublicAction } {
    if (context.role === 'user') {
        return {
            primary: makeAction(context.dashboard.href, 'Go to Dashboard'),
            secondary: getUserProfileAction(context, 'View Public Profile'),
        };
    }

    if (context.role === 'vendor') {
        return {
            primary: makeAction(context.dashboard.href, 'Open Dashboard'),
            secondary: makeAction('/vendor/docs', 'Docs'),
        };
    }

    return {
        primary: makeAction('/vendor/login', 'Get API Key'),
        secondary: makeAction('/vendors', 'Learn More'),
    };
}

export function resolveHowItWorksPrimaryAction(context: PublicViewerContext): PublicAction {
    if (context.role === 'user') {
        return makeAction(context.dashboard.href, 'Go to Dashboard');
    }

    if (context.role === 'vendor') {
        return makeAction(context.dashboard.href, 'Open Dashboard');
    }

    return makeAction('/claim', 'Claim your handle');
}

export function resolveVendorsPrimaryAction(context: PublicViewerContext): PublicAction {
    if (context.role === 'user') {
        return makeAction(context.dashboard.href, 'Go to Dashboard');
    }

    if (context.role === 'vendor') {
        return makeAction(context.dashboard.href, 'Open Dashboard');
    }

    return makeAction('/vendor/login', 'Create your vendor account');
}

export function resolveLandingFooterContent(context: PublicViewerContext): {
    productLinks: PublicAction[];
    businessLinks: PublicAction[];
    supportLinks: PublicAction[];
    ctaBody: string;
    ctaLink: PublicAction;
    bottomLinks: PublicAction[];
} {
    if (context.role === 'user') {
        return {
            productLinks: [
                makeAction(context.dashboard.href, 'Dashboard'),
                getUserProfileAction(context, 'Public Profile'),
                makeAction('/#privacy', 'Privacy'),
            ],
            businessLinks: [
                makeAction('/vendors', 'For Businesses'),
                makeAction('/verify', 'Widget Demo'),
                makeAction('/vendor/login', 'Vendor Portal'),
            ],
            supportLinks: getContactActions(),
            ctaBody: 'Your handle is active and ready for approvals and verifications.',
            ctaLink: makeAction(context.dashboard.href, 'Go to Dashboard'),
            bottomLinks: [
                makeAction(context.dashboard.href, 'Dashboard'),
                getUserProfileAction(context, 'Public Profile'),
            ],
        };
    }

    if (context.role === 'vendor') {
        return {
            productLinks: [
                makeAction(context.dashboard.href, 'Vendor Dashboard'),
                makeAction('/vendor/docs', 'Docs'),
                makeAction('/#privacy', 'Privacy'),
            ],
            businessLinks: [
                makeAction(context.dashboard.href, 'Vendor Dashboard'),
                makeAction('/vendor/docs', 'Docs'),
                makeAction('/verify', 'Widget Demo'),
            ],
            supportLinks: getContactActions(),
            ctaBody: 'Your vendor tools are ready whenever you need keys, domains, or docs.',
            ctaLink: makeAction(context.dashboard.href, 'Open Dashboard'),
            bottomLinks: [
                makeAction(context.dashboard.href, 'Vendor Dashboard'),
                makeAction('/vendor/docs', 'Docs'),
            ],
        };
    }

    return {
        productLinks: [
            makeAction('/claim', 'Claim Handle'),
            makeAction('/#how-it-works', 'How It Works'),
            makeAction('/#privacy', 'Privacy'),
        ],
        businessLinks: [
            makeAction('/vendors', 'For Businesses'),
            makeAction('/vendor/login', 'Vendor Portal'),
            makeAction('/verify', 'Widget Demo'),
        ],
        supportLinks: getContactActions(),
        ctaBody: 'Prove you are human and claim your handle today.',
        ctaLink: makeAction('/claim', 'Get started'),
        bottomLinks: [
            makeAction('/login', 'User Login'),
            makeAction('/vendor/login', 'Vendor Portal'),
        ],
    };
}

export function resolveSharedFooterContent(context: PublicViewerContext, variant: 'consumer' | 'business'): PublicFooterContent {
    const supportLinks = getSupportActions(context);

    if (variant === 'business') {
        if (context.role === 'vendor') {
            return {
                productLinks: [
                    makeAction(context.dashboard.href, 'Vendor Dashboard'),
                    makeAction('/vendor/docs', 'Docs'),
                    makeAction('/vendors', 'For Businesses'),
                    makeAction('/how-it-works', 'How It Works'),
                ],
                secondaryTitle: 'Developers',
                secondaryLinks: [
                    makeAction(context.dashboard.href, 'Vendor Dashboard'),
                    makeAction('/vendor/docs', 'API Docs'),
                    makeAction('/verify', 'Widget Demo'),
                ],
                supportLinks,
                ctaTitle: 'Your vendor account is ready',
                ctaBody: 'Open the dashboard to manage keys, domains, and verification defaults.',
                ctaLink: makeAction(context.dashboard.href, 'Open Dashboard'),
            };
        }

        if (context.role === 'user') {
            return {
                productLinks: [
                    makeAction(context.dashboard.href, 'Dashboard'),
                    getUserProfileAction(context, 'Public Profile'),
                    makeAction('/vendors', 'For Businesses'),
                    makeAction('/vendor/login', 'Vendor Portal'),
                ],
                secondaryTitle: 'Developers',
                secondaryLinks: [
                    makeAction('/vendors', 'Business Overview'),
                    makeAction('/vendor/login', 'Vendor Portal'),
                    makeAction('/verify', 'Widget Demo'),
                ],
                supportLinks,
                ctaTitle: 'Your account is already active',
                ctaBody: 'Use your dashboard for approvals and profile management, or browse the business flow if you are evaluating integrations.',
                ctaLink: makeAction(context.dashboard.href, 'Go to Dashboard'),
            };
        }

        return {
            productLinks: [
                makeAction('/claim', 'Claim Handle'),
                makeAction('/how-it-works', 'How It Works'),
                makeAction('/vendor/login', 'Vendor Portal'),
                makeAction('/vendors', 'For Businesses'),
            ],
            secondaryTitle: 'Developers',
            secondaryLinks: [
                makeAction('/vendor/login', 'Vendor Portal'),
                makeAction('/vendor/docs', 'API Docs'),
                makeAction('/verify', 'Widget Demo'),
            ],
            supportLinks,
            ctaTitle: 'Ready to get started?',
            ctaBody: 'Create your vendor account and start verifying humans in minutes.',
            ctaLink: makeAction('/vendor/login', 'Create Vendor Account'),
        };
    }

    if (context.role === 'user') {
        return {
            productLinks: [
                makeAction(context.dashboard.href, 'Dashboard'),
                ...(context.profile ? [renameAction(context.profile, 'Public Profile')] : []),
                makeAction('/how-it-works', 'How It Works'),
                makeAction('/vendors', 'For Businesses'),
            ],
            secondaryTitle: 'Businesses',
            secondaryLinks: [
                makeAction('/vendors', 'Business Overview'),
                makeAction('/vendor/login', 'Vendor Portal'),
                makeAction('/verify', 'Widget Demo'),
            ],
            supportLinks,
            ctaTitle: 'Your handle is ready',
            ctaBody: 'Use your dashboard to review approvals, view your handle, and manage your public profile.',
            ctaLink: makeAction(context.dashboard.href, 'Go to Dashboard'),
        };
    }

    if (context.role === 'vendor') {
        return {
            productLinks: [
                makeAction(context.dashboard.href, 'Vendor Dashboard'),
                makeAction('/vendor/docs', 'Docs'),
                makeAction('/vendors', 'For Businesses'),
                makeAction('/how-it-works', 'How It Works'),
            ],
            secondaryTitle: 'Businesses',
            secondaryLinks: [
                makeAction(context.dashboard.href, 'Vendor Dashboard'),
                makeAction('/vendor/docs', 'Docs'),
                makeAction('/verify', 'Widget Demo'),
            ],
            supportLinks,
            ctaTitle: 'Your vendor tools are ready',
            ctaBody: 'Open the dashboard to manage keys, domains, and verification defaults.',
            ctaLink: makeAction(context.dashboard.href, 'Open Dashboard'),
        };
    }

    return {
        productLinks: [
            makeAction('/claim', 'Claim Handle'),
            makeAction('/how-it-works', 'How It Works'),
            makeAction('/login', 'User Login'),
            makeAction('/vendors', 'For Businesses'),
        ],
        secondaryTitle: 'Businesses',
        secondaryLinks: [
            makeAction('/vendors', 'Business Overview'),
            makeAction('/vendor/login', 'Vendor Portal'),
            makeAction('/verify', 'Widget Demo'),
        ],
        supportLinks,
        ctaTitle: 'Ready to get started?',
        ctaBody: 'Prove you are human and claim your handle today.',
        ctaLink: makeAction('/claim', 'Get started'),
    };
}

export function usePublicViewerContext(): PublicViewerContext {
    const { user, userRole } = useAuth();
    const [hasVendorState, setHasVendorState] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const updateVendorState = () => {
            const hasStoredVendorKey = Boolean(window.localStorage.getItem('amhuman_vendor_api_key'));
            const hasPendingVendorOnboarding = window.localStorage.getItem('amhuman_vendor_onboarding') === 'pending';
            setHasVendorState(hasStoredVendorKey || hasPendingVendorOnboarding);
        };

        updateVendorState();
        window.addEventListener('storage', updateVendorState);

        return () => window.removeEventListener('storage', updateVendorState);
    }, []);

    return useMemo(() => {
        const explicitRole = normalizeAppRole(userRole);
        const companyName =
            typeof user?.user_metadata?.company_name === 'string' && user.user_metadata.company_name.trim().length > 0
                ? user.user_metadata.company_name.trim()
                : null;
        const role = inferPublicViewerRole({
            explicitRole,
            hasAuthenticatedUser: Boolean(user),
            companyName,
            hasVendorState,
        });
        const handle = typeof user?.user_metadata?.handle === 'string' ? user.user_metadata.handle : null;
        return createPublicViewerContext(role, handle);
    }, [hasVendorState, user, userRole]);
}
