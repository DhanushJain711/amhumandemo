// Types
export type {
    HumanityTest,
    LivenessSignalResult,
    LivenessAnalysis,
    HumanityVerdict,
    LivenessScorerInputs,
    UseLivenessScorerReturn,
    IntegrityCheckResult,
    IntegrityResult,
} from './types';

// Config generator
export { generateHumanityTest } from './humanity-test-config';

// Liveness scorer
export { useLivenessScorer } from './liveness-scorer';

// Scoring
export { computeVerdict } from './scoring';

// Device integrity
export { useDeviceIntegrity } from './device-integrity';
export type { UseDeviceIntegrityReturn } from './device-integrity';
