'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Logo, Card, Button, StepIndicator, CodeTabs } from '@amhuman/ui';
import type { CodeTab } from '@amhuman/ui';
import { Eye, EyeOff, AlertTriangle, Globe, X, Plus, Loader2, Key, Code2, ArrowRight, ArrowLeft } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { getDashboardPathForRole, normalizeAppRole } from '@/lib/route-access';
import { useAuth } from '@/providers/AuthProvider';
import { getApiBaseUrl } from '@/lib/api-base-url';

const API_URL = getApiBaseUrl();

const STEP_LABELS = ['Your Keys', 'Add Domain', 'Integrate'];

interface VendorProfile {
    publishableKey: string;
    testPublishableKey: string;
    allowedDomains: string[];
    name: string;
}

interface DashboardResponse {
    success: boolean;
    data: {
        vendor: VendorProfile;
    };
}

async function vendorFetch<T>(path: string, apiKey: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey,
            ...(options?.headers || {}),
        },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new ApiError(
            (data as { error?: string }).error || `Request failed (${res.status})`,
            res.status,
            data,
        );
    }
    return data as T;
}

function normalizeDomainInput(input: string): string | null {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const parsed = new URL(withProtocol);
        if (!['http:', 'https:'].includes(parsed.protocol)) return null;
        return `${parsed.protocol}//${parsed.host}`.toLowerCase();
    } catch {
        return null;
    }
}

function buildSnippetTabs(publishableKey: string): CodeTab[] {
    return [
        {
            label: 'React',
            language: 'tsx',
            code: `import { AmHumanVerify } from '@amhumanorg/react';

<AmHumanVerify
  clientKey="${publishableKey}"
  purpose="Your purpose here"
  onVerified={() => { /* verified! */ }}
/>`,
        },
        {
            label: 'Vue',
            language: 'vue',
            code: `<script setup>
import { AmHumanVerify } from '@amhumanorg/vue';
const verified = ref(false);
</script>

<template>
  <AmHumanVerify
    client-key="${publishableKey}"
    purpose="Your purpose here"
    @verified="verified = true"
  />
</template>`,
        },
        {
            label: 'Svelte',
            language: 'svelte',
            code: `<script>
  import { AmHumanVerify } from '@amhumanorg/svelte';
  let verified = false;
</script>

<AmHumanVerify
  clientKey="${publishableKey}"
  purpose="Your purpose here"
  onVerified={() => verified = true}
/>`,
        },
        {
            label: 'HTML',
            language: 'html',
            code: `<script src="https://amhuman.org/verify.js"></script>
<div id="amhuman"></div>
<script>
  AmHuman.verify({
    clientKey: '${publishableKey}',
    purpose: 'Your purpose here',
    container: '#amhuman',
    onVerified: () => { /* verified! */ },
  });
</script>`,
        },
    ];
}

