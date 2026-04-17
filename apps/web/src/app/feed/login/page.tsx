'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { FeedLoginPanel } from '@/components/feed/feed-login-panel';
import { useFeedSession } from '@/lib/use-feed-session';

export default function FeedLoginPage() {
    const router = useRouter();
    const session = useFeedSession();

    useEffect(() => {
        if (session.ready && session.isAuthenticated) {
            router.replace('/feed');
        }
    }, [router, session.isAuthenticated, session.ready]);

    return (
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-10">
            <Link
                href="/"
                className="mb-8 inline-flex items-center gap-2 text-sm text-ink-muted transition-colors hover:text-ink"
            >
                <ArrowLeft className="h-4 w-4" />
                Back to home
            </Link>

            <FeedLoginPanel
                title="Sign in to the social feed"
                subtitle="Use your handle and a device ping to access the feed. No password entry here."
                onSuccess={() => {
                    router.replace('/feed');
                }}
            />
        </div>
    );
}
