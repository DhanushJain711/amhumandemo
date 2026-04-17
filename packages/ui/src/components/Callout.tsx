import React from 'react';

export interface CalloutProps {
    children: React.ReactNode;
    variant?: 'info' | 'tip' | 'warning' | 'important';
    title?: string;
    className?: string;
}

const variantStyles: Record<string, { bg: string; border: string; icon: string; title: string }> = {
    info: {
        bg: 'bg-sky-50',
        border: 'border-sky-200',
        icon: 'text-sky-500',
        title: 'text-sky-900',
    },
    tip: {
        bg: 'bg-green-50',
        border: 'border-green-200',
        icon: 'text-green-500',
        title: 'text-green-900',
    },
    warning: {
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        icon: 'text-amber-500',
        title: 'text-amber-900',
    },
    important: {
        bg: 'bg-violet-50',
        border: 'border-violet-200',
        icon: 'text-violet-500',
        title: 'text-violet-900',
    },
};

const icons: Record<string, React.ReactNode> = {
    info: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
        </svg>
    ),
    tip: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
        </svg>
    ),
    warning: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
        </svg>
    ),
    important: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
        </svg>
    ),
};

export function Callout({ children, variant = 'info', title, className = '' }: CalloutProps) {
    const style = variantStyles[variant] ?? variantStyles.info!;
    const bg = style?.bg ?? 'bg-sky-50';
    const border = style?.border ?? 'border-sky-200';
    const iconColor = style?.icon ?? 'text-sky-500';
    const titleColor = style?.title ?? 'text-sky-900';

    return (
        <div className={`rounded-xl border ${bg} ${border} p-4 ${className}`}>
            <div className="flex gap-3">
                <div className={`shrink-0 mt-0.5 ${iconColor}`}>
                    {icons[variant]}
                </div>
                <div className="min-w-0">
                    {title && (
                        <p className={`text-sm font-semibold ${titleColor} mb-1`}>{title}</p>
                    )}
                    <div className="text-sm text-slate-600 [&>p]:mb-2 [&>p:last-child]:mb-0">
                        {children}
                    </div>
                </div>
            </div>
        </div>
    );
}
