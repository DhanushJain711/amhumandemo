'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { HandleDisplay, StatCard, PingCard, Card, type PingCardAction } from '@amhuman/ui';
import { QRCodeSVG } from 'qrcode.react';
import { BarChart3, Clock, CheckCircle, RotateCcw, ExternalLink, ScanFace, Loader2, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiClient, ApiError } from '@/lib/api';
import { getDashboardPathForRole, normalizeAppRole } from '@/lib/route-access';
import { useAuth } from '@/providers/AuthProvider';

interface UserProfile {
    handle: string;
    email: string | null;
    humanSince: string;
    isVerified: boolean;
    status: string;
}

interface UserStats {
    totalVerifications: number;
    approvalRate: number;
    avgResponseTime: number | null;
    nextReverifyDate: string | null;
}

interface HistoryItem {
    requestId: string;
    vendorName: string;
    purpose: string | null;
    verificationLevel: 'ping' | 'biometric' | 'full';
    status: 'pending' | 'confirmed' | 'denied' | 'expired';
    createdAt: string;
    respondedAt: string | null;
    expiresAt: string;
}

interface ActivityActionState {
    submittingAction: 'confirm' | 'deny' | null;
    error: string | null;
}

function timeAgo(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} minute${mins > 1 ? 's' : ''} ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Yesterday';
    return `${days} days ago`;
}

function mapStatus(status: string): 'approved' | 'pending' | 'expired' | 'denied' {
    if (status === 'confirmed') return 'approved';
    if (status === 'pending') return 'pending';
    if (status === 'expired') return 'expired';
    return 'denied';
}

function formatResponseTime(respondedAt: string | null, createdAt: string): string | undefined {
    if (!respondedAt) return undefined;
    const diff = (new Date(respondedAt).getTime() - new Date(createdAt).getTime()) / 1000;
    return `${diff.toFixed(1)}s`;
}

function formatExpiresIn(expiresAt: string): string {
    const diff = new Date(expiresAt).getTime() - Date.now();
    if (diff <= 0) return 'Expired';

    const seconds = Math.floor(diff / 1000);
    if (seconds < 60) {
        return `Expires in ${seconds}s`;
    }

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) {
        return `Expires in ${minutes} minute${minutes === 1 ? '' : 's'}`;
    }

    const hours = Math.floor(minutes / 60);
    return `Expires in ${hours} hour${hours === 1 ? '' : 's'}`;
}

// Loading skeleton component
function Skeleton({ className = '' }: { className?: string }) {
    return <div className={`animate-pulse rounded-2xl bg-black/5 ${className}`} />;
}

