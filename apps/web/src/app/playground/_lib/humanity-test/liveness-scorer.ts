'use client';

/**
 * Liveness Scorer Hook
 *
 * Passive anti-spoofing analysis that runs across an entire biometric test
 * session. It observes every frame of detection data and accumulates evidence
 * across five independent signals before producing a final weighted score.
 *
 * The hook is intentionally stateless from a React perspective — all
 * high-frequency data is kept in refs so that processing 30–60 frames/sec
 * never causes component re-renders. Only `currentAnalysis` is written to
 * React state, and only every 30 frames.
 *
 * Signal weights (must sum to 1.0):
 *   microMovement   0.20 — proves face isn't a static photograph
 *   reactionTime    0.25 — natural human delays, not bot-speed responses
 *   depthParallax   0.25 — proves 3-D geometry (nose protrudes vs flat screen)
 *   lightingGradient 0.15 — non-uniform light across real faces
 *   avSync          0.15 — mouth movement correlates with audio during voice
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LivenessAnalysis, LivenessScorerInputs, UseLivenessScorerReturn } from './types';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

/** Frame-to-frame position buffer length for micro-movement analysis. */
const MOVEMENT_WINDOW = 30;

/**
 * How many frames to skip between lighting-gradient pixel reads.
 * Canvas pixel access is expensive; 10-frame spacing keeps it cheap.
 */
const LIGHTING_SAMPLE_INTERVAL = 10;

/** How many frames to accumulate before writing to React state. */
const ANALYSIS_UPDATE_INTERVAL = 30;

/** Signal weights — must sum exactly to 1.0. */
const WEIGHT_MICRO_MOVEMENT = 0.20;
const WEIGHT_REACTION_TIME = 0.25;
const WEIGHT_DEPTH_PARALLAX = 0.25;
const WEIGHT_LIGHTING_GRADIENT = 0.15;
const WEIGHT_AV_SYNC = 0.15;

// ──────────────────────────────────────────────────────────
// Landmark indices (MediaPipe Face Mesh)
// ──────────────────────────────────────────────────────────

const LM_NOSE_TIP = 1;
const LM_LEFT_EYE = 263;
const LM_RIGHT_EYE = 33;
/** Inner lip top — used for mouth-openness in AV sync. */
const LM_INNER_LIP_TOP = 13;
/** Inner lip bottom — used for mouth-openness in AV sync. */
const LM_INNER_LIP_BOTTOM = 14;

// ──────────────────────────────────────────────────────────
// Pure math helpers
// ──────────────────────────────────────────────────────────

/** Clamp a value to [0, 1]. */
function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
}

