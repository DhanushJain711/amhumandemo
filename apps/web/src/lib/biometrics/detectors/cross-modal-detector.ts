'use client';

/**
 * Cross-Modal Challenge Detector
 *
 * React hook that consumes both MediaPipe Face Mesh results and Hand Tracking
 * results simultaneously. Evaluates cross-modal challenges that require
 * spatial interaction between the user's hand and face (e.g., "cover your
 * left eye with your hand", "touch your nose with one finger").
 *
 * Detection strategy:
 *   1. Warm-up phase (WARM_UP_FRAMES): requires BOTH a face and a hand to be
 *      detected for N consecutive frames before setting baselineReady. This is
 *      stricter than individual detectors because cross-modal gestures need both
 *      models producing valid data.
 *   2. Extract face landmarks (nose, eyes) from FaceMeshResults and hand
 *      landmarks from HandResults.
 *   3. Call the appropriate proximity detection function from proximity-utils.
 *   4. Sliding-window debounce (same pattern as hand-detector): track last
 *      DEBOUNCE_WINDOW frames, require DEBOUNCE_THRESHOLD positives.
 *   5. Sticky detection — once detected=true, it stays true.
 */

import { useEffect, useRef, useState } from 'react';
import {
    ChallengeType,
    type ChallengeAction,
    type CrossModalCriteria,
} from '@amhuman/biometrics';
import type { FaceMeshResults } from '@/lib/biometrics/face-mesh';
import type { HandResults } from '@/lib/biometrics/hand-tracking';
import {
    type FaceLandmarkData,
    detectTouchNose,
    detectCoverLeftEye,
    detectCoverRightEye,
    detectHandNearFace,
} from '@/lib/biometrics/detectors/proximity-utils';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

/** Frames where BOTH face and hand must be detected before baselineReady. */
const WARM_UP_FRAMES = 5;
/** Track last N frames' detection results for sliding-window debounce. */
const DEBOUNCE_WINDOW = 7;
/** Minimum positive frames within the window to declare a detection. */
const DEBOUNCE_THRESHOLD = 5;

// ──────────────────────────────────────────────────────────
// Public types
// ──────────────────────────────────────────────────────────

export interface CrossModalDetectorDebug {
    gesture: string;
    faceDetected: boolean;
    handDetected: boolean;
    distanceToTarget: number | null;
    proximityThreshold: number | null;
    positiveFrames: number;
}

