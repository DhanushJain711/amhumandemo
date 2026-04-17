'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const panels = [
    { href: '/playground', label: 'Overview', icon: '🏠' },
    { href: '/playground/face', label: 'Face', icon: '👤' },
    { href: '/playground/voice', label: 'Voice', icon: '🗣️' },
    { href: '/playground/palm', label: 'Palm', icon: '🖐️' },
    { href: '/playground/sensors', label: 'Sensors', icon: '📱' },
    { href: '/playground/challenge', label: 'Challenge', icon: '🎲' },
    { href: '/playground/test', label: 'Test', icon: '🛡️', separator: true },
] as const;

export function PlaygroundNav(): React.JSX.Element {
    const pathname = usePathname();

    return (
        <>
            {/* Top Bar */}
            <header className="fixed top-0 w-full z-50 border-b border-gray-800/50 bg-[#0a0a0a]/90 backdrop-blur-xl">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <Link href="/" className="text-emerald-400 font-bold text-lg hidden sm:block">
                            IAH
                        </Link>
                        <span className="text-gray-600 hidden sm:block">/</span>
                        <h1 className="text-sm sm:text-base font-semibold text-gray-200">Biometric Playground</h1>
                    </div>
                    <span className="px-2 py-1 bg-amber-500/10 text-amber-400 text-xs font-medium rounded border border-amber-500/20">
                        ⚠️ Dev Only
                    </span>
                </div>
            </header>

            {/* Sidebar — desktop */}
            <aside className="hidden md:flex flex-col w-56 fixed top-14 bottom-0 border-r border-gray-800/50 bg-[#0a0a0a] p-4 z-40">
                <nav className="space-y-1">
                    {panels.map((panel) => {
                        const isActive = pathname === panel.href;
                        return (
                            <React.Fragment key={panel.href}>
                                {'separator' in panel && panel.separator && (
                                    <div className="border-t border-gray-800/50 my-2" />
                                )}
                                <Link
                                    href={panel.href}
                                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${isActive
                                            ? 'bg-gray-800 text-white font-medium'
                                            : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
                                        }`}
                                >
                                    <span className="text-base">{panel.icon}</span>
                                    <span>{panel.label}</span>
                                </Link>
                            </React.Fragment>
                        );
                    })}
                </nav>
            </aside>

            {/* Mobile nav bar */}
            <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-gray-800/50 bg-[#0a0a0a]/90 backdrop-blur-xl px-2 py-1.5 flex justify-around">
                {panels.map((panel) => {
                    const isActive = pathname === panel.href;
                    return (
                        <React.Fragment key={panel.href}>
                            {'separator' in panel && panel.separator && (
                                <div className="w-px bg-gray-800/50 my-1" />
                            )}
                            <Link
                                href={panel.href}
                                className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-xs transition-colors ${isActive ? 'text-emerald-400' : 'text-gray-500'
                                    }`}
                            >
                                <span className="text-lg">{panel.icon}</span>
                                <span>{panel.label}</span>
                            </Link>
                        </React.Fragment>
                    );
                })}
            </nav>
        </>
    );
}
