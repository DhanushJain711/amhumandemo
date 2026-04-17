'use client';

/**
 * Proximity Detection Utilities
 *
 * Pure (no hooks, no side-effects) detection functions that compute whether
 * a hand landmark cluster is close enough to a face feature to count as a
 * touch or cover gesture. Extracted from hand-detector.ts so they can be
 * shared across detectors and extended without coupling to hook state.
 *
 * All coordinates are in normalised [0, 1] space (MediaPipe convention).
 */

// ──────────────────────────────────────────────────────────
// Threshold constants
// ──────────────────────────────────────────────────────────

/** Max normalised distance from index tip to nose tip to count as a touch. */
export const TOUCH_NOSE_THRESHOLD = 0.035;

/** Max normalised distance from any palm landmark to an eye centre to count as coverage. */
export const COVER_EYE_THRESHOLD = 0.055;

/** Max normalised distance from any hand landmark to the face centroid to count as "near face". */
export const HAND_NEAR_FACE_THRESHOLD = 0.12;

/**
 * Laterality ratio for cover-eye gestures. The palm CENTROID must be this many
 * times closer to the target eye than to the OTHER eye. Using the centroid
 * (not min distance) avoids false rejections from individual palm landmarks
 * that reach toward the other eye due to the palm's physical spread.
 */
export const COVER_EYE_LATERALITY_RATIO = 1.2;

// ──────────────────────────────────────────────────────────
// Hand landmark indices (21 per hand)
// https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
// ──────────────────────────────────────────────────────────

const LM = {
    WRIST: 0,
    INDEX_MCP: 5, INDEX_PIP: 6, INDEX_TIP: 8,
    MIDDLE_MCP: 9, MIDDLE_PIP: 10,
    RING_MCP: 13, RING_PIP: 14,
    PINKY_MCP: 17, PINKY_PIP: 18,
} as const;

/** Palm surface landmark indices used for eye coverage detection. */
const PALM_SURFACE_INDICES = [
    LM.WRIST,
    LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP,
    LM.INDEX_PIP, LM.MIDDLE_PIP, LM.RING_PIP, LM.PINKY_PIP,
] as const;

// ──────────────────────────────────────────────────────────
// Shared types
// ──────────────────────────────────────────────────────────

/** Face landmark positions consumed by proximity detectors (normalised [0,1] coords). */
export interface FaceLandmarkData {
    noseTip?: { x: number; y: number } | null;
    leftEye?: { x: number; y: number } | null;
    rightEye?: { x: number; y: number } | null;
}

/** Standard result shape returned by every proximity detection function. */
export interface DetectResult {
    detected: boolean;
    confidence: number;
    /** Normalised distance to the target landmark; present on proximity detectors. */
    distanceToTarget?: number;
}

// ──────────────────────────────────────────────────────────
// Internal helpers
// ──────────────────────────────────────────────────────────

/** Safely access a landmark from the rawLandmarks array. Returns null when out of bounds. */
function getLm(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    index: number,
): { x: number; y: number; z: number } | null {
    return rawLandmarks[index] ?? null;
}

/** Compute the centroid (average position) of the palm surface landmarks. */
function palmCentroid(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
): { x: number; y: number } | null {
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (const idx of PALM_SURFACE_INDICES) {
        const lm = getLm(rawLandmarks, idx);
        if (!lm) continue;
        sumX += lm.x;
        sumY += lm.y;
        count++;
    }
    if (count === 0) return null;
    return { x: sumX / count, y: sumY / count };
}

// ──────────────────────────────────────────────────────────
// Detection functions
// ──────────────────────────────────────────────────────────

/**
 * Touch nose: index fingertip within TOUCH_NOSE_THRESHOLD normalised distance
 * of the nose tip landmark.
 */
export function detectTouchNose(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    faceLandmarks: FaceLandmarkData | null | undefined,
    threshold: number = TOUCH_NOSE_THRESHOLD,
): DetectResult {
    const nose = faceLandmarks?.noseTip;
    if (!nose) return { detected: false, confidence: 0 };

    const indexTip = getLm(rawLandmarks, LM.INDEX_TIP);
    if (!indexTip) return { detected: false, confidence: 0 };

    const distance = Math.hypot(indexTip.x - nose.x, indexTip.y - nose.y);
    const confidence = Math.max(0, 1 - distance / (threshold * 2));
    return {
        detected: distance < threshold,
        confidence,
        distanceToTarget: distance,
    };
}

/**
 * Cover left eye: palm landmarks (wrist + knuckles + PIPs) are within
 * threshold of the left eye centre AND significantly closer to the left eye
 * than to the right eye (laterality check). This prevents covering the wrong
 * eye from passing — the palm is wide enough that some landmark could be near
 * both eyes simultaneously.
 */
