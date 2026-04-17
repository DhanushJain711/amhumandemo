'use client';

/**
 * EnrollmentStep — Claim Flow Step 5
 *
 * After liveness passes, sends biometric samples to POST /api/biometric/process-enrollment.
 * Handles success, duplicate identity, bad data, expired session, and server errors.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle, Loader2, RefreshCw } from 'lucide-react';
import { submitEnrollment } from '@/lib/biometrics/claim-api';
import { ApiError } from '@/lib/api';
import type { BiometricSamples } from '@/lib/biometrics/biometric-capture';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

type EnrollmentStatus = 'idle' | 'enrolling' | 'success' | 'error';

interface EnrollmentStepProps {
    sessionId: string;
    samples: BiometricSamples;
    voiceSample?: Blob | null;
    onSuccess: () => void;
    onRetryTest: () => void;
    onClearSamples: () => void;
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function EnrollmentStep({
    sessionId,
    samples,
    voiceSample,
    onSuccess,
    onRetryTest,
    onClearSamples,
}: EnrollmentStepProps): React.JSX.Element {
    const [status, setStatus] = useState<EnrollmentStatus>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [errorAction, setErrorAction] = useState<'retry' | 'retry_test' | 'sign_in' | 'none'>('none');
    const startedRef = useRef(false);
    const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const runEnrollment = useCallback(async () => {
        const finalVoiceSample = voiceSample ?? samples.voiceClip;

        if (samples.faceFrames.length === 0 || !finalVoiceSample) {
            setErrorMessage('Biometric samples are missing. Please redo the liveness test.');
            setErrorAction('retry_test');
            setStatus('error');
            return;
        }

        setStatus('enrolling');
        setErrorMessage(null);
        setErrorAction('none');

        try {
            await submitEnrollment({
                livenessSessionId: sessionId,
                faceImages: samples.faceFrames,
                voiceAudio: finalVoiceSample,
            });

            // Discard biometric samples from client memory
            onClearSamples();
            setStatus('success');

            // Auto-advance after brief delay
            successTimerRef.current = setTimeout(onSuccess, 1500);
        } catch (err) {
            if (err instanceof ApiError) {
                const data = err.data as Record<string, unknown> | undefined;
                const isDuplicateIdentity = err.status === 409 && data?.error === 'duplicate_identity';

                if (isDuplicateIdentity) {
                    setErrorMessage(
                        "It looks like you've already claimed a handle. Each person can only have one."
                    );
                    setErrorAction('sign_in');
                } else if (err.status === 409) {
                    setErrorMessage('This verification session can no longer be used. Please restart the claim flow.');
                    setErrorAction('retry_test');
                } else if (err.status === 422) {
                    setErrorMessage("We couldn't process your biometric data clearly. Let's try the verification again.");
                    setErrorAction('retry_test');
                } else if (err.status === 410) {
                    setErrorMessage('Your verification session expired. Please complete the test again.');
                    setErrorAction('retry_test');
                } else {
                    setErrorMessage(err.message || 'Something went wrong on our end. Please try again.');
                    setErrorAction('retry');
                }
            } else {
                setErrorMessage('Something went wrong on our end. Please try again.');
                setErrorAction('retry');
            }
            setStatus('error');
        }
    }, [sessionId, samples, voiceSample, onSuccess, onClearSamples]);

    // Auto-start enrollment on mount
    useEffect(() => {
        if (startedRef.current) return;
        startedRef.current = true;
        void runEnrollment();
    }, [runEnrollment]);

    // Cleanup success timer on unmount
    useEffect(() => {
        return () => {
            if (successTimerRef.current) clearTimeout(successTimerRef.current);
        };
    }, []);

    return (
        <div className="card p-8 space-y-6">
            <div>
                <p className="text-sm font-medium uppercase tracking-[0.3em] text-[--color-text-muted]">Step 5</p>
                <h2 className="mt-2 text-2xl font-semibold text-[--color-text]">Securing your identity</h2>
            </div>

            {/* Enrolling state */}
            {status === 'enrolling' && (
                <div className="flex flex-col items-center justify-center py-12 gap-4">
                    <Loader2 className="h-10 w-10 animate-spin text-[--color-primary]" strokeWidth={1.4} />
                    <div className="text-center">
                        <p className="text-lg font-medium text-[--color-text]">Securing your identity...</p>
                        <p className="text-sm text-[--color-text-muted] mt-1">
                            Extracting embeddings, hashing biometrics, and checking uniqueness.
                        </p>
                    </div>
                    <div className="w-full max-w-xs space-y-2 mt-4">
                        <EnrollStep label="Extracting face embedding" />
                        <EnrollStep label="Extracting voice embedding" />
                        <EnrollStep label="Hashing & dedup check" />
                        <EnrollStep label="Preparing account link" />
                    </div>
                </div>
            )}

            {/* Success state */}
            {status === 'success' && (
                <div className="flex flex-col items-center justify-center py-12 gap-4">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
                        <CheckCircle className="h-8 w-8 text-emerald-600" strokeWidth={1.4} />
                    </div>
                    <div className="text-center">
                        <p className="text-lg font-semibold text-[--color-text]">Identity secured</p>
                        <p className="text-sm text-[--color-text-muted] mt-2">
                            Your biometric signature has been hashed and stored. Continuing to account setup...
                        </p>
                    </div>
                </div>
            )}

            {/* Error state */}
            {status === 'error' && errorMessage && (
                <div className="rounded-2xl border border-[--color-error]/30 bg-[--color-error]/5 px-6 py-5">
                    <div className="flex items-start gap-3">
                        <AlertCircle className="h-5 w-5 text-[--color-error] mt-0.5 shrink-0" strokeWidth={1.6} />
                        <div className="space-y-3">
                            <p className="text-sm text-[--color-error]">{errorMessage}</p>
                            <div className="flex flex-wrap gap-3">
                                {errorAction === 'retry' && (
                                    <button type="button" className="btn-primary" onClick={() => { startedRef.current = false; void runEnrollment(); }}>
                                        <RefreshCw className="h-4 w-4 mr-1.5 inline" strokeWidth={1.6} />
                                        Try Again
                                    </button>
                                )}
                                {errorAction === 'retry_test' && (
                                    <button type="button" className="btn-primary" onClick={onRetryTest}>
                                        Redo Liveness Test
                                    </button>
                                )}
                                {errorAction === 'sign_in' && (
                                    <Link href="/login?redirect=/dashboard&from=claim" className="btn-primary">
                                        Sign In Instead
                                    </Link>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// ──────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────

function EnrollStep({ label }: { label: string }): React.JSX.Element {
    return (
        <div className="flex items-center gap-2">
            <Loader2 className="h-3 w-3 animate-spin text-[--color-primary]" strokeWidth={2} />
            <span className="text-xs text-[--color-text-muted]">{label}</span>
        </div>
    );
}
