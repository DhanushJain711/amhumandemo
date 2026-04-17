'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, StatCard, Badge, Button, CodeTabs, CopyButton } from '@amhuman/ui';
import type { CodeTab } from '@amhuman/ui';
import { BarChart3, Clock, CheckCircle, Activity, Copy, Plus, Loader2, AlertCircle, Check, Eye, EyeOff, Shield, Globe, X, Save, ChevronDown, ExternalLink, Key } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { getDashboardPathForRole, normalizeAppRole } from '@/lib/route-access';
import { useAuth } from '@/providers/AuthProvider';
import { getApiBaseUrl } from '@/lib/api-base-url';

const API_URL = getApiBaseUrl();

type VerificationLevel = 'ping' | 'biometric' | 'full';

const LEVEL_INFO: Record<VerificationLevel, { name: string; description: string; useCases: string }> = {
    ping: {
        name: 'Ping',
        description: 'User taps Approve/Deny on their device. Lowest friction.',
        useCases: 'Login confirmations, age gates, low-value actions',
    },
    biometric: {
        name: 'Biometric',
        description: 'Live face+voice+palm challenge in an embedded widget.',
        useCases: 'Financial transactions, ticket purchases, account recovery',
    },
    full: {
        name: 'Full',
        description: 'Complete multi-modal liveness test with device attestation.',
        useCases: 'Regulated industries, high-value transactions, identity binding',
    },
};

interface VendorProfile {
    id: string;
    name: string;
    email: string;
    tier: string;
    callbackUrl: string | null;
    defaultVerificationLevel: VerificationLevel;
    allowedDomains: string[];
    publishableKey: string;
    testPublishableKey: string;
    createdAt: string;
}

interface UsageDay {
    date: string;
    requestCount: number;
    confirmCount: number;
    denyCount: number;
    expireCount: number;
}

interface Totals {
    totalRequests: number;
    totalConfirmed: number;
    totalDenied: number;
    totalExpired: number;
}

interface VendorDashboardResponse {
    success: boolean;
    data: {
        vendor: VendorProfile;
        usage: UsageDay[];
        totals: Totals;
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
            (data as { error?: string }).error || `Request failed with status ${res.status}`,
            res.status,
            data,
        );
    }
    return data as T;
}

function Skeleton({ className = '' }: { className?: string }) {
    return <div className={`animate-pulse bg-slate-200 rounded-lg ${className}`} />;
}

function normalizeDomainInput(input: string): string | null {
    const trimmed = input.trim();
    if (!trimmed) return null;

    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

    try {
        const parsed = new URL(withProtocol);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return null;
        }
        return `${parsed.protocol}//${parsed.host}`.toLowerCase();
    } catch {
        return null;
    }
}

