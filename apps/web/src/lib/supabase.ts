import { createBrowserClient } from '@supabase/ssr';

/**
 * Create a Supabase client for use in browser / client components.
 *
 * Uses the public anon key — safe for the browser.
 * All database operations are scoped by Row-Level Security (RLS) policies.
 */
export function createClient() {
    return createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
}
