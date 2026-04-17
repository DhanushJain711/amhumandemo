import process from 'node:process';
import crypto from 'node:crypto';

import { Prisma, prisma } from '../packages/db/src/index.ts';
import { formatHandle } from '../packages/shared/src/utils.ts';

type PurgeArgs = {
    id?: string;
    handle?: string;
    deleteUser: boolean;
    yes: boolean;
};

type TargetUser = {
    id: string;
    handle: string;
    email: string | null;
};

function parseArgs(argv: string[]): PurgeArgs {
    const args: PurgeArgs = {
        deleteUser: false,
        yes: false,
    };

    for (let index = 0; index < argv.length; index += 1) {
        const key = argv[index];
        const value = argv[index + 1];

        if (key === '--id' && value) {
            args.id = value;
            index += 1;
            continue;
        }

        if (key === '--handle' && value) {
            args.handle = formatHandle(value);
            index += 1;
            continue;
        }

        if (key === '--delete-user') {
            args.deleteUser = true;
            continue;
        }

        if (key === '--yes') {
            args.yes = true;
        }
    }

    return args;
}

function printUsage(): void {
    console.info([
        'Usage:',
        '  pnpm dev:reset-user -- --id <userId> [--yes]',
        '  pnpm dev:reset-user -- --handle <handle-or-@handle> [--yes]',
        '  pnpm dev:delete-user -- --id <userId> --yes',
        '  pnpm dev:delete-user -- --handle <handle-or-@handle> --yes',
        '',
        'Default behavior resets biometric enrollment state while keeping the user row.',
        'Pass --delete-user to fully remove the user and dependent dev data.',
    ].join('\n'));
}

function databaseLooksLocal(databaseUrl: string | undefined): boolean {
    if (!databaseUrl) {
        return false;
    }

    return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(databaseUrl);
}

function ensureSafeToRun(args: PurgeArgs): void {
    if (!args.id && !args.handle) {
        printUsage();
        process.exit(1);
    }

    if (process.env.NODE_ENV === 'production') {
        console.error('Refusing to modify users while NODE_ENV=production.');
        process.exit(1);
    }

    const isLocalDb = databaseLooksLocal(process.env.DATABASE_URL);
    const needsConfirmation = args.deleteUser || !isLocalDb;
    if (needsConfirmation && !args.yes) {
        console.error('This command targets a non-local database or deletes the full user. Re-run with --yes to confirm.');
        process.exit(1);
    }
}

async function findTargetUser(tx: Prisma.TransactionClient, args: PurgeArgs): Promise<TargetUser> {
    const user = args.id
        ? await tx.user.findUnique({
            where: { id: args.id },
            select: { id: true, handle: true, email: true },
        })
        : await tx.user.findUnique({
            where: { handle: args.handle! },
            select: { id: true, handle: true, email: true },
        });

    if (!user) {
        throw new Error('User not found.');
    }

    return user;
}

async function deleteDependentRows(tx: Prisma.TransactionClient, userId: string) {
    const [verificationRequests, verificationLogs, biometricChallenges, anomalyFlags] = await Promise.all([
        tx.verificationRequest.deleteMany({ where: { userId } }),
        tx.verificationLog.deleteMany({ where: { userId } }),
        tx.biometricChallenge.deleteMany({ where: { userId } }),
        tx.anomalyFlag.deleteMany({ where: { userId } }),
    ]);

    return {
        verificationRequests: verificationRequests.count,
        verificationLogs: verificationLogs.count,
        biometricChallenges: biometricChallenges.count,
        anomalyFlags: anomalyFlags.count,
    };
}

async function resetEnrollment(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const randomSalt = crypto.randomBytes(16).toString('hex');
    const placeholderHash = crypto.randomBytes(32).toString('hex');

    await tx.user.update({
        where: { id: userId },
        data: {
            biometricHash: placeholderHash,
            faceHash: null,
            voiceHash: null,
            palmHash: null,
            faceHashSHA: null,
            voiceHashSHA: null,
            compositeHash: null,
            faceLSH: null,
            voiceLSH: null,
            palmLSH: null,
            hashSalt: null,
            enrolledAt: null,
            enrollmentMeta: Prisma.DbNull,
            isVerified: false,
            lastVerifiedAt: null,
            salt: randomSalt,
            deviceId: null,
            deviceFingerprints: [],
        },
    });
}

async function purgeUser(args: PurgeArgs): Promise<void> {
    ensureSafeToRun(args);

    await prisma.$transaction(async (tx) => {
        const user = await findTargetUser(tx, args);
        const deleted = await deleteDependentRows(tx, user.id);

        if (args.deleteUser) {
            await tx.user.delete({ where: { id: user.id } });
            console.info('Deleted dev user and dependent rows:', {
                id: user.id,
                handle: user.handle,
                email: user.email,
                ...deleted,
            });
            return;
        }

        await resetEnrollment(tx, user.id);
        console.info('Reset biometric enrollment for user:', {
            id: user.id,
            handle: user.handle,
            email: user.email,
            ...deleted,
        });
    });
}

async function main(): Promise<void> {
    const args = parseArgs(process.argv.slice(2));

    try {
        await purgeUser(args);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            console.error(`Prisma error: ${error.message}`);
        } else if (error instanceof Error) {
            console.error(error.message);
        } else {
            console.error('Unknown error:', error);
        }
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
}

void main();
