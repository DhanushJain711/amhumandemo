'use client';

import React, { useState } from 'react';
import { CopyButton } from './CopyButton';

export interface CodeTab {
    label: string;
    language: string;
    code: string;
}

export interface CodeTabsProps {
    tabs: CodeTab[];
    className?: string;
}

export function CodeTabs({ tabs, className = '' }: CodeTabsProps) {
    const [activeIndex, setActiveIndex] = useState(0);
    const activeTab = tabs[activeIndex];

    if (!activeTab) return null;

    return (
        <div className={`overflow-hidden rounded-[1.5rem] bg-[#0a0a0a] ${className}`}>
            <div className="flex items-center justify-between border-b border-white/10">
                <div className="flex flex-wrap">
                    {tabs.map((tab, index) => (
                        <button
                            key={tab.label}
                            onClick={() => setActiveIndex(index)}
                            className={`px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] transition-colors ${
                                index === activeIndex
                                    ? 'bg-white/5 text-white'
                                    : 'text-sky-200 hover:text-white'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
                <div className="pr-3">
                    <CopyButton text={activeTab.code} />
                </div>
            </div>
            <pre className="overflow-x-auto p-4 text-sm leading-relaxed text-sky-50 md:p-6">
                <code>{activeTab.code}</code>
            </pre>
        </div>
    );
}