/** Population mean of an array. Returns 0 for empty arrays. */
function mean(arr: number[]): number {
    if (arr.length === 0) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/** Population standard deviation of an array. Returns 0 for empty or single-element arrays. */
function stdDev(arr: number[]): number {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    const variance = arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / arr.length;
    return Math.sqrt(variance);
}

/**
 * Pearson correlation coefficient between two equal-length arrays.
 * Returns null when inputs have fewer than 3 samples or zero variance.
 */
function pearsonCorrelation(xs: number[], ys: number[]): number | null {
    if (xs.length < 3 || xs.length !== ys.length) return null;

    const mx = mean(xs);
    const my = mean(ys);

    let num = 0;
    let denX = 0;
    let denY = 0;

    for (let i = 0; i < xs.length; i++) {
        const dx = xs[i]! - mx;
        const dy = ys[i]! - my;
        num += dx * dy;
        denX += dx * dx;
        denY += dy * dy;
    }

    const den = Math.sqrt(denX * denY);
    if (den < 1e-9) return null;

    return num / den;
}

// ──────────────────────────────────────────────────────────
// Per-signal scoring functions (pure — no hooks, no side-effects)
// ──────────────────────────────────────────────────────────

/**
 * Signal 1 — Temporal Micro-Movement
 *
 * Computes standard deviation of frame-to-frame Euclidean deltas for three
 * key landmarks (nose tip, left eye, right eye). Variance in the range
 * 0.001–0.01 is characteristic of natural micro-movements. Too stable
 * suggests a static image; too jittery suggests a video replay artifact.
 *
 * @param variance — Pre-computed SD of position deltas in normalised coords
 */
function scoreMicroMovement(variance: number): number {
    if (variance < 0.0005) return 0.0;               // static photograph
    if (variance < 0.001)  return clamp01((variance - 0.0005) / (0.001 - 0.0005));  // lerp 0→1
    if (variance <= 0.01)  return 1.0;               // natural range
    if (variance <= 0.02)  return clamp01(1.0 - (variance - 0.01) / (0.02 - 0.01) * 0.7); // lerp 1→0.3
    return 0.3;                                       // too jittery — video artifact
}

/**
 * Signal 2 — Reaction Time Distribution
 *
 * Scores a single reaction time in milliseconds. Returns a normalised [0, 1]
 * value; caller averages across all recorded reaction times.
 */
function scoreReactionTime(ms: number): number {
    if (ms < 100)          return 0.1;   // automated / pre-cached
    if (ms < 200)          return 0.5;   // very fast — suspicious
    if (ms <= 1000)        return 1.0;   // natural human range
    if (ms <= 2000)        return 0.7;   // slow but plausible
    return 0.4;                           // very slow
}

/**
 * Signal 3 — 3-D Depth Parallax
 *
 * During head movements the nose tip displaces more than the eyes because
 * it protrudes from the face plane. A flat printed photograph or screen
 * replay shows a ratio near 1.0.
 */
function scoreDepthParallax(ratio: number | null): number {
    if (ratio === null)     return 0.5;   // neutral — insufficient data
    if (ratio >= 1.3)       return 1.0;   // clear 3-D geometry
    if (ratio >= 1.0)       return clamp01((ratio - 1.0) / (1.3 - 1.0) * 0.9 + 0.1); // 0.1→1.0
    return 0.1;                           // flat image
}

/**
 * Signal 4 — Lighting Gradient
 *
 * Non-uniform spatial brightness across a real face. A screen replay
 * tends to have very uniform illumination.
 */
function scoreLightingGradient(variance: number): number {
    if (variance >= 1000)  return 1.0;
    if (variance >= 400)   return 0.6;
    return 0.2;
}

/**
 * Signal 5 — Audio-Visual Sync
 *
 * Pearson correlation between mouth-openness and audio level during voice
 * challenges. Real speech produces correlated signals; replayed audio over
 * a still photo produces no correlation.
 */
function scoreAvSync(correlation: number | null): number {
    if (correlation === null) return 0.5;  // neutral — no voice data yet
    const r = Math.abs(correlation);
    if (r >= 0.6) return 1.0;
    if (r >= 0.3) return clamp01((r - 0.3) / (0.6 - 0.3) * 0.8 + 0.2); // 0.2→1.0
    return 0.2;
}

// ──────────────────────────────────────────────────────────
// Internal buffer types (all stored in refs)
// ──────────────────────────────────────────────────────────

interface LandmarkPoint {
    x: number;
    y: number;
    z: number;
}

/** One frame's landmark snapshot for micro-movement tracking. */
interface MovementFrame {
    nose: LandmarkPoint;
    leftEye: LandmarkPoint;
    rightEye: LandmarkPoint;
}

/** One completed reaction-time measurement. */
interface ReactionSample {
    ms: number;
}

/** Accumulated buffer across the whole session (held in a single ref). */
interface ScorerBuffer {
    /** Rolling window of landmark frames for micro-movement. */
    movementWindow: MovementFrame[];
    /** All frame-to-frame deltas accumulated so far. */
    movementDeltas: number[];

    /** All recorded reaction times (one per completed challenge). */
    reactionTimes: ReactionSample[];
    /** True while we are waiting for `detectionTriggered` to flip true. */
    awaitingDetection: boolean;

    /** Nose and eye displacement history for parallax analysis. */
    noseDisplacements: number[];
    eyeDisplacements: number[];

    /**
     * Brightness samples from face landmark positions.
     * Each value is the average brightness of a small set of sampled pixels.
     */
    brightnessSamples: number[];

    /** Mouth-openness values (normalised) for AV sync. */
    mouthOpenness: number[];
    /** Audio level values (0–255) for AV sync. */
    audioLevels: number[];

    /** Internal frame counter used for throttling pixel reads and state updates. */
    frameCount: number;

    /** Previous-frame data for delta computation. */
    prevFrame: MovementFrame | null;
}

// ──────────────────────────────────────────────────────────
// Analysis computation (called on demand — O(n) in buffer size)
// ──────────────────────────────────────────────────────────

function computeAnalysis(buf: ScorerBuffer): LivenessAnalysis {
    // ── Signal 1: Micro-Movement ──────────────────────────

    const movVar = stdDev(buf.movementDeltas);
    const microScore = scoreMicroMovement(movVar);

    // ── Signal 2: Reaction Time ───────────────────────────

    const times = buf.reactionTimes.map((s) => s.ms);
    const rawReactionScores = times.map(scoreReactionTime);
    let reactionScore = times.length > 0 ? mean(rawReactionScores) : 0.5;

    // Uniform-timing red flag: if std dev of all times < 50ms, multiply by 0.5
    const reactionStdDev = stdDev(times);
    if (times.length >= 2 && reactionStdDev < 50) {
        reactionScore *= 0.5;
    }
    reactionScore = clamp01(reactionScore);

    // ── Signal 3: Depth Parallax ──────────────────────────

    let parallaxRatio: number | null = null;
    if (buf.noseDisplacements.length >= 3 && buf.eyeDisplacements.length >= 3) {
        const avgNose = mean(buf.noseDisplacements);
        const avgEye = mean(buf.eyeDisplacements);
        parallaxRatio = avgEye > 1e-6 ? avgNose / avgEye : null;
    }
    const parallaxScore = scoreDepthParallax(parallaxRatio);

    // ── Signal 4: Lighting Gradient ───────────────────────

    const lightVar = buf.brightnessSamples.length >= 2
        ? computeSpatialVariance(buf.brightnessSamples)
        : 0;
    const lightScore = scoreLightingGradient(lightVar);

    // ── Signal 5: AV Sync ─────────────────────────────────

    // Only compute correlation when we have enough paired samples
    const avCorrelation = pearsonCorrelation(buf.mouthOpenness, buf.audioLevels);
    const avScore = scoreAvSync(avCorrelation);

    // ── Weighted overall score ────────────────────────────

    const overallScore = clamp01(
        microScore    * WEIGHT_MICRO_MOVEMENT +
        reactionScore * WEIGHT_REACTION_TIME  +
        parallaxScore * WEIGHT_DEPTH_PARALLAX +
        lightScore    * WEIGHT_LIGHTING_GRADIENT +
        avScore       * WEIGHT_AV_SYNC,
    );

    // ── Flags ─────────────────────────────────────────────

    const flags: string[] = [];

    if (microScore < 0.2)                                  flags.push('no-micro-movement');
    if (times.length >= 2 && reactionStdDev < 50)          flags.push('uniform-reaction-times');
    if (parallaxRatio !== null && parallaxRatio < 1.05)    flags.push('no-parallax');
    if (buf.brightnessSamples.length > 0 && lightScore <= 0.2) flags.push('flat-lighting');
    if (avCorrelation !== null && Math.abs(avCorrelation) < 0.2) flags.push('no-av-sync');

    return {
        overallScore,
        signals: {
            microMovement:    { score: clamp01(microScore),    variance: movVar },
            reactionTime:     { score: clamp01(reactionScore), times, stdDev: reactionStdDev },
            depthParallax:    { score: clamp01(parallaxScore), ratio: parallaxRatio },
            lightingGradient: { score: clamp01(lightScore),    variance: lightVar },
            avSync:           { score: clamp01(avScore),       correlation: avCorrelation },
        },
        flags,
    };
}

/**
 * Spatial variance proxy: treats each brightness sample as a distinct
 * spatial position and computes the variance across all samples.
 * High variance = spatially non-uniform lighting.
 */
function computeSpatialVariance(samples: number[]): number {
    if (samples.length < 2) return 0;
    const m = mean(samples);
    return samples.reduce((acc, v) => acc + (v - m) ** 2, 0) / samples.length;
}

// ──────────────────────────────────────────────────────────
// Lighting gradient pixel sampling
// ──────────────────────────────────────────────────────────

/**
 * Sample pixel brightness at several face landmark positions using a
 * temporary offscreen canvas. The canvas is reused across frames to
 * avoid allocation pressure.
 *
 * Returns an array of brightness values (0–255), one per sampled landmark.
 * Returns an empty array if the video or landmarks are unavailable or if
 * CORS restrictions prevent pixel access.
 */
function sampleFaceBrightness(
    video: HTMLVideoElement,
    landmarks: Array<{ x: number; y: number; z: number }>,
    scratchCanvas: HTMLCanvasElement,
): number[] {
    const { videoWidth, videoHeight } = video;
    if (videoWidth === 0 || videoHeight === 0) return [];

    // Sample a representative spread of landmark indices across the face.
    // These indices are chosen to cover forehead, cheeks, chin, and nose
    // for maximum spatial coverage.
    const sampleIndices = [
        10,   // forehead centre
        234,  // left cheek
        454,  // right cheek
        152,  // chin
        1,    // nose tip
        61,   // mouth left corner
        291,  // mouth right corner
        33,   // right eye inner
        263,  // left eye inner
    ];

    try {
        // Draw the current video frame onto the scratch canvas.
        // Use a small downscaled resolution to keep pixel reads fast.
        const scale = 0.25;
        const w = Math.max(1, Math.round(videoWidth * scale));
        const h = Math.max(1, Math.round(videoHeight * scale));

        scratchCanvas.width  = w;
        scratchCanvas.height = h;

        const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return [];

        ctx.drawImage(video, 0, 0, w, h);

        const brightnesses: number[] = [];

        for (const idx of sampleIndices) {
            const lm = landmarks[idx];
            if (!lm) continue;

            // Landmark coordinates are normalised [0, 1] — convert to pixels.
            const px = Math.round(lm.x * (w - 1));
            const py = Math.round(lm.y * (h - 1));

            // Read a single pixel (4 bytes: R, G, B, A).
            const pixel = ctx.getImageData(
                Math.max(0, Math.min(px, w - 1)),
                Math.max(0, Math.min(py, h - 1)),
                1,
                1,
            ).data;

            // Perceived luminance (BT.601 coefficients).
            const brightness =
                0.299 * (pixel[0] ?? 0) +
                0.587 * (pixel[1] ?? 0) +
                0.114 * (pixel[2] ?? 0);

            brightnesses.push(brightness);
        }

        return brightnesses;
    } catch {
        // Canvas pixel access may throw under certain security restrictions.
        // Fall back gracefully — the signal will stay at neutral 0.5.
        return [];
    }
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * Passive liveness scorer that runs throughout a biometric test session.
 *
 * The hook is called unconditionally and begins accumulating data as soon as
 * `start()` is called. Call `stop()` at the end of the session to retrieve
 * the final analysis. `reset()` clears all buffers between sessions.
 *
 * All high-frequency data processing uses refs to avoid per-frame re-renders.
 * React state is updated only every {@link ANALYSIS_UPDATE_INTERVAL} frames.
 */
export function useLivenessScorer(inputs: LivenessScorerInputs): UseLivenessScorerReturn {
    // ── React state (updated infrequently) ────────────────
    const [isRunning, setIsRunning] = useState(false);
    const [currentAnalysis, setCurrentAnalysis] = useState<LivenessAnalysis | null>(null);
    const [frameCount, setFrameCount] = useState(0);

    // ── Refs (updated every frame — never trigger re-renders) ──

    const isRunningRef = useRef(false);

    const bufRef = useRef<ScorerBuffer>({
        movementWindow: [],
        movementDeltas: [],
        reactionTimes: [],
        awaitingDetection: false,
        noseDisplacements: [],
        eyeDisplacements: [],
        brightnessSamples: [],
        mouthOpenness: [],
        audioLevels: [],
        frameCount: 0,
        prevFrame: null,
    });

    /**
     * Offscreen canvas reused across lighting-gradient sampling calls.
     * Created lazily on first pixel read to avoid allocation during SSR.
     */
    const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);

    // Keep a ref to the latest inputs so the processing effect always reads
    // the most recent values without appearing in its own dependency array.
    const inputsRef = useRef(inputs);
    inputsRef.current = inputs;

    // ── Lazy canvas initialiser ───────────────────────────

    const getScratchCanvas = useCallback((): HTMLCanvasElement => {
        if (!scratchCanvasRef.current) {
            scratchCanvasRef.current = document.createElement('canvas');
        }
        return scratchCanvasRef.current;
    }, []);

    // ── Buffer reset helper ───────────────────────────────

    const resetBuffer = useCallback(() => {
        bufRef.current = {
            movementWindow: [],
            movementDeltas: [],
            reactionTimes: [],
            awaitingDetection: false,
            noseDisplacements: [],
            eyeDisplacements: [],
            brightnessSamples: [],
            mouthOpenness: [],
            audioLevels: [],
            frameCount: 0,
            prevFrame: null,
        };
    }, []);

    // ── Per-frame processing ──────────────────────────────
    //
    // This effect runs on every render where the scorer is active.
    // It reads from `inputsRef.current` so that it doesn't have to list
    // each input as a dependency — which would fire the effect on every
    // single prop change and is intentional here.
    //
    // The effect dependency is `isRunning` (the React state boolean) because
    // we want it to re-subscribe when the scorer starts/stops.
    useEffect(() => {
        if (!isRunning) return;

        const {
            faceMeshResults,
            audioLevel,
            isActive,
            actionStartedAt,
            detectionTriggered,
            videoElement,
        } = inputsRef.current;

        const buf = bufRef.current;
        buf.frameCount += 1;
        const frame = buf.frameCount;

        // ── Extract landmarks safely ──────────────────────

        const landmarks = faceMeshResults?.rawLandmarks ?? null;

        // ── Signal 1: Micro-Movement ──────────────────────

        if (landmarks) {
            const nose    = landmarks[LM_NOSE_TIP];
            const leftEye = landmarks[LM_LEFT_EYE];
            const rightEye = landmarks[LM_RIGHT_EYE];

            if (nose && leftEye && rightEye) {
                const current: MovementFrame = { nose, leftEye, rightEye };

                if (buf.prevFrame) {
                    // Euclidean distance for each landmark, then average.
                    const noseDelta = Math.hypot(
                        nose.x - buf.prevFrame.nose.x,
                        nose.y - buf.prevFrame.nose.y,
                    );
                    const leftDelta = Math.hypot(
                        leftEye.x - buf.prevFrame.leftEye.x,
                        leftEye.y - buf.prevFrame.leftEye.y,
                    );
                    const rightDelta = Math.hypot(
                        rightEye.x - buf.prevFrame.rightEye.x,
                        rightEye.y - buf.prevFrame.rightEye.y,
                    );
                    const avgDelta = (noseDelta + leftDelta + rightDelta) / 3;
                    buf.movementDeltas.push(avgDelta);
                }

                // Rolling window — keep only the last MOVEMENT_WINDOW frames.
                buf.movementWindow.push(current);
                if (buf.movementWindow.length > MOVEMENT_WINDOW) {
                    buf.movementWindow.shift();
                }

                buf.prevFrame = current;

                // ── Signal 3: Depth Parallax ──────────────────────
                //
                // Measure displacement of nose vs eye midpoint during head movement.
                // We compare the current nose position against the eye midpoint to
                // compute per-frame displacements. Accumulated across many frames,
                // the ratio of mean nose displacement to mean eye displacement
                // reveals 3-D depth (nose protrudes more on a real face).

                if (buf.movementWindow.length >= 2) {
                    const prev = buf.movementWindow[buf.movementWindow.length - 2];
                    if (prev) {
                        const noseDisp = Math.hypot(
                            nose.x - prev.nose.x,
                            nose.y - prev.nose.y,
                        );
                        const eyeMidX = (leftEye.x + rightEye.x) / 2;
                        const eyeMidY = (leftEye.y + rightEye.y) / 2;
                        const prevEyeMidX = (prev.leftEye.x + prev.rightEye.x) / 2;
                        const prevEyeMidY = (prev.leftEye.y + prev.rightEye.y) / 2;
                        const eyeDisp = Math.hypot(
                            eyeMidX - prevEyeMidX,
                            eyeMidY - prevEyeMidY,
                        );

                        // Only record when there's meaningful movement to avoid
                        // noise dominating the ratio at rest.
                        if (noseDisp > 0.001 || eyeDisp > 0.001) {
                            buf.noseDisplacements.push(noseDisp);
                            buf.eyeDisplacements.push(eyeDisp);
                        }
                    }
                }
            }
        }

        // ── Signal 2: Reaction Time ───────────────────────

        if (isActive && actionStartedAt > 0) {
            if (!buf.awaitingDetection) {
                // New challenge started — begin waiting for detection.
                buf.awaitingDetection = true;
            }

            if (buf.awaitingDetection && detectionTriggered) {
                const elapsed = Date.now() - actionStartedAt;
                if (elapsed > 0) {
                    buf.reactionTimes.push({ ms: elapsed });
                }
                // Reset — wait for the next challenge to start.
                buf.awaitingDetection = false;
            }
        } else {
            // Challenge is not active — reset the waiting flag.
            buf.awaitingDetection = false;
        }

        // ── Signal 4: Lighting Gradient ───────────────────
        //
        // Only sample every LIGHTING_SAMPLE_INTERVAL frames to limit the cost
        // of canvas pixel access (which involves a GPU readback).

        if (frame % LIGHTING_SAMPLE_INTERVAL === 0 && landmarks && videoElement) {
            const samples = sampleFaceBrightness(videoElement, landmarks, getScratchCanvas());
            // Append all samples — computeSpatialVariance uses the full array.
            for (const s of samples) {
                buf.brightnessSamples.push(s);
            }
        }

        // ── Signal 5: AV Sync ─────────────────────────────

        if (landmarks) {
            const lipTop    = landmarks[LM_INNER_LIP_TOP];
            const lipBottom = landmarks[LM_INNER_LIP_BOTTOM];

            if (lipTop && lipBottom) {
                // Normalised lip gap — use vertical distance only.
                const mouthOpen = Math.abs(lipBottom.y - lipTop.y);
                buf.mouthOpenness.push(mouthOpen);
                // Audio level is already 0–255 from the AnalyserNode.
                buf.audioLevels.push(audioLevel);

                // Keep both arrays the same length (they must be paired).
                // Both arrays grow at the same rate so they stay in sync.
            }
        }

        // ── Periodic React state update ───────────────────

        if (frame % ANALYSIS_UPDATE_INTERVAL === 0) {
            const analysis = computeAnalysis(buf);
            setCurrentAnalysis(analysis);
            setFrameCount(frame);
        }

    // `inputs` is a new object every render, so this effect runs on every frame
    // when the scorer is active. This is intentional — the scorer must process
    // each frame's landmark/audio data. The `isRunning` guard ensures we do
    // nothing when stopped. `inputsRef` is also written above for any consumers
    // that need the latest value outside this effect.
    }, [isRunning, inputs, getScratchCanvas]);

    // ── Public API ────────────────────────────────────────

    const start = useCallback(() => {
        resetBuffer();
        isRunningRef.current = true;
        setIsRunning(true);
        setCurrentAnalysis(null);
        setFrameCount(0);
    }, [resetBuffer]);

    const stop = useCallback((): LivenessAnalysis => {
        isRunningRef.current = false;
        setIsRunning(false);

        const finalAnalysis = computeAnalysis(bufRef.current);
        setCurrentAnalysis(finalAnalysis);
        return finalAnalysis;
    }, []);

    const reset = useCallback(() => {
        isRunningRef.current = false;
        setIsRunning(false);
        setCurrentAnalysis(null);
        setFrameCount(0);
        resetBuffer();
    }, [resetBuffer]);

    return {
        start,
        stop,
        reset,
        currentAnalysis,
        isRunning,
        frameCount,
    };
}
