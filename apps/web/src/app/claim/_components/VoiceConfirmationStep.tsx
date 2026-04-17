'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, Loader2, Mic, RefreshCw } from 'lucide-react';
import type { UseClaimChallengeReturn } from '../_lib/use-claim-challenge';

type VoiceConfirmationStatus = 'idle' | 'recording' | 'success' | 'error';

interface VoiceConfirmationStepProps {
    challenge: UseClaimChallengeReturn;
    onSuccess: () => void;
    onRetryTest: () => void;
}

const RECORDING_SECONDS = 8;

export function VoiceConfirmationStep({
    challenge,
    onSuccess,
    onRetryTest,
}: VoiceConfirmationStepProps): React.JSX.Element {
    const [status, setStatus] = useState<VoiceConfirmationStatus>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [countdown, setCountdown] = useState(RECORDING_SECONDS);
    const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const phrase = 'I am claiming my AmHuman account today, and this is my real voice.';

    useEffect(() => {
        challenge.prepareVoiceConfirmation();
        // Run once when the explicit voice step mounts. The hook method identity
        // can legitimately change during recorder state updates, and we do not
        // want those re-renders to cancel an active confirmation recording.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        return () => {
            if (successTimerRef.current) clearTimeout(successTimerRef.current);
            if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
        };
    }, []);

    const startRecording = useCallback(async () => {
        if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
        setCountdown(RECORDING_SECONDS);
        setErrorMessage(null);
        setStatus('recording');

        countdownTimerRef.current = setInterval(() => {
            setCountdown((prev) => (prev > 1 ? prev - 1 : 1));
        }, 1000);

        try {
            const blob = await challenge.recordConfirmation();
            if (!blob || blob.size === 0) {
                throw new Error('We could not capture a clear voice sample. Please try again.');
            }
            if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
            setStatus('success');
            successTimerRef.current = setTimeout(onSuccess, 900);
        } catch (error) {
            if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
            const message = error instanceof Error
                ? error.message
                : 'We could not capture a clear voice sample. Please try again.';
            setErrorMessage(message);
            setStatus('error');
        }
    }, [challenge.recordConfirmation, onSuccess]);

    return (
        <div className="card p-8 space-y-6">
            <div>
                <p className="text-sm font-medium uppercase tracking-[0.3em] text-[--color-text-muted]">Step 4</p>
                <h2 className="mt-2 text-2xl font-semibold text-[--color-text]">Voice confirmation</h2>
                <p className="mt-3 text-sm text-[--color-text-muted]">
                    Please read the full phrase clearly so we can capture a longer voice sample for hashing.
                </p>
            </div>

            <div className="rounded-2xl border border-[--color-border] bg-[--color-bg-subtle] px-5 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.24em] text-[--color-text-muted]">Say this phrase</p>
                <p className="mt-3 text-lg font-medium text-[--color-text]">&ldquo;{phrase}&rdquo;</p>
            </div>

            {status === 'recording' && (
                <div className="rounded-2xl border border-[--color-primary]/30 bg-[--color-primary]/5 px-6 py-5 text-center">
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-[--color-primary]" strokeWidth={1.5} />
                    <p className="mt-3 text-base font-medium text-[--color-text]">Recording your voice sample...</p>
                    <p className="mt-1 text-sm text-[--color-text-muted]">Keep speaking until the countdown finishes.</p>
                    <p className="mt-3 text-3xl font-semibold text-[--color-primary]">{countdown}</p>
                </div>
            )}

            {status === 'success' && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-6 py-5 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
                        <CheckCircle className="h-7 w-7 text-emerald-600" strokeWidth={1.5} />
                    </div>
                    <p className="mt-3 text-base font-semibold text-emerald-700">Voice sample captured</p>
                    <p className="mt-1 text-sm text-emerald-700/80">Continuing to secure your handle...</p>
                </div>
            )}

            {status === 'error' && errorMessage && (
                <div className="rounded-2xl border border-[--color-error]/30 bg-[--color-error]/5 px-6 py-5">
                    <div className="flex items-start gap-3">
                        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[--color-error]" strokeWidth={1.6} />
                        <div className="space-y-3">
                            <p className="text-sm text-[--color-error]">{errorMessage}</p>
                            <div className="flex flex-wrap gap-3">
                                <button type="button" className="btn-primary" onClick={() => void startRecording()}>
                                    <RefreshCw className="mr-1.5 inline h-4 w-4" strokeWidth={1.6} />
                                    Try Voice Again
                                </button>
                                <button type="button" className="btn-secondary" onClick={onRetryTest}>
                                    Redo Liveness Test
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {status === 'idle' && (
                <button
                    type="button"
                    className="btn-primary w-full"
                    onClick={() => void startRecording()}
                >
                    <Mic className="mr-2 inline h-4 w-4" strokeWidth={1.7} />
                    Start Recording
                </button>
            )}

        </div>
    );
}
