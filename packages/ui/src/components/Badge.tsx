import React from 'react';

export interface BadgeProps {
    children: React.ReactNode;
    variant?: 'verified' | 'pending' | 'denied' | 'expired' | 'info' | 'tier';
    className?: string;
}

export function Badge({ children, variant = 'info', className = '' }: BadgeProps) {
    const variants: Record<NonNullable<BadgeProps['variant']>, string> = {
        verified: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        pending: 'border-amber-200 bg-amber-50 text-amber-700',
        denied: 'border-red-200 bg-red-50 text-red-700',
        expired: 'border-slate-200 bg-slate-100 text-slate-600',
        info: 'border-brand/[0.15] bg-brand/[0.06] text-brand',
        tier: 'border-brand bg-brand text-white',
    };

    return (
        <span
            className={`inline-flex items-center rounded-full border px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] ${variants[variant]} ${className}`}
        >
            {children}
        </span>
    );
}
