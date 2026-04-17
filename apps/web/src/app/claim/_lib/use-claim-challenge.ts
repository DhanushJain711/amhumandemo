'use client';

/**
 * Claim Flow Challenge Adapter
 *
 * Wraps the generic useChallengeSession hook with claim-flow-specific behavior:
 *   - Creates a server-managed liveness session via POST /api/biometric/challenge
 *   - Runs device integrity checks before allowing the session to start
 *   - Manages camera + mic lifecycle via useMediaStreams
 *   - Captures biometric samples (face frame + voice clip) during the test
 *   - Submits results to POST /api/biometric/verify after completion
 *   - Tracks retry attempts (max 3) with soft lockout
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type {
    ChallengeAction,
    ChallengeResult,
} from '@amhuman/biometrics';
import { ChallengeType } from '@amhuman/biometrics';
import type {
    ChallengeVerifyRequestInput,
    DeviceIntegrityInput,
    ChallengeResultInput,
} from '@amhuman/shared';
import { useChallengeSession } from '@/lib/biometrics/use-challenge-session';
import { HAND_NEAR_FACE_THRESHOLD } from '@/lib/biometrics/detectors/proximity-utils';
import type { SessionPhase, ChallengeSessionInputs } from '@/lib/biometrics/use-challenge-session';
import { useBiometricCapture } from '@/lib/biometrics/biometric-capture';
import type { BiometricSamples } from '@/lib/biometrics/biometric-capture';
import { useMediaStreams } from '@/lib/biometrics/use-media-streams';
import type { UseMediaStreamsReturn } from '@/lib/biometrics/use-media-streams';
import {
    abortClaimSession,
    createLivenessSession,
    submitLivenessVerdict,
    type ServerChallenge,
    type VerifyVerdictResponse,
} from '@/lib/biometrics/claim-api';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

export type ClaimChallengePhase =
    | 'idle'
    | 'requesting_session'
    | 'pre_check'
    | 'countdown'
    | 'active'
    | 'success'
    | 'complete'
    | 'verifying'
    | 'verified'
    | 'voice_confirmation'
    | 'failed';

export interface UseClaimChallengeReturn {
    // Lifecycle
    phase: ClaimChallengePhase;
    start: () => Promise<void>;
    retry: () => void;
    reset: () => void;
    clearEnrollmentSamples: () => void;
    prepareVoiceConfirmation: () => void;
    recordConfirmation: () => Promise<Blob>;

    // Session data
    sessionId: string | null;
    serverVerdict: VerifyVerdictResponse | null;

    // Challenge progress (proxied from useChallengeSession)
    challengePhase: SessionPhase;
    currentAction: ChallengeAction | null;
    currentActionIndex: number;
    totalActions: number;
    countdownRemaining: number;
    actionTimeRemaining: number;
    results: ChallengeResult[];
    detection: { detected: boolean; confidence: number; baselineReady: boolean };

    // Biometric samples
    samples: BiometricSamples;

    // Device integrity
    deviceIntegrity: DeviceIntegrityInput | null;

    // Error / retry
    error: string | null;
    attemptCount: number;
    isLockedOut: boolean;

    // Media
    media: UseMediaStreamsReturn;
    videoRef: RefObject<HTMLVideoElement | null>;
    stream: MediaStream | null;
    mediaError: string | null;

    // Biometric capture controls
    captureFace: () => Promise<Blob | null>;
    isRecordingVoice: boolean;
    confirmationVoiceBlob: Blob | null;

    // Session inputs (for external sensor binding)
    setSessionInputs: (inputs: ChallengeSessionInputs) => void;
}

const MAX_ATTEMPTS = 3;

// ──────────────────────────────────────────────────────────
// Helper: Map server challenges to ChallengeAction[]
// ──────────────────────────────────────────────────────────

const KNOWN_CHALLENGE_TYPES = new Set<string>(Object.values(ChallengeType));

export function mapServerChallengesToActions(challenges: ServerChallenge[]): ChallengeAction[] {
    return challenges
        .filter((sc) => KNOWN_CHALLENGE_TYPES.has(sc.type))
        .map((sc) => {
        const type = sc.type as ChallengeType;

        // Build minimal detectionCriteria from what the server provides.
        // The actual detection thresholds are enforced server-side; the
        // client just needs enough to drive the detector hooks.
        let detectionCriteria: Record<string, unknown> = {};

        switch (type) {
            case ChallengeType.FACE_MOVEMENT:
                detectionCriteria = { direction: extractDirection(sc.instruction), minAngleDegrees: 15 };
                break;
            case ChallengeType.FACE_EXPRESSION:
                detectionCriteria = { expression: extractExpression(sc.instruction), minConfidence: 0.6 };
                break;
            case ChallengeType.HAND_GESTURE:
                detectionCriteria = { gesture: extractGesture(sc.instruction), minConfidence: 0.6 };
                break;
            case ChallengeType.VOICE_PHRASE:
                detectionCriteria = { targetPhrase: sc.targetPhrase ?? '' };
                break;
            case ChallengeType.VOICE_REPEAT:
                detectionCriteria = {
                    targetContent: sc.targetPhrase ?? '',
                    generator: 'digits',
                };
                break;
            case ChallengeType.CROSS_MODAL: {
                const gesture = extractCrossModalGesture(sc.instruction);
                const serverThreshold = extractProximityThreshold(sc);
                const proximityThreshold =
                    gesture === 'hand_near_face'
                        ? serverThreshold ?? HAND_NEAR_FACE_THRESHOLD
                        : serverThreshold ?? 0.05;
                detectionCriteria = { gesture, proximityThreshold };
                break;
            }
            default:
                break;
        }

        return {
            id: sc.id,
            type,
            instruction: sc.instruction,
            timeLimit: sc.timeLimitSeconds,
            detectionCriteria,
        } as unknown as ChallengeAction;
    });
}


function extractDirection(instruction: string): string {
    const lower = instruction.toLowerCase();
    if (lower.includes('left')) return 'left';
    if (lower.includes('right')) return 'right';
    if (lower.includes('up')) return 'up';
    if (lower.includes('down')) return 'down';
    if (lower.includes('nod')) return 'nod';
    return 'left';
}

function extractExpression(instruction: string): string {
    const lower = instruction.toLowerCase();
    if (lower.includes('smile')) return 'smile';
    if (lower.includes('eyebrow')) return 'eyebrows_raised';
    if (lower.includes('mouth')) return 'mouth_open';
    if (lower.includes('wink')) return 'right_wink';
    return 'smile';
}

function extractGesture(instruction: string): string {
    const lower = instruction.toLowerCase();
    if (lower.includes('peace')) return 'peace';
    if (lower.includes('thumb')) return 'thumbs_up';
    if (lower.includes('palm') || lower.includes('open')) return 'open_palm';
    return 'open_palm';
}

function extractCrossModalGesture(instruction: string): string {
    const lower = instruction.toLowerCase();
    if (lower.includes('nose')) return 'touch_nose';
    if (lower.includes('left eye')) return 'cover_left_eye';
    if (lower.includes('right eye')) return 'cover_right_eye';
    if (lower.includes('near') || lower.includes('face')) return 'hand_near_face';
    return 'touch_nose';
}

function extractProximityThreshold(challenge: ServerChallenge): number | undefined {
    const fromTopLevel = typeof challenge.proximityThreshold === 'number'
        ? challenge.proximityThreshold
        : undefined;
    if (fromTopLevel !== undefined) {
        return fromTopLevel;
    }
    const params = challenge.detectionParams;
    if (params && typeof params === 'object') {
        const value = (params as Record<string, unknown>).proximityThreshold;
        if (typeof value === 'number') {
            return value;
        }
    }
    return undefined;
}

// ──────────────────────────────────────────────────────────
// Helper: Map client results to API format
// ──────────────────────────────────────────────────────────

function mapResultsToApiFormat(results: ChallengeResult[]): ChallengeResultInput[] {
    return results.map((r) => {
        const elapsed = r.completedAt != null ? Math.max(0, r.completedAt - r.startedAt) : 0;
        return {
            challengeId: r.actionId,
            passed: r.passed,
            confidence: Math.max(0, Math.min(1, r.confidence)),
            reactionTimeMs: elapsed,
            completedInMs: elapsed,
            detectionData: (r.detectionData ?? {}) as Record<string, unknown>,
        };
    });
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

export function useClaimChallenge(): UseClaimChallengeReturn {
    // ── Phase state ────────────────────────────────────────
    const [phase, setPhase] = useState<ClaimChallengePhase>('idle');
    const confirmationVoiceBlobRef = useRef<Blob | null>(null);
    const confirmationDurationMsRef = useRef(8_000);
    const confirmationStreamRef = useRef<MediaStream | null>(null);
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [serverChallenges, setServerChallenges] = useState<ChallengeAction[]>([]);
    const [serverVerdict, setServerVerdict] = useState<VerifyVerdictResponse | null>(null);
    const [deviceIntegrity, setDeviceIntegrity] = useState<DeviceIntegrityInput | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attemptCount, setAttemptCount] = useState(0);

    // ── Nose tip history for liveness signals ──────────────
    const noseTipHistoryRef = useRef<Array<{ x: number; y: number }>>([]);

    // ── Session inputs (set externally by the UI component) ─
    const [sessionInputs, setSessionInputs] = useState<ChallengeSessionInputs>({
        faceMeshResults: null,
        handResults: null,
        handGesture: 'unknown',
        handGestureScore: 0,
        transcript: '',
        interimTranscript: '',
        isListening: false,
    });

    // ── Media streams ──────────────────────────────────────
    const media = useMediaStreams();

    // ── Biometric capture ──────────────────────────────────
    const bioCapture = useBiometricCapture(media.videoRef);

    // ── Voice recorder ref ─────────────────────────────────
    const voiceControlsRef = useRef<ReturnType<typeof bioCapture.captureVoice> | null>(null);

    // ── Challenge session ──────────────────────────────────
    const session = useChallengeSession(sessionInputs, {
        minActions: 6,
        maxActions: 6,
        pool: serverChallenges.length > 0 ? serverChallenges : undefined,
        preserveOrder: serverChallenges.length > 0,
    });

    // ── Track nose tip for micro-movement liveness signal ──
    useEffect(() => {
        const results = sessionInputs.faceMeshResults;
        if (!results || results.faceCount === 0) return;
        const nose = results.landmarks?.noseTip;
        if (!nose) return;
        noseTipHistoryRef.current.push({ x: nose.x, y: nose.y });
        // Keep at most 300 frames (~5 seconds at 60fps)
        if (noseTipHistoryRef.current.length > 300) {
            noseTipHistoryRef.current.shift();
        }
    }, [sessionInputs.faceMeshResults]);

    // ── Sync challenge session phase to our phase ──────────
    useEffect(() => {
        if (phase === 'requesting_session' || phase === 'pre_check' || phase === 'verifying' || phase === 'verified' || phase === 'failed') {
            return; // Don't override these phases
        }
        if (session.phase === 'countdown' && phase !== 'countdown') {
            setPhase('countdown');
        } else if (session.phase === 'active' && phase !== 'active') {
            setPhase('active');
        } else if (session.phase === 'success' && phase !== 'success') {
            setPhase('success');
        } else if (session.phase === 'complete' && phase !== 'complete') {
            setPhase('complete');
        }
    }, [session.phase, phase]);

    // ── Face capture during face challenges ───────────────
    // Trigger on `detected && baselineReady` — NOT a confidence threshold.
    // The detection pass effect (in useChallengeSession) fires on the SAME
    // render when detected becomes true, immediately transitioning the phase
    // to 'success'. If we gated on confidence >= 0.6 instead, a moderate
    // movement could report detected=true with confidence=0.55, causing the
    // detection pass to fire (→ phase='success') while the face capture
    // misses its window entirely.
    //
    // Up to MAX_FACE_FRAMES frames are captured across all face-involving
    // challenges to improve embedding quality on the server.
    const MAX_FACE_FRAMES = 5;
    const faceFrameCountRef = useRef(0);
    const faceCaptureInFlightRef = useRef(false);
    useEffect(() => {
        if (phase !== 'active') return;
        if (faceFrameCountRef.current >= MAX_FACE_FRAMES) return;
        const action = session.currentAction;
        if (!action) return;
        const isFace = action.type === ChallengeType.FACE_MOVEMENT
            || action.type === ChallengeType.FACE_EXPRESSION
            || action.type === ChallengeType.CROSS_MODAL;
        if (!isFace) return;
        if (
            session.detection.detected &&
            session.detection.baselineReady &&
            !faceCaptureInFlightRef.current
        ) {
            faceCaptureInFlightRef.current = true;
            void (async () => {
                try {
                    const blob = await bioCapture.captureFace();
                    if (blob && blob.size > 0) {
                        faceFrameCountRef.current += 1;
                    }
                } finally {
                    faceCaptureInFlightRef.current = false;
                }
            })();
        }
    }, [phase, session.currentAction, session.detection.detected, session.detection.baselineReady, bioCapture]);

    // ── Voice recording during voice challenges ────────────
    const voiceStartedForActionRef = useRef<string | null>(null);
    useEffect(() => {
        if (phase !== 'active') return;
        const action = session.currentAction;
        if (!action) return;
        const isVoice = action.type === ChallengeType.VOICE_PHRASE || action.type === ChallengeType.VOICE_REPEAT;
        if (!isVoice) {
            // Switched away from voice — stop recording
            if (voiceStartedForActionRef.current && voiceControlsRef.current?.isRecording()) {
                void voiceControlsRef.current.stop().catch(() => undefined);
            }
            voiceStartedForActionRef.current = null;
            return;
        }
        // Already recording for this action
        if (voiceStartedForActionRef.current === action.id) return;
        if (!media.stream) return;

        // Check that audio tracks are still alive — they can die after browser
        // backgrounding or permission revocation.
        const hasLiveAudio = media.stream.getAudioTracks().some(
            (t) => t.readyState === 'live' && t.enabled,
        );
        if (!hasLiveAudio) {
            void media.start();
            return;
        }

        // Stop previous voice recording if switching between voice challenges.
        // We must await the stop so the MediaRecorder's onstop handler runs and
        // clears recorderRef before we try to create a new recorder — otherwise
        // captureVoice() throws "Voice recorder already active" because the
        // async onstop hasn't cleaned up yet.
        if (voiceStartedForActionRef.current && voiceControlsRef.current?.isRecording()) {
            const prevControls = voiceControlsRef.current;
            voiceStartedForActionRef.current = null;
            void prevControls.stop().catch(() => undefined).then(() => {
                if (!media.stream) return;
                try {
                    const controls = bioCapture.captureVoice(media.stream);
                    voiceControlsRef.current = controls;
                    controls.start();
                    voiceStartedForActionRef.current = action.id;
                } catch {
                    // Recorder may have been reset or cancelled externally
                }
            });
            return;
        }

        try {
            const controls = bioCapture.captureVoice(media.stream);
            voiceControlsRef.current = controls;
            controls.start();
            voiceStartedForActionRef.current = action.id;
        } catch {
            // Voice recorder may already be active from a prior onstop that
            // hasn't fired yet — the next render will retry
        }
    }, [phase, session.currentAction, media.stream, media.start, bioCapture]);

    // ── Auto-submit verdict when session completes ─────────
    const submittedRef = useRef(false);
    useEffect(() => {
        if (phase !== 'complete') return;
        if (submittedRef.current) return;
        if (!sessionId) return;
        if (!deviceIntegrity) return;
        if (session.results.length === 0) return;

        submittedRef.current = true;
        setPhase('verifying');

        // Import dynamically to avoid circular deps and keep the hook light
        void (async () => {
            try {
                // Finalize any outstanding biometric captures BEFORE submitting
                // the verdict. These must be awaited — fire-and-forget creates a
                // race where setPhase('verified') can land before the sample
                // state updates have been processed by React.
                let voiceBlob: Blob | null = bioCapture.samples.voiceClip;
                if (voiceControlsRef.current?.isRecording()) {
                    try {
                        const recordedBlob = await voiceControlsRef.current.stop();
                        if (recordedBlob && recordedBlob.size > 0) {
                            voiceBlob = recordedBlob;
                        }
                    } catch {
                        voiceBlob = null;
                    }
                    voiceStartedForActionRef.current = null;
                }
                voiceControlsRef.current = null;

                voiceBlob = voiceBlob ?? bioCapture.samples.voiceClip;
                const hasLivenessVoiceSample = Boolean(voiceBlob && voiceBlob.size > 0);

                if (faceFrameCountRef.current === 0) {
                    const captured = await bioCapture.captureFace();
                    if (captured && captured.size > 0) {
                        faceFrameCountRef.current += 1;
                    }
                }

                if (bioCapture.samples.faceFrames.length === 0) {
                    submittedRef.current = false;
                    setError('We could not capture a clear face sample. Please redo the biometric test.');
                    setPhase('failed');
                    return;
                }

                const { computeLivenessSignals } = await import('@/lib/biometrics/compute-liveness-signals');

                const livenessSignals = computeLivenessSignals(
                    session.results,
                    noseTipHistoryRef.current,
                );

                const payload: ChallengeVerifyRequestInput = {
                    sessionId,
                    deviceIntegrity,
                    challengeResults: mapResultsToApiFormat(session.results),
                    livenessSignals,
                };

                const verdict = await submitLivenessVerdict(payload);
                setServerVerdict(verdict);

                if (verdict.passed) {
                    if (!hasLivenessVoiceSample) {
                        bioCapture.clearVoiceSample();
                    }
                    setPhase('verified');
                } else {
                    setError(verdict.failureReason ?? 'Verification failed. Please try again.');
                    setPhase('failed');
                }
            } catch (err) {
                const message = err instanceof Error ? err.message : 'Failed to submit verification results.';
                setError(message);
                setPhase('failed');
            }
        })();
    }, [phase, sessionId, deviceIntegrity, session.results, bioCapture]);

    // ── Start flow ─────────────────────────────────────────
    const start = useCallback(async () => {
        if (attemptCount >= MAX_ATTEMPTS) return;

        setError(null);
        setServerVerdict(null);
        confirmationVoiceBlobRef.current = null;
        submittedRef.current = false;
        faceFrameCountRef.current = 0;
        faceCaptureInFlightRef.current = false;
        voiceStartedForActionRef.current = null;
        sessionStartedRef.current = false;
        noseTipHistoryRef.current = [];
        bioCapture.reset();
        session.resetSession();

        // Ensure fresh media streams — dead audio tracks from a previous
        // session or browser backgrounding cause voice challenges to fail.
        media.stop();
        await media.start();

        // Step 1: Request server session
        setPhase('requesting_session');

        try {
            const sessionData = await createLivenessSession();
            setSessionId(sessionData.sessionId);

            // Map server challenges to client format
            const actions = mapServerChallengesToActions(sessionData.challenges);
            setServerChallenges(actions);

            // Step 2: Device integrity check
            setPhase('pre_check');

            const { collectDeviceIntegrity } = await import('@/lib/biometrics/device-integrity');
            const freshStream =
                (media.videoRef.current?.srcObject as MediaStream | null) ?? media.stream ?? null;
            const integrity = await collectDeviceIntegrity(freshStream, media.videoRef.current);
            setDeviceIntegrity(integrity);

            // Check if integrity is too low
            const integrityScores = [
                integrity.webgl.score,
                integrity.automation.score,
                integrity.cameraSource.score,
                integrity.feedAuthenticity.score,
                integrity.canvasRendering.score,
            ];
            const avgIntegrity = integrityScores.reduce((a, b) => a + b, 0) / integrityScores.length;

            if (avgIntegrity < 0.3) {
                setError("We're having trouble verifying your device. Try using a different browser or a device with a built-in camera.");
                setPhase('failed');
                return;
            }

            // Step 3: Start the challenge session
            // The session will start on next render after serverChallenges updates
            setAttemptCount((c) => c + 1);
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to start liveness session.';
            setError(message);
            setPhase('failed');
        }
    }, [attemptCount, media.stream, media.videoRef, media.stop, media.start, bioCapture, session]);

    // ── Start session after server challenges and integrity are ready ──
    const sessionStartedRef = useRef(false);
    useEffect(() => {
        if (sessionStartedRef.current) return;
        if (phase !== 'pre_check') return;
        if (serverChallenges.length === 0) return;
        if (!deviceIntegrity) return;
        sessionStartedRef.current = true;
        session.startSession();
        setPhase('countdown');
    }, [phase, serverChallenges, deviceIntegrity, session]);

    const prepareVoiceConfirmation = useCallback(() => {
        setError(null);
        confirmationVoiceBlobRef.current = null;
        bioCapture.clearVoiceSample();
        if (voiceControlsRef.current?.isRecording()) {
            voiceControlsRef.current.cancel();
        }
        confirmationStreamRef.current?.getTracks().forEach((track) => track.stop());
        confirmationStreamRef.current = null;
        voiceControlsRef.current = null;
        // Stop camera + mic — voice confirmation acquires its own audio stream
        media.stop();
        setPhase('voice_confirmation');
    }, [bioCapture.clearVoiceSample, media.stop]);

    const recordConfirmation = useCallback(async (): Promise<Blob> => {
        const activeAudioTracks = media.stream?.getAudioTracks().filter((track) => track.readyState === 'live' && track.enabled) ?? [];

        let confirmationStream = media.stream;
        let usingTemporaryStream = false;

        if (activeAudioTracks.length === 0) {
            confirmationStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            confirmationStreamRef.current?.getTracks().forEach((track) => track.stop());
            confirmationStreamRef.current = confirmationStream;
            usingTemporaryStream = true;
        }

        if (!confirmationStream) {
            throw new Error('Microphone stream is unavailable. Please allow microphone access and try again.');
        }

        setError(null);
        bioCapture.clearVoiceSample();

        if (voiceControlsRef.current?.isRecording()) {
            voiceControlsRef.current.cancel();
        }

        const controls = bioCapture.captureVoice(confirmationStream);
        voiceControlsRef.current = controls;
        controls.start();

        try {
            await new Promise((resolve) => setTimeout(resolve, confirmationDurationMsRef.current));
            const blob = await controls.stop();
            voiceControlsRef.current = null;

            if (!blob || blob.size === 0) {
                throw new Error('We could not capture a clear voice sample. Please try again.');
            }

            confirmationVoiceBlobRef.current = blob;
            if (usingTemporaryStream) {
                confirmationStream.getTracks().forEach((track) => track.stop());
                confirmationStreamRef.current = null;
            }
            return blob;
        } catch (error) {
            voiceControlsRef.current = null;
            confirmationVoiceBlobRef.current = null;
            bioCapture.clearVoiceSample();
            if (usingTemporaryStream) {
                confirmationStream.getTracks().forEach((track) => track.stop());
                confirmationStreamRef.current = null;
            }
            throw error instanceof Error ? error : new Error('We could not capture a clear voice sample. Please try again.');
        }
    }, [bioCapture.captureVoice, bioCapture.clearVoiceSample, media.stream]);

    // ── Retry ──────────────────────────────────────────────
    const retry = useCallback(() => {
        if (attemptCount >= MAX_ATTEMPTS) return;
        setServerChallenges([]);
        setSessionId(null);
        setDeviceIntegrity(null);
        void start();
    }, [attemptCount, start]);

    const clearEnrollmentSamples = useCallback(() => {
        bioCapture.reset();
        media.stop();
        confirmationVoiceBlobRef.current = null;
        confirmationStreamRef.current?.getTracks().forEach((track) => track.stop());
        confirmationStreamRef.current = null;
        if (voiceControlsRef.current?.isRecording()) {
            voiceControlsRef.current.cancel();
        }
        voiceControlsRef.current = null;
    }, [bioCapture, media.stop]);

    // ── Reset ──────────────────────────────────────────────
    const reset = useCallback(() => {
        session.resetSession();
        bioCapture.reset();
        media.stop();
        setPhase('idle');
        setSessionId(null);
        setServerChallenges([]);
        setServerVerdict(null);
        setDeviceIntegrity(null);
        setError(null);
        setAttemptCount(0);
        submittedRef.current = false;
        faceFrameCountRef.current = 0;
        faceCaptureInFlightRef.current = false;
        voiceStartedForActionRef.current = null;
        sessionStartedRef.current = false;
        noseTipHistoryRef.current = [];
        confirmationVoiceBlobRef.current = null;
        confirmationStreamRef.current?.getTracks().forEach((track) => track.stop());
        confirmationStreamRef.current = null;
        if (voiceControlsRef.current?.isRecording()) {
            voiceControlsRef.current.cancel();
        }
        voiceControlsRef.current = null;
    }, [session, bioCapture, media.stop]);

    // ── Cleanup on unmount ─────────────────────────────────
    useEffect(() => {
        return () => {
            if (voiceControlsRef.current?.isRecording()) {
                voiceControlsRef.current.cancel();
            }
            confirmationStreamRef.current?.getTracks().forEach((track) => track.stop());
            confirmationStreamRef.current = null;
            // Safety net: ensure camera/mic tracks are released even if stop()
            // was called earlier (which clears streamRef). The useMediaStreams
            // hook also runs its own unmount cleanup, but that is a no-op when
            // streamRef is null. Calling stop() here is idempotent and covers
            // edge cases where a stream lingers.
            media.stop();
        };
        // media.stop is stable (useCallback with [] deps)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const isLockedOut = attemptCount >= MAX_ATTEMPTS;

    const abortTriggeredRef = useRef(false);

    useEffect(() => {
        if (!isLockedOut) {
            abortTriggeredRef.current = false;
            return;
        }
        if (abortTriggeredRef.current) return;
        abortTriggeredRef.current = true;
        void abortClaimSession().catch(() => undefined);
    }, [isLockedOut]);

    return {
        phase,
        start,
        retry,
        reset,
        clearEnrollmentSamples,
        prepareVoiceConfirmation,
        recordConfirmation,
        sessionId,
        serverVerdict,
        challengePhase: session.phase,
        currentAction: session.currentAction,
        currentActionIndex: session.currentActionIndex,
        totalActions: session.totalActions,
        countdownRemaining: session.countdownRemaining,
        actionTimeRemaining: session.actionTimeRemaining,
        results: session.results,
        detection: session.detection,
        samples: bioCapture.samples,
        deviceIntegrity,
        error,
        attemptCount,
        isLockedOut,
        media,
        videoRef: media.videoRef,
        stream: media.stream,
        mediaError: media.error,
        captureFace: bioCapture.captureFace,
        isRecordingVoice: bioCapture.isRecordingVoice,
        confirmationVoiceBlob: confirmationVoiceBlobRef.current,
        setSessionInputs,
    };
}
