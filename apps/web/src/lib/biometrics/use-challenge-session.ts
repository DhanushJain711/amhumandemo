'use client';

/**
 * Challenge Session Orchestrator
 *
 * Manages the full lifecycle of a multi-modal liveness challenge sequence:
 *   idle → countdown (3 s) → active → success (1 s) → active (next) → … → complete
 *
 * Wires the three per-modality detector hooks together and advances through a
 * generated ChallengeSequence, recording a ChallengeResult for every action
 * whether it passes or times out.
 *
 * Key design constraints:
 *   - All three detector hooks are ALWAYS called (React rules of hooks).
 *     Inactive detectors receive null as currentAction.
 *   - resetKey is incremented on every action transition to force detector resets.
 *   - Refs mirror mutable state that is read inside timer callbacks to prevent
 *     stale closures.
 *   - DEVICE_TILT is filtered from the generated sequence — no detector exists yet.
 *   - Side effects (phase transitions, result recording) are NEVER performed
 *     inside state updater functions — React may double-invoke updaters in
 *     StrictMode. All side effects live in useEffect or direct callback bodies.
 *   - Detector hook effects (including their reset effects) run before this
 *     hook's effects due to React's effect ordering, so the detection pass
 *     effect always sees post-reset detector state after an action transition.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FaceMeshResults } from '@/lib/biometrics/face-mesh';
import type { GestureType, HandResults } from '@/lib/biometrics/hand-tracking';
import {
    ChallengeType,
    CHALLENGE_POOL,
    type ChallengeAction,
    type ChallengeResult,
    type ChallengeSequence,
    type ChallengeSessionResult,
} from '@amhuman/biometrics';
import { generateChallengeSequence } from '@/lib/biometrics/sequence-generator';
import {
    useFaceChallengeDetector,
    useHandChallengeDetector,
    useVoiceChallengeDetector,
    useCrossModalDetector,
} from '@/lib/biometrics/detectors';

// ──────────────────────────────────────────────────────────
// Pool without DEVICE_TILT (no detector exists yet).
// Computed once at module load — safe because CHALLENGE_POOL is readonly.
// ──────────────────────────────────────────────────────────

export const ACTIVE_POOL = CHALLENGE_POOL.filter((a) => a.type !== ChallengeType.DEVICE_TILT);

// ──────────────────────────────────────────────────────────
// Public types
// ──────────────────────────────────────────────────────────

export type SessionPhase = 'idle' | 'countdown' | 'active' | 'success' | 'complete';

export interface ChallengeSessionInputs {
    faceMeshResults: FaceMeshResults | null;
    handResults: HandResults | null;
    handGesture: GestureType;
    handGestureScore: number;
    transcript: string;
    interimTranscript: string;
    isListening: boolean;
}

export interface ChallengeSessionOptions {
    countdownSeconds?: number;
    successDisplaySeconds?: number;
    minActions?: number;
    maxActions?: number;
    /** Custom pool of challenge actions to draw from (default: ACTIVE_POOL — all types except DEVICE_TILT) */
    pool?: readonly ChallengeAction[];
    /** If true, preserve pool order and skip re-hydration (used by humanity test with pre-ordered, pre-hydrated challenges) */
    preserveOrder?: boolean;
}

