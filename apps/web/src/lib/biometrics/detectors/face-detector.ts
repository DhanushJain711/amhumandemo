'use client';

/**
 * Face Challenge Detector
 *
 * React hook that consumes raw MediaPipe face landmark data and determines
 * whether the user has completed a given face movement or expression challenge.
 *
 * Detection strategy:
 *   1. Collect a short baseline over the first BASELINE_FRAME_COUNT frames.
 *   2. Compare each subsequent measurement to the baseline using per-action
 *      threshold formulas derived from the action's detectionCriteria.
 *   3. Require DEBOUNCE_FRAMES consecutive positive frames before declaring
 *      a detection (prevents single-frame noise from triggering a pass).
 *   4. Nod uses a small state machine instead of threshold comparison.
 */

import { useEffect, useRef, useState } from 'react';
import type { FaceMeshResults } from '@/lib/biometrics/face-mesh';
import {
    ChallengeType,
    type ChallengeAction,
    type FaceExpressionCriteria,
    type FaceMovementCriteria,
} from '@/app/playground/_lib/challenge/types';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const BASELINE_FRAME_COUNT = 10;
const DEBOUNCE_FRAMES = 3;
const NOD_MIN_AMPLITUDE = 0.015;
const NOD_MISSING_FRAME_TOLERANCE = 6;


export function canUseNodDropoutFallback(
    isNodAction: boolean,
    missingFrames: number,
    lastMeasurement: number | null,
): boolean {
    return isNodAction && missingFrames <= NOD_MISSING_FRAME_TOLERANCE && lastMeasurement !== null;
}

export function advanceNodPhase(
    phase: 'waiting' | 'went_down' | 'went_up' | 'complete',
    measurement: number,
    baseline: number,
): 'waiting' | 'went_down' | 'went_up' | 'complete' {
    if (phase === 'waiting') {
        if (measurement - baseline > NOD_MIN_AMPLITUDE) {
            return 'went_down';
        }
        if (baseline - measurement > NOD_MIN_AMPLITUDE) {
            return 'went_up';
        }
        return phase;
    }

    if (phase === 'went_down' || phase === 'went_up') {
        if (Math.abs(measurement - baseline) < NOD_MIN_AMPLITUDE * 0.5) {
            return 'complete';
        }
    }

    return phase;
}

// ──────────────────────────────────────────────────────────
// Landmark index map
// ──────────────────────────────────────────────────────────

const LANDMARKS = {
    noseTip: 1,
    leftEyeInner: 33,
    rightEyeInner: 263,
    chin: 152,
    mouthLeft: 61,
    mouthRight: 291,
    faceLeft: 234,
    faceRight: 454,
    leftEyebrowMid: 66,
    rightEyebrowMid: 296,
    innerLipTop: 13,
    innerLipBottom: 14,
    forehead: 10,
    // Eye landmarks — used for both eyebrow raise and wink detection
    leftEyeTop: 159,    // upper eyelid
    leftEyeBottom: 145,
    rightEyeTop: 386,   // upper eyelid
    rightEyeBottom: 374,
} as const;

// ──────────────────────────────────────────────────────────
// Landmark helper
// ──────────────────────────────────────────────────────────

/** Safely access a landmark from the rawLandmarks array. Returns null when out of bounds. */
function getLm(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    index: number,
): { x: number; y: number; z: number } | null {
    return rawLandmarks[index] ?? null;
}

// ──────────────────────────────────────────────────────────
// Measurement functions (pure — no hooks, no side-effects)
// ──────────────────────────────────────────────────────────

/**
 * Head yaw: nose x-offset relative to eye midpoint, normalized by eye span.
 * Positive values = nose shifted right in normalised coords (user turned left).
 */
