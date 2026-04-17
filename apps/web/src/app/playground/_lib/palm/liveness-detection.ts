/**
 * Palm Liveness Detection Hook
 *
 * Orchestrates a multi-step liveness test:
 *   1. Quality gate — checks frame brightness, hand positioning, palm orientation
 *   2. Active challenge — random 2-gesture sequence with 5s countdown each
 *   3. rPPG pulse detection — 5s green channel analysis for heartbeat signal
 *   4. ROI extraction — normalized palm crop for future identity matching
 *
 * Consumes landmarks + gesture from the existing useMediaPipeHands hook.
 * No ML models or training data required — this is the Phase 1 prototype.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { type GestureType, LM, GESTURE_LABELS } from './mediapipe-hands';
import {
    extractGreenChannel,
    extractBrightness,
    computePalmROI,
    extractPalmROIImage,
    bandpassFilter,
    computeFFTSnr,
} from './rppg';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

export type LivenessPhase =
    | 'idle'
    | 'quality_check'
    | 'challenge'
    | 'rppg'
    | 'complete';

export interface ChallengeStep {
    gesture: GestureType;
    label: string;
    emoji: string;
}

export interface ChallengeResult {
    gesture: GestureType;
    label: string;
    passed: boolean;
    /** Why the challenge failed (only set when passed=false) */
    failReason?: string;
}

export interface DebugLogEntry {
    timestamp: number;
    event: string;
    detail: string;
}

export interface RppgResult {
    detected: boolean;
    snr: number;
    bpm: number | null;
    sampleCount: number;
}

export interface QualityMetrics {
    brightness: number;
    inFrame: boolean;
    palmFacing: boolean;
    handSize: 'ok' | 'too_far' | 'too_close' | 'none';
}

export interface LivenessState {
    phase: LivenessPhase;
    /** Current challenge being displayed */
    currentChallenge: ChallengeStep | null;
    /** Which challenge index (0 or 1) */
    challengeIndex: number;
    /** Seconds remaining for current challenge */
    timeLeft: number;
    /** How long the correct gesture has been held (needs 1s) */
    holdProgress: number;
    /** Results of completed challenges */
    challengeResults: ChallengeResult[];
    /** rPPG analysis result (populated after rPPG phase) */
    rppgResult: RppgResult | null;
    /** rPPG collection progress (0-1) */
    rppgProgress: number;
    /** Current quality metrics */
    qualityMetrics: QualityMetrics;
    /** Extracted palm ROI as base64 data URL */
    palmROI: string | null;
    /** Overall test result */
    overallResult: 'pending' | 'pass' | 'fail';
    /** Error message if something went wrong */
    error: string | null;
    /** Human-readable status message */
    statusMessage: string;
    /** The gesture currently being detected (for live debugging) */
    detectedGesture: GestureType;
    /** Log of events during the test for debugging */
    debugLog: DebugLogEntry[];
}

export interface UsePalmLivenessReturn {
    state: LivenessState;
    startTest: () => void;
    resetTest: () => void;
}

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

/** Gestures available for challenge selection (distinct gestures only) */
const CHALLENGE_GESTURES: GestureType[] = [
    'open_palm',
    'fist',
    'thumbs_up',
    'peace',
];

/**
 * Gesture equivalence for challenge matching.
 * open_palm and spread_fingers are the same physical gesture
 * (all fingers extended) — just different degrees of finger spacing.
 */
const GESTURE_EQUIVALENTS: Partial<Record<GestureType, GestureType[]>> = {
    open_palm: ['open_palm', 'spread_fingers'],
    spread_fingers: ['open_palm', 'spread_fingers'],
};

function gestureMatchesChallenge(detected: GestureType, required: GestureType): boolean {
    const equivalents = GESTURE_EQUIVALENTS[required];
    if (equivalents) {
        return equivalents.includes(detected);
    }
    return detected === required;
}

/** Seconds allowed per gesture challenge */
const CHALLENGE_TIMEOUT_S = 7;

/** Seconds the user must hold the gesture to pass */
const HOLD_DURATION_S = 0.8;

/** Number of gestures in a challenge sequence */
const CHALLENGE_COUNT = 2;

/** Number of frames to collect for rPPG (~8s of data for better frequency resolution) */
const RPPG_TARGET_FRAMES = 200;

/** rPPG FFT SNR threshold — lowered for consumer webcams with variable lighting */
const RPPG_SNR_THRESHOLD = 1.8;

