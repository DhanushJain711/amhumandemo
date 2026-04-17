import React from 'react';

export interface StatCardProps {
    label: string;
    value: string | number;
    icon?: React.ReactNode;
    className?: string;
}

export function StatCard({ label, value, icon, className = '' }: StatCardProps) {
    return (
        <div className={`rounded-[1.5rem] border border-[#E5E5E5] bg-white p-5 shadow-[0_8px_24px_rgba(15,23,42,0.04)] ${className}`}>
            <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">{label}</span>
                {icon && <span className="text-brand">{icon}</span>}
            </div>
            <p className="font-heading text-3xl font-semibold tracking-tight text-ink">{value}</p>
        </div>
    );
}
