'use client';

import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { CountdownRing } from './CountdownRing';
import { Badge } from './Badge';

export interface ApprovalCardProps {
    vendorName: string;
    purpose: string;
    handle: string;
    seconds?: number;
    cooldownRemaining?: number;
    onApprove: () => void;
    onDeny: () => void;
    onExpire?: () => void;
    loading?: boolean;
    className?: string;
}

export function ApprovalCard({
    vendorName,
    purpose,
    handle,
    seconds = 90,
    cooldownRemaining,
    onApprove,
    onDeny,
    onExpire,
    loading = false,
    className = '',
}: ApprovalCardProps) {
    const hasCooldown = cooldownRemaining !== undefined && cooldownRemaining > 0;
    const cooldownMin = hasCooldown ? Math.floor(cooldownRemaining / 60) : 0;
    const cooldownSec = hasCooldown ? cooldownRemaining % 60 : 0;

    return (
        <div className={`rounded-[2rem] border border-[#E5E5E5] bg-white p-8 shadow-[0_12px_40px_rgba(15,23,42,0.08)] ${className}`}>
            <div className="mb-6 text-center">
                <Badge variant="info">Verification Request</Badge>
            </div>

            <div className="mb-6 text-center">
                <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-brand/[0.08] font-heading text-2xl font-semibold text-brand">
                    {vendorName[0]}
                </div>
                <h2 className="font-heading text-2xl font-semibold tracking-tight text-ink">{vendorName}</h2>
                <p className="mt-1 text-sm text-ink-secondary">{purpose}</p>
            </div>

            <div className="mb-6 rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.8)] px-4 py-3 text-center">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Verifying as</p>
                <p className="mt-2 font-heading text-lg font-semibold text-ink">
                    <span className="text-brand">@</span>{handle || 'your-handle'}
                </p>
            </div>

            <div className="mb-6 flex justify-center">
                <CountdownRing seconds={seconds} onExpire={onExpire} size={100} />
            </div>

            <div className="flex gap-3">
                <button
                    onClick={onDeny}
                    disabled={loading}
                    className="flex flex-[2] items-center justify-center gap-2 rounded-full border border-red-200 px-4 py-3.5 font-heading text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                >
                    <X className="h-4 w-4" strokeWidth={1.6} />
                    Deny
                </button>
                <button
                    onClick={onApprove}
                    disabled={loading || hasCooldown}
                    className="flex flex-[3] items-center justify-center gap-2 rounded-full bg-brand px-4 py-3.5 font-heading text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.6} />
                    {hasCooldown
                        ? `Available in ${cooldownMin}:${String(cooldownSec).padStart(2, '0')}`
                        : 'Approve'}
                </button>
            </div>
        </div>
    );
}
