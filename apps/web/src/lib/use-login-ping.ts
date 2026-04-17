'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { storeToken } from '@/lib/api';
import {
    finalizeFeedLogin,
    fetchVerificationStatus,
    startFeedLogin,
    type FeedUser,
} from '@/lib/feed-api';
import { normalizeFeedHandle } from '@/lib/feed-helpers';

const VERIFY_WAITING_MESSAGE = 'Check your phone — confirm the ping to sign in.';

export type LoginPingPhase = 'idle' | 'submitting' | 'waiting' | 'finalizing' | 'success' | 'error';

interface UseLoginPingOptions {
    defaultHandle?: string;
    onSuccess?: (payload: { token: string; user: FeedUser }) => void | Promise<void>;
}

export function useLoginPing(options?: UseLoginPingOptions) {
    const [handle, setHandle] = useState(options?.defaultHandle ?? '');
    const [phase, setPhase] = useState<LoginPingPhase>('idle');
    const [error, setError] = useState<string | null>(null);
    const [requestId, setRequestId] = useState<string | null>(null);
    const [nonce, setNonce] = useState<string | null>(null);
    const finalizingRef = useRef(false);
    const onSuccessRef = useRef(options?.onSuccess);

    useEffect(() => {
        onSuccessRef.current = options?.onSuccess;
    }, [options?.onSuccess]);

    const finishLogin = useCallback(async (currentRequestId: string, currentNonce: string) => {
        if (finalizingRef.current) return;

        finalizingRef.current = true;
        setPhase('finalizing');

        try {
            const result = await finalizeFeedLogin(currentRequestId, currentNonce);
            storeToken(result.token);
            setPhase('success');
            await onSuccessRef.current?.(result);
        } catch (loginError) {
            const message = loginError instanceof Error ? loginError.message : 'Unable to finalize sign-in.';
            setError(message);
            setPhase('error');
            finalizingRef.current = false;
        }
    }, []);

    const pollStatus = useCallback(async () => {
        if (!requestId || !nonce || finalizingRef.current) return;

        try {
            const result = await fetchVerificationStatus(requestId);

            if (result.status === 'pending') {
                return;
            }

            if (result.status === 'confirmed') {
                await finishLogin(requestId, nonce);
                return;
            }

            if (result.status === 'denied') {
                setError('The login ping was denied on your device.');
            } else {
                setError('The login ping expired before it was confirmed.');
            }

            setPhase('error');
            finalizingRef.current = false;
        } catch (pollError) {
            const message = pollError instanceof Error ? pollError.message : 'Unable to check verification status.';
            setError(message);
            setPhase('error');
            finalizingRef.current = false;
        }
    }, [finishLogin, nonce, requestId]);

    useEffect(() => {
        if (phase !== 'waiting' || !requestId || !nonce) return;

        void pollStatus();
        const timerId = window.setInterval(() => {
            void pollStatus();
        }, 2000);

        return () => {
            window.clearInterval(timerId);
        };
    }, [nonce, phase, pollStatus, requestId]);

    async function submitLogin() {
        const normalizedHandle = normalizeFeedHandle(handle);
        if (!normalizedHandle) {
            setError('Enter your handle to continue.');
            setPhase('error');
            return;
        }

        setError(null);
        setPhase('submitting');
        finalizingRef.current = false;

        try {
            const result = await startFeedLogin(normalizedHandle);
            setHandle(normalizedHandle);
            setRequestId(result.requestId);
            setNonce(result.nonce);
            setPhase('waiting');
        } catch (submitError) {
            const message = submitError instanceof Error ? submitError.message : 'Unable to start sign-in.';
            setError(message);
            setPhase('error');
            finalizingRef.current = false;
        }
    }

    function reset() {
        finalizingRef.current = false;
        setPhase('idle');
        setError(null);
        setRequestId(null);
        setNonce(null);
    }

    return {
        error,
        handle,
        phase,
        requestId,
        setHandle,
        submitLogin,
        reset,
        waitingMessage: VERIFY_WAITING_MESSAGE,
        isBusy: phase === 'submitting' || phase === 'waiting' || phase === 'finalizing',
    };
}
