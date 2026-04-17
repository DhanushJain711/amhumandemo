'use client';

export function Logo({ size = 32, className = '' }: { size?: number; className?: string }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 100 100"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={`text-brand ${className}`}
            data-testid="amhuman-logo"
        >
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
    );
}