export function detectCoverLeftEye(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    faceLandmarks: FaceLandmarkData | null | undefined,
    threshold: number = COVER_EYE_THRESHOLD,
): DetectResult {
    const leftEye = faceLandmarks?.leftEye;
    if (!leftEye) return { detected: false, confidence: 0 };

    let minDistToTarget = Infinity;
    for (const idx of PALM_SURFACE_INDICES) {
        const lm = getLm(rawLandmarks, idx);
        if (!lm) continue;
        const d = Math.hypot(lm.x - leftEye.x, lm.y - leftEye.y);
        if (d < minDistToTarget) minDistToTarget = d;
    }

    if (!isFinite(minDistToTarget)) return { detected: false, confidence: 0 };

    // Laterality check: palm centroid must be closer to the left eye than
    // the right eye by the required ratio. Using the centroid (not min distance)
    // avoids false rejections from individual spread palm landmarks that reach
    // toward the other eye.
    const rightEye = faceLandmarks?.rightEye;
    if (rightEye) {
        const centroid = palmCentroid(rawLandmarks);
        if (centroid) {
            const centroidToTarget = Math.hypot(centroid.x - leftEye.x, centroid.y - leftEye.y);
            const centroidToOther = Math.hypot(centroid.x - rightEye.x, centroid.y - rightEye.y);
            // Fail if palm center is not clearly biased toward the target eye
            if (centroidToOther < centroidToTarget * COVER_EYE_LATERALITY_RATIO) {
                return { detected: false, confidence: 0, distanceToTarget: minDistToTarget };
            }
        }
    }

    const confidence = Math.max(0, 1 - minDistToTarget / (threshold * 2));
    return {
        detected: minDistToTarget < threshold,
        confidence,
        distanceToTarget: minDistToTarget,
    };
}

/**
 * Cover right eye: mirror of detectCoverLeftEye but targets the right eye.
 * Includes laterality check against the left eye.
 */
export function detectCoverRightEye(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    faceLandmarks: FaceLandmarkData | null | undefined,
    threshold: number = COVER_EYE_THRESHOLD,
): DetectResult {
    const rightEye = faceLandmarks?.rightEye;
    if (!rightEye) return { detected: false, confidence: 0 };

    let minDistToTarget = Infinity;
    for (const idx of PALM_SURFACE_INDICES) {
        const lm = getLm(rawLandmarks, idx);
        if (!lm) continue;
        const d = Math.hypot(lm.x - rightEye.x, lm.y - rightEye.y);
        if (d < minDistToTarget) minDistToTarget = d;
    }

    if (!isFinite(minDistToTarget)) return { detected: false, confidence: 0 };

    // Laterality check: palm centroid must be closer to the right eye than
    // the left eye by the required ratio.
    const leftEye = faceLandmarks?.leftEye;
    if (leftEye) {
        const centroid = palmCentroid(rawLandmarks);
        if (centroid) {
            const centroidToTarget = Math.hypot(centroid.x - rightEye.x, centroid.y - rightEye.y);
            const centroidToOther = Math.hypot(centroid.x - leftEye.x, centroid.y - leftEye.y);
            if (centroidToOther < centroidToTarget * COVER_EYE_LATERALITY_RATIO) {
                return { detected: false, confidence: 0, distanceToTarget: minDistToTarget };
            }
        }
    }

    const confidence = Math.max(0, 1 - minDistToTarget / (threshold * 2));
    return {
        detected: minDistToTarget < threshold,
        confidence,
        distanceToTarget: minDistToTarget,
    };
}

/**
 * Hand near face: computes the minimum normalised distance from any of the 21
 * hand landmarks to the face centroid (average of noseTip, leftEye, rightEye).
 * At least two of the three face points must be present to form a centroid.
 * Threshold: HAND_NEAR_FACE_THRESHOLD (0.15).
 * Confidence: max(0, 1 - minDist / (threshold * 2)).
 */
export function detectHandNearFace(
    rawLandmarks: Array<{ x: number; y: number; z: number }>,
    faceLandmarks: FaceLandmarkData | null | undefined,
    threshold: number = HAND_NEAR_FACE_THRESHOLD,
): DetectResult {
    // Build centroid from whichever face points are available.
    const candidates = [
        faceLandmarks?.noseTip,
        faceLandmarks?.leftEye,
        faceLandmarks?.rightEye,
    ].filter((p): p is { x: number; y: number } => p != null);

    if (candidates.length < 2) return { detected: false, confidence: 0 };

    const centroid = {
        x: candidates.reduce((sum, p) => sum + p.x, 0) / candidates.length,
        y: candidates.reduce((sum, p) => sum + p.y, 0) / candidates.length,
    };

    let minDist = Infinity;
    for (let i = 0; i < rawLandmarks.length; i++) {
        const lm = rawLandmarks[i];
        if (!lm) continue;
        const d = Math.hypot(lm.x - centroid.x, lm.y - centroid.y);
        if (d < minDist) minDist = d;
    }

    if (!isFinite(minDist)) return { detected: false, confidence: 0 };

    const confidence = Math.max(0, 1 - minDist / (threshold * 2));
    return {
        detected: minDist < threshold,
        confidence,
        distanceToTarget: minDist,
    };
}
