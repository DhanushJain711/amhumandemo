'use client';

import { FeedLoginPanel } from '@/components/feed/feed-login-panel';
import type { FeedUser } from '@/lib/feed-api';

interface FeedSessionExpiredOverlayProps {
    defaultHandle?: string;
    onSuccess: (payload: { token: string; user: FeedUser }) => void | Promise<void>;
}

export function FeedSessionExpiredOverlay({
    defaultHandle,
    onSuccess,
}: FeedSessionExpiredOverlayProps) {
    return (
        <div className="absolute inset-0 z-40 flex items-start justify-center bg-[rgba(248,250,252,0.82)] px-4 py-8 backdrop-blur-sm sm:items-center">
            <div className="w-full max-w-lg">
                <FeedLoginPanel
                    inline
                    defaultHandle={defaultHandle}
                    title="Session expired. Verify to keep posting."
                    subtitle="Confirm a fresh ping on your phone to restore your posting session without leaving this page."
                    submitLabel="Verify session"
                    onSuccess={onSuccess}
                />
            </div>
        </div>
    );
}
