'use client';

import { startTransition, useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import {
    createFeedPost,
    fetchFeedPage,
    fetchFeedPostsByHandle,
    fetchFeedReplies,
    toggleFeedPostNod,
    type CreateFeedPostInput,
    type FeedPost,
} from '@/lib/feed-api';
import { mergeFeedItems } from '@/lib/feed-helpers';

interface UseFeedPostsOptions {
    enabled: boolean;
    filterHandle?: string;
    onAuthExpired?: () => void;
}

function updatePostInList(posts: FeedPost[], postId: string, updater: (post: FeedPost) => FeedPost): FeedPost[] {
    return posts.map((post) => (post.id === postId ? updater(post) : post));
}

export function useFeedPosts(options: UseFeedPostsOptions) {
    const [posts, setPosts] = useState<FeedPost[]>([]);
    const [nextCursor, setNextCursor] = useState<string | null>(null);
    const [totalCount, setTotalCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [submittingPost, setSubmittingPost] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [repliesByPost, setRepliesByPost] = useState<Record<string, FeedPost[]>>({});
    const [replyCursors, setReplyCursors] = useState<Record<string, string | null>>({});
    const [loadingReplies, setLoadingReplies] = useState<Record<string, boolean>>({});
    const [noddingPostIds, setNoddingPostIds] = useState<string[]>([]);
    const [isProfileExhausted, setIsProfileExhausted] = useState(false);

    const handleRequestError = useCallback((requestError: unknown) => {
        if (requestError instanceof ApiError && requestError.status === 401) {
            options.onAuthExpired?.();
        }
    }, [options.onAuthExpired]);

    const loadPosts = useCallback(async (cursor?: string | null, mode: 'reset' | 'append' = 'reset') => {
        if (!options.enabled) return;

        if (mode === 'reset') {
            setLoading(true);
            setError(null);
        } else {
            setLoadingMore(true);
        }

        try {
            let page;
            let isExhausted = false;

            if (options.filterHandle) {
                page = await fetchFeedPostsByHandle(options.filterHandle, cursor, {
                    minMatches: mode === 'reset' ? 12 : 8,
                    maxPages: mode === 'reset' ? 6 : 4,
                });
                isExhausted = page.exhausted;
            } else {
                page = await fetchFeedPage(cursor);
                isExhausted = page.nextCursor === null;
            }

            const resolvedTotalCount = page.totalCount ?? page.items.length;

            startTransition(() => {
                setPosts((currentPosts) => (mode === 'reset' ? page.items : mergeFeedItems(currentPosts, page.items)));
                setNextCursor(page.nextCursor);
                setIsProfileExhausted(isExhausted);
                if (mode === 'reset') {
                    setTotalCount(resolvedTotalCount);
                }
            });
        } catch (requestError) {
            handleRequestError(requestError);
            setError(requestError instanceof Error ? requestError.message : 'Unable to load posts.');
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [handleRequestError, options.enabled, options.filterHandle]);

    useEffect(() => {
        if (!options.enabled) return;

        setRepliesByPost({});
        setReplyCursors({});
        void loadPosts(null, 'reset');
    }, [loadPosts, options.enabled, options.filterHandle]);

    const refresh = useCallback(async () => {
        setRepliesByPost({});
        setReplyCursors({});
        await loadPosts(null, 'reset');
    }, [loadPosts]);

    const loadMore = useCallback(async () => {
        if (!nextCursor || loadingMore || loading) return;
        await loadPosts(nextCursor, 'append');
    }, [loadPosts, loading, loadingMore, nextCursor]);

    const submitPost = useCallback(async (input: CreateFeedPostInput) => {
        setSubmittingPost(true);
        setError(null);

        try {
            const createdPost = await createFeedPost(input);

            startTransition(() => {
                if (input.parentId) {
                    setPosts((currentPosts) => updatePostInList(currentPosts, input.parentId!, (post) => ({
                        ...post,
                        replyCount: post.replyCount + 1,
                    })));

                    setRepliesByPost((currentReplies) => ({
                        ...currentReplies,
                        [input.parentId!]: mergeFeedItems(currentReplies[input.parentId!] ?? [], [createdPost]),
                    }));
                } else {
                    setPosts((currentPosts) => mergeFeedItems([createdPost], currentPosts));
                    setTotalCount((currentValue) => currentValue + 1);
                }
            });

            return createdPost;
        } catch (requestError) {
            handleRequestError(requestError);
            const message = requestError instanceof Error ? requestError.message : 'Unable to publish your post.';
            setError(message);
            throw requestError;
        } finally {
            setSubmittingPost(false);
        }
    }, [handleRequestError]);

    const toggleNod = useCallback(async (postId: string) => {
        setNoddingPostIds((currentIds) => [...currentIds, postId]);

        try {
            const result = await toggleFeedPostNod(postId);

            startTransition(() => {
                setPosts((currentPosts) => updatePostInList(currentPosts, postId, (post) => ({
                    ...post,
                    nodCount: result.nodCount,
                })));

                setRepliesByPost((currentReplies) => {
                    const nextReplies: Record<string, FeedPost[]> = {};

                    for (const [parentId, replies] of Object.entries(currentReplies)) {
                        nextReplies[parentId] = updatePostInList(replies, postId, (post) => ({
                            ...post,
                            nodCount: result.nodCount,
                        }));
                    }

                    return nextReplies;
                });
            });
        } catch (requestError) {
            handleRequestError(requestError);
            setError(requestError instanceof Error ? requestError.message : 'Unable to update nod.');
        } finally {
            setNoddingPostIds((currentIds) => currentIds.filter((id) => id !== postId));
        }
    }, [handleRequestError]);

    const loadReplies = useCallback(async (postId: string) => {
        if (loadingReplies[postId]) return;

        setLoadingReplies((currentValue) => ({ ...currentValue, [postId]: true }));

        try {
            const page = await fetchFeedReplies(postId, replyCursors[postId]);
            startTransition(() => {
                setRepliesByPost((currentReplies) => ({
                    ...currentReplies,
                    [postId]: mergeFeedItems(currentReplies[postId] ?? [], page.items),
                }));
                setReplyCursors((currentCursors) => ({
                    ...currentCursors,
                    [postId]: page.nextCursor,
                }));
            });
        } catch (requestError) {
            handleRequestError(requestError);
            setError(requestError instanceof Error ? requestError.message : 'Unable to load replies.');
        } finally {
            setLoadingReplies((currentValue) => ({ ...currentValue, [postId]: false }));
        }
    }, [handleRequestError, loadingReplies, replyCursors]);

    return {
        error,
        hasMore: nextCursor !== null,
        isProfileExhausted,
        loadMore,
        loadReplies,
        loading,
        loadingMore,
        loadingReplies,
        noddingPostIds,
        posts,
        refresh,
        repliesByPost,
        replyCursors,
        submitPost,
        submittingPost,
        totalCount,
        toggleNod,
    };
}
