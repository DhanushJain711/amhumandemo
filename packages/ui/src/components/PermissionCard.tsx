import React from 'react';

export interface PermissionCardProps {
    type: 'camera' | 'mic';
    status: 'granted' | 'required' | 'denied';
    onGrant?: () => void;
    className?: string;
}

const config = {
    camera: {
        label: 'Camera',
        description: 'Required for face liveness and palm verification',
        icon: '📷',
    },
    mic: {
        label: 'Microphone',
        description: 'Required for voice verification',
        icon: '🎤',
    },
};

export function PermissionCard({ type, status, onGrant, className = '' }: PermissionCardProps) {
    const { label, description, icon } = config[type];

    return (
        <div className={`flex flex-col gap-4 rounded-[1.5rem] border border-[#E5E5E5] bg-white px-5 py-4 shadow-[0_8px_24px_rgba(15,23,42,0.03)] sm:flex-row sm:items-center sm:justify-between ${className}`}>
            <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/[0.08] text-2xl">{icon}</div>
                <div>
                    <p className="font-heading text-base font-semibold text-ink">{label}</p>
                    <p className="text-sm text-ink-secondary">{description}</p>
                </div>
            </div>

            {status === 'granted' ? (
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
                    Granted
                </span>
            ) : status === 'denied' ? (
                <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-red-700">
                    Denied
                </span>
            ) : (
                <button
                    onClick={onGrant}
                    className="inline-flex items-center justify-center rounded-full bg-brand px-5 py-2.5 font-heading text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
                >
                    Grant Access
                </button>
            )}
        </div>
    );
}
