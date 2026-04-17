'use client';

import React from 'react';

export type PermissionState = 'prompt' | 'granted' | 'denied';

interface PermissionStatusProps {
    label: string;
    state: PermissionState;
    onRequest?: () => void;
}

const stateConfig: Record<PermissionState, { color: string; bg: string; text: string }> = {
    prompt: { color: 'bg-gray-500', bg: 'bg-gray-500/10', text: 'Not Requested' },
    granted: { color: 'bg-emerald-400', bg: 'bg-emerald-500/10', text: 'Granted' },
    denied: { color: 'bg-red-400', bg: 'bg-red-500/10', text: 'Denied' },
};

export function PermissionStatus({ label, state, onRequest }: PermissionStatusProps): React.JSX.Element {
    const config = stateConfig[state];

    return (
        <div className="flex items-center justify-between py-2">
            <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${config.color}`} />
                <span className="text-sm text-gray-300">{label}</span>
            </div>
            <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${config.bg} ${state === 'granted' ? 'text-emerald-400' : state === 'denied' ? 'text-red-400' : 'text-gray-400'}`}>
                    {config.text}
                </span>
                {state === 'denied' && onRequest && (
                    <button onClick={onRequest} className="text-xs text-blue-400 hover:text-blue-300">
                        Retry
                    </button>
                )}
            </div>
        </div>
    );
}
