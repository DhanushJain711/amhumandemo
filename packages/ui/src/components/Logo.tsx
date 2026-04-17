import React from 'react';

export interface LogoProps {
    size?: 'sm' | 'md' | 'lg' | 'xl';
    className?: string;
}

const sizeConfig: Record<NonNullable<LogoProps['size']>, { icon: string; text: string; gap: string }> = {
    sm: { icon: 'h-6 w-6', text: 'text-base', gap: 'gap-2' },
    md: { icon: 'h-7 w-7', text: 'text-lg', gap: 'gap-2.5' },
    lg: { icon: 'h-10 w-10', text: 'text-2xl', gap: 'gap-3' },
    xl: { icon: 'h-14 w-14', text: 'text-4xl', gap: 'gap-4' },
};

export function Logo({ size = 'sm', className = '' }: LogoProps) {
    const config = sizeConfig[size];

    return (
        <span className={`inline-flex items-center ${config.gap} ${className}`}>
            <span className={`inline-flex items-center justify-center text-brand ${config.icon}`}>
                <svg viewBox="0 0 100 100" fill="none" className="h-full w-full">
                    <path
                        d="M 50 90
                           L 20 60
                           A 21.213 21.213 0 0 1 50 30
                           A 21.213 21.213 0 0 1 78.97 29.03
                           L 50 58
                           L 33.5 41.5
                           L 26.5 48.5
                           L 50 72
                           L 84.75 37.25
                           A 21.213 21.213 0 0 1 80 60
                           Z"
                        fill="currentColor"
                    />
                </svg>
            </span>
            <span className={`font-heading font-bold tracking-tight text-ink ${config.text}`}>AmHuman</span>
        </span>
    );
}
