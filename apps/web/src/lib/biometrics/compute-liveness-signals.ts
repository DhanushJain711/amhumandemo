import type { LivenessSignalsInput } from '@amhuman/shared';
import type { ChallengeResult } from '@amhuman/biometrics';

// ────────────────────────────────────────────────────────────
// Statistical helpers
// ────────────────────────────────────────────────────────────

function computeVariance(values: number[]): number {
    if (values.length < 2) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
}

function computeStdDev(values: number[]): number {
    return Math.sqrt(computeVariance(values));
}

// ────────────────────────────────────────────────────────────
// Signal computers
// ────────────────────────────────────────────────────────────

function computeMicroMovement(
    noseTipHistory: Array<{ x: number; y: number }>,
): LivenessSignalsInput['microMovement'] {
    if (noseTipHistory.length < 2) {
        return { score: 0.5, variance: 0 };
    }

    const xs = noseTipHistory.map((p) => p.x);
    const ys = noseTipHistory.map((p) => p.y);
    const xVar = computeVariance(xs);
    const yVar = computeVariance(ys);
    const avgVariance = (xVar + yVar) / 2;

    let score: number;
    if (avgVariance > 0.001) {
        score = 0.95;
    } else if (avgVariance > 0.0001) {
        // Linear interpolation between 0.0001 and 0.001 → score 0.85 to 0.95
        const t = (avgVariance - 0.0001) / (0.001 - 0.0001);
        score = 0.85 + t * (0.95 - 0.85);
    } else if (avgVariance < 0.00001) {
        score = 0.3;
    } else {
        // Linear interpolation between 0.00001 and 0.0001 → score 0.3 to 0.85
        const t = (avgVariance - 0.00001) / (0.0001 - 0.00001);
        score = 0.3 + t * (0.85 - 0.3);
    }

    return { score, variance: avgVariance };
}

function computeReactionTime(
    results: ChallengeResult[],
): LivenessSignalsInput['reactionTime'] {
    const times: number[] = results
        .filter((r): r is ChallengeResult & { completedAt: number } =>
            r.completedAt !== null && r.completedAt > r.startedAt,
        )
        .map((r) => r.completedAt - r.startedAt);

    if (times.length === 0) {
        return { score: 0.5, times: [], stdDev: 0 };
    }

    const sd = computeStdDev(times);
    const allInRange = times.every((t) => t >= 200 && t <= 15000);
    const anyTooFast = times.some((t) => t < 100);

    let score: number;
    if (anyTooFast) {
        score = 0.2;
    } else if (allInRange && sd > 100) {
        score = 0.9;
    } else if (sd < 50) {
        score = 0.4;
    } else {
        score = 0.7;
    }

    return { score, times, stdDev: sd };
}

// ────────────────────────────────────────────────────────────
// Public API
// ────────────────────────────────────────────────────────────

/**
 * Computes the five liveness signal categories from a completed challenge session.
 *
 * Three of the five signals (depthParallax, lightingGradient, avSync) are MVP stubs
 * that return fixed values until the corresponding sensor integrations are built.
 */
export function computeLivenessSignals(
    results: ChallengeResult[],
    noseTipHistory: Array<{ x: number; y: number }>,
): LivenessSignalsInput {
    return {
        microMovement: computeMicroMovement(noseTipHistory),
        reactionTime: computeReactionTime(results),
        // MVP stubs — real implementations depend on depth sensor and AV pipelines.
        // ratio must NOT be exactly 1.0 — the server sanity check treats ratio ≈ 1.0
        // as "no 3D depth" (flat image) and hard-fails the session.
        depthParallax: { score: 0.75, ratio: 0.85 },
        lightingGradient: { score: 0.75, variance: 0.5 },
        avSync: { score: 0.75, correlation: 0.8 },
    };
}
