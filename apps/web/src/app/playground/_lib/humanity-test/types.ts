/**
 * Humanity Test Types — Partial re-export shim
 *
 * Shared types are re-exported from @amhuman/biometrics (canonical source).
 * LivenessScorerInputs and UseLivenessScorerReturn remain here because they
 * carry HTMLVideoElement dependencies that are web-specific and cannot live
 * in the biometrics package.
 */

// Re-export shared types from canonical source
export type {
    HumanityTest,
    LivenessSignalResult,
    LivenessAnalysis,
    IntegrityCheckResult,
    IntegrityResult,
    HumanityVerdict,
} from '@amhuman/biometrics';

// Import LivenessAnalysis for local use in the UI-specific interfaces below
import type { LivenessAnalysis } from '@amhuman/biometrics';

// ──────────────────────────────────────────────────────────
// UI-specific types (web-only — HTMLVideoElement dependency)
// ──────────────────────────────────────────────────────────

export interface LivenessScorerInputs {
    /** Face mesh results from MediaPipe, updated every frame */
    faceMeshResults: { rawLandmarks: Array<{ x: number; y: number; z: number }> } | null;
    /** Raw audio volume level 0-255 from AnalyserNode */
    audioLevel: number;
    /** Whether a challenge action is currently active */
    isActive: boolean;
    /** Unix ms when the current challenge action started */
    actionStartedAt: number;
    /** Whether the current challenge's detector has triggered */
    detectionTriggered: boolean;
    /** The video element for pixel sampling (lighting gradient) */
    videoElement: HTMLVideoElement | null;
}

export interface UseLivenessScorerReturn {
    /** Start accumulating liveness data */
    start: () => void;
    /** Stop and compute final analysis */
    stop: () => LivenessAnalysis;
    /** Reset all accumulated data */
    reset: () => void;
    /** Current running analysis (updated periodically) */
    currentAnalysis: LivenessAnalysis | null;
    /** Whether the scorer is currently running */
    isRunning: boolean;
    /** Total frames analyzed */
    frameCount: number;
}
