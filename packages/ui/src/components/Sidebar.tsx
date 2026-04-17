import React from 'react';
import { Logo } from './Logo';
import { Home, Bell, Settings, HelpCircle } from 'lucide-react';

export interface SidebarProps {
    handle?: string;
    activePath?: string;
    className?: string;
    /** Render prop for navigation links – receives (href, children, isActive) */
    renderLink?: (href: string, children: React.ReactNode, isActive: boolean) => React.ReactNode;
}

const navItems = [
    { label: 'Dashboard', icon: Home, href: '/dashboard' },
    { label: 'Ping History', icon: Bell, href: '/dashboard/pings' },
    { label: 'Settings', icon: Settings, href: '/dashboard/settings' },
    { label: 'Help', icon: HelpCircle, href: '/dashboard/help' },
];

export function Sidebar({ handle, activePath = '/dashboard', className = '', renderLink }: SidebarProps) {
    return (
        <aside className={`w-64 bg-white border-r border-slate-200 min-h-screen flex flex-col ${className}`}>
            <div className="p-6 border-b border-slate-200">
                <Logo size="sm" />
            </div>

            <nav className="flex-1 p-4 space-y-1">
                {navItems.map((item) => {
                    const isActive = activePath === item.href;
                    const content = (
                        <div
                            className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${isActive
                                    ? 'bg-sky-50 text-sky-700'
                                    : 'text-slate-500 hover:bg-slate-50 hover:text-sky-900'
                                }`}
                        >
                            <item.icon className="w-5 h-5" strokeWidth={1.5} />
                            {item.label}
                        </div>
                    );

                    return renderLink ? (
                        <React.Fragment key={item.href}>
                            {renderLink(item.href, content, isActive)}
                        </React.Fragment>
                    ) : (
                        <a key={item.href} href={item.href}>{content}</a>
                    );
                })}
            </nav>

            {handle && (
                <div className="p-4 border-t border-slate-200">
                    <div className="flex items-center gap-3 px-3 py-2">
                        <div className="w-8 h-8 rounded-full bg-sky-500 flex items-center justify-center text-white text-sm font-bold">
                            {handle[0]?.toUpperCase()}
                        </div>
                        <div>
                            <p className="text-sm font-medium text-sky-900">@{handle}</p>
                            <p className="text-xs text-slate-400">Verified Human</p>
                        </div>
                    </div>
                </div>
            )}
        </aside>
    );
}
