/**
 * Humanity Test Scoring
 *
 * Pure function module — no hooks, no side effects, no I/O.
 *
 * Computes the final HumanityVerdict from two independent layers:
 *
 *   Layer 1 — Challenge pass rate: the user must pass at least 5 out of
 *   however many challenges were presented.
 *
 *   Layer 2 — Passive liveness score: the overallScore from LivenessAnalysis
 *   must reach or exceed 0.60.
 *
 * Both layers must pass for the test to pass. When one or both fail,
 * failureReason and marginNotes explain what went wrong and — for liveness
 * failures — which signals were weakest and how the user can improve.
 */

import { ChallengeResult } from '../challenge/types';
import { HumanityVerdict, IntegrityResult, LivenessAnalysis } from './types';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

/** Minimum number of challenges the user must pass to clear Layer 1. */
const CHALLENGE_PASS_THRESHOLD = 5;

/** Minimum liveness score (0–1) required to clear Layer 2. */
const LIVENESS_SCORE_THRESHOLD = 0.60;

/** Score at or below which a liveness signal is considered "weak". */
const WEAK_SIGNAL_CUTOFF = 0.50;

// ──────────────────────────────────────────────────────────
// Signal metadata (for human-readable improvement hints)
// ──────────────────────────────────────────────────────────

interface SignalMeta {
    label: string;
    hint: string;
}

/**
 * Maps each LivenessAnalysis signal key to a display label and an
 * actionable hint shown when the signal score is low.
 */
const SIGNAL_META: Record<keyof LivenessAnalysis['signals'], SignalMeta> = {
    microMovement: {
        label: 'micro-movement',
        hint: 'your face appeared too still — small natural movements are expected from a live person',
    },
    reactionTime: {
        label: 'reaction time',
        hint: 'your responses were unusually fast or had very little variation — try responding naturally',
    },
    depthParallax: {
        label: 'depth parallax',
        hint: 'try turning your head slightly left and right during the test',
    },
    lightingGradient: {
        label: 'lighting gradient',
        hint: 'ensure you are in well-lit surroundings with natural variation across your face',
    },
    avSync: {
        label: 'audio/video sync',
        hint: 'make sure your microphone is working and your voice is clearly audible during voice challenges',
    },
};

// ──────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────

/**
 * Build the margin notes string for a liveness failure.
 *
 * Identifies signals whose score falls at or below WEAK_SIGNAL_CUTOFF,
 * sorts them by score ascending (weakest first), and emits a sentence
 * for each with an actionable improvement hint.
 */
function buildLivenessNotes(livenessAnalysis: LivenessAnalysis): string {
    const { overallScore, signals } = livenessAnalysis;

    const signalKeys = Object.keys(signals) as Array<keyof typeof signals>;

    const weakSignals = signalKeys
        .filter((key) => signals[key].score <= WEAK_SIGNAL_CUTOFF)
        .sort((a, b) => signals[a].score - signals[b].score);

    const scorePart = `Liveness score was ${overallScore.toFixed(2)}`;

    if (weakSignals.length === 0) {
        // Score is below threshold but no individual signal is "weak" —
        // the deficit is spread evenly across signals.
        return `${scorePart} — no single signal stood out, but overall confidence was below the required ${LIVENESS_SCORE_THRESHOLD.toFixed(2)}. Ensure good lighting and perform the challenges naturally.`;
    }

    const hintParts = weakSignals.map((key) => {
        const meta = SIGNAL_META[key];
        const score = signals[key].score.toFixed(2);
        return `${meta.label} signal was low (${score}) — ${meta.hint}`;
    });

    return `${scorePart} — ${hintParts.join('; ')}.`;
}

/**
 * Build the margin notes string for a challenge failure.
 */
function buildChallengeNotes(passed: number, total: number): string {
    return `Passed ${passed}/${total} challenges (need ${CHALLENGE_PASS_THRESHOLD}).`;
}

// ──────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────

/**
 * Compute the final HumanityVerdict from challenge results and passive
 * liveness analysis.
 *
 * This function is intentionally stateless and deterministic — given the
 * same inputs it will always produce the same output.
 *
 * @param results          - One ChallengeResult per action in the test.
 * @param livenessAnalysis - Passive liveness signals collected during the test.
 * @param integrityResult  - Optional device integrity check result. If provided
 *                           and failed, the verdict is overridden to fail.
 */
export function computeVerdict(
    results: ChallengeResult[],
    livenessAnalysis: LivenessAnalysis,
    integrityResult?: IntegrityResult | null,
): HumanityVerdict {
    // ── Layer 1: challenge pass rate ──────────────────────
    const challengesPassed = results.filter((r) => r.passed).length;
    const challengeThresholdMet = challengesPassed >= CHALLENGE_PASS_THRESHOLD;

    // ── Layer 2: passive liveness score ───────────────────
    const livenessScore = livenessAnalysis.overallScore;
    const livenessThresholdMet = livenessScore >= LIVENESS_SCORE_THRESHOLD;

    // ── Integrity override ─────────────────────────────────
    const integrityFailed = integrityResult != null && !integrityResult.passed;

    // ── Final verdict ─────────────────────────────────────
    const passed = !integrityFailed && challengeThresholdMet && livenessThresholdMet;

    // ── Failure reason ────────────────────────────────────
    let failureReason: HumanityVerdict['failureReason'];
    if (passed) {
        failureReason = null;
    } else if (integrityFailed) {
        failureReason = 'integrity-failed';
    } else if (!challengeThresholdMet && !livenessThresholdMet) {
        failureReason = 'both';
    } else if (!challengeThresholdMet) {
        failureReason = 'insufficient-challenges';
    } else {
        failureReason = 'liveness-too-low';
    }

    // ── Margin notes ──────────────────────────────────────
    let marginNotes: string;
    if (passed) {
        marginNotes = 'All checks passed.';
    } else if (failureReason === 'integrity-failed') {
        const blockerList = integrityResult!.blockers.join(', ');
        marginNotes = integrityResult!.blockers.length > 0
            ? `Device integrity check failed — blockers: ${blockerList}. Score: ${integrityResult!.overallScore.toFixed(2)}.`
            : `Device integrity score too low (${integrityResult!.overallScore.toFixed(2)}).`;
    } else if (failureReason === 'both') {
        const challengeNote = buildChallengeNotes(challengesPassed, results.length);
        const livenessNote = buildLivenessNotes(livenessAnalysis);
        marginNotes = `${challengeNote} ${livenessNote}`;
    } else if (failureReason === 'insufficient-challenges') {
        marginNotes = buildChallengeNotes(challengesPassed, results.length);
    } else {
        // failureReason === 'liveness-too-low'
        marginNotes = buildLivenessNotes(livenessAnalysis);
    }

    return {
        passed,
        challengesPassed,
        challengeThresholdMet,
        livenessScore,
        livenessThresholdMet,
        failureReason,
        marginNotes,
        integrityResult: integrityResult ?? null,
    };
}
