'use client';

/**
 * Hand Gesture Challenge Detector
 *
 * React hook that consumes raw MediaPipe hand landmark data and determines
 * whether the user has completed a given hand gesture challenge.
 *
 * Detection strategy:
 *   1. Warm-up phase (WARM_UP_FRAMES): baseline is not ready until a few frames
 *      of hand data have been observed after each reset. This mirrors the face
 *      detector's calibration gate and prevents instant-pass race conditions when
 *      React batches a resetKey bump with stale detected=true state.
 *   2. Compute finger extension states from raw landmarks each frame.
 *   3. Run the appropriate gesture-specific detection function.
 *   4. Sliding-window debounce: track the last DEBOUNCE_WINDOW frames and require
 *      DEBOUNCE_THRESHOLD positives within that window. Tolerates brief flickers
 *      better than a strict consecutive-frames approach.
 *
 * NOTE: Face-dependent gestures (touch_nose, cover_left_eye, cover_right_eye)
 * are handled by the cross-modal detector (cross-modal-detector.ts), not here.
 */

import { useEffect, useRef, useState } from 'react';
import {
    ChallengeType,
    type ChallengeAction,
    type HandGestureCriteria,
} from '@amhuman/biometrics';
import type { GestureType, HandResults } from '@/lib/biometrics/hand-tracking';
import type { DetectResult } from '@/lib/biometrics/detectors/proximity-utils';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

/** Frames to observe before marking baselineReady (mirrors face detector calibration gate). */
const WARM_UP_FRAMES = 3;
/** Track last N frames' detection results for sliding-window debounce. */
const DEBOUNCE_WINDOW = 5;
/** Minimum positive frames within the window to declare a detection. */
const DEBOUNCE_THRESHOLD = 3;
/** Minimum ML confidence to trust the MediaPipe peace classification. */
const PEACE_GESTURE_ML_CONFIDENCE_MIN = 0.7;

// ──────────────────────────────────────────────────────────
// Hand landmark indices (21 per hand)
// https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
// ──────────────────────────────────────────────────────────

const LM = {
    WRIST: 0, THUMB_CMC: 1, THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
    INDEX_MCP: 5, INDEX_PIP: 6, INDEX_DIP: 7, INDEX_TIP: 8,
    MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_DIP: 11, MIDDLE_TIP: 12,
    RING_MCP: 13, RING_PIP: 14, RING_DIP: 15, RING_TIP: 16,
    PINKY_MCP: 17, PINKY_PIP: 18, PINKY_DIP: 19, PINKY_TIP: 20,
} as const;

// ──────────────────────────────────────────────────────────
// Public types
// ──────────────────────────────────────────────────────────

export interface FingerStates {
    thumb: 'extended' | 'curled';
    index: 'extended' | 'curled';
    middle: 'extended' | 'curled';
    ring: 'extended' | 'curled';
    pinky: 'extended' | 'curled';
}

export interface HandChallengeDetectorDebug {
    gesture: string;
    mlGesture: GestureType;
    mlGestureScore: number;
    fingerStates: FingerStates | null;
    handDetected: boolean;
    distanceToTarget: number | null;
    consecutiveFrames: number;
}

export interface UseHandChallengeDetectorReturn {
    detected: boolean;
    confidence: number;
    /**
     * False during the WARM_UP_FRAMES grace period after each reset.
     * Mirrors the face detector's calibration gate to prevent instant-pass
     * race conditions when React batches a resetKey increment with stale state.
     */
    baselineReady: boolean;
    fingerStates: FingerStates | null;
    debugData: HandChallengeDetectorDebug;
}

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
// Finger extension helpers
// ──────────────────────────────────────────────────────────

/**
 * Check whether a finger is extended using distance-ratio approach.
 * Tip-to-MCP distance > PIP-to-MCP distance * 1.1 indicates extension.
 */
function isFingerExtended(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    tipIdx: number,
    pipIdx: number,
    mcpIdx: number,
): boolean {
    const tip = getLm(rawLandmarks, tipIdx);
    const pip = getLm(rawLandmarks, pipIdx);
    const mcp = getLm(rawLandmarks, mcpIdx);
    if (!tip || !pip || !mcp) return false;
    const tipDist = Math.hypot(tip.x - mcp.x, tip.y - mcp.y);
    const pipDist = Math.hypot(pip.x - mcp.x, pip.y - mcp.y);
    return tipDist > pipDist * 1.1;
}

/**
 * Check whether the thumb is extended.
 * Uses CMC as base (thumb anatomy differs from other fingers).
 */
