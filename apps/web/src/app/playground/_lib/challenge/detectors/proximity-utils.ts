'use client';

export {
    TOUCH_NOSE_THRESHOLD,
    COVER_EYE_THRESHOLD,
    HAND_NEAR_FACE_THRESHOLD,
    COVER_EYE_LATERALITY_RATIO,
    detectTouchNose,
    detectCoverLeftEye,
    detectCoverRightEye,
    detectHandNearFace,
} from '@/lib/biometrics/detectors/proximity-utils';
export type {
    FaceLandmarkData,
    DetectResult,
} from '@/lib/biometrics/detectors/proximity-utils';
