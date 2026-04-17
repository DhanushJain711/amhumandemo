'use client';

import Link from 'next/link';
import { Button, Card } from '@amhuman/ui';
import { Heart, MessageCircle } from 'lucide-react';
import type { FeedPost } from '@/lib/feed-api';
import { formatFeedTimestamp } from '@/lib/feed-helpers';

interface FeedPostCardProps {
    compact?: boolean;
    isRepliesOpen?: boolean;
    isReplyLoading?: boolean;
    noddingPostIds: string[];
    onLoadReplies?: (postId: string) => void;
    onNod: (postId: string) => void;
    onReply: (post: FeedPost) => void;
    post: FeedPost;
    replies?: FeedPost[];
}

export function FeedPostCard({
    compact = false,
    isRepliesOpen = false,
    isReplyLoading = false,
    noddingPostIds,
    onLoadReplies,
    onNod,
    onReply,
    post,
    replies = [],
}: FeedPostCardProps) {
    const isNodPending = noddingPostIds.includes(post.id);

    return (
        <Card
            padding={compact ? 'sm' : 'md'}
            className={`${compact ? 'rounded-[1.5rem]' : 'rounded-[1.75rem]'} border-slate-200 bg-white`}
        >
            <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <Link href={`/feed/profile/${post.authorHandle}`} className="font-mono text-sm font-semibold text-sky-800 hover:text-sky-950">
                            @{post.authorHandle}
                        </Link>
                        <p className="mt-1 text-xs uppercase tracking-[0.16em] text-ink-muted">{formatFeedTimestamp(post.createdAt)}</p>
                    </div>
                    {post.parentId && (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-600">
                            Reply
                        </span>
                    )}
                </div>

                <p className="whitespace-pre-wrap text-sm leading-7 text-slate-800">{post.content}</p>

                {post.imageUrl && (
                    <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-slate-50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={post.imageUrl} alt={`Post by @${post.authorHandle}`} className="h-auto w-full object-cover" />
                    </div>
                )}

                <div className="flex flex-wrap gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => onNod(post.id)}
                        disabled={isNodPending}
                    >
                        <Heart className="mr-2 h-4 w-4" />
                        Nod {post.nodCount}
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            onReply(post);
                            onLoadReplies?.(post.id);
                        }}
                    >
                        <MessageCircle className="mr-2 h-4 w-4" />
                        {isRepliesOpen ? 'Replies' : 'Reply'} {post.replyCount}
                    </Button>
                </div>

                {isReplyLoading && (
                    <p className="text-sm text-ink-secondary">Loading replies...</p>
                )}

                {isRepliesOpen && replies.length > 0 && (
                    <div className="space-y-3 border-t border-slate-100 pt-4">
                        {replies.map((reply) => (
                            <FeedPostCard
                                key={reply.id}
                                compact
                                noddingPostIds={noddingPostIds}
                                post={reply}
                                onNod={onNod}
                                onReply={onReply}
                            />
                        ))}
                    </div>
                )}
            </div>
        </Card>
    );
}