export interface UseChallengeSessionReturn {
    phase: SessionPhase;
    sequence: ChallengeSequence | null;
    currentAction: ChallengeAction | null;
    currentActionIndex: number;
    totalActions: number;
    countdownRemaining: number;
    actionTimeRemaining: number;
    results: ChallengeResult[];
    sessionResult: ChallengeSessionResult | null;
    detection: {
        detected: boolean;
        confidence: number;
        baselineReady: boolean;
    };
    startSession: () => void;
    skipAction: () => void;
    resetSession: () => void;
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * Orchestrates a full multi-modal liveness challenge session.
 *
 * @param inputs — Live sensor data (face mesh, hand tracking, speech recognition)
 * @param options — Timing and sequence-length configuration
 */
export function useChallengeSession(
    inputs: ChallengeSessionInputs,
    options: ChallengeSessionOptions = {},
): UseChallengeSessionReturn {
    const {
        countdownSeconds = 3,
        successDisplaySeconds = 1,
        minActions = 3,
        maxActions = 4,
        pool,
        preserveOrder = false,
    } = options;

    // ── Core state ────────────────────────────────────────
    const [phase, setPhase] = useState<SessionPhase>('idle');
    const [sequence, setSequence] = useState<ChallengeSequence | null>(null);
    const [actionIndex, setActionIndex] = useState(0);
    const [resetKey, setResetKey] = useState(0);
    const [results, setResults] = useState<ChallengeResult[]>([]);
    const [sessionResult, setSessionResult] = useState<ChallengeSessionResult | null>(null);
    const [countdownRemaining, setCountdownRemaining] = useState(0);
    const [actionTimeRemaining, setActionTimeRemaining] = useState(0);

    // ── Refs (stale closure prevention) ──────────────────
    // Primary mechanism: eagerly set inside callbacks.
    // Backup: useEffect sync (runs after render, before next paint).
    const actionIndexRef = useRef(actionIndex);
    const sequenceRef = useRef(sequence);
    const resultsRef = useRef(results);
    const phaseRef = useRef(phase);
    /** Unix timestamp (ms) when the current action became active. */
    const actionStartedAtRef = useRef(0);
    /** Interval handle for countdown and action timers. */
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Refs for detector outputs — used inside handlePass to avoid recreating
    // it on every frame (detectors update at 30-60fps).
    const faceDetectorRef = useRef<{ confidence: number; debugData: Record<string, unknown> }>({
        confidence: 0,
        debugData: {},
    });
    const handDetectorRef = useRef<{ confidence: number; debugData: Record<string, unknown> }>({
        confidence: 0,
        debugData: {},
    });
    const voiceDetectorRef = useRef<{ confidence: number; debugData: Record<string, unknown> }>({
        confidence: 0,
        debugData: {},
    });
    const crossModalDetectorRef = useRef<{ confidence: number; debugData: Record<string, unknown> }>({
        confidence: 0,
        debugData: {},
    });

    useEffect(() => { actionIndexRef.current = actionIndex; }, [actionIndex]);
    useEffect(() => { sequenceRef.current = sequence; }, [sequence]);
    useEffect(() => { resultsRef.current = results; }, [results]);
    useEffect(() => { phaseRef.current = phase; }, [phase]);

    // ── Derived values ────────────────────────────────────

    /**
     * The action currently on screen. Non-null only during 'active' and 'success'
     * phases so detectors receive null while the session is not running.
     */
    const currentAction = useMemo<ChallengeAction | null>(() => {
        if (phase !== 'active' && phase !== 'success') return null;
        return sequence?.actions[actionIndex] ?? null;
    }, [phase, sequence, actionIndex]);

    /** Face action — non-null only when this modality is being tested. */
    const faceAction = useMemo<ChallengeAction | null>(() => {
        if (phase !== 'active' || !currentAction) return null;
        return currentAction.type === ChallengeType.FACE_MOVEMENT ||
            currentAction.type === ChallengeType.FACE_EXPRESSION
            ? currentAction
            : null;
    }, [phase, currentAction]);

    /** Hand action — non-null only when this modality is being tested. */
    const handAction = useMemo<ChallengeAction | null>(() => {
        if (phase !== 'active' || !currentAction) return null;
        return currentAction.type === ChallengeType.HAND_GESTURE ? currentAction : null;
    }, [phase, currentAction]);

    /** Voice action — non-null only when this modality is being tested. */
    const voiceAction = useMemo<ChallengeAction | null>(() => {
        if (phase !== 'active' || !currentAction) return null;
        return currentAction.type === ChallengeType.VOICE_PHRASE ||
            currentAction.type === ChallengeType.VOICE_REPEAT
            ? currentAction
            : null;
    }, [phase, currentAction]);

    /** Cross-modal action — non-null only when this modality is being tested. */
    const crossModalAction = useMemo<ChallengeAction | null>(() => {
        if (phase !== 'active' || !currentAction) return null;
        return currentAction.type === ChallengeType.CROSS_MODAL ? currentAction : null;
    }, [phase, currentAction]);

    // ── Detector hook calls (ALWAYS called — never conditional) ──

    const faceDetector = useFaceChallengeDetector(
        inputs.faceMeshResults,
        faceAction,
        resetKey,
    );

    const handDetector = useHandChallengeDetector(
        inputs.handResults,
        inputs.handGesture,
        inputs.handGestureScore,
        handAction,
        resetKey,
    );

    const voiceDetector = useVoiceChallengeDetector(
        voiceAction,
        resetKey,
        inputs.transcript,
        inputs.interimTranscript,
        inputs.isListening,
    );

    const crossModalDetector = useCrossModalDetector(
        inputs.faceMeshResults,
        inputs.handResults,
        crossModalAction,
        resetKey,
    );

    // Keep detector refs in sync (written every render, read by handlePass).
    faceDetectorRef.current = {
        confidence: faceDetector.confidence,
        debugData: faceDetector.debugData as unknown as Record<string, unknown>,
    };
    handDetectorRef.current = {
        confidence: handDetector.confidence,
        debugData: handDetector.debugData as unknown as Record<string, unknown>,
    };
    voiceDetectorRef.current = {
        confidence: voiceDetector.confidence,
        debugData: voiceDetector.debugData as unknown as Record<string, unknown>,
    };
    crossModalDetectorRef.current = {
        confidence: crossModalDetector.confidence,
        debugData: crossModalDetector.debugData as unknown as Record<string, unknown>,
    };

    /**
     * Pick the active detector's output based on the current action type.
     * Falls back to a zeroed-out shape when no action is running.
     */
    const detection = useMemo<{
        detected: boolean;
        confidence: number;
        baselineReady: boolean;
    }>(() => {
        if (!currentAction) {
            return { detected: false, confidence: 0, baselineReady: false };
        }
        switch (currentAction.type) {
            case ChallengeType.FACE_MOVEMENT:
            case ChallengeType.FACE_EXPRESSION:
                return {
                    detected: faceDetector.detected,
                    confidence: faceDetector.confidence,
                    baselineReady: faceDetector.baselineReady,
                };
            case ChallengeType.HAND_GESTURE:
                return {
                    detected: handDetector.detected,
                    confidence: handDetector.confidence,
                    baselineReady: handDetector.baselineReady,
                };
            case ChallengeType.VOICE_PHRASE:
            case ChallengeType.VOICE_REPEAT:
                return {
                    detected: voiceDetector.detected,
                    confidence: voiceDetector.confidence,
                    baselineReady: voiceDetector.baselineReady,
                };
            case ChallengeType.CROSS_MODAL:
                return {
                    detected: crossModalDetector.detected,
                    confidence: crossModalDetector.confidence,
                    baselineReady: crossModalDetector.baselineReady,
                };
            default:
                return { detected: false, confidence: 0, baselineReady: false };
        }
    // Dependencies use primitives instead of object references to avoid
    // recalculating on every render (detector hooks return new objects each frame).
    }, [currentAction,
        faceDetector.detected, faceDetector.confidence, faceDetector.baselineReady,
        handDetector.detected, handDetector.confidence, handDetector.baselineReady,
        voiceDetector.detected, voiceDetector.confidence, voiceDetector.baselineReady,
        crossModalDetector.detected, crossModalDetector.confidence, crossModalDetector.baselineReady,
    ]);

    // ── Internal helpers ──────────────────────────────────

    /** Clear the running interval if one exists. */
    const clearTimer = useCallback(() => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    /**
     * Append a ChallengeResult to both the state array and the ref
     * (so subsequent callbacks can read the up-to-date list without
     * waiting for a re-render).
     */
    const recordResult = useCallback((
        passed: boolean,
        confidence: number,
        detectionData: Record<string, unknown>,
    ) => {
        const action = sequenceRef.current?.actions[actionIndexRef.current];
        if (!action) return;

        const result: ChallengeResult = {
            actionId: action.id,
            passed,
            confidence,
            startedAt: actionStartedAtRef.current,
            completedAt: Date.now(),
            detectionData,
        };

        resultsRef.current = [...resultsRef.current, result];
        setResults(resultsRef.current);
    }, []);

    /**
     * Advance the session to the next action, or end it if all actions are done.
     * Reads from refs so it is safe to call from timer callbacks.
     */
    const advanceToNextAction = useCallback(() => {
        const nextIndex = actionIndexRef.current + 1;
        const totalActions = sequenceRef.current?.actions.length ?? 0;

        if (nextIndex >= totalActions) {
            setPhase('complete');
            phaseRef.current = 'complete';
            clearTimer();
            return;
        }

        const nextAction = sequenceRef.current?.actions[nextIndex];
        if (!nextAction) return;

        actionStartedAtRef.current = Date.now();
        actionIndexRef.current = nextIndex;

        setActionIndex(nextIndex);
        setResetKey((k) => k + 1);
        setActionTimeRemaining(nextAction.timeLimit);
        setPhase('active');
        phaseRef.current = 'active';
    }, [clearTimer]);

    /**
     * Record a passing result and briefly show the 'success' phase.
     * Reads detector data from refs to avoid recreating this callback on
     * every frame (detector outputs change at 30-60fps).
     */
    const handlePass = useCallback(() => {
        const action = sequenceRef.current?.actions[actionIndexRef.current];
        if (!action) return;

        let ref: { confidence: number; debugData: Record<string, unknown> };

        switch (action.type) {
            case ChallengeType.FACE_MOVEMENT:
            case ChallengeType.FACE_EXPRESSION:
                ref = faceDetectorRef.current;
                break;
            case ChallengeType.HAND_GESTURE:
                ref = handDetectorRef.current;
                break;
            case ChallengeType.VOICE_PHRASE:
            case ChallengeType.VOICE_REPEAT:
                ref = voiceDetectorRef.current;
                break;
            case ChallengeType.CROSS_MODAL:
                ref = crossModalDetectorRef.current;
                break;
            default:
                ref = { confidence: 0, debugData: {} };
        }

        clearTimer();
        recordResult(true, ref.confidence, { ...ref.debugData });
        setPhase('success');
        phaseRef.current = 'success';
    }, [clearTimer, recordResult]);

    /**
     * Record a timeout result and advance immediately (no success display pause).
     */
    const handleTimeout = useCallback(() => {
        clearTimer();
        recordResult(false, 0, { reason: 'timeout' });
        advanceToNextAction();
    }, [clearTimer, recordResult, advanceToNextAction]);

    // ── Effect: countdown tick ────────────────────────────
    // Pure countdown — only decrements the counter. Phase transition happens
    // in a separate effect watching countdownRemaining reach zero.
    // Depends only on `phase` — the interval self-terminates via the updater
    // when the count reaches zero, so there is no need to re-run on each tick.
    useEffect(() => {
        if (phase !== 'countdown') return;

        const id = setInterval(() => {
            setCountdownRemaining((prev) => {
                if (prev <= 1) {
                    clearInterval(id);
                    timerRef.current = null;
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        timerRef.current = id;

        return () => {
            clearInterval(id);
            if (timerRef.current === id) timerRef.current = null;
        };
    }, [phase]);

    // ── Effect: countdown → active transition ─────────────
    // Separated from the timer to avoid side effects inside state updaters.
    useEffect(() => {
        if (phase !== 'countdown') return;
        if (countdownRemaining > 0) return;

        const firstAction = sequenceRef.current?.actions[0];
        if (!firstAction) return;

        actionStartedAtRef.current = Date.now();
        setActionTimeRemaining(firstAction.timeLimit);
        setPhase('active');
        phaseRef.current = 'active';
    }, [phase, countdownRemaining]);

    // ── Effect: action timer tick ─────────────────────────
    // Pure countdown only. Timeout handling is in a separate effect.
    useEffect(() => {
        if (phase !== 'active') return;

        const id = setInterval(() => {
            setActionTimeRemaining((prev) => {
                if (prev <= 1) {
                    clearInterval(id);
                    timerRef.current = null;
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        timerRef.current = id;

        return () => {
            clearInterval(id);
            if (timerRef.current === id) timerRef.current = null;
        };
    }, [phase, actionIndex]);

    // ── Effect: action timeout ────────────────────────────
    // Fires when the action timer reaches zero while still in 'active' phase.
    useEffect(() => {
        if (phase !== 'active') return;
        if (actionTimeRemaining > 0) return;
        // Guard: don't timeout before the timer has actually started
        // (actionTimeRemaining is 0 briefly during phase transitions)
        if (actionStartedAtRef.current === 0) return;
        handleTimeout();
    }, [phase, actionTimeRemaining, handleTimeout]);

    // ── Effect: detection pass ────────────────────────────
    // Detector reset effects run before this effect (React effect ordering:
    // hooks declared earlier have their effects run first), so after an
    // action transition the detectors will have already cleared detected
    // and baselineReady before this effect evaluates.
    useEffect(() => {
        if (phase !== 'active') return;
        if (!detection.detected || !detection.baselineReady) return;
        handlePass();
    }, [phase, detection.detected, detection.baselineReady, handlePass]);

    // ── Effect: success display timeout ──────────────────
    useEffect(() => {
        if (phase !== 'success') return;

        const id = setTimeout(() => {
            advanceToNextAction();
        }, successDisplaySeconds * 1000);

        return () => clearTimeout(id);
    }, [phase, successDisplaySeconds, advanceToNextAction]);

    // ── Effect: session completion ────────────────────────
    useEffect(() => {
        if (phase !== 'complete') return;
        if (sessionResult !== null) return;

        const seq = sequenceRef.current;
        if (!seq) return;

        const finalResults = resultsRef.current;

        const computed: ChallengeSessionResult = {
            sequenceId: seq.id,
            results: finalResults,
            overallPassed: finalResults.length === seq.actions.length &&
                finalResults.every((r) => r.passed),
            completedAt: Date.now(),
        };

        setSessionResult(computed);
    }, [phase, sessionResult]);

    // ── Cleanup on unmount ────────────────────────────────
    useEffect(() => {
        return () => {
            clearTimer();
        };
    }, [clearTimer]);

    // ── Public callbacks ──────────────────────────────────

    const startSession = useCallback(() => {
        clearTimer();

        const seq = generateChallengeSequence({
            minActions,
            maxActions,
            pool: pool ?? ACTIVE_POOL,
            preserveOrder,
        });

        // Reset all mutable state and refs together
        sequenceRef.current = seq;
        actionIndexRef.current = 0;
        resultsRef.current = [];
        phaseRef.current = 'countdown';
        actionStartedAtRef.current = 0;

        setSequence(seq);
        setActionIndex(0);
        setResetKey((k) => k + 1);
        setResults([]);
        setSessionResult(null);
        setCountdownRemaining(countdownSeconds);
        setActionTimeRemaining(0);
        setPhase('countdown');
    }, [clearTimer, countdownSeconds, minActions, maxActions, pool, preserveOrder]);

    const skipAction = useCallback(() => {
        if (phaseRef.current !== 'active') return;

        clearTimer();
        recordResult(false, 0, { reason: 'skipped' });
        advanceToNextAction();
    }, [clearTimer, recordResult, advanceToNextAction]);

    const resetSession = useCallback(() => {
        clearTimer();

        sequenceRef.current = null;
        actionIndexRef.current = 0;
        resultsRef.current = [];
        phaseRef.current = 'idle';
        actionStartedAtRef.current = 0;

        setPhase('idle');
        setSequence(null);
        setActionIndex(0);
        setResetKey((k) => k + 1);
        setResults([]);
        setSessionResult(null);
        setCountdownRemaining(0);
        setActionTimeRemaining(0);
    }, [clearTimer]);

    // ── Return ────────────────────────────────────────────

    return {
        phase,
        sequence,
        currentAction,
        currentActionIndex: actionIndex,
        totalActions: sequence?.actions.length ?? 0,
        countdownRemaining,
        actionTimeRemaining,
        results,
        sessionResult,
        detection,
        startSession,
        skipAction,
        resetSession,
    };
}
