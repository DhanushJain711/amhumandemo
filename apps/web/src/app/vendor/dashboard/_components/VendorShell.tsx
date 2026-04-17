'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpenText, LogOut } from 'lucide-react';
import { Logo } from '@amhuman/ui';
import { useAuth } from '@/providers/AuthProvider';

export function VendorShell({ children }: { children: React.ReactNode }): React.JSX.Element {
    const { user, signOut } = useAuth();

    const initial = user?.user_metadata?.company_name?.[0]?.toUpperCase() || 'V';
    const companyName = user?.user_metadata?.company_name || 'Vendor Portal';

    return (
        <div className="app-page min-h-screen">
            <div className="grain-overlay" />
            <div className="app-page-shell">
                <nav className="sticky top-0 z-40 border-b border-[#E5E5E5] bg-white/75 backdrop-blur-xl">
                    <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
                        <div className="flex min-w-0 items-center gap-4">
                            <Link href="/">
                                <Logo size="sm" />
                            </Link>
                            <div className="hidden h-8 w-px bg-[#E5E5E5] sm:block" />
                            <div className="min-w-0">
                                <p className="font-heading text-base font-semibold text-ink">{companyName}</p>
                                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Developer dashboard</p>
                            </div>
                        </div>

                        <div className="flex items-center gap-3">
                            <Link
                                href="/vendor/docs"
                                className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] px-4 py-2 text-sm font-semibold text-ink-secondary transition-colors hover:border-brand/25 hover:text-brand"
                            >
                                <BookOpenText className="h-4 w-4" strokeWidth={1.6} />
                                Docs
                            </Link>
                            <div className="hidden h-10 w-10 items-center justify-center rounded-2xl bg-brand text-sm font-heading font-semibold text-white sm:flex">
                                {initial}
                            </div>
                            <button
                                onClick={signOut}
                                className="inline-flex items-center justify-center rounded-full border border-[#E5E5E5] p-2 text-ink-secondary transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                                title="Sign Out"
                            >
                                <LogOut className="h-4 w-4" strokeWidth={1.6} />
                            </button>
                        </div>
                    </div>
                </nav>

                <main className="mx-auto max-w-7xl px-6 py-10">
                    {children}
                </main>
            </div>
        </div>
    );
}
