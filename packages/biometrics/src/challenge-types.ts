/**
 * Challenge System Types
 *
 * Canonical types for the multi-modal biometric liveness challenge pipeline.
 * Ported from apps/web/src/app/playground/_lib/challenge/types.ts and
 * apps/web/src/app/playground/_lib/humanity-test/types.ts so that the
 * API and web app share a single source of truth via @amhuman/biometrics.
 *
 * Note: LivenessScorerInputs and UseLivenessScorerReturn are intentionally
 * omitted — they carry HTMLVideoElement dependencies and belong in the web app.
 */

// ──────────────────────────────────────────────────────────
// Challenge type enum
// ──────────────────────────────────────────────────────────

export enum ChallengeType {
    FACE_MOVEMENT = 'FACE_MOVEMENT',
    FACE_EXPRESSION = 'FACE_EXPRESSION',
    HAND_GESTURE = 'HAND_GESTURE',
    VOICE_PHRASE = 'VOICE_PHRASE',
    VOICE_REPEAT = 'VOICE_REPEAT',
    DEVICE_TILT = 'DEVICE_TILT',
    CROSS_MODAL = 'CROSS_MODAL',
}

// ──────────────────────────────────────────────────────────
// Per-type detection criteria
// ──────────────────────────────────────────────────────────

export interface FaceMovementCriteria {
    direction: 'left' | 'right' | 'up' | 'down' | 'nod';
    minAngleDegrees: number;
}

export interface FaceExpressionCriteria {
    expression: 'smile' | 'eyebrows_raised' | 'mouth_open' | 'right_wink';
    minConfidence: number;
}

export interface HandGestureCriteria {
    gesture: 'open_palm' | 'peace' | 'thumbs_up';
    requiredHand: 'left' | 'right' | 'either';
}

export interface VoicePhraseCriteria {
    targetPhrase: string;
    minSimilarity: number;
}

export interface VoiceRepeatCriteria {
    generator: 'digits' | 'word';
    /** Populated at sequence-generation time by generatePhrase() */
    targetContent: string;
    minSimilarity: number;
}

export interface DeviceTiltCriteria {
    direction: 'left' | 'right' | 'forward';
    minAngleDegrees: number;
}

export interface CrossModalCriteria {
    gesture: 'cover_left_eye' | 'cover_right_eye' | 'touch_nose' | 'hand_near_face';
    requiredHand: 'left' | 'right' | 'either';
    /** Normalized distance threshold for proximity detection (0-1 range, fraction of frame). */
    proximityThreshold: number;
}

/** Union of all possible detection criteria shapes */
export type DetectionCriteria =
    | FaceMovementCriteria
    | FaceExpressionCriteria
    | HandGestureCriteria
    | VoicePhraseCriteria
    | VoiceRepeatCriteria
    | DeviceTiltCriteria
    | CrossModalCriteria;

// ──────────────────────────────────────────────────────────
// Action and sequence shapes
// ──────────────────────────────────────────────────────────

export interface ChallengeAction {
    /** Stable identifier — used to de-duplicate picks from the pool */
    id: string;
    type: ChallengeType;
    /** Human-readable instruction shown to the user */
    instruction: string;
    /** Per-action time budget in seconds */
    timeLimit: number;
    detectionCriteria: DetectionCriteria;
}

export interface ChallengeSequence {
    /** Unique sequence identifier — format: `seq_{timestamp36}_{random6}` */
    id: string;
    actions: ChallengeAction[];
    /** Sum of all action timeLimits */
    totalTimeLimit: number;
    /** Unix timestamp (ms) when the sequence was created */
    createdAt: number;
}

// ──────────────────────────────────────────────────────────
// Result shapes
// ──────────────────────────────────────────────────────────

export interface ChallengeResult {
    actionId: string;
    passed: boolean;
    /** Detection confidence for the passing event (0-1) */
    confidence: number;
    /** Unix timestamp (ms) when the action evaluation began */
    startedAt: number;
    /** Unix timestamp (ms) when the action completed, or null if still in progress */
    completedAt: number | null;
    /** Raw detection data from the underlying sensor/model — shape varies per ChallengeType */
    detectionData: Record<string, unknown>;
}

export interface ChallengeSessionResult {
    sequenceId: string;
    results: ChallengeResult[];
    /** True only when every action in the sequence passed */
    overallPassed: boolean;
    /** Unix timestamp (ms) when the full session finished */
    completedAt: number;
}

// ──────────────────────────────────────────────────────────
// Humanity Test types (ported from humanity-test/types.ts)
// ──────────────────────────────────────────────────────────

export interface HumanityTest {
    /** Unique test ID — format: `ht_{timestamp36}_{random6}` */
    id: string;
    /** Exactly 6 challenge actions, pre-ordered with constraints applied */
    challenges: ChallengeAction[];
    /** Count of each modality in the test for display purposes */
    modalityBreakdown: Record<string, number>;
    /** Unix timestamp (ms) when the test was generated */
    createdAt: number;
}

export interface LivenessSignalResult {
    name: string;
    weight: number;
    /** Normalized score 0-1 */
    score: number;
    /** The underlying metric before normalization */
    rawValue: number;
    /** Human-readable flag if suspicious, null if OK */
    flag: string | null;
}

export interface LivenessAnalysis {
    /** Weighted average of all signal scores, 0-1 */
    overallScore: number;
    signals: {
        microMovement: { score: number; variance: number };
        reactionTime: { score: number; times: number[]; stdDev: number };
        depthParallax: { score: number; ratio: number | null };
        lightingGradient: { score: number; variance: number };
        avSync: { score: number; correlation: number | null };
    };
    /** Human-readable warning flags */
    flags: string[];
}

export interface IntegrityCheckResult {
    /** Check name (e.g. 'webglRenderer', 'automation') */
    name: string;
    /** Normalized score 0-1 */
    score: number;
    /** Whether this individual check passed */
    passed: boolean;
    /** Whether failing this check should block the entire test */
    isBlocker: boolean;
    /** Human-readable description of the result */
    detail: string;
    /** Raw data for debugging */
    rawData: Record<string, unknown>;
}

export interface IntegrityResult {
    /** Whether the device passed all integrity checks */
    passed: boolean;
    /** Weighted average of soft scores, 0-1 */
    overallScore: number;
    /** Individual check results */
    checks: IntegrityCheckResult[];
    /** Check names that are hard blockers and failed */
    blockers: string[];
    /** Check names that scored low but are not blockers */
    warnings: string[];
    /** How long the integrity checks took in ms */
    durationMs: number;
}

export interface HumanityVerdict {
    passed: boolean;
    challengesPassed: number;
    challengeThresholdMet: boolean;
    livenessScore: number;
    livenessThresholdMet: boolean;
    failureReason: 'insufficient-challenges' | 'liveness-too-low' | 'both' | 'integrity-failed' | null;
    marginNotes: string;
    integrityResult: IntegrityResult | null;
}