/** Quality gate: min/max brightness */
const BRIGHTNESS_MIN = 40;
const BRIGHTNESS_MAX = 220;

// ──────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────

function pickRandomChallenges(count: number): ChallengeStep[] {
    const shuffled = [...CHALLENGE_GESTURES].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count).map((g) => ({
        gesture: g,
        label: GESTURE_LABELS[g].label,
        emoji: GESTURE_LABELS[g].emoji,
    }));
}

function checkQuality(
    landmarks: Array<{ x: number; y: number; z: number }>,
): Omit<QualityMetrics, 'brightness'> {
    if (landmarks.length < 21) {
        return { inFrame: false, palmFacing: false, handSize: 'none' };
    }

    const wrist = landmarks[LM.WRIST]!;
    const middleTip = landmarks[LM.MIDDLE_TIP]!;
    const middleMcp = landmarks[LM.MIDDLE_MCP]!;

    // In frame check — wrist and fingertips not near edges
    const inFrame =
        wrist.x > 0.08 && wrist.x < 0.92 &&
        wrist.y > 0.08 && wrist.y < 0.92 &&
        middleTip.x > 0.05 && middleTip.x < 0.95 &&
        middleTip.y > 0.05 && middleTip.y < 0.95;

    // Palm facing camera — fingertips should be "in front of" (lower z) the wrist
    // In MediaPipe, z is depth relative to wrist. Tips of extended fingers
    // have more negative z when palm faces camera.
    const palmFacing = middleMcp.z < wrist.z + 0.02;

    // Hand size check
    const spread = Math.hypot(middleTip.x - wrist.x, middleTip.y - wrist.y);
    let handSize: 'ok' | 'too_far' | 'too_close' | 'none';
    if (spread < 0.12) handSize = 'too_far';
    else if (spread > 0.45) handSize = 'too_close';
    else handSize = 'ok';

    return { inFrame, palmFacing, handSize };
}

function initialState(): LivenessState {
    return {
        phase: 'idle',
        currentChallenge: null,
        challengeIndex: 0,
        timeLeft: CHALLENGE_TIMEOUT_S,
        holdProgress: 0,
        challengeResults: [],
        rppgResult: null,
        rppgProgress: 0,
        qualityMetrics: { brightness: 0, inFrame: false, palmFacing: false, handSize: 'none' },
        palmROI: null,
        overallResult: 'pending',
        error: null,
        statusMessage: 'Ready to start liveness test',
        detectedGesture: 'unknown',
        debugLog: [],
    };
}

