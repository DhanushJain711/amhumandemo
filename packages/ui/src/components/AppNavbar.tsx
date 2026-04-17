import React from 'react';
import { Logo } from './Logo';

export interface NavbarProps {
    className?: string;
}

/**
 * Responsive top navigation. Renders Logo + nav links + CTAs.
 * This is a presentational component — actual Link imports are in the consumer (Next.js page).
 * Pass children for the nav items and CTA area.
 */
export function Navbar({ className = '' }: NavbarProps) {
    return (
        <nav className={`fixed top-0 w-full z-50 bg-white/80 backdrop-blur-lg border-b border-slate-200 ${className}`}>
            <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
                <Logo size="sm" />
                {/* Nav links and CTAs are placed inline in the page for proper Next.js Link handling */}
            </div>
        </nav>
    );
}