function measureHeadYaw(rawLandmarks: Array<{ x: number; y: number; z: number }>): number | null {
    const noseTip = getLm(rawLandmarks, LANDMARKS.noseTip);
    const leftEye = getLm(rawLandmarks, LANDMARKS.leftEyeInner);
    const rightEye = getLm(rawLandmarks, LANDMARKS.rightEyeInner);

    if (!noseTip || !leftEye || !rightEye) return null;

    const midX = (leftEye.x + rightEye.x) / 2;
    const eyeSpan = Math.abs(leftEye.x - rightEye.x);

    if (eyeSpan < 0.001) return null;

    return (noseTip.x - midX) / eyeSpan;
}

/**
 * Head pitch: nose y-position relative to face height.
 * Lower values = nose closer to forehead (user tilted head up).
 */
function measureHeadPitch(rawLandmarks: Array<{ x: number; y: number; z: number }>): number | null {
    const noseTip = getLm(rawLandmarks, LANDMARKS.noseTip);
    const forehead = getLm(rawLandmarks, LANDMARKS.forehead);
    const chin = getLm(rawLandmarks, LANDMARKS.chin);

    if (!noseTip || !forehead || !chin) return null;

    const faceHeight = Math.abs(chin.y - forehead.y);

    if (faceHeight < 0.001) return null;

    return (noseTip.y - forehead.y) / faceHeight;
}

/**
 * Smile: mouth width / face width ratio.
 * Higher values = wider smile.
 */
function measureSmile(rawLandmarks: Array<{ x: number; y: number; z: number }>): number | null {
    const mouthLeft = getLm(rawLandmarks, LANDMARKS.mouthLeft);
    const mouthRight = getLm(rawLandmarks, LANDMARKS.mouthRight);
    const faceLeft = getLm(rawLandmarks, LANDMARKS.faceLeft);
    const faceRight = getLm(rawLandmarks, LANDMARKS.faceRight);

    if (!mouthLeft || !mouthRight || !faceLeft || !faceRight) return null;

    const mouthWidth = Math.abs(mouthRight.x - mouthLeft.x);
    const faceWidth = Math.abs(faceRight.x - faceLeft.x);

    if (faceWidth < 0.001) return null;

    return mouthWidth / faceWidth;
}

/**
 * Eyebrow raise: average eyebrow-to-eyelid distance / face height ratio.
 * Higher values = more raised.
 */
function measureEyebrowRaise(rawLandmarks: Array<{ x: number; y: number; z: number }>): number | null {
    const leftEyebrow = getLm(rawLandmarks, LANDMARKS.leftEyebrowMid);
    const rightEyebrow = getLm(rawLandmarks, LANDMARKS.rightEyebrowMid);
    const leftEyelid = getLm(rawLandmarks, LANDMARKS.leftEyeTop);
    const rightEyelid = getLm(rawLandmarks, LANDMARKS.rightEyeTop);
    const forehead = getLm(rawLandmarks, LANDMARKS.forehead);
    const chin = getLm(rawLandmarks, LANDMARKS.chin);

    if (!leftEyebrow || !rightEyebrow || !leftEyelid || !rightEyelid || !forehead || !chin) return null;

    const leftDist = Math.abs(leftEyebrow.y - leftEyelid.y);
    const rightDist = Math.abs(rightEyebrow.y - rightEyelid.y);
    const faceHeight = Math.abs(chin.y - forehead.y);

    if (faceHeight < 0.001) return null;

    return ((leftDist + rightDist) / 2) / faceHeight;
}

/**
 * Mouth open: inner lip gap / face height ratio.
 * Higher values = more open.
 */
function measureMouthOpen(rawLandmarks: Array<{ x: number; y: number; z: number }>): number | null {
    const lipTop = getLm(rawLandmarks, LANDMARKS.innerLipTop);
    const lipBottom = getLm(rawLandmarks, LANDMARKS.innerLipBottom);
    const forehead = getLm(rawLandmarks, LANDMARKS.forehead);
    const chin = getLm(rawLandmarks, LANDMARKS.chin);

    if (!lipTop || !lipBottom || !forehead || !chin) return null;

    const gap = Math.abs(lipBottom.y - lipTop.y);
    const faceHeight = Math.abs(chin.y - forehead.y);

    if (faceHeight < 0.001) return null;

    return gap / faceHeight;
}

