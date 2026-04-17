import { prisma } from '@amhuman/db';

export const PROVISIONAL_HANDLE_PREFIX = 'pending_';
const PROVISIONAL_USER_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function isProvisionalHandle(handle: string | null | undefined): boolean {
    return typeof handle === 'string' && handle.startsWith(PROVISIONAL_HANDLE_PREFIX);
}

export async function deleteProvisionalUser(userId: string): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
            where: { id: userId },
            select: { id: true, handle: true },
        });

        if (!user || !isProvisionalHandle(user.handle)) {
            return false;
        }

        await tx.biometricChallenge.deleteMany({ where: { userId } });
        await tx.verificationLog.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });

        return true;
    });
}

interface PurgeOptions {
    olderThan?: Date;
    limit?: number;
}

export async function purgeStaleProvisionalUsers(options: PurgeOptions = {}): Promise<number> {
    const { olderThan, limit = 20 } = options;
    const cutoff = olderThan ?? new Date(Date.now() - PROVISIONAL_USER_TTL_MS);

    const staleUsers = await prisma.user.findMany({
        where: {
            handle: { startsWith: PROVISIONAL_HANDLE_PREFIX },
            isVerified: false,
            status: 'unverified',
            createdAt: { lt: cutoff },
        },
        select: { id: true },
        take: limit,
    });

    let deleted = 0;
    for (const { id } of staleUsers) {
        const removed = await deleteProvisionalUser(id);
        if (removed) {
            deleted += 1;
        }
    }

    return deleted;
}