function addLog(entries: DebugLogEntry[], event: string, detail: string): DebugLogEntry[] {
    return [...entries.slice(-29), { timestamp: Date.now(), event, detail }];
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * React hook that runs a palm liveness detection test.
 *
 * @param videoRef — Ref to the <video> element with the camera feed
 * @param landmarks — Current hand landmarks from useMediaPipeHands
 * @param gesture — Current gesture from useMediaPipeHands
 * @param isTracking — Whether hand tracking is currently active
 */
export function usePalmLiveness(
    videoRef: React.RefObject<HTMLVideoElement | null>,
    landmarks: Array<{ x: number; y: number; z: number }>,
    gesture: GestureType,
    isTracking: boolean,
): UsePalmLivenessReturn {
    const [state, setState] = useState<LivenessState>(initialState);

    // Mutable refs for the test loop
    const phaseRef = useRef<LivenessPhase>('idle');
    const challengesRef = useRef<ChallengeStep[]>([]);
    const challengeIdxRef = useRef(0);
    const challengeResultsRef = useRef<ChallengeResult[]>([]);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const holdStartRef = useRef<number | null>(null);
    const rppgSamplesRef = useRef<number[]>([]);
    const rppgStartTimeRef = useRef<number>(0);
    const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const rafRef = useRef<number>(0);
    const gestureRef = useRef<GestureType>(gesture);
    const landmarksRef = useRef(landmarks);
    const debugLogRef = useRef<DebugLogEntry[]>([]);

    // Keep refs in sync with props
    useEffect(() => {
        gestureRef.current = gesture;
    }, [gesture]);

    useEffect(() => {
        landmarksRef.current = landmarks;
    }, [landmarks]);

    // Lazy-init scratch canvas
    const getScratchCanvas = useCallback(() => {
        if (!scratchCanvasRef.current) {
            scratchCanvasRef.current = document.createElement('canvas');
        }
        return scratchCanvasRef.current;
    }, []);

    // ── Quality check (runs per frame during active phases) ──
    const updateQuality = useCallback(() => {
        const lm = landmarksRef.current;
        const video = videoRef.current;
        const qualityBase = checkQuality(lm);

        let brightness = 0;
        if (video && lm.length >= 21) {
            const roi = computePalmROI(lm, video.videoWidth, video.videoHeight);
            if (roi) {
                const b = extractBrightness(video, roi, getScratchCanvas());
                if (b !== null) brightness = Math.round(b);
            }
        }

        return { ...qualityBase, brightness };
    }, [videoRef, getScratchCanvas]);

    // ── Advance to next challenge or rPPG phase ──
    const advanceChallenge = useCallback(() => {
        const nextIdx = challengeIdxRef.current + 1;

        if (nextIdx < challengesRef.current.length) {
            // Move to next gesture challenge
            challengeIdxRef.current = nextIdx;
            holdStartRef.current = null;
            const next = challengesRef.current[nextIdx]!;

            setState((s) => ({
                ...s,
                currentChallenge: next,
                challengeIndex: nextIdx,
                timeLeft: CHALLENGE_TIMEOUT_S,
                holdProgress: 0,
                statusMessage: `Show: ${next.emoji} ${next.label}`,
            }));
        } else {
            // All challenges done — move to rPPG phase
            phaseRef.current = 'rppg';
            rppgSamplesRef.current = [];
            rppgStartTimeRef.current = performance.now();

            setState((s) => ({
                ...s,
                phase: 'rppg',
                currentChallenge: null,
                timeLeft: 0,
                holdProgress: 0,
                rppgProgress: 0,
                statusMessage: 'Hold palm open and steady — detecting pulse...',
            }));
        }
    }, []);

    // ── Main per-frame tick ──
    const tick = useCallback(() => {
        const phase = phaseRef.current;
        if (phase === 'idle' || phase === 'complete') return;

        const quality = updateQuality();

        // ── Quality check phase ──
        if (phase === 'quality_check') {
            const qualityOk =
                quality.inFrame &&
                quality.handSize === 'ok' &&
                quality.brightness >= BRIGHTNESS_MIN &&
                quality.brightness <= BRIGHTNESS_MAX;

            setState((s) => ({
                ...s,
                qualityMetrics: quality,
                statusMessage: !quality.inFrame
                    ? 'Center your hand in the frame'
                    : quality.handSize === 'too_far'
                        ? 'Move hand closer'
                        : quality.handSize === 'too_close'
                            ? 'Move hand further away'
                            : quality.brightness < BRIGHTNESS_MIN
                                ? 'Too dark — improve lighting'
                                : quality.brightness > BRIGHTNESS_MAX
                                    ? 'Too bright — reduce lighting'
                                    : 'Quality check passed!',
            }));

            if (qualityOk) {
                // Quality OK — start challenge phase
                const challenges = pickRandomChallenges(CHALLENGE_COUNT);
                challengesRef.current = challenges;
                challengeIdxRef.current = 0;
                challengeResultsRef.current = [];
                holdStartRef.current = null;

                phaseRef.current = 'challenge';

                const challengeNames = challenges.map((c) => c.label).join(' -> ');
                debugLogRef.current = addLog(debugLogRef.current, 'quality_passed', `Brightness=${quality.brightness}, starting challenges: ${challengeNames}`);

                setState((s) => ({
                    ...s,
                    phase: 'challenge',
                    currentChallenge: challenges[0]!,
                    challengeIndex: 0,
                    timeLeft: CHALLENGE_TIMEOUT_S,
                    holdProgress: 0,
                    statusMessage: `Show: ${challenges[0]!.emoji} ${challenges[0]!.label}`,
                    debugLog: debugLogRef.current,
                }));
            }

            rafRef.current = requestAnimationFrame(tick);
            return;
        }

        // ── Challenge phase ──
        if (phase === 'challenge') {
            const challenge = challengesRef.current[challengeIdxRef.current];
            if (!challenge) {
                rafRef.current = requestAnimationFrame(tick);
                return;
            }

            const currentGesture = gestureRef.current;
            const isCorrect = gestureMatchesChallenge(currentGesture, challenge.gesture);

            if (isCorrect) {
                if (!holdStartRef.current) {
                    holdStartRef.current = performance.now();
                    debugLogRef.current = addLog(debugLogRef.current, 'gesture_match', `Detected "${currentGesture}" matches required "${challenge.gesture}"`);
                }
                const holdMs = performance.now() - holdStartRef.current;
                const holdProgress = Math.min(holdMs / (HOLD_DURATION_S * 1000), 1);

                setState((s) => ({
                    ...s,
                    qualityMetrics: quality,
                    holdProgress,
                    detectedGesture: currentGesture,
                    debugLog: debugLogRef.current,
                    statusMessage: holdProgress < 1
                        ? `Hold ${challenge.emoji} ${challenge.label}...`
                        : `${challenge.emoji} Verified!`,
                }));

                if (holdProgress >= 1) {
                    // Challenge passed
                    debugLogRef.current = addLog(debugLogRef.current, 'challenge_passed', `"${challenge.label}" completed successfully`);
                    challengeResultsRef.current.push({
                        gesture: challenge.gesture,
                        label: challenge.label,
                        passed: true,
                    });

                    setState((s) => ({
                        ...s,
                        challengeResults: [...challengeResultsRef.current],
                        debugLog: debugLogRef.current,
                    }));

                    advanceChallenge();
                }
            } else {
                holdStartRef.current = null;
                setState((s) => ({
                    ...s,
                    qualityMetrics: quality,
                    holdProgress: 0,
                    detectedGesture: currentGesture,
                    debugLog: debugLogRef.current,
                    statusMessage: `Show: ${challenge.emoji} ${challenge.label}`,
                }));
            }

            rafRef.current = requestAnimationFrame(tick);
            return;
        }

        // ── rPPG phase ──
        if (phase === 'rppg') {
            const video = videoRef.current;
            const lm = landmarksRef.current;

            if (video && lm.length >= 21) {
                const roi = computePalmROI(lm, video.videoWidth, video.videoHeight);
                if (roi) {
                    const green = extractGreenChannel(video, roi, getScratchCanvas());
                    if (green !== null) {
                        rppgSamplesRef.current.push(green);
                    }
                }
            }

            const progress = rppgSamplesRef.current.length / RPPG_TARGET_FRAMES;

            setState((s) => ({
                ...s,
                qualityMetrics: quality,
                rppgProgress: Math.min(progress, 1),
                statusMessage: lm.length < 21
                    ? 'Keep palm visible — detecting pulse...'
                    : 'Hold steady — detecting pulse...',
            }));

            if (rppgSamplesRef.current.length >= RPPG_TARGET_FRAMES) {
                // Enough samples — analyze
                const samples = rppgSamplesRef.current;

                // Calculate actual FPS from elapsed time (not assumed 30fps)
                const elapsedMs = performance.now() - rppgStartTimeRef.current;
                const actualFps = elapsedMs > 0 ? (samples.length / elapsedMs) * 1000 : 30;

                const filtered = bandpassFilter(samples, actualFps, 0.75, 3.0);
                const { snr, bpm } = computeFFTSnr(filtered, actualFps);

                const detected = snr > RPPG_SNR_THRESHOLD;

                const rppgResult: RppgResult = {
                    detected,
                    snr: Math.round(snr * 100) / 100,
                    bpm: detected ? Math.round(bpm) : null,
                    sampleCount: samples.length,
                };

                // Extract palm ROI image
                let palmROI: string | null = null;
                if (videoRef.current && lm.length >= 21) {
                    palmROI = extractPalmROIImage(
                        videoRef.current,
                        lm,
                        getScratchCanvas(),
                    );
                }

                // Determine overall result
                // Challenges are the primary liveness signal (anti-replay).
                // rPPG is a supplementary signal — reported but not a hard gate
                // at this prototype stage (consumer webcam rPPG is unreliable).
                const allChallengesPassed = challengeResultsRef.current.every((r) => r.passed);
                const overallResult = allChallengesPassed ? 'pass' : 'fail';

                debugLogRef.current = addLog(debugLogRef.current, 'rppg_complete', `SNR=${rppgResult.snr}, BPM=${rppgResult.bpm ?? 'N/A'}, detected=${detected}, actualFps=${actualFps.toFixed(1)}`);

                const failedChallenges = challengeResultsRef.current.filter((r) => !r.passed);
                if (failedChallenges.length > 0) {
                    debugLogRef.current = addLog(debugLogRef.current, 'result_fail', `Failed challenges: ${failedChallenges.map((c) => `"${c.label}" (${c.failReason})`).join('; ')}`);
                } else {
                    debugLogRef.current = addLog(debugLogRef.current, 'result_pass', `All challenges passed. rPPG ${detected ? 'confirmed' : 'inconclusive'}.`);
                }

                phaseRef.current = 'complete';

                setState((s) => ({
                    ...s,
                    phase: 'complete',
                    rppgResult,
                    rppgProgress: 1,
                    palmROI,
                    overallResult,
                    debugLog: debugLogRef.current,
                    statusMessage: overallResult === 'pass'
                        ? detected
                            ? 'Liveness test PASSED (pulse confirmed)'
                            : 'Liveness test PASSED (pulse inconclusive)'
                        : 'Liveness test FAILED — challenge not completed',
                }));

                return; // Stop the loop
            }

            rafRef.current = requestAnimationFrame(tick);
            return;
        }

        rafRef.current = requestAnimationFrame(tick);
    }, [videoRef, updateQuality, advanceChallenge, getScratchCanvas]);

    // ── Challenge countdown timer ──
    useEffect(() => {
        if (state.phase !== 'challenge') {
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
            return;
        }

        timerRef.current = setInterval(() => {
            // Guard: only act if still in challenge phase (prevents race with tick)
            if (phaseRef.current !== 'challenge') return;

            setState((s) => {
                if (s.phase !== 'challenge') return s;

                const newTime = s.timeLeft - 1;
                if (newTime <= 0) {
                    // Time ran out — challenge failed
                    // Guard against duplicate results from race with tick()
                    const expectedResults = challengeIdxRef.current;
                    if (challengeResultsRef.current.length > expectedResults) {
                        // tick() already advanced this challenge — skip
                        return s;
                    }

                    const challenge = challengesRef.current[challengeIdxRef.current];
                    if (challenge) {
                        const lastDetected = gestureRef.current;
                        const failReason = lastDetected === 'unknown'
                            ? `Timed out — no gesture detected (hand may have been lost)`
                            : `Timed out — detector saw "${GESTURE_LABELS[lastDetected].label}" but needed "${challenge.label}"`;
                        debugLogRef.current = addLog(debugLogRef.current, 'challenge_failed', failReason);
                        challengeResultsRef.current.push({
                            gesture: challenge.gesture,
                            label: challenge.label,
                            passed: false,
                            failReason,
                        });
                    }

                    // Still advance to next challenge or rPPG
                    advanceChallenge();

                    return {
                        ...s,
                        timeLeft: CHALLENGE_TIMEOUT_S,
                        challengeResults: [...challengeResultsRef.current],
                        debugLog: debugLogRef.current,
                    };
                }

                return { ...s, timeLeft: newTime };
            });
        }, 1000);

        return () => {
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
        };
    }, [state.phase, advanceChallenge]);

    // ── Start test ──
    const startTest = useCallback(() => {
        if (!isTracking) {
            setState((s) => ({
                ...s,
                error: 'Enable hand tracking first',
            }));
            return;
        }

        // Reset state
        const fresh = initialState();
        fresh.phase = 'quality_check';
        fresh.statusMessage = 'Checking quality...';
        phaseRef.current = 'quality_check';
        challengeResultsRef.current = [];
        rppgSamplesRef.current = [];
        rppgStartTimeRef.current = 0;
        holdStartRef.current = null;
        debugLogRef.current = [{ timestamp: Date.now(), event: 'test_started', detail: 'Liveness test started' }];
        fresh.debugLog = debugLogRef.current;

        setState(fresh);

        // Start tick loop
        rafRef.current = requestAnimationFrame(tick);
    }, [isTracking, tick]);

    // ── Reset test ──
    const resetTest = useCallback(() => {
        cancelAnimationFrame(rafRef.current);
        if (timerRef.current) clearInterval(timerRef.current);
        phaseRef.current = 'idle';
        challengeResultsRef.current = [];
        rppgSamplesRef.current = [];
        rppgStartTimeRef.current = 0;
        holdStartRef.current = null;
        debugLogRef.current = [];
        setState(initialState());
    }, []);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            cancelAnimationFrame(rafRef.current);
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, []);

    // Stop test if tracking stops
    useEffect(() => {
        if (!isTracking && phaseRef.current !== 'idle' && phaseRef.current !== 'complete') {
            resetTest();
            setState((s) => ({
                ...s,
                error: 'Hand tracking stopped — test aborted',
            }));
        }
    }, [isTracking, resetTest]);

    return { state, startTest, resetTest };
}
