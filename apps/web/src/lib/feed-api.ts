import { FEED_DEFAULT_LIMIT } from '@amhuman/shared';
import { ApiError, apiClient } from '@/lib/api';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { normalizeFeedHandle } from '@/lib/feed-helpers';

const API_BASE_URL = getApiBaseUrl();

export interface FeedUser {
    id?: string;
    handle: string;
    email: string | null;
    humanSince: string;
    isVerified: boolean;
    status?: string;
}

export interface FeedPost {
    id: string;
    authorHandle: string;
    content: string;
    imageUrl: string | null;
    parentId: string | null;
    nodCount: number;
    replyCount: number;
    createdAt: string;
}

interface ApiEnvelope<T> {
    success: boolean;
    data: T;
}

export interface LoginPingStart {
    requestId: string;
    status: 'pending';
    expiresAt: string;
    ttlSeconds: number;
    nonce: string;
}

export interface VerifyStatus {
    requestId: string;
    status: 'pending' | 'confirmed' | 'denied' | 'expired';
    respondedAt: string | null;
    verificationLevel: 'ping' | 'biometric' | 'full';
    expiresAt: string;
}

export interface FeedPage {
    items: FeedPost[];
    nextCursor: string | null;
    totalCount?: number;
}

export interface FeedPostsByHandlePage extends FeedPage {
    exhausted: boolean;
}

export interface PublicFeedProfile {
    handle: string;
    verified: boolean;
    humanSince: string;
}

export interface CreateFeedPostInput {
    content: string;
    parentId?: string;
    imageBase64?: string;
}

export async function startFeedLogin(handle: string): Promise<LoginPingStart> {
    const response = await apiClient.post<ApiEnvelope<LoginPingStart>>('/api/auth/login', {
        handle: normalizeFeedHandle(handle),
    });
    return response.data;
}

export async function fetchVerificationStatus(requestId: string): Promise<VerifyStatus> {
    const response = await apiClient.get<ApiEnvelope<VerifyStatus>>(`/api/verify/status/${requestId}`);
    return response.data;
}

export async function finalizeFeedLogin(requestId: string, nonce: string): Promise<{ user: FeedUser; token: string }> {
    const response = await apiClient.post<ApiEnvelope<{ user: FeedUser; token: string }>>('/api/auth/login/finalize', {
        requestId,
        nonce,
    });
    return response.data;
}

export async function fetchCurrentFeedUser(): Promise<FeedUser> {
    const response = await apiClient.get<ApiEnvelope<FeedUser>>('/api/user/profile');
    return response.data;
}

export async function fetchFeedPage(
    cursor?: string | null,
    limit = FEED_DEFAULT_LIMIT,
    authorHandle?: string,
): Promise<FeedPage> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
        params.set('cursor', cursor);
    }
    if (authorHandle) {
        params.set('authorHandle', normalizeFeedHandle(authorHandle));
    }

    const response = await apiClient.get<ApiEnvelope<FeedPage>>(`/api/feed?${params.toString()}`);
    return response.data;
}

export async function createFeedPost(input: CreateFeedPostInput): Promise<FeedPost> {
    const response = await apiClient.post<ApiEnvelope<FeedPost>>('/api/posts', input);
    return response.data;
}

export async function toggleFeedPostNod(postId: string): Promise<{ nodded: boolean; nodCount: number }> {
    const response = await apiClient.post<ApiEnvelope<{ nodded: boolean; nodCount: number }>>(`/api/posts/${postId}/nod`, {});
    return response.data;
}

export async function fetchFeedReplies(postId: string, cursor?: string | null, limit = FEED_DEFAULT_LIMIT): Promise<FeedPage> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
        params.set('cursor', cursor);
    }

    const response = await apiClient.get<ApiEnvelope<FeedPage>>(`/api/posts/${postId}/replies?${params.toString()}`);
    return response.data;
}

export async function fetchPublicFeedProfile(handle: string): Promise<PublicFeedProfile | null> {
    const normalizedHandle = normalizeFeedHandle(handle);

    const response = await fetch(`${API_BASE_URL}/api/handles/${normalizedHandle}`, {
        method: 'GET',
        headers: {
            Accept: 'application/json',
        },
        cache: 'no-store',
    });

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        let message = `Request failed with status ${response.status}`;

        try {
            const data = await response.json();
            message = (data as { error?: string }).error ?? message;
        } catch {
            // Ignore JSON parsing failure and fall back to status text.
        }

        throw new ApiError(message, response.status);
    }

    const body = (await response.json()) as ApiEnvelope<PublicFeedProfile>;
    return body.data;
}

export async function fetchFeedPostsByHandle(
    handle: string,
    cursor?: string | null,
    options?: {
        limit?: number;
        minMatches?: number;
        maxPages?: number;
    },
): Promise<FeedPostsByHandlePage> {
    const normalizedHandle = normalizeFeedHandle(handle);
    const limit = options?.limit ?? FEED_DEFAULT_LIMIT;
    const page = await fetchFeedPage(cursor, limit, normalizedHandle);

    return {
        items: page.items,
        nextCursor: page.nextCursor,
        totalCount: page.totalCount,
        exhausted: page.nextCursor === null,
    };
}
