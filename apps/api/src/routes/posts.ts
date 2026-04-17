import multer from 'multer';
import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { prisma } from '@amhuman/db';
import type { Prisma } from '@amhuman/db';
import {
    createPostSchema,
    feedQuerySchema,
    nodToggleSchema,
    postIdParamSchema,
    POSTS_PER_HOUR_LIMIT,
    replyQuerySchema,
} from '@amhuman/shared';
import { AppError } from '../lib/errors';
import { buildPostCursorWhere, encodePostCursor } from '../lib/post-cursor';
import { savePostImageBase64, savePostImageBuffer } from '../lib/post-images';
import { validate } from '../lib/validate';
import { authMiddleware } from '../middleware/auth';
import type { AuthRequest } from '../middleware/auth';

export const postRoutes = Router();

const postUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        files: 1,
        fileSize: 2 * 1024 * 1024,
    },
});

interface AuthenticatedPostRequest extends AuthRequest {
    file?: Express.Multer.File;
}

function uploadPostImage(req: Request, res: Response, next: NextFunction): void {
    postUpload.single('image')(req, res, (error: unknown) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
                next(new AppError('Post image exceeds the 2MB size limit', 413));
                return;
            }

            next(new AppError(error.message, 400));
            return;
        }

        next(error);
    });
}

function normalizePostContent(content: string): string {
    const normalized = content.trim();
    if (!normalized) {
        throw new AppError('Post content cannot be empty', 400);
    }
    return normalized;
}

async function requireActiveUser(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            handle: true,
            email: true,
            humanSince: true,
            isVerified: true,
            status: true,
        },
    });

    if (!user) {
        throw new AppError('User not found', 404);
    }

    if (user.status !== 'active') {
        throw new AppError('Account is not active', 403);
    }

    return user;
}

function buildFeedWhereInput(cursor: string | undefined, extraWhere?: Prisma.PostWhereInput): Prisma.PostWhereInput {
    const cursorWhere = buildPostCursorWhere(cursor);
    const clauses: Prisma.PostWhereInput[] = [
        { parentId: null },
    ];

    if (extraWhere) {
        clauses.push(extraWhere);
    }

    if (cursorWhere) {
        clauses.push(cursorWhere);
    }

    return clauses.length === 1 ? clauses[0] : { AND: clauses };
}

function buildRepliesWhereInput(postId: string, cursor?: string): Prisma.PostWhereInput {
    const cursorWhere = buildPostCursorWhere(cursor);
    if (!cursorWhere) {
        return { parentId: postId };
    }

    return {
        AND: [
            { parentId: postId },
            cursorWhere,
        ],
    };
}

function serializePost(post: {
    id: string;
    content: string;
    imageUrl: string | null;
    parentId: string | null;
    createdAt: Date;
    author: { handle: string };
    _count: { nods: number; replies: number };
}) {
    return {
        id: post.id,
        authorHandle: post.author.handle,
        content: post.content,
        imageUrl: post.imageUrl,
        parentId: post.parentId,
        nodCount: post._count.nods,
        replyCount: post._count.replies,
        createdAt: post.createdAt.toISOString(),
    };
}

postRoutes.get('/feed', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const query = validate(feedQuerySchema, req.query);
        let authorWhere: Prisma.PostWhereInput | undefined;

        if (query.authorHandle) {
            authorWhere = {
                author: {
                    handle: query.authorHandle,
                },
            };
        }

        const where = buildFeedWhereInput(query.cursor, authorWhere);
        const [posts, totalCount] = await prisma.$transaction([
            prisma.post.findMany({
                where,
                orderBy: [
                    { createdAt: 'desc' },
                    { id: 'desc' },
                ],
                take: query.limit + 1,
                include: {
                    author: {
                        select: { handle: true },
                    },
                    _count: {
                        select: {
                            nods: true,
                            replies: true,
                        },
                    },
                },
            }),
            prisma.post.count({
                where: buildFeedWhereInput(undefined, authorWhere),
            }),
        ]);

        const hasMore = posts.length > query.limit;
        const items = hasMore ? posts.slice(0, query.limit) : posts;
        const nextCursor = hasMore
            ? encodePostCursor({
                id: items[items.length - 1]!.id,
                createdAt: items[items.length - 1]!.createdAt,
            })
            : null;

        res.json({
            success: true,
            data: {
                items: items.map(serializePost),
                nextCursor,
                totalCount,
            },
        });
    } catch (error) {
        next(error);
    }
});

