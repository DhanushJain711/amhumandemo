// Types
export type {
    FaceEmbedding,
    VoiceEmbedding,
    PalmEmbedding,
    LivenessStepResult,
    LivenessResult,
    ChallengePrompt,
    DeviceSensorData,
} from './types';

// Challenge Types (canonical)
export {
    ChallengeType,
} from './challenge-types';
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
    HumanityTest,
    LivenessSignalResult,
    LivenessAnalysis,
    IntegrityCheckResult,
    IntegrityResult,
    HumanityVerdict,
} from './challenge-types';

// Challenge Pool
export { CHALLENGE_POOL, generatePhrase } from './challenge-pool';

// Challenge Generator
export { generateHumanityTest } from './challenge-generator';

// Challenge Validator
export { validateChallengeSession } from './challenge-validator';

// Hashing
export {
    hashEmbedding,
    computeLSH,
    compareLSH,
    hashEmbeddingSHA256,
    combineModalityHashes,
    getHyperplaneCacheSize,
    getHyperplaneCacheDimensions,
} from './hashing';
export {
    checkDuplicate,
} from './dedup';
export type {
    DedupEntry,
    DeduplicationResult,
} from './dedup';
export {
    hashEmbeddingClient,
    computeLSHClient,
    generateSaltClient,
} from './hashing-browser';

// Provider Stubs
export {
    detectFaceLiveness,
    extractVoiceEmbedding,
    extractPalmEmbedding,
    verifyDeviceAttestation,
    analyzeSensorData,
} from './providers';
