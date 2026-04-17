'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient, ApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import type { VerificationLevel } from '@amhuman/shared';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

export type WidgetState =
    | 'loading'
    | 'initiating'
    | 'auth_required'
    | 'ping_pending'
    | 'biometric_pending'
    | 'confirmed'
    | 'denied'
    | 'expired'
    | 'error'
    | 'cooldown';

export interface WidgetData {
    requestId: string;
    status: string;
    verificationLevel: VerificationLevel;
    expiresAt: string;
    vendorName: string;
    purpose: string | null;
    handle: string;
    respondedAt: string | null;
    isTest?: boolean;
}

interface WidgetResponse {
    success: boolean;
    data: WidgetData;
}

interface RespondResponse {
    success: boolean;
    data: { requestId: string; status: string; respondedAt: string; token?: string };
}

// ──────────────────────────────────────────────────────────
// postMessage helpers
// ──────────────────────────────────────────────────────────

export function postToParent(type: string, requestId: string, extra?: Record<string, unknown>) {
    if (typeof window === 'undefined' || window.parent === window) return;
    window.parent.postMessage({ type, requestId, ...extra }, '*');
}

function postResize(requestId: string) {
    if (typeof document === 'undefined') return;
    const height = document.documentElement.scrollHeight;
    postToParent('amhuman:resize', requestId, { height });
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

export function useWidgetVerification(requestId: string | null) {
    const { user, loading: authLoading } = useAuth();
    const [state, setState] = useState<WidgetState>(requestId ? 'loading' : 'initiating');
    const [widgetData, setWidgetData] = useState<WidgetData | null>(null);
    const [errorMsg, setErrorMsg] = useState('');
    const [seconds, setSeconds] = useState(90);
    const [submitting, setSubmitting] = useState(false);
    const resolvedRef = useRef(false);

    // Notify parent of height changes on state transitions
    useEffect(() => {
        if (requestId) postResize(requestId);
    }, [state, requestId]);

    // Fetch widget data once requestId is available
    useEffect(() => {
        if (authLoading || !requestId) return;
        if (resolvedRef.current) return;
        resolvedRef.current = true;

        (async () => {
            try {
                const resp = await apiClient.get<WidgetResponse>(`/api/verify/widget/${requestId}`);
                const data = resp.data;
                setWidgetData(data);

                if (data.status === 'confirmed') {
                    setState('confirmed');
                    postToParent('amhuman:verified', requestId, { status: 'confirmed' });
                    return;
                }
                if (data.status === 'denied') {
                    setState('denied');
                    postToParent('amhuman:denied', requestId, { status: 'denied' });
                    return;
                }
                if (data.status === 'expired') {
                    setState('expired');
                    postToParent('amhuman:expired', requestId);
                    return;
                }

                if (!user) {
                    setState('auth_required');
                    postToParent('amhuman:ready', requestId);
                    return;
                }

                const remaining = Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000));
                if (remaining <= 0) {
                    setState('expired');
                    postToParent('amhuman:expired', requestId);
                    return;
                }
                setSeconds(remaining);

                if (data.verificationLevel === 'ping') {
                    setState('ping_pending');
                } else {
                    setState('biometric_pending');
                }

                postToParent('amhuman:ready', requestId);
            } catch (err) {
                if (err instanceof ApiError && err.status === 404) {
                    setErrorMsg('This verification request was not found.');
                } else {
                    setErrorMsg(err instanceof Error ? err.message : 'Failed to load verification request');
                }
                setState('error');
                postToParent('amhuman:error', requestId, { error: 'Failed to load verification request' });
            }
        })();
    }, [authLoading, requestId, user]);

    // Poll for status changes (e.g., user approves on /approve page in another tab)
    useEffect(() => {
        if (!requestId) return;
        // Only poll in states where we're waiting for external action
        if (state !== 'auth_required' && state !== 'ping_pending' && state !== 'biometric_pending') return;

        const interval = setInterval(async () => {
            try {
                const resp = await apiClient.get<{ success: boolean; data: { status: string; token?: string } }>(
                    `/api/verify/status/${requestId}`,
                );
                const { status, token } = resp.data;

                if (status === 'confirmed') {
                    setState('confirmed');
                    postToParent('amhuman:verified', requestId, { status: 'confirmed', ...(token && { token }) });
                    clearInterval(interval);
                } else if (status === 'denied') {
                    setState('denied');
                    postToParent('amhuman:denied', requestId, { status: 'denied' });
                    clearInterval(interval);
                } else if (status === 'expired') {
                    setState('expired');
                    postToParent('amhuman:expired', requestId);
                    clearInterval(interval);
                }
            } catch {
                // Silently ignore polling errors — will retry on next interval
            }
        }, 3000);

        return () => clearInterval(interval);
    }, [requestId, state]);

    const handleApprove = useCallback(async () => {
        if (submitting || !requestId) return;
        setSubmitting(true);
        try {
            const resp = await apiClient.post<RespondResponse>(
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
            const resp = await apiClient.post<RespondResponse>(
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
        if (!requestId) return;
        setState('expired');
        postToParent('amhuman:expired', requestId);
    }, [requestId]);

    const handleWidgetError = useCallback((message: string) => {
        setErrorMsg(message);
        setState('error');
        if (requestId) {
            postToParent('amhuman:error', requestId, { error: message });
        }
    }, [requestId]);

    return {
        state,
        widgetData,
        errorMsg,
        seconds,
        submitting,
        requestId,
        handleApprove,
        handleBiometricApprove,
        handleDeny,
        handleExpire,
        handleWidgetError,
    };
}