postRoutes.post('/posts', authMiddleware, uploadPostImage, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const authReq = req as AuthenticatedPostRequest;
        if (!authReq.userId) {
            throw new AppError('Authentication required', 401);
        }

        await requireActiveUser(authReq.userId);

        const payload = validate(createPostSchema, {
            content: req.body?.content,
            parentId: req.body?.parentId,
            imageBase64: req.body?.imageBase64,
        });

        if (authReq.file && payload.imageBase64) {
            throw new AppError('Provide either imageBase64 or a multipart image upload, not both', 400);
        }

        const postsInLastHour = await prisma.post.count({
            where: {
                authorId: authReq.userId,
                createdAt: {
                    gte: new Date(Date.now() - (60 * 60 * 1000)),
                },
            },
        });

        if (postsInLastHour >= POSTS_PER_HOUR_LIMIT) {
            throw new AppError('Post rate limit exceeded. Please wait before posting again.', 429);
        }

        if (payload.parentId) {
            const parentPost = await prisma.post.findUnique({
                where: { id: payload.parentId },
                select: { id: true },
            });

            if (!parentPost) {
                throw new AppError('Parent post not found', 404);
            }
        }

        let imageUrl: string | undefined;
        if (authReq.file) {
            imageUrl = await savePostImageBuffer(authReq.file.buffer, authReq.file.mimetype);
        } else if (payload.imageBase64) {
            imageUrl = await savePostImageBase64(payload.imageBase64);
        }

        const post = await prisma.post.create({
            data: {
                authorId: authReq.userId,
                content: normalizePostContent(payload.content),
                parentId: payload.parentId ?? null,
                imageUrl: imageUrl ?? null,
            },
            include: {
                author: {
                    select: { handle: true },
                },
                _count: {
                    select: {
                        nods: true,
                        replies: true,
                    },
                },
            },
        });

        res.status(201).json({
            success: true,
            data: serializePost(post),
        });
    } catch (error) {
        next(error);
    }
});

postRoutes.post('/posts/:id/nod', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const authReq = req as AuthRequest;
        if (!authReq.userId) {
            throw new AppError('Authentication required', 401);
        }

        await requireActiveUser(authReq.userId);
        const params = validate(postIdParamSchema, { postId: req.params.id });
        validate(nodToggleSchema, req.body ?? {});

        const result = await prisma.$transaction(async (tx) => {
            const post = await tx.post.findUnique({
                where: { id: params.postId },
                select: { id: true },
            });

            if (!post) {
                throw new AppError('Post not found', 404);
            }

            const existingNod = await tx.nod.findUnique({
                where: {
                    postId_userId: {
                        postId: params.postId,
                        userId: authReq.userId!,
                    },
                },
            });

            let nodded = false;
            if (existingNod) {
                await tx.nod.delete({
                    where: { id: existingNod.id },
                });
            } else {
                await tx.nod.create({
                    data: {
                        postId: params.postId,
                        userId: authReq.userId!,
                    },
                });
                nodded = true;
            }

            const nodCount = await tx.nod.count({
                where: { postId: params.postId },
            });

            return {
                nodded,
                nodCount,
            };
        });

        res.json({
            success: true,
            data: result,
        });
    } catch (error) {
        next(error);
    }
});

postRoutes.get('/posts/:id/replies', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const params = validate(postIdParamSchema, { postId: req.params.id });
        const query = validate(replyQuerySchema, req.query);

        const parentPost = await prisma.post.findUnique({
            where: { id: params.postId },
            select: { id: true },
        });

        if (!parentPost) {
            throw new AppError('Post not found', 404);
        }

        const replies = await prisma.post.findMany({
            where: buildRepliesWhereInput(params.postId, query.cursor),
            orderBy: [
                { createdAt: 'desc' },
                { id: 'desc' },
            ],
            take: query.limit + 1,
            include: {
                author: {
                    select: { handle: true },
                },
                _count: {
                    select: {
                        nods: true,
                        replies: true,
                    },
                },
            },
        });

        const hasMore = replies.length > query.limit;
        const items = hasMore ? replies.slice(0, query.limit) : replies;
        const nextCursor = hasMore
            ? encodePostCursor({
                id: items[items.length - 1]!.id,
                createdAt: items[items.length - 1]!.createdAt,
            })
            : null;

        res.json({
            success: true,
            data: {
                items: items.map(serializePost),
                nextCursor,
            },
        });
    } catch (error) {
        next(error);
    }
});
