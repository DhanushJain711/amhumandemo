'use client';

import React, { Suspense, useState, useEffect, useRef } from 'react';
import { ApprovalCard, Badge } from '@amhuman/ui';
import { CheckCircle, XCircle, Clock, Loader2, AlertCircle, ExternalLink } from 'lucide-react';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { useSearchParams } from 'next/navigation';
import { useWidgetVerification, postToParent } from '../_lib/use-widget-verification';
import type { WidgetState } from '../_lib/use-widget-verification';
import { WidgetChallenge } from '../_lib/widget-challenge';

// ──────────────────────────────────────────────────────────
// V2 Self-Initiating Widget Page
//
// URL: /widget/verify?clientKey=iah_pk_...&handle=bob&purpose=Login
// The widget calls POST /api/verify/initiate itself using the
// publishable key, then proceeds with the normal approval flow.
// ──────────────────────────────────────────────────────────

interface InitiateResponse {
    success: boolean;
    data: {
        requestId: string;
        status: string;
        expiresAt: string;
        ttlSeconds: number;
        verificationLevel: string;
        approveUrl: string;
        isTest?: boolean;
        testHandle?: string;
    };
}

export default function WidgetVerifyV2Page(): React.JSX.Element {
    return (
        <Suspense fallback={
            <div className="widget-card text-center">
                <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-brand" />
                <p className="text-sm text-ink-secondary">Loading...</p>
            </div>
        }>
            <WidgetVerifyV2Inner />
        </Suspense>
    );
}

function WidgetVerifyV2Inner(): React.JSX.Element {
    const searchParams = useSearchParams();
    const clientKey = searchParams.get('clientKey');
    const urlHandle = searchParams.get('handle');
    const purpose = searchParams.get('purpose');

    // Handle can come from URL params (vendor passed it) or user input (widget form)
    const [submittedHandle, setSubmittedHandle] = useState<string | null>(urlHandle);
    const [handleInputValue, setHandleInputValue] = useState('');
    const [handleInputError, setHandleInputError] = useState<string | null>(null);
    const [initiating, setInitiating] = useState(false);

    const [requestId, setRequestId] = useState<string | null>(null);
    const [initError, setInitError] = useState<string | null>(null);
    const [isTest, setIsTest] = useState(false);
    const [testHandle, setTestHandle] = useState<string | null>(null);
    const initiatedRef = useRef(false);

    // Was the handle provided by the vendor via URL params?
    const handleFromVendor = !!urlHandle;

    // ── Initiate verification request ────────────────────
    useEffect(() => {
        if (initiatedRef.current) return;
        if (!clientKey || !submittedHandle) return;
        initiatedRef.current = true;
        setInitiating(true);

        (async () => {
            try {
                const baseUrl = getApiBaseUrl();
                const resp = await fetch(`${baseUrl}/api/verify/initiate`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Client-Key': clientKey,
                    },
                    body: JSON.stringify({
                        handle: submittedHandle,
                        ...(purpose && { purpose }),
                    }),
                });

                const json = await resp.json() as InitiateResponse | { success: false; error: string };

                if (!resp.ok || !json.success) {
                    const errorMsg = (json as { error?: string }).error ?? `Request failed (${resp.status})`;
                    if (handleFromVendor) {
                        // Vendor passed the handle — show dead-end error
                        setInitError(errorMsg);
                    } else {
                        // User typed the handle — let them retry
                        setHandleInputError(errorMsg);
                        setSubmittedHandle(null);
                        initiatedRef.current = false;
                    }
                    setInitiating(false);
                    return;
                }

                const data = (json as InitiateResponse).data;
                setRequestId(data.requestId);
                setInitiating(false);
                if (data.isTest) {
                    setIsTest(true);
                    setTestHandle(data.testHandle ?? null);
                }

                // Notify parent that initiation is complete
                postToParent('amhuman:initiated', data.requestId, {
                    status: data.status,
                    expiresAt: data.expiresAt,
                    verificationLevel: data.verificationLevel,
                });
            } catch (err) {
                const errorMsg = err instanceof Error ? err.message : 'Failed to initiate verification';
                if (handleFromVendor) {
                    setInitError(errorMsg);
                } else {
                    setHandleInputError(errorMsg);
                    setSubmittedHandle(null);
                    initiatedRef.current = false;
                }
                setInitiating(false);
            }
        })();
    }, [clientKey, submittedHandle, purpose, handleFromVendor]);

    // Once we have a requestId, use the shared verification hook
    const widget = useWidgetVerification(requestId);

    // Test mode auto-resolution
    useEffect(() => {
        if (!isTest || !testHandle || !requestId) return;
        if (widget.state !== 'ping_pending' && widget.state !== 'biometric_pending') return;

        if (testHandle === 'test_approve') {
            const timer = setTimeout(() => widget.handleApprove(), 2000);
            return () => clearTimeout(timer);
        }
        if (testHandle === 'test_deny') {
            const timer = setTimeout(() => widget.handleDeny(), 2000);
            return () => clearTimeout(timer);
        }
        // test_expire: just let TTL expire naturally
    }, [isTest, testHandle, requestId, widget.state, widget.handleApprove, widget.handleDeny]);

    // ── Handle input form (when vendor didn't pass handle) ─
    function handleFormSubmit(e: React.FormEvent) {
        e.preventDefault();
        const value = handleInputValue.trim().toLowerCase();

        // Client-side validation: 3-30 chars, alphanumeric + underscores
        if (value.length < 3) {
            setHandleInputError('Handle must be at least 3 characters');
            return;
        }
        if (value.length > 30) {
            setHandleInputError('Handle must be at most 30 characters');
            return;
        }
        if (!/^[a-zA-Z0-9_]+$/.test(value)) {
            setHandleInputError('Handle can only contain letters, numbers, and underscores');
            return;
        }

        setHandleInputError(null);
        setSubmittedHandle(value);
    }

    // ── Show handle input form if no handle yet ──────────
    if (!submittedHandle && !handleFromVendor) {
        return (
            <div className="widget-card">
                <h2 className="text-center font-heading text-2xl font-semibold tracking-tight text-ink">Verify you&apos;re human</h2>
                <p className="mb-6 mt-2 text-center text-sm text-ink-secondary">
                    Enter your AmHuman handle to continue
                </p>
                <form onSubmit={handleFormSubmit}>
                    <div className="flex gap-2">
                        <div className="relative flex-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 select-none text-sm font-medium text-ink-muted">@</span>
                            <input
                                type="text"
                                value={handleInputValue}
                                onChange={(e) => {
                                    setHandleInputValue(e.target.value);
                                    if (handleInputError) setHandleInputError(null);
                                }}
                                placeholder="your_handle"
                                autoFocus
                                className="app-input w-full pl-8 pr-3"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={initiating}
                            className="btn-primary whitespace-nowrap px-5 py-3"
                        >
                            {initiating ? 'Verifying...' : 'Verify'}
                        </button>
                    </div>
                    {handleInputError && (
                        <p className="mt-2 text-xs text-red-500">{handleInputError}</p>
                    )}
                </form>
                <p className="mt-4 text-center">
                    <a
                        href="/claim"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-brand transition-colors hover:text-brand-dark"
                    >
                        Don&apos;t have one? Create yours &rarr;
                    </a>
                </p>
            </div>
        );
    }

    // ── Error during initiation (vendor-provided handle) ─
    if (initError) {
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
                    <AlertCircle className="w-8 h-8 text-red-500" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Error</h2>
                <p className="mt-2 text-sm text-ink-secondary">{initError}</p>
            </div>
        );
    }

    // ── Still initiating ─────────────────────────────────
    if (!requestId || widget.state === 'initiating' || widget.state === 'loading') {
        return (
            <div className="widget-card text-center">
                <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-brand" />
                <p className="text-sm text-ink-secondary">
                    {!requestId ? 'Starting verification...' : 'Loading verification...'}
                </p>
            </div>
        );
    }

    // ── Render shared widget states ──────────────────────
    return (
        <>
            {isTest && (
                <div className="mb-3 rounded-full border border-amber-300 bg-amber-100 px-3 py-1.5 text-center">
                    <span className="text-xs font-semibold text-amber-700">TEST MODE</span>
                    <span className="ml-1.5 text-xs text-amber-600">This is a simulated verification</span>
                </div>
            )}
            <WidgetStateRenderer
                state={widget.state}
                widgetData={widget.widgetData}
                errorMsg={widget.errorMsg}
                seconds={widget.seconds}
                submitting={widget.submitting}
                requestId={requestId}
                onApprove={widget.handleApprove}
                onBiometricApprove={widget.handleBiometricApprove}
                onDeny={widget.handleDeny}
                onExpire={widget.handleExpire}
                onBiometricError={widget.handleWidgetError}
            />
        </>
    );
}

