'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { resolveLandingFooterContent, usePublicViewerContext } from '@/lib/public-cta';
import { Logo } from './logo';

export function Footer() {
    const viewerContext = usePublicViewerContext();
    const content = resolveLandingFooterContent(viewerContext);

    return (
        <footer data-testid="footer" className="relative border-t border-[#E5E5E5]">
            <div className="mx-auto max-w-7xl px-6 py-16 md:px-12 md:py-20">
                <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
                    <div className="md:col-span-4">
                        <Link href="/" className="flex items-center gap-2.5" data-testid="footer-logo">
                            <Logo size={24} />
                            <span className="font-heading text-base font-bold tracking-tight text-ink">AmHuman</span>
                        </Link>
                        <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-muted">
                            Proof of humanity for the AI agent era. One handle. One tap. Zero bots.
                        </p>
                    </div>

                    <div className="md:col-span-2">
                        <h4 className="font-heading text-xs font-semibold uppercase tracking-wider text-ink">Product</h4>
                        <div className="mt-4 flex flex-col gap-3">
                            {content.productLinks.map((link) => (
                                <Link key={link.href} href={link.href} className="text-sm text-ink-secondary transition-colors hover:text-ink" data-testid={link.label === 'Claim Handle' || link.label === 'Dashboard' || link.label === 'Vendor Dashboard' ? 'footer-claim-link' : undefined}>
                                    {link.label}
                                </Link>
                            ))}
                        </div>
                    </div>

                    <div className="md:col-span-2">
                        <h4 className="font-heading text-xs font-semibold uppercase tracking-wider text-ink">Businesses</h4>
                        <div className="mt-4 flex flex-col gap-3">
                            {content.businessLinks.map((link) => (
                                <Link key={link.href} href={link.href} className="text-sm text-ink-secondary transition-colors hover:text-ink" data-testid={link.label === 'For Businesses' ? 'footer-api-link' : undefined}>
                                    {link.label}
                                </Link>
                            ))}
                        </div>
                    </div>

                    <div className="md:col-span-2">
                        <h4 className="font-heading text-xs font-semibold uppercase tracking-wider text-ink">Support</h4>
                        <div className="mt-4 space-y-4">
                            {content.supportLinks.map((link, index) => (
                                <div key={link.href}>
                                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                        {index === 0 ? 'Email Us' : 'Call Us'}
                                    </p>
                                    <a href={link.href} className="mt-1 inline-flex text-sm text-ink-secondary transition-colors hover:text-ink">
                                        {link.label}
                                    </a>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="md:col-span-2">
                        <h4 className="font-heading text-xs font-semibold uppercase tracking-wider text-ink">Get Started</h4>
                        <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
                            {content.ctaBody}
                        </p>
                        <Link
                            href={content.ctaLink.href}
                            className="group mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand transition-colors hover:text-brand-dark"
                            data-testid="footer-get-started"
                        >
                            {content.ctaLink.label}
                            <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                        </Link>
                    </div>
                </div>

                <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-[#E5E5E5] pt-6 sm:flex-row">
                    <p className="text-xs text-ink-muted">
                        &copy; {new Date().getFullYear()} AmHuman. All rights reserved.
                    </p>
                    <div className="flex gap-6">
                        {content.bottomLinks.map((link) => (
                            <Link key={link.href} href={link.href} className="text-xs text-ink-muted transition-colors hover:text-ink">
                                {link.label}
                            </Link>
                        ))}
                    </div>
                </div>
            </div>
        </footer>
    );
}
