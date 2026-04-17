import { type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase-middleware';

/**
 * Next.js middleware — runs before every request.
 *
 * Two responsibilities:
 * 1. Refresh the Supabase auth cookie (keep session alive)
 * 2. Redirect unauthenticated users away from protected routes
 */
export async function middleware(request: NextRequest) {
    return await updateSession(request);
}

export const config = {
    matcher: [
        /*
         * Match all paths EXCEPT:
         * - _next/static (static files)
         * - _next/image (image optimization)
         * - favicon.ico
         * - public assets (svg, png, jpg, etc.)
         */
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
};