/**
 * Left wink: left eye openness / right eye openness ratio.
 * Winking = this ratio drops significantly below the resting baseline.
 */
function measureLeftWink(rawLandmarks: Array<{ x: number; y: number; z: number }>): number | null {
    const leftEyeTop = getLm(rawLandmarks, LANDMARKS.leftEyeTop);
    const leftEyeBottom = getLm(rawLandmarks, LANDMARKS.leftEyeBottom);
    const rightEyeTop = getLm(rawLandmarks, LANDMARKS.rightEyeTop);
    const rightEyeBottom = getLm(rawLandmarks, LANDMARKS.rightEyeBottom);

    if (!leftEyeTop || !leftEyeBottom || !rightEyeTop || !rightEyeBottom) return null;

    const leftOpen = Math.abs(leftEyeTop.y - leftEyeBottom.y);
    const rightOpen = Math.abs(rightEyeTop.y - rightEyeBottom.y);

    if (rightOpen < 0.001) return null;

    return leftOpen / rightOpen;
}

// ──────────────────────────────────────────────────────────
// Public types
// ──────────────────────────────────────────────────────────

export interface FaceChallengeDetectorDebug {
    measurement: number | null;
    baseline: number | null;
    threshold: number | null;
    delta: number | null;
    consecutiveFrames: number;
    baselineFramesCollected: number;
    nodPhase?: 'waiting' | 'went_down' | 'went_up' | 'complete';
    missingFrames?: number;
}

