import { prisma } from '@amhuman/db';

type UsageField = 'requestCount' | 'confirmCount' | 'denyCount' | 'expireCount';

/**
 * Increment a specific counter on today's VendorUsage record.
 * Creates the record if it doesn't exist yet.
 */
export async function incrementVendorUsage(vendorId: string, field: UsageField): Promise<void> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    await prisma.vendorUsage.upsert({
        where: {
            vendorId_date: { vendorId, date: today },
        },
        create: {
            vendorId,
            date: today,
            [field]: 1,
        },
        update: {
            [field]: { increment: 1 },
        },
    });
}
