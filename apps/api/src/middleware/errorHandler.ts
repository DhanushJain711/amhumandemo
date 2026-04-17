import type { Request, Response, NextFunction } from 'express';

/**
 * Global error handler middleware.
 * Catches unhandled errors and returns a consistent error response.
 */
export function errorHandler(
    err: Error,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void {
    console.error('❌ Unhandled error:', err.message);
    console.error(err.stack);

    const statusCode = (err as Error & { statusCode?: number }).statusCode ?? 500;

    // Show actual error messages for 4xx (client errors) even in production.
    // Only hide details for 5xx (server errors) to avoid leaking internals.
    const isServerError = statusCode >= 500;
    const message =
        isServerError && process.env.NODE_ENV === 'production'
            ? 'Internal server error'
            : err.message;

    res.status(statusCode).json({
        success: false,
        error: message,
    });
}