export default function VendorDashboardPage(): React.JSX.Element {
    const { user, loading: authLoading, signOut } = useAuth();
    const router = useRouter();
    const userRole = normalizeAppRole(user?.user_metadata?.role);

    // Data
    const [vendor, setVendor] = useState<VendorProfile | null>(null);
    const [usage, setUsage] = useState<UsageDay[]>([]);
    const [totals, setTotals] = useState<Totals | null>(null);

    // API key
    const [apiKey, setApiKey] = useState<string>('');
    const [publishableKey, setPublishableKey] = useState<string>('');
    const [testPublishableKey, setTestPublishableKey] = useState<string>('');
    const [showApiKey, setShowApiKey] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    // Webhook
    const [webhookUrl, setWebhookUrl] = useState('');
    const [webhookSaving, setWebhookSaving] = useState(false);
    const [webhookMsg, setWebhookMsg] = useState('');

    // Key generation
    const [newKey, setNewKey] = useState<string | null>(null);
    const [generatingKey, setGeneratingKey] = useState(false);

    // Verification settings
    const [verificationLevel, setVerificationLevel] = useState<VerificationLevel>('ping');
    const [pendingVerificationLevel, setPendingVerificationLevel] = useState<VerificationLevel>('ping');
    const [levelSaving, setLevelSaving] = useState(false);
    const [levelMsg, setLevelMsg] = useState('');

    // Allowed domains
    const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
    const [newDomain, setNewDomain] = useState('');
    const [domainsSaving, setDomainsSaving] = useState(false);
    const [domainsMsg, setDomainsMsg] = useState('');

    // State
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [needsSetup, setNeedsSetup] = useState(false);

    // Load stored API key and fetch dashboard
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

        const onboarding = localStorage.getItem('amhuman_vendor_onboarding');
        if (onboarding === 'pending') {
            router.push('/vendor/onboarding');
            return;
        }

        const storedKey = localStorage.getItem('amhuman_vendor_api_key');
        if (!storedKey) {
            setNeedsSetup(true);
            setLoading(false);
            return;
        }

        setApiKey(storedKey);
    }, [authLoading, router, user, userRole]);

    // Fetch dashboard data when API key is ready
    const fetchDashboard = useCallback(async () => {
        if (!apiKey) return;
        setLoading(true);
        setError(null);

        try {
            const resp = await vendorFetch<VendorDashboardResponse>('/api/vendor/dashboard', apiKey);
            setVendor(resp.data.vendor);
            setUsage(resp.data.usage);
            setTotals(resp.data.totals);
            if (resp.data.vendor.publishableKey) {
                setPublishableKey(resp.data.vendor.publishableKey);
            }
            if (resp.data.vendor.testPublishableKey) {
                setTestPublishableKey(resp.data.vendor.testPublishableKey);
            }
            if (resp.data.vendor.callbackUrl) {
                setWebhookUrl(resp.data.vendor.callbackUrl);
            }
            if (resp.data.vendor.defaultVerificationLevel) {
                setVerificationLevel(resp.data.vendor.defaultVerificationLevel);
                setPendingVerificationLevel(resp.data.vendor.defaultVerificationLevel);
            }
            if (resp.data.vendor.allowedDomains) {
                setAllowedDomains(resp.data.vendor.allowedDomains);
            }
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                setError('Your API key is invalid or expired. Please re-register.');
                setNeedsSetup(true);
                localStorage.removeItem('amhuman_vendor_api_key');
            } else {
                setError(err instanceof Error ? err.message : 'Failed to load dashboard');
            }
        } finally {
            setLoading(false);
        }
    }, [apiKey]);

    useEffect(() => {
        if (apiKey) {
            fetchDashboard();
        }
    }, [apiKey, fetchDashboard]);

    // Auto-register vendor if API key is missing
    const handleSetup = useCallback(async () => {
        if (!user?.email) return;
        setLoading(true);
        setError(null);

        try {
            // Try to register — if already registered (409), that's expected
            const res = await fetch(`${API_URL}/api/vendor/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: user.user_metadata?.company_name || 'My Company',
                    email: user.email,
                    password: 'supabase-auth-managed', // Dummy — Supabase handles real auth
                }),
            });

            const data = await res.json().catch(() => ({}));

            if (res.ok && data?.data?.apiKey) {
                const key = data.data.apiKey;
                localStorage.setItem('amhuman_vendor_api_key', key);
                setApiKey(key);
                setNeedsSetup(false);
            } else if (res.status === 409) {
                // Already registered — vendor needs to contact support or regenerate
                setError('A vendor account with this email already exists. If you lost your API key, please contact support.');
            } else {
                throw new Error(data?.error || 'Failed to set up vendor account');
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Setup failed');
        } finally {
            setLoading(false);
        }
    }, [user]);

    // Generate new API key
    const generateNewKey = useCallback(async () => {
        if (!apiKey) return;
        setGeneratingKey(true);
        try {
            const resp = await vendorFetch<{ success: boolean; data: { apiKey: string } }>(
                '/api/vendor/keys', apiKey, { method: 'POST' },
            );
            const regeneratedKey = resp.data.apiKey;
            setNewKey(regeneratedKey);
            setApiKey(regeneratedKey);
            localStorage.setItem('amhuman_vendor_api_key', regeneratedKey);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to generate key');
        } finally {
            setGeneratingKey(false);
        }
    }, [apiKey]);

    // Save webhook URL
    const saveWebhook = useCallback(async () => {
        if (!apiKey) return;
        setWebhookSaving(true);
        setWebhookMsg('');
        try {
            await vendorFetch('/api/verify/webhook/register', apiKey, {
                method: 'POST',
                body: JSON.stringify({ callbackUrl: webhookUrl }),
            });
            setWebhookMsg('Webhook URL saved successfully!');
        } catch (err) {
            setWebhookMsg(err instanceof Error ? err.message : 'Failed to save webhook');
        } finally {
            setWebhookSaving(false);
        }
    }, [apiKey, webhookUrl]);

    const copyKey = useCallback(async (key: string, field: string) => {
        await navigator.clipboard.writeText(key);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    }, []);

    // Save verification level
    const saveVerificationLevel = useCallback(async () => {
        if (!apiKey) return;
        setLevelSaving(true);
        setLevelMsg('');
        try {
            await vendorFetch('/api/vendor/settings', apiKey, {
                method: 'PUT',
                body: JSON.stringify({ defaultVerificationLevel: pendingVerificationLevel }),
            });
            setVerificationLevel(pendingVerificationLevel);
            setLevelMsg('Saved!');
            setTimeout(() => setLevelMsg(''), 2000);
        } catch (err) {
            setLevelMsg(err instanceof Error ? err.message : 'Failed to save');
        } finally {
            setLevelSaving(false);
        }
    }, [apiKey, pendingVerificationLevel]);

    // Add a domain to the allowed list
    const addDomain = useCallback(async () => {
        if (!apiKey || !newDomain.trim()) return;
        const domain = normalizeDomainInput(newDomain);
        if (!domain) {
            setDomainsMsg('Enter a valid domain (example: checkout.example.com)');
            return;
        }
        if (allowedDomains.includes(domain)) {
            setDomainsMsg('Domain already added');
            return;
        }
        if (allowedDomains.length >= 10) {
            setDomainsMsg('Maximum 10 domains allowed');
            return;
        }
        const updated = [...allowedDomains, domain];
        setDomainsSaving(true);
        setDomainsMsg('');
        try {
            await vendorFetch('/api/vendor/settings', apiKey, {
                method: 'PUT',
                body: JSON.stringify({ allowedDomains: updated }),
            });
            setAllowedDomains(updated);
            setNewDomain('');
            setDomainsMsg('Domain added!');
            setTimeout(() => setDomainsMsg(''), 2000);
        } catch (err) {
            setDomainsMsg(err instanceof Error ? err.message : 'Failed to add domain');
        } finally {
            setDomainsSaving(false);
        }
    }, [apiKey, newDomain, allowedDomains]);

    // Remove a domain
    const removeDomain = useCallback(async (domain: string) => {
        if (!apiKey) return;
        const updated = allowedDomains.filter((d) => d !== domain);
        setDomainsSaving(true);
        setDomainsMsg('');
        try {
            await vendorFetch('/api/vendor/settings', apiKey, {
                method: 'PUT',
                body: JSON.stringify({ allowedDomains: updated }),
            });
            setAllowedDomains(updated);
        } catch (err) {
            setDomainsMsg(err instanceof Error ? err.message : 'Failed to remove domain');
        } finally {
            setDomainsSaving(false);
        }
    }, [apiKey, allowedDomains]);

    // ── Auth loading ──
    if (authLoading) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="h-8 w-8 animate-spin text-brand" />
            </div>
        );
    }

    // ── Needs setup (API key missing, first-time login) ──
    if (needsSetup) {
        return (
            <div>
                <div className="flex items-center justify-between mb-8">
                    <div>
                        <h1 className="mb-1 font-heading text-3xl font-semibold tracking-tight text-ink">Vendor Dashboard</h1>
                        <p className="text-sm text-ink-secondary">
                            {user?.email ? `Logged in as ${user.email}` : 'Setting up your account...'}
                        </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={signOut}>Sign Out</Button>
                </div>

                <Card padding="lg" className="max-w-lg">
                    <div className="text-center">
                        <div className="text-4xl mb-4">🔑</div>
                        <h2 className="mb-2 font-heading text-2xl font-semibold tracking-tight text-ink">Complete Your Setup</h2>
                        <p className="mb-6 text-sm text-ink-secondary">
                            We need to generate your API key to activate your vendor dashboard.
                        </p>

                        {error && <p className="text-sm text-red-500 mb-4">{error}</p>}

                        <Button variant="primary" size="lg" className="w-full" onClick={handleSetup} disabled={loading}>
                            {loading ? (
                                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Setting up...</>
                            ) : (
                                'Generate API Key & Activate Dashboard'
                            )}
                        </Button>
                    </div>
                </Card>
            </div>
        );
    }

    // ── Loading ──
    if (loading) {
        return (
            <div>
                <div className="flex items-center justify-between mb-8">
                    <Skeleton className="h-8 w-48" />
                    <Skeleton className="h-9 w-24" />
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
                </div>
                <Skeleton className="h-40 mb-8" />
                <div className="grid lg:grid-cols-2 gap-8">
                    <Skeleton className="h-48" />
                    <Skeleton className="h-48" />
                </div>
            </div>
        );
    }

    // ── Error ──
    if (error && !vendor) {
        return (
            <div className="flex flex-col items-center justify-center py-16">
                <AlertCircle className="w-12 h-12 text-red-500 mb-4" strokeWidth={1.5} />
                <h2 className="mb-2 font-heading text-2xl font-semibold tracking-tight text-ink">Error</h2>
                <p className="mb-6 text-ink-secondary">{error}</p>
                <Button variant="primary" onClick={fetchDashboard}>Retry</Button>
            </div>
        );
    }

    if (!vendor || !totals) return <></>;

    const successRate = totals.totalRequests > 0
        ? Math.round((totals.totalConfirmed / totals.totalRequests) * 1000) / 10
        : 0;

    const todayUsage = usage.length > 0 ? usage[usage.length - 1] : null;
    const chartHeight = 120;
    const chartData = usage.map((d) => d.requestCount);
    const maxVal = Math.max(...chartData, 1);

    const chartStartDate = usage.length > 0
        ? new Date(usage[0]!.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : '';
    const chartEndDate = usage.length > 0
        ? new Date(usage[usage.length - 1]!.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : '';

    const maskedApiKey = `${apiKey.slice(0, 8)}${'•'.repeat(12)}${apiKey.slice(-4)}`;

    const snippetTabs: CodeTab[] = [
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

    return (
        <div>
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
                <div>
                    <div className="flex items-center gap-3 mb-1">
                        <h1 className="font-heading text-3xl font-semibold tracking-tight text-ink">Welcome, {vendor.name}</h1>
                        <Badge variant="tier">{vendor.tier.charAt(0).toUpperCase() + vendor.tier.slice(1)}</Badge>
                    </div>
                    <p className="text-sm text-ink-secondary">Manage your integration, keys, and usage.</p>
                </div>
                <Button variant="secondary" size="sm" onClick={signOut}>Sign Out</Button>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                <StatCard label="Today" value={todayUsage?.requestCount ?? 0} icon={<Activity className="w-4 h-4" strokeWidth={1.5} />} />
                <StatCard label="This Month" value={totals.totalRequests.toLocaleString()} icon={<BarChart3 className="w-4 h-4" strokeWidth={1.5} />} />
                <StatCard label="Success Rate" value={`${successRate}%`} icon={<CheckCircle className="w-4 h-4" strokeWidth={1.5} />} />
                <StatCard label="Total Confirmed" value={totals.totalConfirmed.toLocaleString()} icon={<Clock className="w-4 h-4" strokeWidth={1.5} />} />
            </div>

            {/* Quick Integration */}
            <Card className="mb-8" padding="md">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Quick Integration</h2>
                    <Link href="/vendor/docs" className="inline-flex items-center gap-1 text-sm font-medium text-brand transition-colors hover:text-brand-dark">
                        Full docs <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                </div>

                <div className="mb-4">
                    <label className="mb-1.5 block font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-ink-muted">Your frontend key</label>
                    <div className="app-muted-surface flex items-center gap-2 p-3">
                        <code className="flex-1 break-all text-sm font-mono text-ink">{publishableKey}</code>
                        <button onClick={() => copyKey(publishableKey, 'pk')} className="p-2 text-ink-muted transition-colors hover:text-brand">
                            {copiedField === 'pk' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                        </button>
                    </div>
                </div>

                <CodeTabs tabs={snippetTabs} />
            </Card>

            {/* Chart */}
            <Card className="mb-8" padding="md">
                <h2 className="mb-4 font-heading text-xl font-semibold tracking-tight text-ink">Daily Verifications (Last 30 Days)</h2>
                {chartData.length === 0 ? (
                    <p className="py-8 text-center text-ink-muted">No usage data yet. Start making verification requests to see your chart.</p>
                ) : (
                    <>
                        <div className="flex items-end gap-1" style={{ height: chartHeight }}>
                            {chartData.map((val, i) => (
                                <div
                                    key={i}
                                    className="flex-1 cursor-pointer rounded-t bg-brand/80 transition-colors hover:bg-brand"
                                    style={{ height: `${(val / maxVal) * chartHeight}px`, minHeight: val > 0 ? 2 : 0 }}
                                    title={`${new Date(usage[i]!.date).toLocaleDateString()}: ${val} requests`}
                                />
                            ))}
                        </div>
                        <div className="mt-2 flex justify-between text-xs text-ink-muted">
                            <span>{chartStartDate}</span><span>{chartEndDate}</span>
                        </div>
                    </>
                )}
            </Card>

            {/* API Keys */}
            <Card className="mb-8" padding="md">
                <div className="flex items-center gap-2 mb-4">
                    <Key className="h-5 w-5 text-brand" strokeWidth={1.5} />
                    <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">API Keys</h2>
                </div>

                {newKey && (
                    <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200">
                        <p className="text-xs text-amber-700 font-semibold mb-2">Save this key — it won&apos;t be shown again!</p>
                        <div className="flex items-center gap-2">
                            <code className="flex-1 break-all rounded border border-amber-200 bg-white p-2 font-mono text-xs text-ink">
                                {newKey}
                            </code>
                            <button onClick={() => copyKey(newKey, 'newKey')} className="p-2 text-ink-muted transition-colors hover:text-brand">
                                {copiedField === 'newKey' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                            </button>
                        </div>
                    </div>
                )}

                <div className="space-y-3">
                    {/* Frontend key */}
                    <div className="app-muted-surface p-3">
                        <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <span className="text-xs font-semibold text-ink">Frontend key</span>
                                    <span className="text-xs text-green-600 bg-green-50 px-1.5 py-0.5 rounded">Safe to embed in your site</span>
                                </div>
                                <code className="text-sm font-mono text-ink break-all">{publishableKey}</code>
                            </div>
                            <button onClick={() => copyKey(publishableKey, 'frontendKey')} className="ml-2 p-2 text-ink-muted transition-colors hover:text-brand">
                                {copiedField === 'frontendKey' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                            </button>
                        </div>
                    </div>

                    {/* Secret key */}
                    <div className="app-muted-surface p-3">
                        <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <span className="text-xs font-semibold text-ink">Secret key</span>
                                    <span className="text-xs text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">Keep on your server</span>
                                </div>
                                <code className="text-sm font-mono text-ink break-all">
                                    {showApiKey ? apiKey : maskedApiKey}
                                </code>
                            </div>
                            <div className="flex gap-1 ml-2">
                                <button onClick={() => setShowApiKey(!showApiKey)} className="p-2 text-ink-muted transition-colors hover:text-brand">
                                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                                <button onClick={() => copyKey(apiKey, 'secretKey')} className="p-2 text-ink-muted transition-colors hover:text-brand">
                                    {copiedField === 'secretKey' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                                </button>
                                <Button variant="secondary" size="sm" onClick={generateNewKey} disabled={generatingKey} className="ml-1">
                                    {generatingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Regenerate'}
                                </Button>
                            </div>
                        </div>
                    </div>

                    {/* Test key */}
                    <div className="app-muted-surface p-3">
                        <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-0.5">
                                    <span className="text-xs font-semibold text-ink">Test key</span>
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-ink-secondary">For sandbox testing</span>
                                </div>
                                <code className="text-sm font-mono text-ink break-all">{testPublishableKey}</code>
                            </div>
                            <button onClick={() => copyKey(testPublishableKey, 'testKey')} className="ml-2 p-2 text-ink-muted transition-colors hover:text-brand">
                                {copiedField === 'testKey' ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                            </button>
                        </div>
                    </div>
                </div>
            </Card>

            {/* Allowed Domains */}
            <Card className="mb-8" padding="md">
                <div className="flex items-center gap-2 mb-4">
                    <Globe className="h-5 w-5 text-brand" strokeWidth={1.5} />
                    <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Allowed Domains</h2>
                </div>
                <p className="mb-4 text-sm text-ink-secondary">
                    These domains are allowed to embed the AmHuman verification widget via iframe.
                    Add every domain where you plan to use the widget (e.g., <code className="rounded bg-brand/[0.08] px-1 py-0.5 text-xs text-brand">checkout.example.com</code>).
                </p>

                <div className="flex gap-2 mb-4">
                    <input
                        type="text"
                        value={newDomain}
                        onChange={(e) => setNewDomain(e.target.value)}
                        placeholder="checkout.example.com"
                        autoComplete="off"
                        className="app-input flex-1 font-mono"
                        onKeyDown={(e) => { if (e.key === 'Enter') addDomain(); }}
                    />
                    <Button variant="primary" size="sm" onClick={addDomain} disabled={domainsSaving || !newDomain.trim()}>
                        {domainsSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Plus className="w-4 h-4 mr-1" strokeWidth={1.5} />}
                        Add
                    </Button>
                </div>

                {domainsMsg && (
                    <p className={`text-sm mb-3 ${domainsMsg.includes('added') ? 'text-green-600' : 'text-red-500'}`}>
                        {domainsMsg}
                    </p>
                )}

                {allowedDomains.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-black/10 py-4 text-center text-sm text-ink-muted">
                        No domains added yet. Add domains to enable widget embedding.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {allowedDomains.map((domain) => (
                            <div key={domain} className="app-muted-surface flex items-center justify-between p-3">
                                <code className="text-sm font-mono text-ink break-all">{domain}</code>
                                <button
                                    onClick={() => removeDomain(domain)}
                                    disabled={domainsSaving}
                                    className="p-1.5 text-ink-muted transition-colors hover:text-red-500"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        ))}
                        <p className="mt-2 text-xs text-ink-muted">{allowedDomains.length}/10 domains used</p>
                    </div>
                )}
            </Card>

            {/* Verification Settings */}
            <Card className="mb-8" padding="md">
                <div className="flex items-center gap-2 mb-4">
                    <Shield className="h-5 w-5 text-brand" strokeWidth={1.5} />
                    <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Verification Settings</h2>
                    {levelSaving && <Loader2 className="h-4 w-4 animate-spin text-brand" />}
                    {levelMsg && <span className={`text-sm ${levelMsg === 'Saved!' ? 'text-green-600' : 'text-red-500'}`}>{levelMsg}</span>}
                </div>
                <p className="mb-4 text-sm text-ink-secondary">Choose the default level of proof required when vendors request verification.</p>

                <div className="grid sm:grid-cols-3 gap-3">
                    {(Object.keys(LEVEL_INFO) as VerificationLevel[]).map((level) => {
                        const info = LEVEL_INFO[level];
                        const isActive = pendingVerificationLevel === level;
                        return (
                            <button
                                key={level}
                                onClick={() => setPendingVerificationLevel(level)}
                                disabled={levelSaving}
                                className={`rounded-xl border-2 p-4 text-left transition-all ${isActive
                                        ? 'border-brand bg-brand/[0.06] ring-2 ring-brand/15'
                                        : 'border-black/8 bg-white hover:border-brand/30'
                                    }`}
                            >
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-sm font-bold text-ink">{info.name}</span>
                                    {isActive && <Check className="w-4 h-4 text-brand" />}
                                </div>
                                <p className="mb-2 text-xs text-ink-secondary">{info.description}</p>
                                <p className="text-xs text-ink-muted">Use cases: {info.useCases}</p>
                            </button>
                        );
                    })}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-ink-muted">
                        Current default: <span className="font-semibold text-ink-secondary">{LEVEL_INFO[verificationLevel].name}</span>
                    </p>
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={saveVerificationLevel}
                        disabled={levelSaving || verificationLevel === pendingVerificationLevel}
                    >
                        {levelSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" strokeWidth={1.5} />}
                        Save
                    </Button>
                </div>
            </Card>

            {/* Webhook Configuration (collapsible) */}
            <Card className="mb-8" padding="md">
                <details>
                    <summary className="cursor-pointer list-none">
                        <div className="flex items-center justify-between">
                            <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Webhook Configuration</h2>
                            <ChevronDown className="w-5 h-5 text-ink-muted transition-transform details-open:rotate-180" />
                        </div>
                        <p className="mt-1 text-sm text-ink-secondary">Receive real-time notifications when verifications complete.</p>
                    </summary>

                    <div className="mt-4 border-t border-black/5 pt-4">
                        <div className="mb-4">
                            <label className="mb-1 block text-sm font-medium text-ink">Webhook URL</label>
                            <input
                                type="url"
                                value={webhookUrl}
                                onChange={(e) => setWebhookUrl(e.target.value)}
                                placeholder="https://your-api.com/webhooks/amhuman"
                                className="app-input w-full font-mono"
                            />
                        </div>

                        <div className="flex gap-2 mb-4">
                            <Button variant="primary" size="sm" onClick={saveWebhook} disabled={webhookSaving}>
                                {webhookSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                                Save URL
                            </Button>
                        </div>

                        {webhookMsg && (
                            <p className={`text-sm mb-4 ${webhookMsg.includes('success') ? 'text-green-600' : 'text-red-500'}`}>
                                {webhookMsg}
                            </p>
                        )}

                        <div className="border-t border-black/5 pt-4">
                            <ul className="space-y-2 text-sm">
                                <li><Link href="/vendor/docs#webhooks" className="text-brand transition-colors hover:text-brand-dark">Webhook Setup Guide</Link></li>
                            </ul>
                        </div>
                    </div>
                </details>
            </Card>

            {/* Backend Validation (collapsible) */}
            <Card padding="md">
                <details>
                    <summary className="cursor-pointer list-none">
                        <div className="flex items-center justify-between">
                            <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Backend Validation (optional)</h2>
                            <ChevronDown className="w-5 h-5 text-ink-muted transition-transform details-open:rotate-180" />
                        </div>
                        <p className="mt-1 text-sm text-ink-secondary">Validate verification results server-side for extra security.</p>
                    </summary>

                    <div className="mt-4 border-t border-black/5 pt-4">
                        <p className="mb-3 text-sm text-ink-secondary">
                            After a user completes verification on the frontend, you can validate the result token on your server
                            using your secret API key. This prevents client-side tampering.
                        </p>
                        <Link href="/vendor/docs#backend-validation" className="inline-flex items-center gap-1 text-sm font-medium text-brand transition-colors hover:text-brand-dark">
                            Backend validation docs <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                </details>
            </Card>
        </div>
    );
}
