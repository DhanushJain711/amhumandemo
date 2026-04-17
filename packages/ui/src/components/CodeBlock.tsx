'use client';

import React from 'react';
import { CopyButton } from './CopyButton';

export interface CodeBlockProps {
    children: string;
    language?: string;
    className?: string;
    copyable?: boolean;
}

export function CodeBlock({ children, language, className = '', copyable = true }: CodeBlockProps) {
    return (
        <div className={`overflow-hidden rounded-[1.5rem] bg-[#0a0a0a] ${className}`}>
            {(language || copyable) && (
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <div className="flex items-center gap-3">
                        <div className="flex gap-1.5">
                            <div className="h-3 w-3 rounded-full bg-red-400/70" />
                            <div className="h-3 w-3 rounded-full bg-amber-400/70" />
                            <div className="h-3 w-3 rounded-full bg-green-400/70" />
                        </div>
                        {language && (
                            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-sky-200">{language}</span>
                        )}
                    </div>
                    {copyable && <CopyButton text={children} />}
                </div>
            )}
            <pre className="overflow-x-auto p-4 text-sm leading-relaxed text-sky-50 md:p-6">
                <code>{children}</code>
            </pre>
        </div>
    );
}
