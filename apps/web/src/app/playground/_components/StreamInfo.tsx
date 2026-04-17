'use client';

import React from 'react';

interface StreamInfoProps {
    label: string;
    active: boolean;
    details: Record<string, string | number | boolean | null | undefined>;
}

export function StreamInfo({ label, active, details }: StreamInfoProps): React.JSX.Element {
    return (
        <div className="rounded-lg bg-gray-800/50 border border-gray-700/50 p-3">
            <div className="flex items-center gap-2 mb-2">
                <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-emerald-400 animate-pulse' : 'bg-gray-600'}`} />
                <span className="text-xs font-medium text-gray-400 uppercase tracking-wide">{label}</span>
            </div>
            <div className="space-y-1">
                {Object.entries(details).map(([key, value]) => (
                    <div key={key} className="flex items-center justify-between text-xs">
                        <span className="text-gray-500">{key}</span>
                        <span className="text-gray-300 font-mono">{value?.toString() ?? '—'}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}
