'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle, Loader2, AlertCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { Button, Card, StepIndicator, PermissionCard, Badge, Logo } from '@amhuman/ui';
import { apiClient, storeToken, ApiError, clearToken } from '@/lib/api';
import { startClaimSession, completeClaim, type ClaimCompleteResponse } from '@/lib/biometrics/claim-api';
import { useClaimChallenge } from './_lib/use-claim-challenge';
import { BiometricTestStep } from './_components/BiometricTestStep';
import { EnrollmentStep } from './_components/EnrollmentStep';
import { VoiceConfirmationStep } from './_components/VoiceConfirmationStep';

const STEPS = ['Start', 'Permissions', 'Biometrics', 'Voice', 'Enrollment', 'Sign Up', 'Done'];

interface HandleCheckResponse {
    success: boolean;
    data: {
        available: boolean;
        suggestions?: string[];
    };
}

export default function ClaimPage(): React.JSX.Element {
    const router = useRouter();

    const [step, setStep] = useState(1);
    const [handle, setHandle] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [handleStatus, setHandleStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
    const [suggestions, setSuggestions] = useState<string[]>([]);
    const [cameraGranted, setCameraGranted] = useState(false);
    const [micGranted, setMicGranted] = useState(false);
    const [claimStarted, setClaimStarted] = useState(false);
    const [claimStarting, setClaimStarting] = useState(false);
    const [completingClaim, setCompletingClaim] = useState(false);
    const [registeredUser, setRegisteredUser] = useState<ClaimCompleteResponse['user'] | null>(null);
    const [flowError, setFlowError] = useState<string | null>(null);

    const challenge = useClaimChallenge();
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const permissionProbeStreams = useRef<{ camera: MediaStream | null; mic: MediaStream | null }>({
        camera: null,
        mic: null,
    });

    const stopPermissionStream = useCallback((key: 'camera' | 'mic') => {
        const stream = permissionProbeStreams.current[key];
        if (!stream) return;
        stream.getTracks().forEach((track) => track.stop());
        permissionProbeStreams.current[key] = null;
    }, []);

    const checkHandle = useCallback((value: string) => {
        const normalizedValue = value.replace(/^@+/, '');
        setHandle(normalizedValue);
        setSuggestions([]);
        setFlowError(null);

        if (debounceRef.current) clearTimeout(debounceRef.current);
        if (!normalizedValue) {
            setHandleStatus('idle');
            return;
        }
        if (!/^[a-zA-Z0-9_]{3,20}$/.test(normalizedValue)) {
            setHandleStatus('invalid');
            return;
        }

        setHandleStatus('checking');
        debounceRef.current = setTimeout(async () => {
            try {
                const response = await apiClient.get<HandleCheckResponse>(`/api/handles/check/${normalizedValue.toLowerCase()}`);
                if (response.data.available) {
                    setHandleStatus('available');
                } else {
                    setHandleStatus('taken');
                    setSuggestions(response.data.suggestions ?? []);
                }
            } catch (err) {
                if (err instanceof ApiError && err.status === 400) {
                    setHandleStatus('invalid');
                } else {
                    setHandleStatus('available');
                }
            }
        }, 300);
    }, []);

    const selectSuggestion = useCallback((suggestion: string) => {
        setHandle(suggestion);
        setHandleStatus('checking');
        setSuggestions([]);

        setTimeout(async () => {
            try {
                const response = await apiClient.get<HandleCheckResponse>(`/api/handles/check/${suggestion}`);
                setHandleStatus(response.data.available ? 'available' : 'taken');
            } catch {
                setHandleStatus('available');
            }
        }, 100);
    }, []);

    const grantCamera = useCallback(async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            permissionProbeStreams.current.camera = stream;
            setCameraGranted(true);
        } catch {
            // no-op
        } finally {
            stopPermissionStream('camera');
        }
    }, [stopPermissionStream]);

    const grantMic = useCallback(async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            permissionProbeStreams.current.mic = stream;
            setMicGranted(true);
        } catch {
            // no-op
        } finally {
            stopPermissionStream('mic');
        }
    }, [stopPermissionStream]);

    useEffect(() => {
        return () => {
            stopPermissionStream('camera');
            stopPermissionStream('mic');
        };
    }, [stopPermissionStream]);

    const startBiometricStep = useCallback(async () => {
        if (claimStarted) {
            setStep(3);
            return;
        }

        setClaimStarting(true);
        setFlowError(null);

        try {
            const response = await startClaimSession();
            storeToken(response.token);
            setClaimStarted(true);
            setStep(3);
        } catch (err) {
            const message = err instanceof ApiError ? err.message : 'Could not start your claim session.';
            setFlowError(message);
        } finally {
            setClaimStarting(false);
        }
    }, [claimStarted]);

    const completeClaimFlow = useCallback(async () => {
        if (handleStatus !== 'available') return;
        if (!email.trim()) {
            setFlowError('Email is required for account login.');
            return;
        }
        if (password.length < 8) {
            setFlowError('Password must be at least 8 characters.');
            return;
        }
        if (password !== confirmPassword) {
            setFlowError('Passwords do not match.');
            return;
        }

        setCompletingClaim(true);
        setFlowError(null);

        try {
            const response = await completeClaim({
                handle: handle.toLowerCase(),
                email: email.trim(),
                password,
            });
            storeToken(response.token);
            setRegisteredUser(response.user);
            setStep(7);
        } catch (err) {
            const message = err instanceof ApiError ? err.message : 'Could not complete your account setup.';
            setFlowError(message);
        } finally {
            setCompletingClaim(false);
        }
    }, [confirmPassword, email, handle, handleStatus, password]);

    const handleBiometricPassed = useCallback(() => {
        challenge.prepareVoiceConfirmation();
        setStep(4);
    }, [challenge.prepareVoiceConfirmation]);

    const handleVoiceConfirmationSuccess = useCallback(() => {
        setStep(5);
    }, []);

    const handleEnrollmentSuccess = useCallback(() => {
        setStep(6);
    }, []);

    const handleRetryTest = useCallback(() => {
        challenge.reset();
        setStep(3);
    }, [challenge]);

    const handleClearSamples = useCallback(() => {
        challenge.clearEnrollmentSamples();
    }, [challenge.clearEnrollmentSamples]);

    useEffect(() => {
        if (step !== 3 && step !== 4) return;
        const handler = (event: BeforeUnloadEvent) => {
            event.preventDefault();
        };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [step]);

    useEffect(() => {
        if (step === 7) {
            clearToken();
        }
    }, [step]);

    return (
        <div className="app-page hero-mesh min-h-screen px-6 py-10">
            <div className="grain-overlay" />
            <div className="app-page-shell mx-auto max-w-4xl">
                <Link
                    href="/"
                    className="mb-10 inline-flex items-center gap-2 text-sm text-ink-muted transition-colors hover:text-ink"
                >
                    <ArrowLeft size={14} />
                    Back to home
                </Link>

                <Card padding="lg" className="mb-6">
                    <div>
                        <div className="mb-5">
                            <Logo size="md" />
                        </div>
                        <span className="app-pill">Claim your handle</span>
                        <h1 className="mt-5 font-heading text-4xl font-bold tracking-tight text-ink">
                            Proof of humanity,
                            <br />
                            then account setup.
                        </h1>
                        <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-secondary">
                            Biometric data is processed for liveness and hashing, not stored raw.
                        </p>
                    </div>
                </Card>

                <Card padding="lg">
                    <StepIndicator
                        current={step}
                        total={STEPS.length}
                        labels={STEPS}
                        className="mb-10 sm:flex-nowrap sm:justify-between sm:gap-2"
                    />

                    {step === 1 && (
                        <div>
                            <span className="app-pill">Start</span>
                            <h2 className="mt-5 font-heading text-3xl font-bold tracking-tight text-ink">
                                Claim your human handle
                            </h2>
                            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                                We&apos;ll verify liveness first, then let you create your account and reserve a unique handle.
                            </p>

                            <div className="mt-8 rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.75)] p-5">
                                <p className="text-sm font-medium text-ink">Already have an AmHuman account?</p>
                                <p className="mt-1 text-sm text-ink-secondary">
                                    Sign in with your existing credentials instead of restarting onboarding.
                                </p>
                                <div className="mt-4">
                                    <Link href="/login" className="btn-secondary">
                                        Sign in instead
                                    </Link>
                                </div>
                            </div>

                            <Button variant="primary" size="lg" className="mt-8 w-full" onClick={() => setStep(2)}>
                                Start Claim
                            </Button>
                        </div>
                    )}

                    {step === 2 && (
                        <div>
                            <span className="app-pill">Permissions</span>
                            <h2 className="mt-5 font-heading text-3xl font-bold tracking-tight text-ink">
                                Camera and microphone access
                            </h2>
                            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                                We use these permissions to guide you through the live face and voice checks required to claim your handle.
                            </p>

                            <div className="mt-8 space-y-4">
                                <PermissionCard type="camera" status={cameraGranted ? 'granted' : 'required'} onGrant={grantCamera} />
                                <PermissionCard type="mic" status={micGranted ? 'granted' : 'required'} onGrant={grantMic} />
                            </div>

                            {flowError && (
                                <div className="mt-5 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                    <AlertCircle className="h-4 w-4" />
                                    <span>{flowError}</span>
                                </div>
                            )}

                            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                                <button type="button" className="btn-secondary" onClick={() => setStep(1)}>
                                    Back
                                </button>
                                <Button
                                    variant="primary"
                                    size="lg"
                                    className="w-full sm:flex-1"
                                    disabled={!cameraGranted || !micGranted || claimStarting}
                                    onClick={() => void startBiometricStep()}
                                >
                                    {claimStarting ? 'Preparing secure claim...' : 'Continue to Verification'}
                                </Button>
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <BiometricTestStep
                            challenge={challenge}
                            onPassed={handleBiometricPassed}
                            onBack={() => setStep(2)}
                        />
                    )}

                    {step === 4 && (
                        <VoiceConfirmationStep
                            challenge={challenge}
                            onSuccess={handleVoiceConfirmationSuccess}
                            onRetryTest={handleRetryTest}
                        />
                    )}

                    {step === 5 && challenge.sessionId && (
                        <EnrollmentStep
                            sessionId={challenge.sessionId}
                            samples={challenge.samples}
                            voiceSample={challenge.confirmationVoiceBlob ?? challenge.samples.voiceClip}
                            onSuccess={handleEnrollmentSuccess}
                            onRetryTest={handleRetryTest}
                            onClearSamples={handleClearSamples}
                        />
                    )}

                    {step === 6 && (
                        <div>
                            <span className="app-pill">Sign Up</span>
                            <h2 className="mt-5 font-heading text-3xl font-bold tracking-tight text-ink">
                                Create account and choose your handle
                            </h2>
                            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                                Your biometric profile is secured. Finish setup by claiming your unique handle and adding your required account email.
                            </p>

                            <div className="relative mt-8">
                                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-brand">@</span>
                                <input
                                    type="text"
                                    value={handle}
                                    onChange={(event) => checkHandle(event.target.value)}
                                    placeholder="@yourhandle"
                                    className="app-input pl-9 pr-12 font-mono"
                                />
                                <div className="absolute right-4 top-1/2 -translate-y-1/2">
                                    {handleStatus === 'checking' && <Loader2 className="h-5 w-5 animate-spin text-brand" />}
                                    {handleStatus === 'available' && <CheckCircle className="h-5 w-5 text-green-600" />}
                                    {handleStatus === 'taken' && <span className="text-sm font-semibold text-red-600">✕</span>}
                                    {handleStatus === 'invalid' && <span className="text-sm font-semibold text-red-600">✕</span>}
                                </div>
                            </div>

                            {handleStatus === 'available' && <p className="mt-3 text-sm text-green-600">Available.</p>}
                            {handleStatus === 'taken' && <p className="mt-3 text-sm text-red-600">That handle is taken. Try one of these:</p>}
                            {handleStatus === 'invalid' && (
                                <p className="mt-3 text-sm text-red-600">Use 3-20 characters: letters, numbers, and underscores only.</p>
                            )}

                            {suggestions.length > 0 && (
                                <div className="mt-4 flex flex-wrap gap-2">
                                    {suggestions.map((suggestion) => (
                                        <button
                                            key={suggestion}
                                            onClick={() => selectSuggestion(suggestion)}
                                            className="rounded-full border border-brand/15 bg-brand/[0.06] px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-brand transition-colors hover:bg-brand/[0.12]"
                                        >
                                            @{suggestion}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">
                                Letters, numbers, and underscores only.
                            </p>

                            <div className="mt-6">
                                <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                    Email
                                </label>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    placeholder="you@example.com"
                                    className="app-input"
                                    required
                                />
                                <p className="mt-2 text-xs text-ink-muted">Required for sign-in and account recovery.</p>
                            </div>

                            <div className="mt-6">
                                <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                    Password
                                </label>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    placeholder="••••••••"
                                    className="app-input"
                                    minLength={8}
                                    required
                                />
                                <p className="mt-2 text-xs text-ink-muted">Minimum 8 characters.</p>
                            </div>

                            <div className="mt-6">
                                <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                                    Confirm Password
                                </label>
                                <input
                                    type="password"
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                    placeholder="••••••••"
                                    className="app-input"
                                    minLength={8}
                                    required
                                />
                                {confirmPassword && password !== confirmPassword && (
                                    <p className="mt-2 text-xs text-red-600">Passwords do not match.</p>
                                )}
                            </div>

                            <div className="mt-6 rounded-[1.5rem] border border-brand/15 bg-brand/[0.06] px-5 py-4 text-sm text-ink">
                                <p className="font-semibold text-brand">
                                    Activate your account via email
                                </p>
                                <p className="mt-2 text-ink-secondary">
                                    Supabase will send a verification link to <span className="font-medium text-ink">{email || 'your email'}</span> after you finish.
                                    Confirm that email before logging in — we block dashboard access until it is verified.
                                </p>
                            </div>

                            {flowError && (
                                <div className="mt-5 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                    <AlertCircle className="h-4 w-4" />
                                    <span>{flowError}</span>
                                </div>
                            )}

                            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                                <button type="button" className="btn-secondary" onClick={handleRetryTest}>
                                    Redo biometric steps
                                </button>
                                <Button
                                    variant="primary"
                                    size="lg"
                                    className="w-full sm:flex-1"
                                    disabled={handleStatus !== 'available' || !email.trim() || password.length < 8 || password !== confirmPassword || completingClaim}
                                    onClick={() => void completeClaimFlow()}
                                >
                                    {completingClaim ? 'Finishing setup...' : 'Finish Account Setup'}
                                </Button>
                            </div>
                        </div>
                    )}

                    {step === 7 && (
                        <div className="text-center">
                            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-green-100">
                                <CheckCircle className="h-12 w-12 text-green-600" strokeWidth={1.5} />
                            </div>
                            <span className="app-pill">Done</span>
                            <h2 className="mt-5 font-heading text-3xl font-bold tracking-tight text-ink">
                                Welcome, <span className="text-brand">@</span>{registeredUser?.handle ?? handle}
                            </h2>
                            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                                Your account is active and your handle is ready for approvals, vendor verification, and dashboard access.
                            </p>
                            <p className="mt-3 text-sm text-brand">
                                Before you sign in, open the verification email we just sent and confirm your address.
                            </p>

                            <div className="mx-auto mt-8 max-w-sm rounded-[2rem] border border-[#E5E5E5] bg-white p-6 shadow-[0_8px_30px_rgba(0,0,0,0.04)]">
                                <div className="font-heading text-3xl font-semibold tracking-tight text-ink">
                                    <span className="text-brand">@</span>{registeredUser?.handle ?? handle}
                                </div>
                                <Badge variant="verified" className="mt-4 mb-3">Verified Human</Badge>
                                <p className="mb-5 text-sm text-ink-secondary">
                                    Human Since:{' '}
                                    {registeredUser?.humanSince
                                        ? new Date(registeredUser.humanSince).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                                        : new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                                </p>
                                <div className="flex justify-center">
                                    <div className="rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.8)] p-4">
                                        <QRCodeSVG value={`https://amhuman.org/@${registeredUser?.handle ?? handle}`} size={120} bgColor="white" fgColor="#0A0A0A" />
                                    </div>
                                </div>
                            </div>

                            <div className="mx-auto mt-8 flex max-w-sm flex-col gap-3 sm:flex-row">
                                <Link href="/login?redirect=/dashboard&from=claim" className="sm:flex-1">
                                    <Button variant="primary" size="lg" className="w-full">Verify Email &amp; Sign In</Button>
                                </Link>
                                <Button variant="secondary" size="lg" className="sm:flex-1">Download the App</Button>
                            </div>
                            <p className="mt-6 text-xs text-ink-muted">
                                You&apos;ll receive push notifications when vendors request verification.
                            </p>
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
}