function isThumbExtended(rawLandmarks: Array<{ x: number; y: number; z: number }>): boolean {
    const tip = getLm(rawLandmarks, LM.THUMB_TIP);
    const ip = getLm(rawLandmarks, LM.THUMB_IP);
    const cmc = getLm(rawLandmarks, LM.THUMB_CMC);
    if (!tip || !ip || !cmc) return false;
    const tipDist = Math.hypot(tip.x - cmc.x, tip.y - cmc.y);
    const ipDist = Math.hypot(ip.x - cmc.x, ip.y - cmc.y);
    return tipDist > ipDist * 1.1;
}

// ──────────────────────────────────────────────────────────
// Finger state extraction
// ──────────────────────────────────────────────────────────

/**
 * Compute the extension state of all five fingers.
 * Returns null when fewer than 21 landmarks are present.
 */
export function getFingerStates(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
): FingerStates | null {
    if (rawLandmarks.length < 21) return null;
    return {
        thumb: isThumbExtended(rawLandmarks) ? 'extended' : 'curled',
        index: isFingerExtended(rawLandmarks, LM.INDEX_TIP, LM.INDEX_PIP, LM.INDEX_MCP) ? 'extended' : 'curled',
        middle: isFingerExtended(rawLandmarks, LM.MIDDLE_TIP, LM.MIDDLE_PIP, LM.MIDDLE_MCP) ? 'extended' : 'curled',
        ring: isFingerExtended(rawLandmarks, LM.RING_TIP, LM.RING_PIP, LM.RING_MCP) ? 'extended' : 'curled',
        pinky: isFingerExtended(rawLandmarks, LM.PINKY_TIP, LM.PINKY_PIP, LM.PINKY_MCP) ? 'extended' : 'curled',
    };
}

// ──────────────────────────────────────────────────────────
// Detection functions (pure — no hooks, no side-effects)
// ──────────────────────────────────────────────────────────

/** Open palm: all 5 fingers extended. */
function detectOpenPalm(fingers: FingerStates): DetectResult {
    const extended = [fingers.thumb, fingers.index, fingers.middle, fingers.ring, fingers.pinky]
        .filter((f) => f === 'extended').length;
    return {
        detected: extended === 5,
        confidence: extended / 5,
    };
}

/** Peace sign: index + middle extended, ring + pinky curled. Thumb ignored. */
function detectPeace(fingers: FingerStates): DetectResult {
    const correct =
        (fingers.index === 'extended' ? 1 : 0) +
        (fingers.middle === 'extended' ? 1 : 0) +
        (fingers.ring === 'curled' ? 1 : 0) +
        (fingers.pinky === 'curled' ? 1 : 0);
    return {
        detected: correct === 4,
        confidence: correct / 4,
    };
}

function detectPeaceWithMl(
    fingers: FingerStates | null,
    mlGesture: GestureType,
    mlGestureScore: number,
): DetectResult {
    const heuristic = fingers ? detectPeace(fingers) : { detected: false, confidence: 0 };
    const mlDetected = mlGesture === 'peace' && mlGestureScore >= PEACE_GESTURE_ML_CONFIDENCE_MIN;

    if (mlDetected) {
        return {
            detected: true,
            confidence: Math.max(mlGestureScore, heuristic.confidence),
        };
    }

    return heuristic;
}

/**
 * Thumbs up: thumb extended and pointing up (thumbTip.y < thumbMCP.y),
 * all other fingers curled.
 */
