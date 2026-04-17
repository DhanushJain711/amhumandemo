/**
 * Challenge Session Validator
 *
 * Server-side validation logic for a submitted biometric challenge session.
 * Implements 6 sequential validation steps:
 *
 *   1. Session expiry check
 *   2. Challenge completeness (count + ID ordering)
 *   3. Device integrity (hard blockers + weighted score)
 *   4. Challenge pass rate (confidence threshold + voice fuzzy match)
 *   5. Liveness score (weighted + sanity checks as HARD FAILS)
 *   6. Final verdict assembly
 */

import { distance } from 'fastest-levenshtein';
import { ChallengeAction, ChallengeType, VoicePhraseCriteria, VoiceRepeatCriteria } from './challenge-types';
import { BIOMETRIC_THRESHOLDS } from '@amhuman/shared';

// ──────────────────────────────────────────────────────────
// Known automation indicators
// ──────────────────────────────────────────────────────────

const AUTOMATION_BLOCKERS = [
    'webdriver',
    'phantomjs',
    'selenium',
    'puppeteer',
    'playwright',
    'headless',
] as const;

// ──────────────────────────────────────────────────────────
// Input shapes
// ──────────────────────────────────────────────────────────

export interface SubmittedChallengeResult {
    challengeId: string;
    passed: boolean;
    confidence: number;
    reactionTimeMs: number;
    completedInMs: number;
    detectionData: Record<string, unknown>;
}

export interface DeviceIntegrityInput {
    webgl: { score: number; renderer: string; vendor: string };
    automation: { score: number; flags: string[] };
    cameraSource: { score: number; deviceLabel: string; suspectedVirtual: boolean };
    feedAuthenticity: { score: number; avgFrameDiff: number; possibleStatic: boolean; possibleLoop: boolean };
    canvasRendering: { score: number; canvasReadable: boolean };
}

export interface LivenessSignalsInput {
    microMovement: { score: number; variance: number };
    reactionTime: { score: number; times: number[]; stdDev: number };
    depthParallax: { score: number; ratio: number };
    lightingGradient: { score: number; variance: number };
    avSync: { score: number; correlation: number };
}

export interface ValidateChallengeSessionParams {
    storedChallenges: ChallengeAction[];
    submittedResults: SubmittedChallengeResult[];
    deviceIntegrity: DeviceIntegrityInput;
    livenessSignals: LivenessSignalsInput;
    sessionExpiresAt: Date;
}

export interface ValidationVerdict {
    challengesPassed: number;
    challengeThresholdMet: boolean;
    livenessScore: number;
    livenessThresholdMet: boolean;
    integrityScore: number;
    integrityPassed: boolean;
}

export interface FailedStep {
    challengeId: string;
    reason: string;
    confidence?: number;
}

export interface ValidateChallengeSessionResult {
    passed: boolean;
    verdict: ValidationVerdict;
    failureReason?: string;
    failedSteps?: FailedStep[];
    marginNotes?: string;
}

// ──────────────────────────────────────────────────────────
// String similarity via Levenshtein distance
// ──────────────────────────────────────────────────────────

function computeStringSimilarity(a: string, b: string): number {
    const normA = a.toLowerCase().trim().replace(/\s+/g, ' ');
    const normB = b.toLowerCase().trim().replace(/\s+/g, ' ');
    if (normA === normB) return 1;
    const maxLen = Math.max(normA.length, normB.length);
    if (maxLen === 0) return 1;
    return 1 - distance(normA, normB) / maxLen;
}

// ──────────────────────────────────────────────────────────
// Device integrity weighted score
// ──────────────────────────────────────────────────────────

function computeIntegrityScore(integrity: DeviceIntegrityInput): {
    score: number;
    blockers: string[];
} {
    const weights = BIOMETRIC_THRESHOLDS.INTEGRITY_WEIGHTS;
    const blockers: string[] = [];

    // Hard blockers: known automation indicators
    const hasAutomation = integrity.automation.flags.some((flag) =>
        AUTOMATION_BLOCKERS.some((blocker) => flag.toLowerCase().includes(blocker)),
    );
    if (hasAutomation) {
        blockers.push('automation');
    }

    // A suspected virtual camera source is a hard blocker
    if (integrity.cameraSource.suspectedVirtual) {
        blockers.push('cameraSource');
    }

    // A looping feed is a hard blocker. Static detection (possibleStatic) is NOT
    // a hard blocker — real cameras with compression, low light, or slow refresh
    // can produce nearly identical consecutive frames. The low feedAuthenticity
    // score already penalises the weighted integrity score sufficiently.
    if (integrity.feedAuthenticity.possibleLoop) {
        blockers.push('feedAuthenticity');
    }

    const score =
        integrity.webgl.score * weights.webgl +
        integrity.automation.score * weights.automation +
        integrity.cameraSource.score * weights.cameraSource +
        integrity.feedAuthenticity.score * weights.feedAuthenticity +
        integrity.canvasRendering.score * weights.canvasRendering;

    return { score, blockers };
}

