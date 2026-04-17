'use client';

/**
 * Re-export shim — the canonical implementation lives in lib/biometrics/detectors/.
 */

export {
    useCrossModalDetector,
    type CrossModalDetectorDebug,
    type UseCrossModalDetectorReturn,
} from '@/lib/biometrics/detectors/cross-modal-detector';
