'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ApprovalCard, Badge } from '@amhuman/ui';
import { CheckCircle, XCircle, Clock, Loader2, AlertCircle, LogIn } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import type { VerificationLevel } from '@amhuman/shared';
import { WidgetChallenge } from '../../_lib/widget-challenge';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

type WidgetState =
    | 'loading'
    | 'auth_required'
    | 'ping_pending'
    | 'biometric_pending'
    | 'confirmed'
    | 'denied'
    | 'expired'
    | 'error'
    | 'cooldown';

interface WidgetData {
    requestId: string;
    status: string;
    verificationLevel: VerificationLevel;
    expiresAt: string;
    vendorName: string;
    purpose: string | null;
    handle: string;
    respondedAt: string | null;
}

interface WidgetResponse {
    success: boolean;
    data: WidgetData;
}

// ──────────────────────────────────────────────────────────
// postMessage helpers
// ──────────────────────────────────────────────────────────

function postToParent(type: string, requestId: string, extra?: Record<string, unknown>) {
    if (typeof window === 'undefined' || window.parent === window) return;
    window.parent.postMessage({ type, requestId, ...extra }, '*');
}

function postResize(requestId: string) {
    if (typeof document === 'undefined') return;
    const height = document.documentElement.scrollHeight;
    postToParent('amhuman:resize', requestId, { height });
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export default function WidgetVerifyPage({ params }: { params: Promise<{ requestId: string }> }): React.JSX.Element {
    const { user, loading: authLoading } = useAuth();
    const [state, setState] = useState<WidgetState>('loading');
    const [widgetData, setWidgetData] = useState<WidgetData | null>(null);
    const [errorMsg, setErrorMsg] = useState('');
    const [seconds, setSeconds] = useState(90);
    const [submitting, setSubmitting] = useState(false);
    const [requestId, setRequestId] = useState('');
    const resolvedRef = useRef(false);

    // Notify parent of height changes on state transitions
    useEffect(() => {
        if (requestId) postResize(requestId);
    }, [state, requestId]);

    // ── Fetch widget data ──────────────────────────────────
    useEffect(() => {
        if (authLoading) return;
        if (resolvedRef.current) return;
        resolvedRef.current = true;

        params.then(async ({ requestId: rid }) => {
            setRequestId(rid);

            try {
                const resp = await apiClient.get<WidgetResponse>(`/api/verify/widget/${rid}`);
                const data = resp.data;
                setWidgetData(data);

                // Already responded
                if (data.status === 'confirmed') {
                    setState('confirmed');
                    postToParent('amhuman:verified', rid, { status: 'confirmed' });
                    return;
                }
                if (data.status === 'denied') {
                    setState('denied');
                    postToParent('amhuman:denied', rid, { status: 'denied' });
                    return;
                }
                if (data.status === 'expired') {
                    setState('expired');
                    postToParent('amhuman:expired', rid);
                    return;
                }

                // Pending — check auth
                if (!user) {
                    setState('auth_required');
                    postToParent('amhuman:ready', rid);
                    return;
                }

                // Calculate remaining seconds
                const remaining = Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000));
                if (remaining <= 0) {
                    setState('expired');
                    postToParent('amhuman:expired', rid);
                    return;
                }
                setSeconds(remaining);

                // Route to correct UI based on verification level
                if (data.verificationLevel === 'ping') {
                    setState('ping_pending');
                } else {
                    setState('biometric_pending');
                }

                postToParent('amhuman:ready', rid);
            } catch (err) {
                if (err instanceof ApiError && err.status === 404) {
                    setErrorMsg('This verification request was not found.');
                } else {
                    setErrorMsg(err instanceof Error ? err.message : 'Failed to load verification request');
                }
                setState('error');
                postToParent('amhuman:error', rid, { error: 'Failed to load verification request' });
            }
        });
    }, [params, authLoading, user]);

    // ── Approve / Deny handlers ────────────────────────────
    const handleApprove = useCallback(async () => {
        if (submitting || !requestId) return;
        setSubmitting(true);
        try {
            const resp = await apiClient.post<{ success: boolean; data: { token?: string } }>(
                `/api/verify/respond/${requestId}`,
                { action: 'confirm' },
            );
            setState('confirmed');
            postToParent('amhuman:verified', requestId, {
                status: 'confirmed',
                ...(resp.data.token && { token: resp.data.token }),
            });
        } catch (err) {
            if (err instanceof ApiError && err.status === 429) {
                setErrorMsg(err.message);
                setState('cooldown');
            } else if (err instanceof ApiError && err.status === 410) {
                setState('expired');
                postToParent('amhuman:expired', requestId);
            } else {
                setErrorMsg(err instanceof Error ? err.message : 'Failed to approve');
                setState('error');
                postToParent('amhuman:error', requestId, { error: 'Failed to approve' });
            }
        } finally {
            setSubmitting(false);
        }
    }, [requestId, submitting]);

    const handleBiometricApprove = useCallback(async (biometricSessionId: string) => {
        if (submitting || !requestId) return;
        setSubmitting(true);
        try {
            const resp = await apiClient.post<{ success: boolean; data: { token?: string } }>(
                `/api/verify/respond/${requestId}`,
                { action: 'confirm', biometricSessionId },
            );
            setState('confirmed');
            postToParent('amhuman:verified', requestId, {
                status: 'confirmed',
                ...(resp.data.token && { token: resp.data.token }),
            });
        } catch (err) {
            if (err instanceof ApiError && err.status === 429) {
                setErrorMsg(err.message);
                setState('cooldown');
            } else if (err instanceof ApiError && err.status === 410) {
                setState('expired');
                postToParent('amhuman:expired', requestId);
            } else {
                const message = err instanceof Error ? err.message : 'Failed to complete biometric verification';
                setErrorMsg(message);
                setState('error');
                postToParent('amhuman:error', requestId, { error: message });
            }
        } finally {
            setSubmitting(false);
        }
    }, [requestId, submitting]);

    const handleDeny = useCallback(async () => {
        if (submitting || !requestId) return;
        setSubmitting(true);
        try {
            await apiClient.post(`/api/verify/respond/${requestId}`, { action: 'deny' });
            setState('denied');
            postToParent('amhuman:denied', requestId, { status: 'denied' });
        } catch (err) {
            if (err instanceof ApiError && err.status === 410) {
                setState('expired');
                postToParent('amhuman:expired', requestId);
            } else {
                setErrorMsg(err instanceof Error ? err.message : 'Failed to deny');
                setState('error');
                postToParent('amhuman:error', requestId, { error: 'Failed to deny' });
            }
        } finally {
            setSubmitting(false);
        }
    }, [requestId, submitting]);

    const handleExpire = useCallback(() => {
        setState('expired');
        postToParent('amhuman:expired', requestId);
    }, [requestId]);

    const handleBiometricError = useCallback((message: string) => {
        setErrorMsg(message);
        setState('error');
        postToParent('amhuman:error', requestId, { error: message });
    }, [requestId]);

    // ── Render ─────────────────────────────────────────────

    if (state === 'loading') {
        return (
            <div className="widget-card text-center">
                <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-brand" />
                <p className="text-sm text-ink-secondary">Loading verification...</p>
            </div>
        );
    }

    if (state === 'auth_required') {
        const loginUrl = `/login?redirect=/widget/verify/${requestId}`;
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand/[0.08]">
                    <LogIn className="h-7 w-7 text-brand" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Sign in to verify</h2>
                <p className="mb-4 mt-2 text-sm text-ink-secondary">
                    {widgetData?.vendorName ?? 'A vendor'} is requesting verification
                    {widgetData?.purpose ? ` for: ${widgetData.purpose}` : ''}.
                </p>
                <a
                    href={loginUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary"
                >
                    <LogIn className="w-4 h-4" />
                    Sign in to AmHuman
                </a>
                <p className="mt-3 text-xs text-ink-muted">Opens in a new tab</p>
            </div>
        );
    }

    if (state === 'ping_pending') {
        return (
            <ApprovalCard
                vendorName={widgetData?.vendorName ?? 'Unknown Vendor'}
                purpose={widgetData?.purpose ?? 'Verification request'}
                handle={widgetData?.handle ?? ''}
                seconds={seconds}
                onApprove={handleApprove}
                onDeny={handleDeny}
                onExpire={handleExpire}
                loading={submitting}
            />
        );
    }

    if (state === 'biometric_pending') {
        return (
            <div className="widget-card">
                <Badge variant="pending">Biometric Verification</Badge>
                <div className="mb-5 mt-4 text-center">
                    <p className="font-heading text-xl font-semibold tracking-tight text-ink">
                        {widgetData?.vendorName ?? 'Vendor'} requires biometric verification
                    </p>
                    <p className="mt-1 text-sm text-ink-secondary">
                        {widgetData?.purpose ?? 'Identity verification'}
                    </p>
                </div>
                <div className="mb-5 rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.75)] p-4">
                    <p className="text-sm font-medium text-ink">Complete the live challenge to finish verification.</p>
                    <p className="mt-1 text-xs text-ink-secondary">
                        Your camera and microphone stay inside AmHuman&apos;s verification flow.
                    </p>
                </div>
                <WidgetChallenge
                    onComplete={(biometricSessionId) => {
                        handleBiometricApprove(biometricSessionId);
                    }}
                    onError={handleBiometricError}
                />
                <div className="mt-5 flex gap-3">
                    <button
                        onClick={handleDeny}
                        disabled={submitting}
                        className="flex-1 rounded-full border border-red-200 py-3 font-heading text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                        Deny
                    </button>
                </div>
            </div>
        );
    }

    if (state === 'confirmed') {
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
                    <CheckCircle className="w-8 h-8 text-green-500" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Verified</h2>
                <p className="mt-2 text-sm text-ink-secondary">
                    You approved the request from {widgetData?.vendorName ?? 'the vendor'}.
                </p>
            </div>
        );
    }

    if (state === 'denied') {
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
                    <XCircle className="w-8 h-8 text-red-500" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Denied</h2>
                <p className="mt-2 text-sm text-ink-secondary">
                    You denied the request from {widgetData?.vendorName ?? 'the vendor'}.
                </p>
            </div>
        );
    }

    if (state === 'expired') {
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100">
                    <Clock className="w-8 h-8 text-slate-400" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Request Expired</h2>
                <p className="mt-2 text-sm text-ink-secondary">This verification request has expired.</p>
            </div>
        );
    }

    if (state === 'cooldown') {
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-100">
                    <Clock className="w-8 h-8 text-amber-500" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Cooldown Active</h2>
                <p className="mt-2 text-sm text-ink-secondary">{errorMsg}</p>
            </div>
        );
    }

    // Error state
    return (
        <div className="widget-card text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
                <AlertCircle className="w-8 h-8 text-red-500" strokeWidth={1.5} />
            </div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Error</h2>
            <p className="mt-2 text-sm text-ink-secondary">{errorMsg}</p>
        </div>
    );
}
