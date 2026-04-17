'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@amhuman/ui';
import { RefreshCcw } from 'lucide-react';
import { FeedComposeCard } from '@/components/feed/feed-compose-card';
import { FeedNav } from '@/components/feed/feed-nav';
import { FeedPostCard } from '@/components/feed/feed-post-card';
import { FeedSessionExpiredOverlay } from '@/components/feed/feed-session-expired-overlay';
import type { FeedPost } from '@/lib/feed-api';
import { useFeedPosts } from '@/lib/use-feed-posts';
import { useFeedSession } from '@/lib/use-feed-session';
import { useRouter } from 'next/navigation';

export default function FeedPage() {
    const router = useRouter();
    const session = useFeedSession();
    const feed = useFeedPosts({
        enabled: session.ready && (session.isAuthenticated || session.isExpired),
        onAuthExpired: session.expireSession,
    });
    const [replyTarget, setReplyTarget] = useState<FeedPost | null>(null);
    const [openReplyThreads, setOpenReplyThreads] = useState<string[]>([]);
    const navHandle = session.profile?.handle ?? session.lastKnownHandle;
    const showNav = navHandle.length > 0;

    useEffect(() => {
        if (session.ready && !session.isAuthenticated && !session.isExpired) {
            router.replace('/feed/login');
        }
    }, [router, session.isAuthenticated, session.isExpired, session.ready]);

    const emptyState = useMemo(() => !feed.loading && feed.posts.length === 0, [feed.loading, feed.posts.length]);

    function toggleReplies(postId: string) {
        setOpenReplyThreads((currentValue) => (
            currentValue.includes(postId)
                ? currentValue.filter((id) => id !== postId)
                : [...currentValue, postId]
        ));
    }

    return (
        <div className="min-h-screen">
            {showNav && (
                <FeedNav handle={navHandle} onLogout={session.logout} />
            )}

            <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
                <div className="mb-6">
                    <span className="app-pill">Social Feed</span>
                    <h1 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-sky-950">Verified humans, simple posting.</h1>
                    <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-secondary">
                        Reverse-chronological posts, inline camera captures, and device-ping re-auth when your posting session expires.
                    </p>
                </div>

                <div className="relative space-y-5">
                    <FeedComposeCard
                        disabled={!session.isAuthenticated}
                        pending={feed.submittingPost}
                        replyTarget={replyTarget}
                        onCancelReply={() => setReplyTarget(null)}
                        onSubmit={async (input) => {
                            await feed.submitPost(input);
                            setReplyTarget(null);
                        }}
                    />

                    {feed.error && (
                        <div className="rounded-[1.5rem] border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700">
                            {feed.error}
                        </div>
                    )}

                    <div className="flex items-center justify-between">
                        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">
                            Latest posts
                        </p>
                        <Button type="button" variant="secondary" size="sm" onClick={() => void feed.refresh()} disabled={feed.loading}>
                            <RefreshCcw className="mr-2 h-4 w-4" />
                            Refresh
                        </Button>
                    </div>

                    {feed.loading && (
                        <div className="space-y-3">
                            {[1, 2, 3].map((item) => (
                                <div key={item} className="h-40 animate-pulse rounded-[1.75rem] border border-slate-200 bg-white/80" />
                            ))}
                        </div>
                    )}

                    {emptyState && (
                        <div className="rounded-[1.75rem] border border-slate-200 bg-white px-6 py-10 text-center shadow-[0_8px_30px_rgba(0,0,0,0.04)]">
                            <p className="font-heading text-2xl font-semibold text-sky-950">No posts yet</p>
                            <p className="mt-2 text-sm text-ink-secondary">Compose the first post and it will appear here at the top of the feed.</p>
                        </div>
                    )}

                    <div className="space-y-4">
                        {feed.posts.map((post) => {
                            const replies = feed.repliesByPost[post.id] ?? [];
                            const isRepliesOpen = openReplyThreads.includes(post.id);

                            return (
                                <FeedPostCard
                                    key={post.id}
                                    noddingPostIds={feed.noddingPostIds}
                                    post={post}
                                    replies={replies}
                                    isRepliesOpen={isRepliesOpen}
                                    isReplyLoading={Boolean(feed.loadingReplies[post.id])}
                                    onNod={(postId) => {
                                        void feed.toggleNod(postId);
                                    }}
                                    onReply={(replyPost) => {
                                        setReplyTarget(replyPost);
                                        toggleReplies(replyPost.id);
                                    }}
                                    onLoadReplies={(postId) => {
                                        if (!isRepliesOpen || replies.length === 0) {
                                            void feed.loadReplies(postId);
                                        }
                                    }}
                                />
                            );
                        })}
                    </div>

                    {feed.hasMore && (
                        <div className="flex justify-center pt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="md"
                                onClick={() => void feed.loadMore()}
                                disabled={feed.loadingMore}
                            >
                                {feed.loadingMore ? 'Loading...' : 'Load more'}
                            </Button>
                        </div>
                    )}

                    {session.isExpired && (
                        <FeedSessionExpiredOverlay
                            defaultHandle={session.lastKnownHandle}
                            onSuccess={(payload) => {
                                session.acceptLogin(payload);
                            }}
                        />
                    )}
                </div>
            </main>
        </div>
    );
}