export default function DashboardPage(): React.JSX.Element {
    const { user, loading: authLoading } = useAuth();
    const router = useRouter();
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [stats, setStats] = useState<UserStats | null>(null);
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [historyActions, setHistoryActions] = useState<Record<string, ActivityActionState>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const userRole = normalizeAppRole(user?.user_metadata?.role);

    useEffect(() => {
        if (authLoading || !userRole || userRole === 'user') return;
        router.replace(getDashboardPathForRole(userRole));
    }, [authLoading, router, userRole]);

    const fetchData = useCallback(async () => {
        if (userRole && userRole !== 'user') {
            setLoading(false);
            return;
        }

        if (!user) {
            setError('Not authenticated. Please log in or complete the claim flow first.');
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            setError(null);

            const [profileRes, statsRes, historyRes] = await Promise.allSettled([
                apiClient.get<{ success: boolean; data: UserProfile }>('/api/user/profile'),
                apiClient.get<{ success: boolean; data: UserStats }>('/api/user/stats'),
                apiClient.get<{ success: boolean; data: HistoryItem[] }>('/api/verify/history'),
            ]);

            if (profileRes.status === 'fulfilled') {
                setProfile(profileRes.value.data);
            } else {
                const err = profileRes.reason;
                throw new Error(err instanceof ApiError ? err.message : 'Failed to load profile');
            }

            if (statsRes.status === 'fulfilled') {
                setStats(statsRes.value.data);
            }

            if (historyRes.status === 'fulfilled') {
                setHistory(historyRes.value.data);
                setHistoryActions({});
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
        } finally {
            setLoading(false);
        }
    }, [user, userRole]);

    useEffect(() => {
        if (!authLoading && userRole !== 'vendor') {
            fetchData();
        }
    }, [authLoading, fetchData, userRole]);

    // Auth loading
    if (authLoading) {
        return (
            <div className="flex max-w-5xl items-center justify-center py-20">
                <Loader2 className="h-8 w-8 animate-spin text-brand" />
            </div>
        );
    }

    // Error state
    if (error) {
        return (
            <div className="max-w-5xl">
                <div className="flex flex-col items-center justify-center py-16">
                    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
                        <AlertCircle className="h-8 w-8 text-red-500" strokeWidth={1.5} />
                    </div>
                    <h2 className="mb-2 font-heading text-2xl font-semibold tracking-tight text-ink">Something went wrong</h2>
                    <p className="mb-6 max-w-md text-center text-sm leading-relaxed text-ink-secondary">{error}</p>
                    <button
                        onClick={fetchData}
                        className="btn-primary"
                    >
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    // Loading skeletons
    if (loading) {
        return (
            <div className="max-w-5xl">
                <div className="grid md:grid-cols-3 gap-6 mb-8">
                    <Card className="md:col-span-2" padding="lg">
                        <div className="flex gap-6">
                            <div className="flex-1 space-y-3">
                                <Skeleton className="h-8 w-48" />
                                <Skeleton className="h-5 w-32" />
                                <Skeleton className="h-5 w-40" />
                            </div>
                            <Skeleton className="w-[100px] h-[100px]" />
                        </div>
                    </Card>
                    <div className="grid grid-cols-2 md:grid-cols-1 gap-3">
                        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
                    </div>
                </div>
                <Skeleton className="h-6 w-36 mb-4" />
                <div className="space-y-2">
                    {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
                </div>
            </div>
        );
    }

    if (!profile) return <></>;

    async function handleHistoryAction(requestId: string, action: 'confirm' | 'deny') {
        setHistoryActions((currentValue) => ({
            ...currentValue,
            [requestId]: {
                submittingAction: action,
                error: null,
            },
        }));

        try {
            await apiClient.post(`/api/verify/respond/${requestId}`, { action });

            const nextStatus: HistoryItem['status'] = action === 'confirm' ? 'confirmed' : 'denied';
            const respondedAt = new Date().toISOString();

            setHistory((currentValue) => currentValue.map((item) => (
                item.requestId === requestId
                    ? { ...item, status: nextStatus, respondedAt }
                    : item
            )));
            setHistoryActions((currentValue) => ({
                ...currentValue,
                [requestId]: {
                    submittingAction: null,
                    error: null,
                },
            }));
        } catch (actionError) {
            let message = actionError instanceof Error ? actionError.message : 'Unable to update request. Please try again.';

            if (actionError instanceof ApiError) {
                if (actionError.status === 410) {
                    message = 'This request has expired.';
                    setHistory((currentValue) => currentValue.map((item) => (
                        item.requestId === requestId
                            ? { ...item, status: 'expired', respondedAt: null }
                            : item
                    )));
                } else if (actionError.status === 429) {
                    message = actionError.message;
                } else if (actionError.status === 403) {
                    message = 'You are not allowed to respond to this request.';
                }
            }

            setHistoryActions((currentValue) => ({
                ...currentValue,
                [requestId]: {
                    submittingAction: null,
                    error: message,
                },
            }));
        }
    }

    function renderHistoryItem(item: HistoryItem): React.JSX.Element {
        const actionState = historyActions[item.requestId] ?? {
            submittingAction: null,
            error: null,
        };
        const isPendingPing = item.status === 'pending' && item.verificationLevel === 'ping';
        const purpose = item.purpose === 'auth_login'
            ? 'Sign in to AmHuman Social Feed'
            : (item.purpose ?? 'Verification request');

        const actions: PingCardAction[] | undefined = isPendingPing
            ? [
                {
                    label: 'Approve',
                    loadingLabel: 'Approving...',
                    loading: actionState.submittingAction === 'confirm',
                    disabled: actionState.submittingAction !== null,
                    onClick: () => {
                        void handleHistoryAction(item.requestId, 'confirm');
                    },
                },
                {
                    label: 'Deny',
                    variant: 'secondary',
                    loadingLabel: 'Denying...',
                    loading: actionState.submittingAction === 'deny',
                    disabled: actionState.submittingAction !== null,
                    onClick: () => {
                        void handleHistoryAction(item.requestId, 'deny');
                    },
                },
            ]
            : undefined;

        const metaDetail = isPendingPing ? formatExpiresIn(item.expiresAt) : formatResponseTime(item.respondedAt, item.createdAt);

        return (
            <PingCard
                key={item.requestId}
                vendorName={item.vendorName}
                purpose={purpose}
                status={mapStatus(item.status)}
                timestamp={timeAgo(item.createdAt)}
                responseTime={metaDetail}
                actions={actions}
                footerMessage={actionState.error}
                className={isPendingPing ? 'border-brand/15' : undefined}
            />
        );
    }

    const humanSinceFormatted = new Date(profile.humanSince).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });

    return (
        <div className="max-w-5xl">
            <div className="mb-8">
                <span className="app-pill">Dashboard</span>
                <h1 className="mt-5 font-heading text-4xl font-semibold tracking-tight text-ink">Your proof-of-humanity home</h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-secondary">
                    Review your handle, verification history, public profile, and quick actions in one place.
                </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6 mb-8">
                <Card className="md:col-span-2" padding="lg">
                    <div className="flex flex-col sm:flex-row gap-6 items-start">
                        <div className="flex-1">
                            <HandleDisplay
                                handle={profile.handle}
                                verified={profile.isVerified}
                                humanSince={humanSinceFormatted}
                                size="lg"
                                showCopy
                                showShare
                            />
                        </div>
                        <div className="rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.8)] p-4">
                            <QRCodeSVG value={`https://amhuman.org/@${profile.handle}`} size={100} bgColor="white" fgColor="#0C4A6E" />
                        </div>
                    </div>
                </Card>

                <div className="grid grid-cols-2 md:grid-cols-1 gap-3">
                    <StatCard label="Total Verifications" value={stats?.totalVerifications ?? 0} icon={<BarChart3 className="w-4 h-4" strokeWidth={1.5} />} />
                    <StatCard label="Approval Rate" value={stats ? `${Math.round(stats.approvalRate * 100)}%` : '—'} icon={<CheckCircle className="w-4 h-4" strokeWidth={1.5} />} />
                    <StatCard label="Avg Response" value={stats?.avgResponseTime != null ? `${stats.avgResponseTime}s` : '—'} icon={<Clock className="w-4 h-4" strokeWidth={1.5} />} />
                    <StatCard label="Next Re-verify" value={stats?.nextReverifyDate ?? '—'} icon={<RotateCcw className="w-4 h-4" strokeWidth={1.5} />} />
                </div>
            </div>

            {/* ── Recent Activity ── */}
            <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="font-heading text-2xl font-semibold tracking-tight text-ink">Recent Activity</h2>
                </div>
                {history.length === 0 ? (
                    <Card padding="md">
                        <p className="py-6 text-center text-sm text-ink-secondary">
                            No verification requests yet. Once vendors start pinging your handle, they&apos;ll appear here.
                        </p>
                    </Card>
                ) : (
                    <div className="space-y-2">
                        {history.map((item) => renderHistoryItem(item))}
                    </div>
                )}
            </div>

            {/* ── Quick Actions ── */}
            <h2 className="mb-4 font-heading text-2xl font-semibold tracking-tight text-ink">Quick Actions</h2>
            <div className="grid gap-4 sm:grid-cols-2">
                {[
                    { icon: ScanFace, label: 'Re-verify Now', desc: 'Run biometric test again', href: '/claim' },
                    { icon: ExternalLink, label: 'View Public Profile', desc: 'See your /@handle page', href: `/@${profile.handle}` },
                ].map((action) => (
                    <Link key={action.label} href={action.href}>
                        <Card hover padding="md" className="h-full">
                            <action.icon className="mb-3 h-6 w-6 text-brand" strokeWidth={1.5} />
                            <p className="font-heading text-base font-semibold text-ink">{action.label}</p>
                            <p className="mt-1 text-sm text-ink-secondary">{action.desc}</p>
                        </Card>
                    </Link>
                ))}
            </div>
        </div>
    );
}