export interface UseCrossModalDetectorReturn {
    detected: boolean;
    confidence: number;
    baselineReady: boolean;
    debugData: CrossModalDetectorDebug;
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * Per-frame cross-modal challenge detector.
 *
 * Consumes both face mesh and hand landmark data simultaneously. After each
 * reset, requires a warm-up period where BOTH modalities are present before
 * setting baselineReady=true. Detection uses sliding-window debounce.
 *
 * @param faceMeshResults — Live face mesh data from useMediaPipeFaceMesh
 * @param handResults — Live hand landmark data from useMediaPipeHands
 * @param currentAction — The active challenge action, or null when idle
 * @param resetKey — Increment to force a full reset
 */
export function useCrossModalDetector(
    faceMeshResults: FaceMeshResults | null,
    handResults: HandResults | null,
    currentAction: ChallengeAction | null,
    resetKey: number = 0,
): UseCrossModalDetectorReturn {
    // ── Refs (no re-render per frame) ─────────────────────
    const recentFramesRef = useRef<boolean[]>([]);
    const warmUpRef = useRef(0);

    // ── State (triggers re-renders for UI) ────────────────
    const [detected, setDetected] = useState(false);
    const [confidence, setConfidence] = useState(0);
    const [baselineReady, setBaselineReady] = useState(false);
    const [debugData, setDebugData] = useState<CrossModalDetectorDebug>({
        gesture: '',
        faceDetected: false,
        handDetected: false,
        distanceToTarget: null,
        proximityThreshold: null,
        positiveFrames: 0,
    });

    // ── Reset when the active action or resetKey changes ──
    useEffect(() => {
        recentFramesRef.current = [];
        warmUpRef.current = 0;
        setBaselineReady(false);
        setDetected(false);
        setConfidence(0);
        setDebugData({
            gesture: '',
            faceDetected: false,
            handDetected: false,
            distanceToTarget: null,
            proximityThreshold: null,
            positiveFrames: 0,
        });
    }, [currentAction?.id, resetKey]);

    // ── Main per-frame processing ──────────────────────────
    useEffect(() => {
        // Guard: need an active cross-modal action
        if (!currentAction) return;
        if (currentAction.type !== ChallengeType.CROSS_MODAL) return;

        const faceDetected = (faceMeshResults?.faceCount ?? 0) > 0;
        const handDetected = (handResults?.handCount ?? 0) > 0;

        // Both modalities must be present for cross-modal detection.
        // When one drops out (common during "cover eye" — the hand occludes the face),
        // push a false frame instead of clearing the window. This lets the sliding
        // window decay naturally rather than forcing re-accumulation from scratch.
        if (!faceDetected || !handDetected) {
            recentFramesRef.current.push(false);
            if (recentFramesRef.current.length > DEBOUNCE_WINDOW) {
                recentFramesRef.current.shift();
            }
            const positiveCount = recentFramesRef.current.filter(Boolean).length;
            setDebugData((prev) => ({
                ...prev,
                faceDetected,
                handDetected,
                positiveFrames: positiveCount,
            }));
            return;
        }

        // ── Warm-up gate ─────────────────────────────────────
        if (warmUpRef.current < WARM_UP_FRAMES) {
            warmUpRef.current += 1;
            if (warmUpRef.current === WARM_UP_FRAMES) {
                setBaselineReady(true);
            }
            return;
        }

        // ── Extract face landmarks ────────────────────────────
        const faceLandmarks: FaceLandmarkData = {
            noseTip: faceMeshResults!.landmarks.noseTip
                ? { x: faceMeshResults!.landmarks.noseTip.x, y: faceMeshResults!.landmarks.noseTip.y }
                : null,
            leftEye: faceMeshResults!.landmarks.leftEye
                ? { x: faceMeshResults!.landmarks.leftEye.x, y: faceMeshResults!.landmarks.leftEye.y }
                : null,
            rightEye: faceMeshResults!.landmarks.rightEye
                ? { x: faceMeshResults!.landmarks.rightEye.x, y: faceMeshResults!.landmarks.rightEye.y }
                : null,
        };

        const rawHandLandmarks = handResults!.rawLandmarks;
        const criteria = currentAction.detectionCriteria as CrossModalCriteria;

        // ── Run gesture-specific detection ──────────────────
        let result: { detected: boolean; confidence: number; distanceToTarget?: number } = { detected: false, confidence: 0 };

        // NOTE: criteria.requiredHand is not yet enforced — detection runs on
        // whichever hand is detected. Handedness filtering can be added later by
        // checking handResults.handedness against criteria.requiredHand.
        const threshold = criteria.proximityThreshold;

        switch (criteria.gesture) {
            case 'cover_left_eye':
                result = detectCoverLeftEye(rawHandLandmarks, faceLandmarks, threshold);
                break;
            case 'cover_right_eye':
                result = detectCoverRightEye(rawHandLandmarks, faceLandmarks, threshold);
                break;
            case 'touch_nose':
                result = detectTouchNose(rawHandLandmarks, faceLandmarks, threshold);
                break;
            case 'hand_near_face':
                result = detectHandNearFace(rawHandLandmarks, faceLandmarks, threshold);
                break;
        }

        // ── Sliding-window debounce ────────────────────────
        recentFramesRef.current.push(result.detected);
        if (recentFramesRef.current.length > DEBOUNCE_WINDOW) {
            recentFramesRef.current.shift();
        }
        const positiveCount = recentFramesRef.current.filter(Boolean).length;
        const isDetected = positiveCount >= DEBOUNCE_THRESHOLD;

        // ── Publish state (sticky once detected) ───────────
        if (isDetected) {
            setDetected(true);
        }
        setConfidence(result.confidence);
        setDebugData({
            gesture: criteria.gesture,
            faceDetected: true,
            handDetected: true,
            distanceToTarget: result.distanceToTarget ?? null,
            proximityThreshold: criteria.proximityThreshold,
            positiveFrames: positiveCount,
        });
    }, [faceMeshResults, handResults, currentAction]);

    return { detected, confidence, baselineReady, debugData };
}
