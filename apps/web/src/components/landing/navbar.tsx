'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { resolveNavbarActions, usePublicViewerContext } from '@/lib/public-cta';
import { useAuth } from '@/providers/AuthProvider';
import { AnimatedLogo } from './animated-logo';

export function Navbar() {
    const [scrolled, setScrolled] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [isSigningOut, setIsSigningOut] = useState(false);
    const pathname = usePathname();
    const isHome = pathname === '/';
    const { signOut } = useAuth();
    const viewerContext = usePublicViewerContext();
    const actions = resolveNavbarActions(viewerContext, pathname);

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const scrollToSection = (id: string) => {
        setMenuOpen(false);
        if (!isHome) return;
        const el = document.getElementById(id);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth' });
        }
    };

    const handleSignOut = async () => {
        try {
            setIsSigningOut(true);
            setMenuOpen(false);
            await signOut();
        } finally {
            setIsSigningOut(false);
        }
    };

    return (
        <motion.nav
            data-testid="navbar"
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
                scrolled ? 'glass shadow-[0_2px_10px_rgba(0,0,0,0.03)]' : 'bg-transparent'
            }`}
        >
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 md:px-12">
                <Link href="/" className="group flex items-center gap-2.5" data-testid="nav-home-link">
                    <AnimatedLogo size={28} />
                    <span className="font-heading text-lg font-bold tracking-tight text-ink">AmHuman</span>
                </Link>

                <div className="hidden items-center gap-10 md:flex">
                    {isHome && (
                        <>
                            <button
                                onClick={() => scrollToSection('how-it-works')}
                                className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
                                data-testid="nav-how-it-works"
                            >
                                How It Works
                            </button>
                            <button
                                onClick={() => scrollToSection('use-cases')}
                                className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
                                data-testid="nav-use-cases"
                            >
                                Use Cases
                            </button>
                            <button
                                onClick={() => scrollToSection('privacy')}
                                className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
                                data-testid="nav-privacy"
                            >
                                Privacy
                            </button>
                        </>
                    )}
                </div>

                <div className="hidden items-center gap-4 md:flex">
                    {actions.auth && (
                        <Link
                            href={actions.auth.href}
                            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
                            data-testid="nav-login-link"
                        >
                            {actions.auth.label}
                        </Link>
                    )}
                    <Link
                        href={actions.secondary.href}
                        className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
                        data-testid="nav-vendor-link"
                    >
                        {actions.secondary.label}
                    </Link>
                    {actions.showSignOut && (
                        <button
                            type="button"
                            onClick={handleSignOut}
                            disabled={isSigningOut}
                            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
                            data-testid="nav-sign-out"
                        >
                            {isSigningOut ? 'Signing out...' : 'Sign Out'}
                        </button>
                    )}
                    <Link
                        href={actions.primary.href}
                        className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
                        data-testid="nav-claim-handle"
                    >
                        {actions.primary.label}
                        <ArrowRight size={14} />
                    </Link>
                </div>

                <button
                    onClick={() => setMenuOpen((value) => !value)}
                    className="flex flex-col gap-1.5 p-2 md:hidden"
                    data-testid="nav-mobile-menu"
                >
                    <motion.span
                        animate={menuOpen ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
                        className="block h-0.5 w-5 bg-ink"
                    />
                    <motion.span
                        animate={menuOpen ? { opacity: 0 } : { opacity: 1 }}
                        className="block h-0.5 w-5 bg-ink"
                    />
                    <motion.span
                        animate={menuOpen ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
                        className="block h-0.5 w-5 bg-ink"
                    />
                </button>
            </div>

            <AnimatePresence>
                {menuOpen && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="glass overflow-hidden md:hidden"
                        data-testid="nav-mobile-menu-panel"
                    >
                        <div className="flex flex-col gap-4 px-6 py-6">
                            {isHome && (
                                <>
                                    <button
                                        onClick={() => scrollToSection('how-it-works')}
                                        className="text-left text-sm font-medium text-ink-secondary"
                                    >
                                        How It Works
                                    </button>
                                    <button
                                        onClick={() => scrollToSection('use-cases')}
                                        className="text-left text-sm font-medium text-ink-secondary"
                                    >
                                        Use Cases
                                    </button>
                                    <button
                                        onClick={() => scrollToSection('privacy')}
                                        className="text-left text-sm font-medium text-ink-secondary"
                                    >
                                        Privacy
                                    </button>
                                </>
                            )}
                            {actions.auth && (
                                <Link
                                    href={actions.auth.href}
                                    onClick={() => setMenuOpen(false)}
                                    className="text-sm font-medium text-ink-secondary"
                                >
                                    {actions.auth.label}
                                </Link>
                            )}
                            <Link
                                href={actions.secondary.href}
                                onClick={() => setMenuOpen(false)}
                                className="text-sm font-medium text-ink-secondary"
                            >
                                {actions.secondary.label}
                            </Link>
                            {actions.showSignOut && (
                                <button
                                    type="button"
                                    onClick={handleSignOut}
                                    disabled={isSigningOut}
                                    className="text-left text-sm font-medium text-ink-secondary disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {isSigningOut ? 'Signing out...' : 'Sign Out'}
                                </button>
                            )}
                            <Link
                                href={actions.primary.href}
                                onClick={() => setMenuOpen(false)}
                                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white"
                            >
                                {actions.primary.label}
                                <ArrowRight size={14} />
                            </Link>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.nav>
    );
}