export default function VendorOnboardingPage(): React.JSX.Element {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const userRole = normalizeAppRole(user?.user_metadata?.role);

    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [apiKey, setApiKey] = useState('');
    const [publishableKey, setPublishableKey] = useState('');
    const [testPublishableKey, setTestPublishableKey] = useState('');
    const [showSecretKey, setShowSecretKey] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
    const [newDomain, setNewDomain] = useState('');
    const [domainError, setDomainError] = useState('');
    const [domainSaving, setDomainSaving] = useState(false);

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            router.push('/vendor/login');
            return;
        }

        if (userRole && userRole !== 'vendor') {
            router.replace(getDashboardPathForRole(userRole));
            return;
        }

        const storedKey = localStorage.getItem('amhuman_vendor_api_key');
        if (!storedKey) {
            localStorage.removeItem('amhuman_vendor_onboarding');
            router.push('/vendor/dashboard');
            return;
        }

        setApiKey(storedKey);

        (async () => {
            try {
                const resp = await vendorFetch<DashboardResponse>('/api/vendor/dashboard', storedKey);
                setPublishableKey(resp.data.vendor.publishableKey);
                setTestPublishableKey(resp.data.vendor.testPublishableKey);
                setAllowedDomains(resp.data.vendor.allowedDomains ?? []);
            } catch (err) {
                if (err instanceof ApiError && err.status === 401) {
                    localStorage.removeItem('amhuman_vendor_api_key');
                    localStorage.removeItem('amhuman_vendor_onboarding');
                    router.push('/vendor/dashboard');
                    return;
                }
                setError(err instanceof Error ? err.message : 'Failed to load vendor data');
            } finally {
                setLoading(false);
            }
        })();
    }, [authLoading, router, user, userRole]);

    const copyKey = useCallback((field: string, value: string) => {
        navigator.clipboard.writeText(value).catch(() => { });
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    }, []);

    const handleAddDomain = useCallback(() => {
        setDomainError('');
        const domain = normalizeDomainInput(newDomain);
        if (!domain) {
            setDomainError('Enter a valid domain (e.g. checkout.example.com)');
            return;
        }
        if (allowedDomains.includes(domain)) {
            setDomainError('Domain already added');
            return;
        }
        if (allowedDomains.length >= 10) {
            setDomainError('Maximum 10 domains allowed');
            return;
        }
        setAllowedDomains(prev => [...prev, domain]);
        setNewDomain('');
    }, [newDomain, allowedDomains]);

    const handleRemoveDomain = useCallback((domain: string) => {
        setAllowedDomains(prev => prev.filter(d => d !== domain));
    }, []);

    const handleDomainNext = useCallback(async () => {
        setDomainSaving(true);
        setDomainError('');
        try {
            await vendorFetch('/api/vendor/settings', apiKey, {
                method: 'PUT',
                body: JSON.stringify({ allowedDomains }),
            });
            setStep(3);
        } catch (err) {
            setDomainError(err instanceof Error ? err.message : 'Failed to save domains');
        } finally {
            setDomainSaving(false);
        }
    }, [apiKey, allowedDomains]);

    const handleFinish = useCallback(() => {
        localStorage.removeItem('amhuman_vendor_onboarding');
        router.push('/vendor/dashboard');
    }, [router]);

    if (loading || authLoading) {
        return (
            <div className="app-page flex min-h-screen flex-col items-center justify-center px-6 py-12">
                <Logo size="sm" />
                <div className="mt-8">
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand" />
                    <p className="mt-3 text-sm text-ink-secondary">Loading your account...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="app-page flex min-h-screen flex-col items-center justify-center px-6 py-12">
                <Logo size="sm" />
                <Card padding="lg" className="max-w-md w-full mt-8 text-center">
                    <p className="text-red-500 text-sm mb-4">{error}</p>
                    <Button variant="primary" onClick={() => router.push('/vendor/dashboard')}>Go to Dashboard</Button>
                </Card>
            </div>
        );
    }

    return (
        <div className="app-page flex min-h-screen flex-col items-center px-6 py-12">
            <div className="orb orb-blue left-[-120px] top-24 opacity-75" />
            <div className="orb orb-tan right-[-100px] bottom-24 opacity-70" />
            <Link href="/" className="mb-6"><Logo size="sm" /></Link>

            <h1 className="font-heading text-4xl font-semibold tracking-tight text-ink mb-2">Welcome to AmHuman</h1>
            <p className="mb-8 text-sm text-ink-secondary">Let&apos;s get you set up in under a minute.</p>

            <StepIndicator current={step} total={3} labels={STEP_LABELS} className="mb-8" />

            <div className="w-full max-w-lg">
                {/* Step 1: Your Keys */}
                {step === 1 && (
                    <Card padding="lg" className="w-full">
                        <div className="flex items-center gap-2 mb-4">
                            <Key className="h-5 w-5 text-brand" />
                            <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Your API Keys</h2>
                        </div>

                        <div className="space-y-4">
                            {/* Frontend key */}
                            <div>
                                <label className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">Frontend Key</label>
                                <p className="mb-1.5 text-xs text-ink-muted">Safe to embed in your site</p>
                                <div className="app-muted-surface flex items-center gap-2 px-4 py-3">
                                    <code className="flex-1 truncate text-sm text-ink">{publishableKey}</code>
                                    <button
                                        onClick={() => copyKey('pk', publishableKey)}
                                        className="whitespace-nowrap text-xs font-semibold text-brand transition-colors hover:text-brand-dark"
                                    >
                                        {copiedField === 'pk' ? 'Copied!' : 'Copy'}
                                    </button>
                                </div>
                            </div>

                            {/* Secret key */}
                            <div>
                                <label className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">Secret Key</label>
                                <div className="flex items-center gap-1.5 mb-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                                    <p className="text-xs text-amber-600 font-medium">Keep on your server. Do not expose in frontend code.</p>
                                </div>
                                <div className="flex items-center gap-2 rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-3">
                                    <code className="flex-1 truncate text-sm text-ink">
                                        {showSecretKey ? apiKey : apiKey.substring(0, 10) + '••••••••••••••••'}
                                    </code>
                                    <button
                                        onClick={() => setShowSecretKey(!showSecretKey)}
                                        className="text-ink-muted transition-colors hover:text-ink"
                                    >
                                        {showSecretKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                    <button
                                        onClick={() => copyKey('sk', apiKey)}
                                        className="whitespace-nowrap text-xs font-semibold text-brand transition-colors hover:text-brand-dark"
                                    >
                                        {copiedField === 'sk' ? 'Copied!' : 'Copy'}
                                    </button>
                                </div>
                            </div>

                            {/* Test key */}
                            <div>
                                <label className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">Test Key</label>
                                <p className="mb-1.5 text-xs text-ink-muted">For sandbox testing with reserved handles</p>
                                <div className="app-muted-surface flex items-center gap-2 px-4 py-3">
                                    <code className="flex-1 truncate text-sm text-ink">{testPublishableKey}</code>
                                    <button
                                        onClick={() => copyKey('tpk', testPublishableKey)}
                                        className="whitespace-nowrap text-xs font-semibold text-brand transition-colors hover:text-brand-dark"
                                    >
                                        {copiedField === 'tpk' ? 'Copied!' : 'Copy'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="mt-6 flex justify-end">
                            <Button variant="primary" onClick={() => setStep(2)}>
                                <span className="flex items-center gap-1.5">Next <ArrowRight className="w-4 h-4" /></span>
                            </Button>
                        </div>
                    </Card>
                )}

                {/* Step 2: Add Domain */}
                {step === 2 && (
                    <Card padding="lg" className="w-full">
                        <div className="flex items-center gap-2 mb-4">
                            <Globe className="h-5 w-5 text-brand" />
                            <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Add Your Domain</h2>
                        </div>

                        <p className="mb-4 text-sm text-ink-secondary">
                            Whitelist the domains where you&apos;ll embed the widget.
                            <span className="text-ink-muted"> localhost is allowed automatically for development.</span>
                        </p>

                        <div className="flex gap-2 mb-3">
                            <input
                                type="text"
                                value={newDomain}
                                onChange={e => setNewDomain(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleAddDomain()}
                                placeholder="yourdomain.com"
                                className="app-input flex-1"
                            />
                            <Button variant="primary" onClick={handleAddDomain}>
                                <span className="flex items-center gap-1"><Plus className="w-4 h-4" /> Add</span>
                            </Button>
                        </div>

                        {domainError && <p className="text-xs text-red-500 mb-3">{domainError}</p>}

                        {allowedDomains.length > 0 && (
                            <div className="space-y-2 mb-4">
                                {allowedDomains.map(domain => (
                                    <div key={domain} className="app-muted-surface flex items-center justify-between px-4 py-2">
                                        <span className="text-sm text-ink">{domain}</span>
                                        <button onClick={() => handleRemoveDomain(domain)} className="text-ink-muted transition-colors hover:text-red-500">
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {allowedDomains.length === 0 && (
                            <div className="py-6 text-center text-sm text-ink-muted">
                                No domains added yet. You can skip this and add them later.
                            </div>
                        )}

                        <div className="mt-4 flex justify-between">
                            <Button variant="secondary" onClick={() => setStep(1)}>
                                <span className="flex items-center gap-1.5"><ArrowLeft className="w-4 h-4" /> Back</span>
                            </Button>
                            <Button variant="primary" onClick={handleDomainNext} disabled={domainSaving}>
                                <span className="flex items-center gap-1.5">
                                    {domainSaving ? 'Saving...' : 'Next'} {!domainSaving && <ArrowRight className="w-4 h-4" />}
                                </span>
                            </Button>
                        </div>
                    </Card>
                )}

                {/* Step 3: Integration Snippet */}
                {step === 3 && (
                    <Card padding="lg" className="w-full">
                        <div className="flex items-center gap-2 mb-4">
                            <Code2 className="h-5 w-5 text-brand" />
                            <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Drop In the Widget</h2>
                        </div>

                        <p className="mb-4 text-sm text-ink-secondary">
                            Copy the snippet for your framework. Your frontend key is pre-filled.
                        </p>

                        <CodeTabs tabs={buildSnippetTabs(publishableKey)} />

                        <p className="mt-4 text-center text-xs text-ink-muted">
                            Need backend validation for high-stakes flows?{' '}
                            <Link href="/vendor/docs" className="font-medium text-brand transition-colors hover:text-brand-dark">See the full docs →</Link>
                        </p>

                        <div className="mt-6 flex justify-between">
                            <Button variant="secondary" onClick={() => setStep(2)}>
                                <span className="flex items-center gap-1.5"><ArrowLeft className="w-4 h-4" /> Back</span>
                            </Button>
                            <Button variant="primary" onClick={handleFinish}>
                                <span className="flex items-center gap-1.5">Go to Dashboard <ArrowRight className="w-4 h-4" /></span>
                            </Button>
                        </div>
                    </Card>
                )}

                <p className="text-center mt-6">
                    <button
                        onClick={handleFinish}
                        className="text-xs text-ink-muted transition-colors hover:text-ink"
                    >
                        Skip onboarding →
                    </button>
                </p>
            </div>
        </div>
    );
}