// ──────────────────────────────────────────────────────────
// Shared state renderer (extracted from [requestId]/page.tsx)
// ──────────────────────────────────────────────────────────

interface WidgetStateRendererProps {
    state: WidgetState;
    widgetData: {
        vendorName: string;
        purpose: string | null;
        handle: string;
        verificationLevel: string;
    } | null;
    errorMsg: string;
    seconds: number;
    submitting: boolean;
    requestId: string;
    onApprove: () => void;
    onBiometricApprove: (biometricSessionId: string) => void;
    onDeny: () => void;
    onExpire: () => void;
    onBiometricError: (message: string) => void;
}

function WidgetStateRenderer({
    state,
    widgetData,
    errorMsg,
    seconds,
    submitting,
    requestId,
    onApprove,
    onBiometricApprove,
    onDeny,
    onExpire,
    onBiometricError,
}: WidgetStateRendererProps): React.JSX.Element {
    if (state === 'auth_required') {
        const loginUrl = `/login?redirect=/widget/verify/${requestId}`;
        return (
            <div className="widget-card text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand/[0.08]">
                    <ExternalLink className="h-7 w-7 text-brand" strokeWidth={1.5} />
                </div>
                <h2 className="font-heading text-xl font-semibold tracking-tight text-ink">Verify on AmHuman</h2>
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
                    <ExternalLink className="w-4 h-4" />
                    Sign in to AmHuman
                </a>
                <p className="mt-3 text-xs text-ink-muted">
                    Complete sign-in in a new tab. This widget will update automatically.
                </p>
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
                onApprove={onApprove}
                onDeny={onDeny}
                onExpire={onExpire}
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
                        onBiometricApprove(biometricSessionId);
                    }}
                    onError={onBiometricError}
                />
                <div className="mt-5 flex gap-3">
                    <button
                        onClick={onDeny}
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
