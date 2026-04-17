import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { decideRouteAccess, normalizeAppRole } from '@/lib/route-access';

/**
 * Refresh the Supabase auth session on every request and enforce route protection.
 */
export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({ request });

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value),
                    );
                    supabaseResponse = NextResponse.next({ request });
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options),
                    );
                },
            },
        },
    );

    // Refresh the session so it doesn't expire while the user is active.
    const {
        data: { user },
    } = await supabase.auth.getUser();

    const pathname = request.nextUrl.pathname;
    const role = normalizeAppRole(user?.user_metadata?.role);
    const decision = decideRouteAccess(pathname, role);

    if (decision.action === 'redirect' && decision.destination) {
        const redirectUrl = request.nextUrl.clone();
        redirectUrl.pathname = decision.destination;
        redirectUrl.search = '';

        if (decision.includeRedirectParam) {
            redirectUrl.searchParams.set('redirect', pathname);
        }

        return NextResponse.redirect(redirectUrl);
    }

    return supabaseResponse;
}
