'use client';

/**
 * Barrel export for all biometric challenge detector hooks.
 * Consumed by use-challenge-session.ts.
 */

export {
    useFaceChallengeDetector,
} from './face-detector';

export {
    useHandChallengeDetector,
} from './hand-detector';

export {
    useVoiceChallengeDetector,
} from './voice-detector';

export {
    useCrossModalDetector,
    type CrossModalDetectorDebug,
    type UseCrossModalDetectorReturn,
} from './cross-modal-detector';
