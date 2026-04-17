import type { Prisma } from '@amhuman/db';
import { AppError } from './errors';

export interface PostCursorPayload {
    id: string;
    createdAt: Date;
}

export function encodePostCursor(post: PostCursorPayload): string {
    return Buffer.from(JSON.stringify({
        id: post.id,
        createdAt: post.createdAt.toISOString(),
    })).toString('base64url');
}

export function decodePostCursor(cursor: string): PostCursorPayload {
    try {
        const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
        const parsed = JSON.parse(decoded) as { id?: string; createdAt?: string };
        if (!parsed.id || !parsed.createdAt) {
            throw new Error('Cursor missing fields');
        }

        const createdAt = new Date(parsed.createdAt);
        if (Number.isNaN(createdAt.getTime())) {
            throw new Error('Cursor contains invalid date');
        }

        return {
            id: parsed.id,
            createdAt,
        };
    } catch {
        throw new AppError('Invalid cursor', 400);
    }
}

export function buildPostCursorWhere(cursor?: string): Prisma.PostWhereInput | undefined {
    if (!cursor) {
        return undefined;
    }

    const decoded = decodePostCursor(cursor);

    return {
        OR: [
            {
                createdAt: {
                    lt: decoded.createdAt,
                },
            },
            {
                AND: [
                    {
                        createdAt: decoded.createdAt,
                    },
                    {
                        id: {
                            lt: decoded.id,
                        },
                    },
                ],
            },
        ],
    };
}
