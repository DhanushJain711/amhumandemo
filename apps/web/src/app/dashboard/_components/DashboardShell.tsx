'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, User, CheckCircle, LogOut } from 'lucide-react';
import { Logo } from '@amhuman/ui';
import { useAuth } from '@/providers/AuthProvider';

export function DashboardShell({ children }: { children: React.ReactNode }): React.JSX.Element {
    const pathname = usePathname();
    const { user, signOut } = useAuth();

    const initial = user?.email?.[0]?.toUpperCase() || 'U';
    const claimedHandle =
        typeof user?.user_metadata?.handle === 'string' && user.user_metadata.handle.trim().length > 0
            ? user.user_metadata.handle.trim()
            : null;
    const handle = user?.user_metadata?.handle || user?.email || 'user';
    const navItems = [
        { label: 'Dashboard', icon: Home, href: '/dashboard' },
        ...(claimedHandle ? [{ label: 'Public Profile', icon: User, href: `/@${claimedHandle}` }] : []),
        { label: 'How It Works', icon: CheckCircle, href: '/how-it-works' },
    ];

    return (
        <div className="app-page min-h-screen">
            <div className="grain-overlay" />
            <div className="app-page-shell flex min-h-screen">
                <aside className="hidden w-80 border-r border-[#E5E5E5] bg-white/70 px-6 py-8 backdrop-blur-xl lg:flex lg:flex-col">
                    <Link href="/" className="mb-10">
                        <Logo size="md" />
                    </Link>

                    <div className="mb-6 rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.82)] p-5">
                        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Verified profile</p>
                        <div className="mt-4 flex items-center gap-3">
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-lg font-heading font-semibold text-white">
                                {initial}
                            </div>
                            <div className="min-w-0">
                                <p className="truncate font-heading text-lg font-semibold text-ink">@{handle}</p>
                                <p className="text-sm text-ink-secondary">Human dashboard</p>
                            </div>
                        </div>
                    </div>

                    <nav className="flex-1 space-y-2">
                        {navItems.map((item) => {
                            const isActive = pathname === item.href;
                            return (
                                <Link key={item.href} href={item.href}>
                                    <div
                                        className={`flex items-center gap-3 rounded-[1.25rem] px-4 py-3 text-sm font-medium transition-all ${
                                            isActive
                                                ? 'bg-brand/[0.08] text-brand'
                                                : 'text-ink-secondary hover:bg-white hover:text-ink'
                                        }`}
                                    >
                                        <item.icon className="h-5 w-5" strokeWidth={1.6} />
                                        {item.label}
                                    </div>
                                </Link>
                            );
                        })}
                    </nav>

                    <button
                        onClick={signOut}
                        className="mt-6 inline-flex items-center justify-center gap-2 rounded-full border border-[#E5E5E5] px-5 py-3 text-sm font-semibold text-ink-secondary transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                        <LogOut className="h-4 w-4" strokeWidth={1.6} />
                        Sign Out
                    </button>
                </aside>

                <main className="min-w-0 flex-1">
                    <div className="mx-auto max-w-7xl px-6 py-6 lg:px-10">
                        <div className="mb-6 flex items-center justify-between rounded-[1.5rem] border border-[#E5E5E5] bg-white/70 px-4 py-4 backdrop-blur-xl lg:hidden">
                            <Link href="/">
                                <Logo size="sm" />
                            </Link>
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand text-sm font-heading font-semibold text-white">
                                    {initial}
                                </div>
                                <button
                                    onClick={signOut}
                                    className="inline-flex items-center justify-center rounded-full border border-[#E5E5E5] p-2 text-ink-secondary transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                                >
                                    <LogOut className="h-4 w-4" strokeWidth={1.6} />
                                </button>
                            </div>
                        </div>

                        {children}
                    </div>
                </main>
            </div>
        </div>
    );
}
