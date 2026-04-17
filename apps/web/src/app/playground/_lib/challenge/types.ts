/**
 * Challenge System Types — Re-export shim
 *
 * The canonical source of truth is now @amhuman/biometrics.
 * This file exists only to preserve existing import paths within the playground.
 */

// Re-export from shared biometrics package (canonical source)
export {
    ChallengeType,
} from '@amhuman/biometrics';
export type {
    FaceMovementCriteria,
    FaceExpressionCriteria,
    HandGestureCriteria,
    VoicePhraseCriteria,
    VoiceRepeatCriteria,
    DeviceTiltCriteria,
    CrossModalCriteria,
    DetectionCriteria,
    ChallengeAction,
    ChallengeSequence,
    ChallengeResult,
    ChallengeSessionResult,
} from '@amhuman/biometrics';
