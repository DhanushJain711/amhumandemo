'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Logo, Button, Card } from '@amhuman/ui';
import { createClient } from '@/lib/supabase';
import { clearToken } from '@/lib/api';

export default function LoginPage(): React.JSX.Element {
    return (
        <Suspense>
            <LoginContent />
        </Suspense>
    );
}

function LoginContent(): React.JSX.Element {
    const router = useRouter();
    const searchParams = useSearchParams();
    const redirectTo = searchParams.get('redirect') || '/dashboard';
    const fromClaimFlow = searchParams.get('from') === 'claim';

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const supabase = createClient();

    const handleEmailPasswordAuth = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');
        setLoading(true);

        try {
            const { error: signInError } = await supabase.auth.signInWithPassword({
                email,
                password,
            });
            if (signInError) throw signInError;
            clearToken();
            router.push(redirectTo);
            router.refresh();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'An error occurred';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="app-page hero-mesh min-h-screen px-6 py-10">
            <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md flex-col justify-center">
                <Link
                    href="/"
                    className="mb-10 inline-flex items-center gap-2 text-sm text-ink-muted transition-colors hover:text-ink"
                >
                    <ArrowLeft size={14} />
                    Back to home
                </Link>

                <Card padding="lg" className="rounded-[2rem]">
                    <div className="mb-8">
                        <Logo size="md" />
                    </div>

                    <span className="app-pill">User Login</span>
                    <h1 className="mt-5 font-heading text-3xl font-bold tracking-tight text-ink">
                        Welcome back
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                        {fromClaimFlow
                            ? 'Verification complete. Sign in with your account credentials to continue.'
                            : 'Sign in to your AmHuman account to manage your handle and approvals.'}
                    </p>

                    <form className="mt-8 space-y-4" onSubmit={handleEmailPasswordAuth}>
                        <div>
                            <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                Email
                            </label>
                            <input
                                type="email"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                className="app-input"
                                required
                            />
                        </div>
                        <div>
                            <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                Password
                            </label>
                            <input
                                type="password"
                                placeholder="••••••••"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                className="app-input"
                                required
                                minLength={6}
                            />
                        </div>

                        {error && (
                            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                {error}
                            </div>
                        )}

                        <Button variant="primary" size="lg" className="w-full" type="submit" disabled={loading}>
                            {loading ? 'Signing in...' : 'Sign In'}
                        </Button>
                    </form>

                    <p className="mt-6 text-sm text-ink-secondary">
                        Don&apos;t have an account?{' '}
                        <Link href="/claim" className="font-semibold text-brand transition-colors hover:text-brand-dark">
                            Start the claim flow
                        </Link>
                    </p>

                    <p className="mt-3 text-xs text-ink-muted">
                        Need vendor access?{' '}
                        <Link href="/vendor/login" className="font-semibold text-brand transition-colors hover:text-brand-dark">
                            Open the developer portal
                        </Link>
                    </p>

                    <div className="mt-8 flex items-center gap-2 text-xs text-ink-muted">
                        <ArrowRight size={12} />
                        Sign in to review requests, manage your handle, and access your dashboard.
                    </div>
                </Card>
            </div>
        </div>
    );
}
