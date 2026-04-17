import React from 'react';

export interface ChallengePromptProps {
    text: string;
    type: 'face' | 'voice' | 'palm';
    current: number;
    total: number;
    className?: string;
}

const typeConfig = {
    face: { icon: '👤', color: 'bg-sky-50 border-sky-200 text-sky-700' },
    voice: { icon: '🗣️', color: 'bg-amber-50 border-amber-200 text-amber-700' },
    palm: { icon: '🖐️', color: 'bg-green-50 border-green-200 text-green-700' },
};

export function ChallengePrompt({ text, type, current, total, className = '' }: ChallengePromptProps) {
    const { icon, color } = typeConfig[type];

    return (
        <div className={`${className}`}>
            {/* Progress bar */}
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>Challenge {current} of {total}</span>
                <span>{Math.round((current / total) * 100)}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full mb-4 overflow-hidden">
                <div
                    className="h-full bg-sky-500 rounded-full transition-all duration-500"
                    style={{ width: `${(current / total) * 100}%` }}
                />
            </div>

            {/* Challenge instruction */}
            <div className={`p-5 rounded-2xl border ${color}`}>
                <div className="flex items-center gap-3">
                    <span className="text-3xl">{icon}</span>
                    <p className="text-lg font-semibold">{text}</p>
                </div>
            </div>
        </div>
    );
}