function detectThumbsUp(
    fingers: FingerStates,
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
): DetectResult {
    const thumbTip = getLm(rawLandmarks, LM.THUMB_TIP);
    const thumbMcp = getLm(rawLandmarks, LM.THUMB_MCP);
    const thumbPointingUp = thumbTip && thumbMcp ? thumbTip.y < thumbMcp.y : false;

    const correct =
        (fingers.thumb === 'extended' && thumbPointingUp ? 1 : 0) +
        (fingers.index === 'curled' ? 1 : 0) +
        (fingers.middle === 'curled' ? 1 : 0) +
        (fingers.ring === 'curled' ? 1 : 0) +
        (fingers.pinky === 'curled' ? 1 : 0);
    return {
        detected: correct === 5,
        confidence: correct / 5,
    };
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * Per-frame hand gesture challenge detector.
 *
 * Consumes raw MediaPipe hand landmark data and determines whether the
 * requested hand gesture has been performed. After each reset, the hook
 * requires a short warm-up period (WARM_UP_FRAMES) before setting
 * baselineReady=true, preventing race conditions with the challenge tester's
 * pass effect. Detection uses a sliding-window debounce tolerant of flickers.
 *
 * @param handResults — Live hand landmark data from useMediaPipeHands
 * @param currentAction — The active challenge action, or null when idle
 * @param resetKey — Increment to force a full reset (e.g. when re-starting the same challenge)
 */
export function useHandChallengeDetector(
    handResults: HandResults | null,
    mlGesture: GestureType,
    mlGestureScore: number,
    currentAction: ChallengeAction | null,
    resetKey: number = 0,
): UseHandChallengeDetectorReturn {
    // ── Refs (no re-render per frame) ─────────────────────
    /** Sliding window of per-frame detection results for debouncing. */
    const recentFramesRef = useRef<boolean[]>([]);
    /** Counts frames observed since last reset; gates baselineReady. */
    const warmUpRef = useRef(0);

    // ── State (triggers re-renders for UI) ────────────────
    const [detected, setDetected] = useState(false);
    const [confidence, setConfidence] = useState(0);
    const [baselineReady, setBaselineReady] = useState(false);
    const [fingerStates, setFingerStates] = useState<FingerStates | null>(null);
    const [debugData, setDebugData] = useState<HandChallengeDetectorDebug>({
        gesture: '',
        mlGesture: 'unknown',
        mlGestureScore: 0,
        fingerStates: null,
        handDetected: false,
        distanceToTarget: null,
        consecutiveFrames: 0,
    });

    // ── Reset when the active action or resetKey changes ──
    useEffect(() => {
        recentFramesRef.current = [];
        warmUpRef.current = 0;
        setBaselineReady(false);
        setDetected(false);
        setConfidence(0);
        setFingerStates(null);
        setDebugData({
            gesture: '',
            mlGesture: 'unknown',
            mlGestureScore: 0,
            fingerStates: null,
            handDetected: false,
            distanceToTarget: null,
            consecutiveFrames: 0,
        });
    }, [currentAction?.id, resetKey]);

    // ── Main per-frame processing ──────────────────────────
    useEffect(() => {
        // Guard: need an active action, results, a detected hand, and the right challenge type
        if (!currentAction || !handResults) return;
        if (handResults.handCount === 0) {
            recentFramesRef.current = [];
            return;
        }
        if (currentAction.type !== ChallengeType.HAND_GESTURE) return;

        // ── Warm-up gate ─────────────────────────────────────
        // Require WARM_UP_FRAMES frames before enabling the pass condition.
        // This prevents the instant-pass race where stale `detected=true`
        // meets `baselineReady=true` in the same React flush as the resetKey bump.
        if (warmUpRef.current < WARM_UP_FRAMES) {
            warmUpRef.current += 1;
            setDebugData((prev) => ({ ...prev, consecutiveFrames: 0 }));
            if (warmUpRef.current === WARM_UP_FRAMES) {
                setBaselineReady(true);
            }
            return;
        }

        const rawLandmarks = handResults.rawLandmarks;
        const criteria = currentAction.detectionCriteria as HandGestureCriteria;

        // ── Compute finger states ────────────────────────────
        const fingers = getFingerStates(rawLandmarks);

        // ── Run gesture-specific detection ──────────────────
        let result: DetectResult = { detected: false, confidence: 0 };

        switch (criteria.gesture) {
            case 'open_palm':
                result = fingers ? detectOpenPalm(fingers) : { detected: false, confidence: 0 };
                break;
            case 'peace':
                result = detectPeaceWithMl(fingers, mlGesture, mlGestureScore);
                break;
            case 'thumbs_up':
                result = fingers
                    ? detectThumbsUp(fingers, rawLandmarks)
                    : { detected: false, confidence: 0 };
                break;
        }

        // ── Sliding-window debounce ────────────────────────
        // Tracks the last DEBOUNCE_WINDOW frames and requires DEBOUNCE_THRESHOLD
        // positives within that window. More tolerant of single-frame flickers
        // than the previous strict consecutive-frames approach.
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
        setFingerStates(fingers);
        setDebugData({
            gesture: criteria.gesture,
            mlGesture,
            mlGestureScore,
            fingerStates: fingers,
            handDetected: true,
            distanceToTarget: result.distanceToTarget ?? null,
            // Field name kept for tester UI compatibility; value is now "positive frames in window"
            consecutiveFrames: positiveCount,
        });
    }, [handResults, mlGesture, mlGestureScore, currentAction]);

    return { detected, confidence, baselineReady, fingerStates, debugData };
}
