/**
 * Challenge module barrel export.
 *
 * Re-exports every public symbol from the challenge pipeline so consumers
 * can import from a single path:
 *
 *   import { useChallengeSession, ChallengeSessionUI, ChallengeType } from './_lib/challenge';
 */

// Types
export {
    ChallengeType,
    type ChallengeAction,
    type ChallengeSequence,
    type ChallengeResult,
    type ChallengeSessionResult,
    type DetectionCriteria,
    type FaceMovementCriteria,
    type FaceExpressionCriteria,
    type HandGestureCriteria,
    type VoicePhraseCriteria,
    type VoiceRepeatCriteria,
    type DeviceTiltCriteria,
    type CrossModalCriteria,
} from './types';

// Session hook
export {
    useChallengeSession,
    ACTIVE_POOL,
    type SessionPhase,
    type ChallengeSessionInputs,
    type ChallengeSessionOptions,
    type UseChallengeSessionReturn,
} from './use-challenge-session';

export {
    useBiometricCapture,
    type BiometricSamples,
    type VoiceRecorderControls,
} from './biometric-capture';

// Session UI
export { ChallengeSessionUI } from './challenge-session-ui';

// Sequence generation
export {
    generateChallengeSequence,
    type SequenceGeneratorOptions,
} from './sequence-generator';

// Challenge pool
export { CHALLENGE_POOL, generatePhrase } from './challenge-pool';

// Cross-modal detector
export {
    useCrossModalDetector,
    type CrossModalDetectorDebug,
    type UseCrossModalDetectorReturn,
} from './detectors/cross-modal-detector';
