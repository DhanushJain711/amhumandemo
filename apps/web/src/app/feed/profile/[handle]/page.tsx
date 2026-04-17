'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card } from '@amhuman/ui';
import { FeedNav } from '@/components/feed/feed-nav';
import { FeedPostCard } from '@/components/feed/feed-post-card';
import { FeedSessionExpiredOverlay } from '@/components/feed/feed-session-expired-overlay';
import type { FeedPost, PublicFeedProfile } from '@/lib/feed-api';
import { fetchPublicFeedProfile } from '@/lib/feed-api';
import { normalizeFeedHandle } from '@/lib/feed-helpers';
import { useFeedPosts } from '@/lib/use-feed-posts';
import { useFeedSession } from '@/lib/use-feed-session';
import { useParams, useRouter } from 'next/navigation';

export default function FeedProfilePage(): React.JSX.Element {
    const router = useRouter();
    const params = useParams<{ handle: string }>();
    const session = useFeedSession();
    const handle = normalizeFeedHandle(String(params.handle ?? ''));
    const profilePosts = useFeedPosts({
        enabled: session.ready && (session.isAuthenticated || session.isExpired),
        filterHandle: handle,
        onAuthExpired: session.expireSession,
    });
    const [publicProfile, setPublicProfile] = useState<PublicFeedProfile | null>(null);
    const [profileError, setProfileError] = useState<string | null>(null);
    const [loadingProfile, setLoadingProfile] = useState(true);
    const [replyTarget, setReplyTarget] = useState<FeedPost | null>(null);
    const navHandle = session.profile?.handle ?? session.lastKnownHandle;
    const showNav = navHandle.length > 0;

    useEffect(() => {
        if (session.ready && !session.isAuthenticated && !session.isExpired) {
            router.replace('/feed/login');
        }
    }, [router, session.isAuthenticated, session.isExpired, session.ready]);

    useEffect(() => {
        let active = true;

        async function loadProfile() {
            setLoadingProfile(true);
            setProfileError(null);

            try {
                const result = await fetchPublicFeedProfile(handle);
                if (!active) return;
                setPublicProfile(result);
            } catch (requestError) {
                if (!active) return;
                setProfileError(requestError instanceof Error ? requestError.message : 'Unable to load profile.');
            } finally {
                if (active) {
                    setLoadingProfile(false);
                }
            }
        }

        void loadProfile();

        return () => {
            active = false;
        };
    }, [handle]);

    const humanSince = useMemo(() => {
        if (!publicProfile) return 'Unknown';
        const datePortion = publicProfile.humanSince.split('T')[0] ?? publicProfile.humanSince;
        const [year, month, day] = datePortion.split('-');
        if (!year || !month || !day) {
            return publicProfile.humanSince;
        }

        const monthIndex = Number(month) - 1;
        const monthName = [
            'January',
            'February',
            'March',
            'April',
            'May',
            'June',
            'July',
            'August',
            'September',
            'October',
            'November',
            'December',
        ][monthIndex];

        if (!monthName) {
            return `${year}-${month}-${day}`;
        }

        return `${monthName} ${String(Number(day))}, ${year}`;
    }, [publicProfile]);

    const humanSinceYear = useMemo(() => {
        if (!publicProfile) return '';
        const datePortion = publicProfile.humanSince.split('T')[0] ?? publicProfile.humanSince;
        const [year] = datePortion.split('-');
        return year ?? '';
    }, [publicProfile]);

    const postCountLabel = String(profilePosts.totalCount);

    return (
        <div className="min-h-screen">
            {showNav && (
                <FeedNav handle={navHandle} onLogout={session.logout} />
            )}

            <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
                {loadingProfile && (
                    <div className="space-y-3">
                        <div className="h-48 animate-pulse rounded-[1.75rem] border border-slate-200 bg-white/80" />
                        <div className="h-32 animate-pulse rounded-[1.75rem] border border-slate-200 bg-white/80" />
                    </div>
                )}

                {!loadingProfile && !publicProfile && (
                    <Card padding="lg" className="rounded-[1.75rem] text-center">
                        <h1 className="font-heading text-3xl font-semibold text-sky-950">@{handle}</h1>
                        <p className="mt-3 text-sm text-ink-secondary">
                            {profileError ?? 'This profile is not available.'}
                        </p>
                    </Card>
                )}

                {publicProfile && (
                    <div className="relative space-y-5">
                        <Card padding="lg" className="rounded-[1.75rem] border-sky-100 bg-[linear-gradient(180deg,#ffffff_0%,#f7fbff_100%)]">
                            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                                <div>
                                    <span className="app-pill">Profile</span>
                                    <h1 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-sky-950">@{publicProfile.handle}</h1>
                                    <p className="mt-3 text-sm text-ink-secondary">Human Since {humanSince}</p>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="rounded-[1.5rem] border border-sky-100 bg-white px-4 py-4">
                                        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Human Since</p>
                                        <p className="mt-2 text-lg font-semibold text-sky-950">{humanSinceYear || '—'}</p>
                                    </div>
                                    <div className="rounded-[1.5rem] border border-sky-100 bg-white px-4 py-4">
                                        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Posts</p>
                                        <p className="mt-2 text-lg font-semibold text-sky-950">{postCountLabel}</p>
                                    </div>
                                </div>
                            </div>
                        </Card>

                        {profilePosts.error && (
                            <div className="rounded-[1.5rem] border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700">
                                {profilePosts.error}
                            </div>
                        )}

                        <div className="space-y-4">
                            {profilePosts.posts.map((post) => (
                                <FeedPostCard
                                    key={post.id}
                                    noddingPostIds={profilePosts.noddingPostIds}
                                    post={post}
                                    replies={profilePosts.repliesByPost[post.id] ?? []}
                                    isRepliesOpen={Boolean(profilePosts.repliesByPost[post.id]?.length)}
                                    isReplyLoading={Boolean(profilePosts.loadingReplies[post.id])}
                                    onNod={(postId) => {
                                        void profilePosts.toggleNod(postId);
                                    }}
                                    onReply={(replyPost) => {
                                        setReplyTarget(replyPost);
                                        void profilePosts.loadReplies(replyPost.id);
                                    }}
                                    onLoadReplies={(postId) => {
                                        void profilePosts.loadReplies(postId);
                                    }}
                                />
                            ))}
                        </div>

                        {!profilePosts.loading && profilePosts.posts.length === 0 && (
                            <Card padding="lg" className="rounded-[1.75rem] text-center">
                                <p className="font-heading text-2xl font-semibold text-sky-950">No posts yet</p>
                                <p className="mt-2 text-sm text-ink-secondary">This verified human has not posted to the feed yet.</p>
                            </Card>
                        )}

                        {!profilePosts.isProfileExhausted && (
                            <div className="flex justify-center">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="md"
                                    onClick={() => void profilePosts.loadMore()}
                                    disabled={profilePosts.loadingMore}
                                >
                                    {profilePosts.loadingMore ? 'Loading more...' : 'Load more posts'}
                                </Button>
                            </div>
                        )}

                        {replyTarget && session.isAuthenticated && (
                            <div className="rounded-[1.5rem] border border-sky-100 bg-sky-50 px-4 py-4 text-sm text-sky-900">
                                Reply composer lives on the main feed. Open Feed to reply to @{replyTarget.authorHandle}.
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
                )}
            </main>
        </div>
    );
}