export interface UseFaceChallengeDetectorReturn {
    detected: boolean;
    confidence: number;
    baselineReady: boolean;
    debugData: FaceChallengeDetectorDebug;
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * Per-frame face challenge detector.
 *
 * Consumes raw MediaPipe landmark data and compares live measurements against
 * a short per-action baseline to determine whether the requested action has
 * been performed. All heavy processing runs in effects rather than render
 * to keep re-renders minimal.
 */
/**
 * @param faceMeshResults — Live face mesh data from useMediaPipeFaceMesh
 * @param currentAction — The active challenge action, or null when idle
 * @param resetKey — Increment to force a full reset (e.g. when re-starting the same challenge)
 */
export function useFaceChallengeDetector(
    faceMeshResults: FaceMeshResults | null,
    currentAction: ChallengeAction | null,
    resetKey: number = 0,
): UseFaceChallengeDetectorReturn {
    // ── Refs (no re-render per frame) ─────────────────────
    const baselineValuesRef = useRef<number[]>([]);
    const baselineAvgRef = useRef<number | null>(null);
    const consecutiveRef = useRef(0);
    const nodHistoryRef = useRef<number[]>([]);
    const nodPhaseRef = useRef<'waiting' | 'went_down' | 'went_up' | 'complete'>('waiting');
    const missingFramesRef = useRef(0);
    const lastMeasurementRef = useRef<number | null>(null);

    // ── State (triggers re-renders for UI) ────────────────
    const [detected, setDetected] = useState(false);
    const [confidence, setConfidence] = useState(0);
    const [baselineReady, setBaselineReady] = useState(false);
    const [debugData, setDebugData] = useState<FaceChallengeDetectorDebug>({
        measurement: null,
        baseline: null,
        threshold: null,
        delta: null,
        consecutiveFrames: 0,
        baselineFramesCollected: 0,
        nodPhase: 'waiting',
        missingFrames: 0,
    });

    // ── Reset when the active action or resetKey changes ──
    useEffect(() => {
        baselineValuesRef.current = [];
        baselineAvgRef.current = null;
        consecutiveRef.current = 0;
        nodHistoryRef.current = [];
        nodPhaseRef.current = 'waiting';
        missingFramesRef.current = 0;
        lastMeasurementRef.current = null;

        setDetected(false);
        setConfidence(0);
        setBaselineReady(false);
        setDebugData({
            measurement: null,
            baseline: null,
            threshold: null,
            delta: null,
            consecutiveFrames: 0,
            baselineFramesCollected: 0,
            nodPhase: 'waiting',
            missingFrames: 0,
        });
    }, [currentAction?.id, resetKey]);

    // ── Main per-frame processing ──────────────────────────
    useEffect(() => {
        if (!currentAction || !faceMeshResults) return;

        const isFaceMovement = currentAction.type === ChallengeType.FACE_MOVEMENT;
        const isFaceExpression = currentAction.type === ChallengeType.FACE_EXPRESSION;

        if (!isFaceMovement && !isFaceExpression) {
            return;
        }

        const isNodAction =
            isFaceMovement &&
            (currentAction.detectionCriteria as FaceMovementCriteria).direction === 'nod';

        let measurement: number | null = null;

        if (faceMeshResults.faceCount === 0) {
            missingFramesRef.current += 1;

            const canFallback = canUseNodDropoutFallback(
                isNodAction,
                missingFramesRef.current,
                lastMeasurementRef.current,
            );

            if (!canFallback) {
                consecutiveRef.current = 0;
                if (isNodAction) {
                    nodPhaseRef.current = 'waiting';
                    nodHistoryRef.current = [];
                }
                setDebugData((prev) => ({
                    ...prev,
                    missingFrames: missingFramesRef.current,
                }));
                return;
            }

            measurement = lastMeasurementRef.current;
        } else {
            if (missingFramesRef.current > 0) {
                missingFramesRef.current = 0;
            }

            const rawLandmarks = faceMeshResults.rawLandmarks;

            if (isFaceMovement) {
                const criteria = currentAction.detectionCriteria as FaceMovementCriteria;
                switch (criteria.direction) {
                    case 'left':
                    case 'right':
                        measurement = measureHeadYaw(rawLandmarks);
                        break;
                    case 'up':
                    case 'down':
                    case 'nod':
                        measurement = measureHeadPitch(rawLandmarks);
                        break;
                }
            } else {
                const criteria = currentAction.detectionCriteria as FaceExpressionCriteria;
                switch (criteria.expression) {
                    case 'smile':
                        measurement = measureSmile(rawLandmarks);
                        break;
                    case 'eyebrows_raised':
                        measurement = measureEyebrowRaise(rawLandmarks);
                        break;
                    case 'mouth_open':
                        measurement = measureMouthOpen(rawLandmarks);
                        break;
                    case 'right_wink': {
                        const leftEyeTop = getLm(rawLandmarks, LANDMARKS.leftEyeTop);
                        const leftEyeBottom = getLm(rawLandmarks, LANDMARKS.leftEyeBottom);
                        const rightEyeTop = getLm(rawLandmarks, LANDMARKS.rightEyeTop);
                        const rightEyeBottom = getLm(rawLandmarks, LANDMARKS.rightEyeBottom);

                        if (leftEyeTop && leftEyeBottom && rightEyeTop && rightEyeBottom) {
                            const leftOpen = Math.abs(leftEyeTop.y - leftEyeBottom.y);
                            const rightOpen = Math.abs(rightEyeTop.y - rightEyeBottom.y);
                            measurement = leftOpen < 0.001 ? null : rightOpen / leftOpen;
                        }
                        break;
                    }
                }
            }

            if (measurement !== null) {
                lastMeasurementRef.current = measurement;
            }
        }

        if (measurement === null) {
            setDebugData((prev) => ({
                ...prev,
                missingFrames: missingFramesRef.current,
            }));
            return;
        }

        if (baselineValuesRef.current.length < BASELINE_FRAME_COUNT) {
            baselineValuesRef.current.push(measurement);

            if (baselineValuesRef.current.length === BASELINE_FRAME_COUNT) {
                const sum = baselineValuesRef.current.reduce((a, b) => a + b, 0);
                baselineAvgRef.current = sum / BASELINE_FRAME_COUNT;
                setBaselineReady(true);
            }

            setDebugData((prev) => ({
                ...prev,
                measurement,
                baseline: baselineAvgRef.current,
                threshold: null,
                delta: null,
                consecutiveFrames: consecutiveRef.current,
                baselineFramesCollected: baselineValuesRef.current.length,
                nodPhase: nodPhaseRef.current,
                missingFrames: missingFramesRef.current,
            }));
            return;
        }

        const baseline = baselineAvgRef.current;
        if (baseline === null) return;

        let frameDetected = false;
        let threshold = 0;
        let delta = measurement - baseline;

        if (isFaceMovement) {
            const criteria = currentAction.detectionCriteria as FaceMovementCriteria;

            switch (criteria.direction) {
                case 'left':
                    threshold = criteria.minAngleDegrees * 0.015;
                    frameDetected = (measurement - baseline) > threshold;
                    delta = measurement - baseline;
                    break;
                case 'right':
                    threshold = criteria.minAngleDegrees * 0.015;
                    frameDetected = (baseline - measurement) > threshold;
                    delta = baseline - measurement;
                    break;
                case 'up':
                    threshold = criteria.minAngleDegrees * 0.008;
                    frameDetected = (baseline - measurement) > threshold;
                    delta = baseline - measurement;
                    break;
                case 'down':
                    threshold = criteria.minAngleDegrees * 0.008;
                    frameDetected = (measurement - baseline) > threshold;
                    delta = measurement - baseline;
                    break;
                case 'nod': {
                    nodHistoryRef.current.push(measurement);
                    if (nodHistoryRef.current.length > 30) {
                        nodHistoryRef.current.shift();
                    }

                    nodPhaseRef.current = advanceNodPhase(
                        nodPhaseRef.current,
                        measurement,
                        baseline,
                    );

                    if (nodPhaseRef.current === 'complete') {
                        frameDetected = true;
                        consecutiveRef.current = DEBOUNCE_FRAMES;
                    }

                    threshold = NOD_MIN_AMPLITUDE;
                    delta = measurement - baseline;
                    break;
                }
            }
        } else {
            const criteria = currentAction.detectionCriteria as FaceExpressionCriteria;

            switch (criteria.expression) {
                case 'smile':
                    threshold = criteria.minConfidence * 0.08;
                    frameDetected = (measurement - baseline) > threshold;
                    delta = measurement - baseline;
                    break;
                case 'eyebrows_raised':
                    threshold = criteria.minConfidence * 0.012;
                    frameDetected = (measurement - baseline) > threshold;
                    delta = measurement - baseline;
                    break;
                case 'mouth_open':
                    threshold = criteria.minConfidence * 0.04;
                    frameDetected = (measurement - baseline) > threshold;
                    delta = measurement - baseline;
                    break;
                case 'right_wink':
                    threshold = criteria.minConfidence * 0.35;
                    frameDetected = (baseline - measurement) > threshold;
                    delta = baseline - measurement;
                    break;
            }
        }

        if (frameDetected) {
            consecutiveRef.current += 1;
        } else if (!(isNodAction && nodPhaseRef.current === 'complete')) {
            consecutiveRef.current = 0;
        }

        const isDetected = consecutiveRef.current >= DEBOUNCE_FRAMES;

        let newConfidence: number;
        if (isNodAction && nodPhaseRef.current === 'complete') {
            newConfidence = 0.9;
        } else {
            newConfidence = threshold > 0 ? Math.min(1, Math.abs(delta) / (threshold * 2)) : 0;
        }

        if (isDetected) {
            setDetected(true);
        }
        setConfidence(newConfidence);
        setDebugData({
            measurement,
            baseline,
            threshold,
            delta,
            consecutiveFrames: consecutiveRef.current,
            baselineFramesCollected: baselineValuesRef.current.length,
            nodPhase: nodPhaseRef.current,
            missingFrames: missingFramesRef.current,
        });
    }, [currentAction, faceMeshResults]);

    return { detected, confidence, baselineReady, debugData };
}
