import type { ZodSchema } from 'zod';
import { AppError } from './errors';

/**
 * Validate data against a Zod schema.
 * Throws AppError(400) with formatted message on failure.
 */
export function validate<T>(schema: ZodSchema<T>, data: unknown): T {
    const result = schema.safeParse(data);
    if (!result.success) {
        const message = result.error.errors.map((e) => e.message).join(', ');
        throw new AppError(message, 400);
    }
    return result.data;
}
