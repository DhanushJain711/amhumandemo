'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Code2 } from 'lucide-react';
import { Button, Card, Logo } from '@amhuman/ui';
import { createClient } from '@/lib/supabase';
import { getApiBaseUrl } from '@/lib/api-base-url';

const API_URL = getApiBaseUrl();

async function autoRegisterVendor(name: string, email: string, password: string): Promise<void> {
    try {
        const response = await fetch(`${API_URL}/api/vendor/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password }),
        });

        if (response.ok) {
            const data = await response.json();
            if (data?.data?.apiKey) {
                localStorage.setItem('amhuman_vendor_api_key', data.data.apiKey);
            }
        }
    } catch {
        // Silent fail — vendor can still log in and recover in dashboard.
    }
}

export default function VendorLoginPage(): React.JSX.Element {
    return (
        <Suspense>
            <VendorLoginContent />
        </Suspense>
    );
}

function VendorLoginContent(): React.JSX.Element {
    const router = useRouter();
    const searchParams = useSearchParams();
    const redirectTo = searchParams.get('redirect') || '/vendor/dashboard';

    const [isSignUp, setIsSignUp] = useState(false);
    const [companyName, setCompanyName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [confirmSent, setConfirmSent] = useState(false);

    const supabase = createClient();

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');
        setLoading(true);

        try {
            if (isSignUp) {
                if (!companyName.trim()) {
                    throw new Error('Company name is required.');
                }

                const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
                    email,
                    password,
                    options: {
                        emailRedirectTo: `${window.location.origin}/auth/callback?next=/vendor/onboarding`,
                        data: {
                            role: 'vendor',
                            company_name: companyName.trim(),
                        },
                    },
                });
                if (signUpError) throw signUpError;

                const userAlreadyExists = signUpData.user?.identities?.length === 0;

                if (userAlreadyExists) {
                    const { error: signInError } = await supabase.auth.signInWithPassword({
                        email,
                        password,
                    });

                    if (signInError) {
                        throw new Error(
                            'An account with this email already exists. Please sign in with your existing password.',
                        );
                    }

                    if (!localStorage.getItem('amhuman_vendor_api_key')) {
                        await autoRegisterVendor(companyName.trim(), email, password);
                    }

                    if (localStorage.getItem('amhuman_vendor_api_key')) {
                        localStorage.setItem('amhuman_vendor_onboarding', 'pending');
                        router.push('/vendor/onboarding');
                    } else {
                        router.push(redirectTo);
                    }
                    router.refresh();
                    return;
                }

                await autoRegisterVendor(companyName.trim(), email, password);

                if (localStorage.getItem('amhuman_vendor_api_key')) {
                    localStorage.setItem('amhuman_vendor_onboarding', 'pending');
                }

                setConfirmSent(true);
            } else {
                const { error: signInError } = await supabase.auth.signInWithPassword({
                    email,
                    password,
                });
                if (signInError) throw signInError;

                if (!localStorage.getItem('amhuman_vendor_api_key')) {
                    await autoRegisterVendor('', email, password);
                }

                router.push(redirectTo);
                router.refresh();
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'An error occurred';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    if (confirmSent) {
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

                    <Card padding="lg" className="text-center">
                        <div className="mb-8 flex justify-start">
                            <Logo size="md" />
                        </div>
                        <span className="app-pill">Developer Portal</span>
                        <h1 className="mt-5 font-heading text-3xl font-bold tracking-tight text-ink">Check your email</h1>
                        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                            We sent a confirmation link to <strong className="text-ink">{email}</strong>.
                        </p>
                        <p className="mt-2 text-xs text-ink-muted">
                            Once confirmed, your vendor account will open into onboarding with your API keys ready.
                        </p>
                        <button
                            onClick={() => setConfirmSent(false)}
                            className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-brand transition-colors hover:text-brand-dark"
                        >
                            <ArrowLeft size={14} />
                            Back to portal
                        </button>
                    </Card>
                </div>
            </div>
        );
    }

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

                <Card padding="lg">
                    <div className="mb-8">
                        <Logo size="md" />
                    </div>

                    <div className="mb-2 flex items-center gap-2">
                        <Code2 size={18} className="text-brand" />
                        <span className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-brand">
                            Developer Portal
                        </span>
                    </div>

                    <h1 className="font-heading text-3xl font-bold tracking-tight text-ink">
                        {isSignUp ? 'Create vendor account' : 'Access your dashboard'}
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                        {isSignUp
                            ? 'Create a vendor account, receive your keys, and connect your domains in one flow.'
                            : 'Sign in to manage API keys, verification settings, widget domains, and docs.'}
                    </p>

                    <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
                        {isSignUp && (
                            <div>
                                <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                    Company Name
                                </label>
                                <input
                                    type="text"
                                    placeholder="Acme Inc."
                                    value={companyName}
                                    onChange={(event) => setCompanyName(event.target.value)}
                                    className="app-input"
                                    required
                                />
                            </div>
                        )}

                        <div>
                            <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                Work Email
                            </label>
                            <input
                                type="email"
                                placeholder="you@company.com"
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
                            {loading ? 'Please wait...' : isSignUp ? 'Create Account' : 'Sign In'}
                        </Button>
                    </form>

                    <div className="mt-6 text-sm text-ink-secondary">
                        {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                        <button
                            onClick={() => {
                                setIsSignUp(!isSignUp);
                                setError('');
                            }}
                            className="font-semibold text-brand transition-colors hover:text-brand-dark"
                        >
                            {isSignUp ? 'Sign in' : 'Create one'}
                        </button>
                    </div>

                    <p className="mt-3 text-xs text-ink-muted">
                        Looking for a user account instead?{' '}
                        <Link href="/login" className="font-semibold text-brand transition-colors hover:text-brand-dark">
                            Open user login
                        </Link>
                    </p>

                    <div className="mt-8 flex items-center gap-2 text-xs text-ink-muted">
                        <ArrowRight size={12} />
                        Sign in to manage API keys, domains, verification defaults, and integration docs.
                    </div>
                </Card>
            </div>
        </div>
    );
}
