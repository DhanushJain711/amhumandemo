import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
    size?: 'sm' | 'md' | 'lg';
    loading?: boolean;
}

export function Button({
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled,
    children,
    className = '',
    ...props
}: ButtonProps) {
    const baseStyles =
        'inline-flex items-center justify-center rounded-full font-heading font-semibold transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-brand/20';

    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
        primary: 'bg-brand text-white hover:bg-brand-dark hover:shadow-[0_8px_30px_rgba(37,99,235,0.22)]',
        secondary: 'border border-[#E5E5E5] bg-white text-ink hover:border-brand/30 hover:text-brand',
        ghost: 'bg-transparent text-brand hover:bg-brand/[0.06]',
        danger: 'bg-red-600 text-white hover:bg-red-700',
        success: 'bg-green-600 text-white hover:bg-green-700',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
        sm: 'px-4 py-2 text-sm',
        md: 'px-6 py-3 text-sm',
        lg: 'px-8 py-3.5 text-base',
    };

    return (
        <button
            className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${
                disabled || loading ? 'cursor-not-allowed opacity-55 shadow-none' : ''
            } ${className}`}
            disabled={disabled || loading}
            {...props}
        >
            {loading && (
                <svg className="-ml-1 mr-2 h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
            )}
            {children}
        </button>
    );
}
