import React from 'react';
import { Badge } from './Badge';

export interface PricingCardProps {
    tier: string;
    price: string;
    period?: string;
    features: string[];
    cta: string;
    highlighted?: boolean;
    badge?: string;
    onCta?: () => void;
    className?: string;
}

export function PricingCard({
    tier,
    price,
    period = '/mo',
    features,
    cta,
    highlighted = false,
    badge,
    onCta,
    className = '',
}: PricingCardProps) {
    return (
        <div
            className={`relative rounded-2xl border p-6 flex flex-col ${highlighted
                    ? 'border-sky-500 shadow-md bg-white scale-[1.02]'
                    : 'border-slate-200 bg-white shadow-sm'
                } ${className}`}
        >
            {badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge variant="tier">{badge}</Badge>
                </div>
            )}
            <h3 className="text-lg font-bold text-sky-900 mb-2">{tier}</h3>
            <div className="mb-4">
                <span className="text-3xl font-bold text-sky-900">{price}</span>
                {price !== 'Custom' && <span className="text-slate-500 text-sm">{period}</span>}
            </div>
            <ul className="space-y-2 mb-6 flex-1">
                {features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-600">
                        <span className="text-sky-500 mt-0.5">✓</span>
                        {f}
                    </li>
                ))}
            </ul>
            <button
                onClick={onCta}
                className={`w-full py-3 rounded-xl font-semibold text-sm transition-all duration-200 ${highlighted
                        ? 'bg-sky-500 text-white hover:bg-sky-600'
                        : 'bg-white border border-slate-200 text-sky-900 hover:border-sky-400'
                    }`}
            >
                {cta}
            </button>
        </div>
    );
}
