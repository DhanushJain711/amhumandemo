import React from 'react';
import { Logo } from './Logo';
import {
    CONTACT_EMAIL_ADDRESS,
    CONTACT_EMAIL_HREF,
    CONTACT_PHONE_DISPLAY,
    CONTACT_PHONE_HREF,
} from '../lib/contact';

export interface FooterLink {
    href: string;
    label: string;
}

export interface FooterProps {
    className?: string;
    variant?: 'consumer' | 'business';
    productLinks?: FooterLink[];
    secondaryTitle?: string;
    secondaryLinks?: FooterLink[];
    supportLinks?: FooterLink[];
    ctaTitle?: string;
    ctaBody?: string;
    ctaLink?: FooterLink;
}

const footerContent = {
    consumer: {
        productLinks: [
            { href: '/claim', label: 'Claim Handle' },
            { href: '/how-it-works', label: 'How It Works' },
            { href: '/login', label: 'User Login' },
            { href: '/vendors', label: 'For Businesses' },
        ],
        secondaryTitle: 'Businesses',
        secondaryLinks: [
            { href: '/vendors', label: 'Business Overview' },
            { href: '/vendor/login', label: 'Vendor Portal' },
            { href: '/verify', label: 'Widget Demo' },
        ],
    },
    business: {
        productLinks: [
            { href: '/claim', label: 'Claim Handle' },
            { href: '/how-it-works', label: 'How It Works' },
            { href: '/vendor/login', label: 'Vendor Portal' },
            { href: '/vendors', label: 'For Businesses' },
        ],
        secondaryTitle: 'Developers',
        secondaryLinks: [
            { href: '/vendor/login', label: 'Vendor Portal' },
            { href: '/vendor/docs', label: 'API Docs' },
            { href: '/verify', label: 'Widget Demo' },
        ],
    },
} as const;

export function Footer({
    className = '',
    variant = 'consumer',
    productLinks,
    secondaryTitle,
    secondaryLinks,
    supportLinks,
    ctaTitle,
    ctaBody,
    ctaLink,
}: FooterProps) {
    const content = footerContent[variant];
    const resolvedProductLinks = productLinks ?? content.productLinks;
    const resolvedSecondaryTitle = secondaryTitle ?? content.secondaryTitle;
    const resolvedSecondaryLinks = secondaryLinks ?? content.secondaryLinks;
    const resolvedSupportLinks = supportLinks ?? [
        { href: '/dashboard', label: 'Dashboard' },
        { href: CONTACT_EMAIL_HREF, label: CONTACT_EMAIL_ADDRESS },
        { href: CONTACT_PHONE_HREF, label: CONTACT_PHONE_DISPLAY },
    ];
    const resolvedCtaTitle = ctaTitle ?? (variant === 'business' ? 'Ready to get started?' : 'Ready to get started?');
    const resolvedCtaBody = ctaBody ?? (variant === 'business'
        ? 'Create your vendor account and start verifying humans in minutes.'
        : 'Prove you are human and claim your handle today.');
    const resolvedCtaLink = ctaLink ?? (variant === 'business'
        ? { href: '/vendor/login', label: 'Create Vendor Account' }
        : { href: '/claim', label: 'Get started' });

    return (
        <footer className={`border-t border-black/5 bg-[#fcfbf7] ${className}`}>
            <div className="mx-auto max-w-7xl px-6 py-14">
                <div className="mb-10 grid grid-cols-2 gap-8 md:grid-cols-4">
                    {/* Brand */}
                    <div className="col-span-2 md:col-span-1">
                        <Logo size="sm" />
                        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                            Software-only proof of humanity for the AI agent era.
                        </p>
                    </div>

                    {/* Product */}
                    <div>
                        <h4 className="mb-3 font-heading text-sm font-semibold text-ink">Product</h4>
                        <ul className="space-y-2 text-sm text-ink-secondary">
                            {resolvedProductLinks.map((link) => (
                                <li key={link.href}><a href={link.href} className="transition-colors hover:text-brand">{link.label}</a></li>
                            ))}
                        </ul>
                    </div>

                    {/* Secondary links */}
                    <div>
                        <h4 className="mb-3 font-heading text-sm font-semibold text-ink">{resolvedSecondaryTitle}</h4>
                        <ul className="space-y-2 text-sm text-ink-secondary">
                            {resolvedSecondaryLinks.map((link) => (
                                <li key={link.href}><a href={link.href} className="transition-colors hover:text-brand">{link.label}</a></li>
                            ))}
                        </ul>
                    </div>

                    {/* Support */}
                    <div>
                        <h4 className="mb-3 font-heading text-sm font-semibold text-ink">Support</h4>
                        <ul className="space-y-2 text-sm text-ink-secondary">
                            {resolvedSupportLinks.map((link) => (
                                <li key={link.href}><a href={link.href} className="transition-colors hover:text-brand">{link.label}</a></li>
                            ))}
                        </ul>
                    </div>
                </div>

                <div className="mb-10 rounded-[1.5rem] border border-black/5 bg-white px-6 py-6">
                    <h4 className="font-heading text-xl font-semibold text-ink">{resolvedCtaTitle}</h4>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{resolvedCtaBody}</p>
                    <a
                        href={resolvedCtaLink.href}
                        className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand transition-colors hover:text-brand-dark"
                    >
                        {resolvedCtaLink.label}
                    </a>
                </div>

                <div className="flex flex-col items-center justify-between gap-4 border-t border-black/5 pt-6 sm:flex-row">
                    <p className="text-sm text-ink-muted">© 2026 AmHuman. Proving humanity in the age of AI.</p>
                    <div className="flex items-center gap-4">
                        <a href="https://github.com/example/amhuman" className="text-ink-muted transition-colors hover:text-brand" aria-label="GitHub">
                            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" /></svg>
                        </a>
                    </div>
                </div>
            </div>
        </footer>
    );
}
