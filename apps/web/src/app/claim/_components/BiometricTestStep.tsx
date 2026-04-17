'use client';

/**
 * BiometricTestStep — Claim Flow Step 3
 *
 * Manages the full liveness test lifecycle within the claim wizard:
 *   - Camera preview with device integrity check (pre-test gate)
 *   - 6-challenge liveness session with real-time overlays
 *   - Pass/fail result with retry logic (max 3 attempts)
 *   - Developer debug panel (collapsed by default)
 *
 * IMPORTANT: The <video> and <canvas> elements are rendered in one stable
 * DOM location and hidden via CSS — never unmounted between phase transitions.
 * See apps/web/CLAUDE.md for the full rationale.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, ChevronDown, ChevronUp, Loader2, XCircle } from 'lucide-react';
import { ChallengeType } from '@amhuman/biometrics';
import {
    CONTACT_EMAIL_ADDRESS,
    CONTACT_EMAIL_HREF,
    CONTACT_PHONE_DISPLAY,
    CONTACT_PHONE_HREF,
} from '@amhuman/ui';
import { useMediaPipeFaceMesh } from '@/lib/biometrics/face-mesh';
import { useMediaPipeHands } from '@/lib/biometrics/hand-tracking';
import { useSpeechRecognition } from '@/lib/biometrics/speech-recognition-hook';
import type { UseClaimChallengeReturn } from '../_lib/use-claim-challenge';

// ──────────────────────────────────────────────────────────
// Modality style map (matches playground)
// ──────────────────────────────────────────────────────────

const MODALITY_STYLE: Record<string, { label: string; classes: string }> = {
    [ChallengeType.FACE_MOVEMENT]:   { label: 'FACE',  classes: 'bg-blue-100 text-blue-700 border-blue-200' },
    [ChallengeType.FACE_EXPRESSION]: { label: 'FACE',  classes: 'bg-blue-100 text-blue-700 border-blue-200' },
    [ChallengeType.HAND_GESTURE]:    { label: 'HAND',  classes: 'bg-purple-100 text-purple-700 border-purple-200' },
    [ChallengeType.VOICE_PHRASE]:    { label: 'VOICE', classes: 'bg-amber-100 text-amber-700 border-amber-200' },
    [ChallengeType.VOICE_REPEAT]:    { label: 'VOICE', classes: 'bg-amber-100 text-amber-700 border-amber-200' },
    [ChallengeType.DEVICE_TILT]:     { label: 'DEVICE', classes: 'bg-cyan-100 text-cyan-700 border-cyan-200' },
    [ChallengeType.CROSS_MODAL]:     { label: 'CROSS', classes: 'bg-teal-100 text-teal-700 border-teal-200' },
};

// ──────────────────────────────────────────────────────────
// Props
// ──────────────────────────────────────────────────────────

interface BiometricTestStepProps {
    challenge: UseClaimChallengeReturn;
    onPassed: () => void;
    onBack: () => void;
}

function SupportLinks({
    className,
    linkClassName,
}: {
    className: string;
    linkClassName: string;
}): React.JSX.Element {
    return (
        <p className={className}>
            Need help?{' '}
            <a href={CONTACT_EMAIL_HREF} className={linkClassName}>
                {CONTACT_EMAIL_ADDRESS}
            </a>{' '}
            or{' '}
            <a href={CONTACT_PHONE_HREF} className={linkClassName}>
                {CONTACT_PHONE_DISPLAY}
            </a>
            .
        </p>
    );
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function BiometricTestStep({
    challenge,
    onPassed,
    onBack,
}: BiometricTestStepProps): React.JSX.Element {
    const faceMeshCanvasRef = useRef<HTMLCanvasElement>(null);
    const handCanvasRef = useRef<HTMLCanvasElement>(null);
    const [debugOpen, setDebugOpen] = useState(false);
    const passedNotifiedRef = useRef(false);
    const onPassedRef = useRef(onPassed);

    // ── MediaPipe hooks ────────────────────────────────────
    const faceMesh = useMediaPipeFaceMesh(challenge.videoRef, faceMeshCanvasRef, true);
    const hands = useMediaPipeHands(challenge.videoRef, handCanvasRef);
    const speech = useSpeechRecognition(challenge.media.analyserRef);

    // ── Feed sensor data to the challenge adapter ──────────
    useEffect(() => {
        challenge.setSessionInputs({
            faceMeshResults: faceMesh.results,
            handResults: hands.results,
            handGesture: hands.gesture,
            handGestureScore: hands.gestureScore,
            transcript: speech.fullTranscript,
            interimTranscript: speech.interimTranscript,
            isListening: speech.isRunning,
        });
    }, [
        faceMesh.results,
        hands.results,
        hands.gesture,
        hands.gestureScore,
        speech.fullTranscript,
        speech.interimTranscript,
        speech.isRunning,
        challenge,
    ]);

    // ── Start media when entering this step ──────────────────
    // Mount-only: starts the camera preview. Do NOT re-fire when isActive
    // toggles — challenge.start() manages the media lifecycle during the
    // test and a reactive restart here races with it, causing duplicate
    // getUserMedia calls that leak orphaned streams.
    useEffect(() => {
        if (!challenge.media.isActive) {
            void challenge.media.start();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Start detectors during countdown ───────────────────
    useEffect(() => {
        if (challenge.phase !== 'countdown') return;
        if (!faceMesh.isRunning && !faceMesh.isLoading && challenge.media.isActive) {
            faceMesh.start();
        }
        if (!hands.isRunning && !hands.isLoading && challenge.media.isActive) {
            hands.start();
        }
        if (!speech.isRunning && speech.isSupported) {
            speech.start();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [challenge.phase]);

    // ── Stop detectors when media stops ────────────────────
    useEffect(() => {
        if (challenge.media.isActive) return;
        if (faceMesh.isRunning) faceMesh.stop();
        if (hands.isRunning) hands.stop();
        if (speech.isRunning) speech.stop();
    }, [challenge.media.isActive, faceMesh, hands, speech]);

    useEffect(() => {
        onPassedRef.current = onPassed;
    }, [onPassed]);

    // ── Notify parent when test passes ─────────────────────
    useEffect(() => {
        if (challenge.phase !== 'verified' || passedNotifiedRef.current) {
            return;
        }

        passedNotifiedRef.current = true;
        // Brief delay to show success animation
        const timer = setTimeout(() => {
            onPassedRef.current();
        }, 1500);
        return () => clearTimeout(timer);
    }, [challenge.phase]);

    // ── Start the test ─────────────────────────────────────
    const handleStartTest = useCallback(() => {
        passedNotifiedRef.current = false;
        void challenge.start();
    }, [challenge]);

    // ── Derived values ─────────────────────────────────────
    const { phase, currentAction, currentActionIndex, totalActions, countdownRemaining, actionTimeRemaining, detection, results, error, attemptCount, isLockedOut } = challenge;
    const isActive = phase === 'active' && currentAction !== null;
    const style = isActive && currentAction ? MODALITY_STYLE[currentAction.type] : null;
    const timerPct = isActive && currentAction.timeLimit > 0
        ? (actionTimeRemaining / currentAction.timeLimit) * 100
        : 0;
    const isTimerLow = actionTimeRemaining <= 3;
    const activeDetector = currentAction?.type
        ? (currentAction.type === ChallengeType.VOICE_PHRASE || currentAction.type === ChallengeType.VOICE_REPEAT)
            ? 'voice'
            : null
        : null;

    // ── Progress dots ──────────────────────────────────────
    function renderProgressDots(): React.ReactNode {
        if (totalActions === 0) return null;
        return (
            <div className="flex items-center justify-center gap-2 py-2">
                {Array.from({ length: totalActions }, (_, i) => {
                    if (i < results.length) {
                        const passed = results[i]?.passed ?? false;
                        return <span key={i} className={`w-3 h-3 rounded-full ${passed ? 'bg-emerald-400' : 'bg-red-400'}`} />;
                    }
                    if (i === currentActionIndex && phase === 'active') {
                        return <span key={i} className="w-3 h-3 rounded-full bg-[--color-primary] animate-pulse" />;
                    }
                    return <span key={i} className="w-3 h-3 rounded-full bg-gray-300" />;
                })}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <p className="text-sm font-medium uppercase tracking-[0.3em] text-[--color-text-muted]">Step 3</p>
                    <h2 className="mt-2 text-2xl font-semibold text-[--color-text]">Complete the biometric challenge</h2>
                    <p className="mt-2 max-w-md text-sm text-[--color-text-muted]">
                        Follow the six randomized prompts. Our liveness heuristics confirm you&apos;re not a spoof.
                    </p>
                </div>
                {phase === 'idle' && (
                    <button type="button" className="btn-secondary" onClick={onBack}>
                        Back to permissions
                    </button>
                )}
            </div>

            {/* Instruction bar */}
            <div className="hidden sm:flex items-center gap-3 rounded-xl bg-[--color-bg-subtle] px-4 py-3">
                {style ? (
                    <>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold border ${style.classes}`}>
                            {style.label}
                        </span>
                        <span className="text-lg font-semibold text-[--color-text]">
                            {currentAction?.instruction}
                        </span>
                    </>
                ) : (
                    <span className="text-sm font-medium text-[--color-text-muted]">
                        Follow the on-screen prompts once you start the liveness test. We keep the instructions pinned here so you never lose sight of them.
                    </span>
                )}
            </div>

            {/* Video container — NEVER unmounted */}
            <div className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-[--color-border] bg-gray-900 shadow-sm">
                {/* Mobile instruction overlay */}
                <div className="absolute inset-x-0 top-0 z-30 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-4 py-3 text-white sm:hidden">
                    {style ? (
                        <>
                            <span className="rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.18em] bg-white/15">
                                {style.label}
                            </span>
                            <span className="text-sm font-semibold leading-snug">
                                {currentAction?.instruction}
                            </span>
                        </>
                    ) : (
                        <span className="text-xs font-medium leading-snug text-white/80">
                            Follow the prompts above the camera feed once you start the test.
                        </span>
                    )}
                </div>

                <video
                    ref={challenge.videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full rounded-2xl"
                    style={{ transform: 'scaleX(-1)', height: 'auto', maxHeight: '70vh' }}
                />
                <canvas
                    ref={faceMeshCanvasRef}
                    className="absolute inset-0 w-full h-full pointer-events-none z-20"
                    style={{ transform: 'scaleX(-1)' }}
                />
                <canvas
                    ref={handCanvasRef}
                    className="absolute inset-0 w-full h-full pointer-events-none z-20"
                    style={{ transform: 'scaleX(-1)' }}
                />

                {/* Idle overlay */}
                {phase === 'idle' && (
                    <div className="absolute inset-0 bg-black/40 z-10 flex flex-col items-center justify-center gap-4">
                        {isLockedOut ? (
                            <div className="text-center px-8">
                                <XCircle className="h-12 w-12 text-red-400 mx-auto mb-3" strokeWidth={1.4} />
                                <p className="text-white text-lg font-semibold">Too many attempts</p>
                                <p className="text-gray-300 text-sm mt-2">
                                    Please try again later.
                                </p>
                                <SupportLinks
                                    className="mt-3 text-sm text-gray-300"
                                    linkClassName="font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors hover:text-white"
                                />
                            </div>
                        ) : (
                            <button
                                onClick={handleStartTest}
                                className="px-6 py-3 rounded-xl text-sm font-semibold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors"
                            >
                                Start Liveness Test
                            </button>
                        )}
                    </div>
                )}

                {/* Requesting session */}
                {phase === 'requesting_session' && (
                    <div className="absolute inset-0 bg-black/40 z-10 flex items-center justify-center">
                        <div className="flex items-center gap-3 text-white">
                            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.6} />
                            <span className="text-sm font-medium">Preparing challenge session...</span>
                        </div>
                    </div>
                )}

                {/* Pre-check */}
                {phase === 'pre_check' && (
                    <div className="absolute inset-0 bg-black/40 z-10 flex items-center justify-center">
                        <div className="flex items-center gap-3 text-white">
                            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.6} />
                            <span className="text-sm font-medium">Running device integrity checks...</span>
                        </div>
                    </div>
                )}

                {/* Countdown */}
                {phase === 'countdown' && (
                    <div className="absolute inset-0 flex items-center justify-center z-10">
                        <span className="text-8xl font-bold text-white drop-shadow-lg">
                            {countdownRemaining}
                        </span>
                    </div>
                )}

                {/* Active: timer badge */}
                {isActive && (
                    <div className="absolute top-3 right-3 z-10">
                        <span className={`text-2xl font-mono font-bold bg-black/60 rounded px-3 py-1 ${
                            isTimerLow ? 'text-red-400' : 'text-emerald-400'
                        }`}>
                            {actionTimeRemaining}s
                        </span>
                    </div>
                )}

                {/* Success flash */}
                {phase === 'success' && (
                    <div className="absolute inset-0 bg-emerald-500/20 z-10 flex items-center justify-center">
                        <CheckCircle className="h-16 w-16 text-emerald-400" strokeWidth={1.4} />
                    </div>
                )}

                {/* Verifying */}
                {phase === 'verifying' && (
                    <div className="absolute inset-0 bg-black/50 z-10 flex items-center justify-center">
                        <div className="flex items-center gap-3 text-white">
                            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.6} />
                            <span className="text-sm font-medium">Verifying your session...</span>
                        </div>
                    </div>
                )}

                {/* Verified — success animation */}
                {phase === 'verified' && (
                    <div className="absolute inset-0 bg-emerald-500/20 z-10 flex items-center justify-center">
                        <div className="text-center">
                            <CheckCircle className="h-16 w-16 text-emerald-500 mx-auto mb-3" strokeWidth={1.4} />
                            <p className="text-white text-lg font-semibold">Liveness verified</p>
                        </div>
                    </div>
                )}

                {/* Voice indicators */}
                {activeDetector === 'voice' && speech.isRunning && (
                    <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 px-2 py-1 bg-black/60 rounded">
                        <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                        <span className="text-xs text-gray-300">Listening</span>
                    </div>
                )}
                {activeDetector === 'voice' && (speech.fullTranscript || speech.interimTranscript) && (
                    <div className="absolute bottom-3 right-3 z-30 max-w-[60%] px-3 py-2 bg-black/70 rounded-lg">
                        {speech.fullTranscript && <p className="text-sm text-white leading-snug">{speech.fullTranscript}</p>}
                        {speech.interimTranscript && <p className="text-sm text-gray-400 italic leading-snug">{speech.interimTranscript}</p>}
                    </div>
                )}
            </div>

            {/* Timer + confidence bars (active phase) */}
            {isActive && (
                <>
                    <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-1000 ease-linear ${isTimerLow ? 'bg-red-500' : 'bg-emerald-500'}`}
                            style={{ width: `${timerPct}%` }}
                        />
                    </div>
                    <div>
                        <div className="h-1 bg-gray-200 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-[--color-primary] rounded-full transition-all duration-100"
                                style={{ width: `${detection.confidence * 100}%` }}
                            />
                        </div>
                        <p className="text-xs text-[--color-text-muted] mt-1">
                            {(detection.confidence * 100).toFixed(0)}% confidence
                            {detection.baselineReady ? ' · baseline ready' : ' · calibrating...'}
                        </p>
                    </div>
                </>
            )}

            {/* Progress dots */}
            {(phase === 'active' || phase === 'success' || phase === 'countdown') && renderProgressDots()}

            {/* Countdown text */}
            {phase === 'countdown' && (
                <p className="text-lg text-[--color-text-muted] text-center">Get ready...</p>
            )}

            {/* Error / failure state */}
            {phase === 'failed' && error && (
                <div className="rounded-2xl border border-[--color-error]/30 bg-[--color-error]/5 px-6 py-5">
                    <div className="flex items-start gap-3">
                        <XCircle className="h-5 w-5 text-[--color-error] mt-0.5 shrink-0" strokeWidth={1.6} />
                        <div>
                            <p className="font-semibold text-[--color-error]">Challenge failed</p>
                            <p className="text-sm text-[--color-error] mt-1">{error}</p>
                            {!isLockedOut && (
                                <p className="text-xs text-[--color-text-muted] mt-2">
                                    You can try again — each test uses different challenges. ({attemptCount} of {3} attempts used)
                                </p>
                            )}
                            {isLockedOut ? (
                                <div className="mt-3 space-y-2">
                                    <p className="text-sm text-[--color-text-muted]">
                                        You&apos;ve reached the maximum number of attempts. Please try again later.
                                    </p>
                                    <SupportLinks
                                        className="text-sm text-[--color-text-muted]"
                                        linkClassName="font-semibold text-brand transition-colors hover:text-brand-dark"
                                    />
                                </div>
                            ) : (
                                <button type="button" className="btn-primary mt-4" onClick={() => challenge.retry()}>
                                    Try Again
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Debug panel (collapsed by default) */}
            <div className="border border-[--color-border] rounded-xl overflow-hidden">
                <button
                    type="button"
                    onClick={() => setDebugOpen(!debugOpen)}
                    className="w-full flex items-center justify-between px-4 py-2 text-xs text-[--color-text-muted] hover:bg-[--color-bg-subtle] transition-colors"
                >
                    <span>Developer Debug Panel</span>
                    {debugOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
                {debugOpen && (
                    <div className="px-4 py-3 border-t border-[--color-border] bg-[--color-bg-subtle] text-xs font-mono space-y-1">
                        <p>Phase: {phase} | Session: {challenge.challengePhase}</p>
                        <p>Session ID: {challenge.sessionId ?? 'none'}</p>
                        <p>Attempt: {attemptCount} / 3</p>
                        <p>Action: {currentActionIndex + 1}/{totalActions} | Type: {currentAction?.type ?? 'none'}</p>
                        <p>Detection: conf={detection.confidence.toFixed(2)} baseline={String(detection.baselineReady)} detected={String(detection.detected)}</p>
                        <p>Samples: face={challenge.samples.faceFrames.length > 0 ? `${challenge.samples.faceFrames.length} frames` : 'none'} voice={challenge.samples.voiceClip ? 'captured' : 'none'}</p>
                        <p>FaceMesh: {faceMesh.isRunning ? `running (${faceMesh.fps} FPS)` : 'stopped'}</p>
                        <p>Hands: {hands.isRunning ? `running (${hands.fps} FPS)` : 'stopped'}</p>
                        <p>Speech: {speech.isRunning ? 'listening' : 'stopped'}</p>
                        {challenge.deviceIntegrity && (
                            <p>Integrity: webgl={challenge.deviceIntegrity.webgl.score.toFixed(2)} auto={challenge.deviceIntegrity.automation.score.toFixed(2)} cam={challenge.deviceIntegrity.cameraSource.score.toFixed(2)}</p>
                        )}
                        {challenge.serverVerdict && (
                            <p>Verdict: passed={String(challenge.serverVerdict.passed)} reason={challenge.serverVerdict.failureReason ?? 'none'}</p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
