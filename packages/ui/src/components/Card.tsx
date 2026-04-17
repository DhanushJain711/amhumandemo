import React from 'react';

export interface CardProps {
    children: React.ReactNode;
    className?: string;
    padding?: 'none' | 'sm' | 'md' | 'lg';
    hover?: boolean;
}

export function Card({ children, className = '', padding = 'md', hover = false }: CardProps) {
    const paddings: Record<NonNullable<CardProps['padding']>, string> = {
        none: '',
        sm: 'p-4',
        md: 'p-6',
        lg: 'p-8',
    };

    return (
        <div
            className={`rounded-[2rem] border border-[#E5E5E5] bg-white ${paddings[padding]} ${
                hover ? 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_60px_rgba(15,23,42,0.08)]' : 'shadow-[0_8px_30px_rgba(0,0,0,0.04)]'
            } ${className}`}
        >
            {children}
        </div>
    );
}
