import React from 'react';
import { Badge } from './Badge';

export interface PingCardAction {
    label: string;
    onClick?: () => void;
    variant?: 'primary' | 'secondary';
    loading?: boolean;
    loadingLabel?: string;
    disabled?: boolean;
}

export interface PingCardProps {
    vendorName: string;
    purpose: string;
    status: 'approved' | 'denied' | 'expired' | 'pending';
    timestamp: string;
    responseTime?: string;
    className?: string;
    actions?: PingCardAction[];
    footerMessage?: string | null;
}

const statusConfig: Record<PingCardProps['status'], { variant: 'verified' | 'denied' | 'expired' | 'pending'; label: string }> = {
    approved: { variant: 'verified', label: 'Approved' },
    denied: { variant: 'denied', label: 'Denied' },
    expired: { variant: 'expired', label: 'Expired' },
    pending: { variant: 'pending', label: 'Pending' },
};

export function PingCard({
    vendorName,
    purpose,
    status,
    timestamp,
    responseTime,
    className = '',
    actions,
    footerMessage,
}: PingCardProps) {
    const { variant, label } = statusConfig[status];
    const hasActions = Array.isArray(actions) && actions.length > 0;

    return (
        <div
            className={`flex flex-col gap-4 rounded-[1.5rem] border border-[#E5E5E5] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.03)] ${className}`}
        >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand/[0.08] font-heading text-sm font-semibold text-brand">
                        {vendorName[0]}
                    </div>
                    <div className="min-w-0">
                        <p className="font-heading text-base font-semibold text-ink">{vendorName}</p>
                        <p className="truncate text-sm text-ink-secondary">{purpose}</p>
                    </div>
                </div>

                <div className="flex flex-col gap-2 sm:items-end">
                    <Badge variant={variant}>{label}</Badge>
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">
                        {timestamp}{responseTime ? ` • ${responseTime}` : ''}
                    </p>
                </div>
            </div>

            {hasActions && (
                <div className="flex flex-wrap gap-3">
                    {actions?.map((action) => {
                        const isLoading = action.loading ?? false;
                        const isDisabled = action.disabled ?? isLoading;
                        const labelText = isLoading && action.loadingLabel ? action.loadingLabel : action.label;

                        if (action.variant === 'primary' || action.variant === undefined) {
                            return (
                                <button
                                    key={action.label}
                                    type="button"
                                    className="btn-primary"
                                    disabled={isDisabled}
                                    onClick={isDisabled ? undefined : action.onClick}
                                >
                                    {labelText}
                                </button>
                            );
                        }

                        return (
                            <button
                                key={action.label}
                                type="button"
                                className="inline-flex items-center justify-center rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 font-heading text-sm font-semibold text-ink transition-colors hover:bg-[rgba(15,23,42,0.03)] disabled:cursor-not-allowed disabled:opacity-60"
                                disabled={isDisabled}
                                onClick={isDisabled ? undefined : action.onClick}
                            >
                                {labelText}
                            </button>
                        );
                    })}
                </div>
            )}

            {footerMessage && (
                <p className="text-sm text-red-600">{footerMessage}</p>
            )}
        </div>
    );
}
