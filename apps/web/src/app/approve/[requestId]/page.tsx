'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Logo, ApprovalCard, Badge } from '@amhuman/ui';
import { CheckCircle, XCircle, Clock, Loader2, AlertCircle, ShieldAlert, X } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api';
import { getDashboardPathForRole, normalizeAppRole } from '@/lib/route-access';
import { useAuth } from '@/providers/AuthProvider';

type PageState = 'loading' | 'pending' | 'approved' | 'denied' | 'expired' | 'error' | 'cooldown' | 'mismatch';

interface VerifyStatusResponse {
    success: boolean;
    data: {
        requestId: string;
        status: string;
        respondedAt: string | null;
        vendorName: string;
        purpose: string | null;
        handle: string;
        expiresAt: string;
    };
}

function StatusPanel({
    icon,
    title,
    children,
}: {
    icon: React.ReactNode;
    title: string;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <div className="state-card w-full max-w-md text-center">
            {icon}
            <h2 className="mt-5 font-heading text-2xl font-semibold tracking-tight text-ink">{title}</h2>
            <div className="mt-3 text-sm leading-relaxed text-ink-secondary">{children}</div>
        </div>
    );
}

export default function ApprovePage({ params }: { params: Promise<{ requestId: string }> }): React.JSX.Element {
    const router = useRouter();
    const { user, loading: authLoading } = useAuth();
    const userRole = normalizeAppRole(user?.user_metadata?.role);
    const [state, setState] = useState<PageState>('loading');
    const [vendorName, setVendorName] = useState('Unknown Vendor');
    const [purpose, setPurpose] = useState('Verification request');
    const [handle, setHandle] = useState('');
    const [requestId, setRequestId] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [seconds, setSeconds] = useState(90);
    const [submitting, setSubmitting] = useState(false);
    const resolvedParamsRef = useRef(false);

    // Resolve params and fetch request status
    useEffect(() => {
        if (authLoading) return;
        if (resolvedParamsRef.current) return;
        resolvedParamsRef.current = true;

        params.then(async ({ requestId: rid }) => {
            setRequestId(rid);

            if (userRole && userRole !== 'user') {
                router.replace(getDashboardPathForRole(userRole));
                return;
            }

            if (!user) {
                router.push(`/login?redirect=/approve/${rid}`);
                return;
            }
            try {
                const resp = await apiClient.get<VerifyStatusResponse>(`/api/verify/status/${rid}`);
                const data = resp.data;

                setVendorName(data.vendorName);
                if (data.purpose) setPurpose(data.purpose);
                setHandle(data.handle);

                if (data.status === 'pending') {
                    const remaining = Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000));
                    if (remaining <= 0) {
                        setState('expired');
                    } else {
                        setSeconds(remaining);
                        setState('pending');
                    }
                } else if (data.status === 'confirmed') {
                    setState('approved');
                } else if (data.status === 'denied') {
                    setState('denied');
                } else {
                    setState('expired');
                }
            } catch (err) {
                if (err instanceof ApiError && err.status === 404) {
                    setErrorMsg('This verification request was not found.');
                } else {
                    setErrorMsg(err instanceof Error ? err.message : 'Failed to load verification request');
                }
                setState('error');
            }
        });
    }, [params, router, authLoading, user, userRole]);

    const handleApprove = useCallback(async () => {
        if (submitting) return;
        setSubmitting(true);
        try {
            await apiClient.post(`/api/verify/respond/${requestId}`, { action: 'confirm' });
            setState('approved');
        } catch (err) {
            if (err instanceof ApiError && err.status === 403) {
                setState('mismatch');
            } else if (err instanceof ApiError && err.status === 429) {
                setErrorMsg(err.message);
                setState('cooldown');
            } else if (err instanceof ApiError && err.status === 410) {
                setState('expired');
            } else {
                setErrorMsg(err instanceof Error ? err.message : 'Failed to approve');
                setState('error');
            }
        } finally {
            setSubmitting(false);
        }
    }, [requestId, submitting]);

    const handleDeny = useCallback(async () => {
        if (submitting) return;
        setSubmitting(true);
        try {
            await apiClient.post(`/api/verify/respond/${requestId}`, { action: 'deny' });
            setState('denied');
        } catch (err) {
            if (err instanceof ApiError && err.status === 403) {
                setState('mismatch');
            } else if (err instanceof ApiError && err.status === 410) {
                setState('expired');
            } else {
                setErrorMsg(err instanceof Error ? err.message : 'Failed to deny');
                setState('error');
            }
        } finally {
            setSubmitting(false);
        }
    }, [requestId, submitting]);

    const handleExpire = useCallback(() => {
        setState('expired');
    }, []);

    const handleCloseOrReturn = useCallback(() => {
        window.close();
        window.setTimeout(() => {
            router.push('/dashboard');
        }, 150);
    }, [router]);

    return (
        <div className="app-page flex min-h-screen flex-col items-center justify-center px-6 py-12">
            <div className="orb orb-blue -left-24 top-12 opacity-75" />
            <div className="orb orb-tan -right-16 bottom-12 opacity-65" />
            <div className="mb-8"><Logo size="sm" /></div>
            <p className="app-pill mb-6">Verification Request</p>

            {state === 'loading' && (
                <StatusPanel
                    icon={<Loader2 className="mx-auto h-10 w-10 animate-spin text-brand" />}
                    title="Loading request"
                >
                    Loading verification request...
                </StatusPanel>
            )}

            {state === 'pending' && (
                <ApprovalCard
                    vendorName={vendorName}
                    purpose={purpose}
                    handle={handle}
                    seconds={seconds}
                    onApprove={handleApprove}
                    onDeny={handleDeny}
                    onExpire={handleExpire}
                />
            )}

            {state === 'approved' && (
                <StatusPanel
                    icon={(
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                            <CheckCircle className="h-10 w-10 text-green-500" strokeWidth={1.5} />
                        </div>
                    )}
                    title="Approved"
                >
                    <p>Verification for {vendorName} was approved.</p>
                    <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">You can close this tab and return to the vendor&apos;s site.</p>
                    <div className="mt-5 flex items-center justify-center gap-4">
                        <button
                            onClick={handleCloseOrReturn}
                            className="btn-primary"
                        >
                            <X className="w-4 h-4" />
                            Close Tab
                        </button>
                        <Link href="/dashboard" className="text-sm font-medium text-brand transition-colors hover:text-brand-dark">Dashboard</Link>
                    </div>
                </StatusPanel>
            )}

            {state === 'denied' && (
                <StatusPanel
                    icon={(
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
                            <XCircle className="h-10 w-10 text-red-500" strokeWidth={1.5} />
                        </div>
                    )}
                    title="Denied"
                >
                    <p>You denied the verification request from {vendorName}.</p>
                    <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">You can close this tab and return to the vendor&apos;s site.</p>
                    <div className="mt-5 flex items-center justify-center gap-4">
                        <button
                            onClick={handleCloseOrReturn}
                            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 font-heading text-sm font-semibold text-white transition-colors hover:bg-[#1f2937]"
                        >
                            <X className="w-4 h-4" />
                            Close Tab
                        </button>
                        <Link href="/dashboard" className="text-sm font-medium text-brand transition-colors hover:text-brand-dark">Dashboard</Link>
                    </div>
                </StatusPanel>
            )}

            {state === 'expired' && (
                <StatusPanel
                    icon={(
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
                            <Clock className="h-10 w-10 text-slate-400" strokeWidth={1.5} />
                        </div>
                    )}
                    title="Request Expired"
                >
                    <p>This verification request has expired.</p>
                    <Link href="/dashboard" className="mt-5 inline-flex text-sm font-medium text-brand transition-colors hover:text-brand-dark">← Back to Dashboard</Link>
                </StatusPanel>
            )}

            {state === 'error' && (
                <StatusPanel
                    icon={(
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
                            <AlertCircle className="h-10 w-10 text-red-500" strokeWidth={1.5} />
                        </div>
                    )}
                    title="Error"
                >
                    <p>{errorMsg}</p>
                    <Link href="/dashboard" className="mt-5 inline-flex text-sm font-medium text-brand transition-colors hover:text-brand-dark">← Back to Dashboard</Link>
                </StatusPanel>
            )}

            {state === 'cooldown' && (
                <StatusPanel
                    icon={(
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
                            <Clock className="h-10 w-10 text-amber-500" strokeWidth={1.5} />
                        </div>
                    )}
                    title="Cooldown Active"
                >
                    <p>{errorMsg}</p>
                    <Link href="/dashboard" className="mt-5 inline-flex text-sm font-medium text-brand transition-colors hover:text-brand-dark">← Back to Dashboard</Link>
                </StatusPanel>
            )}

            {state === 'mismatch' && (
                <StatusPanel
                    icon={(
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
                            <ShieldAlert className="h-10 w-10 text-amber-500" strokeWidth={1.5} />
                        </div>
                    )}
                    title="Wrong Account"
                >
                    <p>This verification was requested for a different account.</p>
                    <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
                        Please sign in with the account that owns the handle <strong className="text-ink">{handle}</strong>.
                    </p>
                    <Link
                        href={`/login?redirect=/approve/${requestId}`}
                        className="btn-primary mt-5"
                    >
                        Sign in with a different account
                    </Link>
                </StatusPanel>
            )}
        </div>
    );
}
