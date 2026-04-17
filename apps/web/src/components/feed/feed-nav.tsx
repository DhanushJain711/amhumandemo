'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Button, Logo } from '@amhuman/ui';

interface FeedNavProps {
    handle: string;
    onLogout: () => void;
}

export function FeedNav({ handle, onLogout }: FeedNavProps) {
    const pathname = usePathname();
    const router = useRouter();
    const profileHref = `/feed/profile/${handle}`;

    function isActive(href: string): boolean {
        return pathname === href;
    }

    return (
        <header className="sticky top-0 z-30 border-b border-sky-100/80 bg-white/90 backdrop-blur">
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
                <div className="flex items-center gap-4">
                    <Link href="/feed" className="shrink-0">
                        <Logo size="sm" />
                    </Link>
                    <nav className="flex items-center gap-2 rounded-full bg-sky-50 p-1">
                        <Link
                            href="/feed"
                            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                                isActive('/feed') ? 'bg-white text-sky-900 shadow-sm' : 'text-sky-700 hover:text-sky-900'
                            }`}
                        >
                            Feed
                        </Link>
                        <Link
                            href={profileHref}
                            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                                pathname?.startsWith('/feed/profile/')
                                    ? 'bg-white text-sky-900 shadow-sm'
                                    : 'text-sky-700 hover:text-sky-900'
                            }`}
                        >
                            @{handle}
                        </Link>
                    </nav>
                </div>

                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        onLogout();
                        router.replace('/feed/login');
                    }}
                >
                    Log out
                </Button>
            </div>
        </header>
    );
}