// ──────────────────────────────────────────────────────────
// Liveness weighted score
// ──────────────────────────────────────────────────────────

function computeLivenessScore(signals: LivenessSignalsInput): number {
    const weights = BIOMETRIC_THRESHOLDS.LIVENESS_WEIGHTS;
    return (
        signals.microMovement.score * weights.microMovement +
        signals.reactionTime.score * weights.reactionTime +
        signals.depthParallax.score * weights.depthParallax +
        signals.lightingGradient.score * weights.lightingGradient +
        signals.avSync.score * weights.avSync
    );
}

// ──────────────────────────────────────────────────────────
// Per-challenge result validation
// ──────────────────────────────────────────────────────────

function getVoiceTargetPhrase(action: ChallengeAction): string | null {
    if (action.type === ChallengeType.VOICE_PHRASE) {
        return (action.detectionCriteria as VoicePhraseCriteria).targetPhrase;
    }
    if (action.type === ChallengeType.VOICE_REPEAT) {
        return (action.detectionCriteria as VoiceRepeatCriteria).targetContent;
    }
    return null;
}

function getMinSimilarity(action: ChallengeAction): number {
    if (action.type === ChallengeType.VOICE_PHRASE) {
        return (action.detectionCriteria as VoicePhraseCriteria).minSimilarity;
    }
    if (action.type === ChallengeType.VOICE_REPEAT) {
        return (action.detectionCriteria as VoiceRepeatCriteria).minSimilarity;
    }
    return 0;
}

function isVoiceAction(action: ChallengeAction): boolean {
    return action.type === ChallengeType.VOICE_PHRASE || action.type === ChallengeType.VOICE_REPEAT;
}

// ──────────────────────────────────────────────────────────
// Sanity checks (return failure reasons, empty = OK)
// ──────────────────────────────────────────────────────────

function runSanityChecks(signals: LivenessSignalsInput): string[] {
    const failures: string[] = [];

    // Reaction times too consistent → bot
    if (signals.reactionTime.stdDev < BIOMETRIC_THRESHOLDS.REACTION_TIME_STD_DEV_MIN) {
        failures.push(
            `Reaction time std-dev ${signals.reactionTime.stdDev.toFixed(1)}ms below minimum ${BIOMETRIC_THRESHOLDS.REACTION_TIME_STD_DEV_MIN}ms (impossibly consistent)`,
        );
    }

    // Micro-movement variance too low → photo or static image
    if (signals.microMovement.variance < BIOMETRIC_THRESHOLDS.MICRO_MOVEMENT_VARIANCE_MIN) {
        failures.push(
            `Micro-movement variance ${signals.microMovement.variance.toFixed(6)} below minimum ${BIOMETRIC_THRESHOLDS.MICRO_MOVEMENT_VARIANCE_MIN} (impossibly still)`,
        );
    }

    // Depth parallax ratio exactly 1.0 → flat image (no 3D depth)
    // Check if ratio is within 0.001 of exactly 1.0
    if (Math.abs(signals.depthParallax.ratio - 1.0) < 0.001) {
        failures.push(
            `Depth parallax ratio ${signals.depthParallax.ratio.toFixed(4)} is effectively 1.0 (no 3D depth detected)`,
        );
    }

    return failures;
}

// ──────────────────────────────────────────────────────────
// Early return helper for failed verdicts
// ──────────────────────────────────────────────────────────

function earlyFail(failureReason: string, marginNotes: string, integrityScore = 0): ValidateChallengeSessionResult {
    return {
        passed: false,
        verdict: {
            challengesPassed: 0,
            challengeThresholdMet: false,
            livenessScore: 0,
            livenessThresholdMet: false,
            integrityScore,
            integrityPassed: integrityScore >= BIOMETRIC_THRESHOLDS.INTEGRITY_SCORE_MIN,
        },
        failureReason,
        marginNotes,
    };
}

// ──────────────────────────────────────────────────────────
// Main validation function
// ──────────────────────────────────────────────────────────

/**
 * Validate a submitted biometric challenge session against stored data.
 *
 * Returns a structured result with a pass/fail verdict and detailed
 * breakdown for logging and debugging.
 */
export function validateChallengeSession(
    params: ValidateChallengeSessionParams,
): ValidateChallengeSessionResult {
    const {
        storedChallenges,
        submittedResults,
        deviceIntegrity,
        livenessSignals,
        sessionExpiresAt,
    } = params;

    // ── Step 1: Session expiry ─────────────────────────────
    if (new Date() > sessionExpiresAt) {
        return earlyFail('expired', 'The challenge session expired before results were submitted.');
    }

    // ── Step 2: Challenge completeness ────────────────────
    const expectedCount = storedChallenges.length;
    if (submittedResults.length !== expectedCount) {
        return earlyFail(
            'incomplete_submission',
            `Expected ${expectedCount} challenge results, received ${submittedResults.length}.`,
        );
    }

    // Verify challenge IDs match IN ORDER (spec requirement: client cannot reorder)
    for (let i = 0; i < expectedCount; i++) {
        if (submittedResults[i]!.challengeId !== storedChallenges[i]!.id) {
            return earlyFail(
                'challenge_order_mismatch',
                `Challenge at position ${i}: expected "${storedChallenges[i]!.id}", got "${submittedResults[i]!.challengeId}".`,
            );
        }
    }

    // Check for duplicate challenge IDs in submission
    const submittedIdSet = new Set(submittedResults.map((r) => r.challengeId));
    if (submittedIdSet.size !== submittedResults.length) {
        return earlyFail(
            'duplicate_challenge_ids',
            'Duplicate challenge IDs detected in submission.',
        );
    }

    // ── Step 3: Device integrity ───────────────────────────
    const { score: integrityScore, blockers } = computeIntegrityScore(deviceIntegrity);

    if (blockers.length > 0) {
        return earlyFail(
            'integrity-failed',
            `Device integrity hard-blockers triggered: ${blockers.join(', ')}. Score: ${integrityScore.toFixed(2)}.`,
            integrityScore,
        );
    }

    const integrityPassed = integrityScore >= BIOMETRIC_THRESHOLDS.INTEGRITY_SCORE_MIN;

    if (!integrityPassed) {
        return earlyFail(
            'integrity-failed',
            `Device integrity score ${integrityScore.toFixed(2)} below minimum ${BIOMETRIC_THRESHOLDS.INTEGRITY_SCORE_MIN}.`,
            integrityScore,
        );
    }

    // ── Step 4: Challenge pass rate ────────────────────────
    const failedSteps: FailedStep[] = [];
    let challengesPassed = 0;

    for (let i = 0; i < storedChallenges.length; i++) {
        const stored = storedChallenges[i]!;
        const result = submittedResults[i]!;

        // Confidence must meet the minimum threshold
        if (result.confidence < BIOMETRIC_THRESHOLDS.CHALLENGE_CONFIDENCE_MIN) {
            failedSteps.push({
                challengeId: result.challengeId,
                reason: `confidence-below-threshold`,
                confidence: result.confidence,
            });
            continue;
        }

        // Client must report as passed
        if (!result.passed) {
            failedSteps.push({
                challengeId: result.challengeId,
                reason: 'client-reported-failure',
                confidence: result.confidence,
            });
            continue;
        }

        // For voice challenges: additionally validate transcript similarity
        if (isVoiceAction(stored)) {
            const targetPhrase = getVoiceTargetPhrase(stored);
            const minSimilarity = getMinSimilarity(stored);
            const transcript = result.detectionData['transcript'];

            if (targetPhrase !== null && typeof transcript === 'string') {
                const similarity = computeStringSimilarity(targetPhrase, transcript);
                if (similarity < minSimilarity) {
                    failedSteps.push({
                        challengeId: result.challengeId,
                        reason: `voice-transcript-mismatch`,
                        confidence: result.confidence,
                    });
                    continue;
                }
            } else if (targetPhrase !== null) {
                // Voice challenge with no transcript → fail
                failedSteps.push({
                    challengeId: result.challengeId,
                    reason: 'voice-no-transcript',
                    confidence: result.confidence,
                });
                continue;
            }
        }

        challengesPassed++;
    }

    const challengeThresholdMet = challengesPassed >= BIOMETRIC_THRESHOLDS.CHALLENGES_REQUIRED;

    // ── Step 5: Liveness score + sanity checks ────────────
    const livenessScore = computeLivenessScore(livenessSignals);
    const livenessThresholdMet = livenessScore >= BIOMETRIC_THRESHOLDS.LIVENESS_SCORE_MIN;

    // Sanity checks are HARD FAILS per D1 spec
    const sanityFailures = runSanityChecks(livenessSignals);
    const sanityCheckPassed = sanityFailures.length === 0;

    // ── Step 6: Final verdict ──────────────────────────────
    const passed = integrityPassed && challengeThresholdMet && livenessThresholdMet && sanityCheckPassed;

    const failureReasons: string[] = [];
    if (!challengeThresholdMet) {
        failureReasons.push(`insufficient-challenges`);
    }
    if (!livenessThresholdMet) {
        failureReasons.push(`liveness-too-low`);
    }
    if (!sanityCheckPassed) {
        failureReasons.push('sanity-check-failed');
    }

    const marginNotesParts: string[] = [];
    if (!livenessThresholdMet) {
        marginNotesParts.push(`Liveness score was ${livenessScore.toFixed(2)}.`);
    }
    marginNotesParts.push(...sanityFailures);

    const validationResult: ValidateChallengeSessionResult = {
        passed,
        verdict: {
            challengesPassed,
            challengeThresholdMet,
            livenessScore,
            livenessThresholdMet,
            integrityScore,
            integrityPassed,
        },
    };

    if (!passed) {
        validationResult.failureReason = failureReasons.join('; ');
    }

    if (failedSteps.length > 0) {
        validationResult.failedSteps = failedSteps;
    }

    if (marginNotesParts.length > 0) {
        validationResult.marginNotes = marginNotesParts.join(' ');
    }

    return validationResult;
}
