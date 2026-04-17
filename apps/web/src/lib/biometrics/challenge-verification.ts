'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceMeshResults } from './face-mesh';
import type { GestureType } from './hand-tracking';
import type { ChallengeState } from './speech-recognition-hook';

export type ChallengeAction =
    | 'head_left'
    | 'head_right'
    | 'smile'
    | 'say_phrase'
    | 'open_palm';

export interface VerificationState {
    passed: boolean;
    progress: number;
    feedback: string;
}

const HOLD_DURATION_MS = 800;

/**
 * Verifies "turn head left" by checking if the nose tip has moved
 * significantly to the right in normalized coords (mirrored camera).
 * We track the baseline nose position when the face is first detected
 * and require a sustained displacement.
 */
export function useFaceChallenge(
    action: 'head_left' | 'head_right' | 'smile',
    faceResults: FaceMeshResults | null,
): VerificationState {
    const [passed, setPassed] = useState(false);
    const [progress, setProgress] = useState(0);
    const [feedback, setFeedback] = useState('Position your face in the frame');

    const baselineRef = useRef<number | null>(null);
    const holdStartRef = useRef<number | null>(null);
    const passedRef = useRef(false);

    useEffect(() => {
        if (passedRef.current || !faceResults || faceResults.faceCount === 0) {
            if (!faceResults || faceResults.faceCount === 0) {
                setFeedback('Position your face in the frame');
                setProgress(0);
                baselineRef.current = null;
                holdStartRef.current = null;
            }
            return;
        }

        if (action === 'smile') {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const bs = (faceResults as any).blendshapes as { mouthSmileLeft: number; mouthSmileRight: number } | undefined;
            if (!bs) {
                setFeedback('Look at the camera');
                return;
            }

            const smileScore = (bs.mouthSmileLeft + bs.mouthSmileRight) / 2;

            if (smileScore >= 0.45) {
                if (!holdStartRef.current) holdStartRef.current = Date.now();
                const elapsed = Date.now() - holdStartRef.current;
                const p = Math.min(elapsed / HOLD_DURATION_MS, 1);
                setProgress(p);
                setFeedback('Hold that smile...');

                if (p >= 1) {
                    passedRef.current = true;
                    setPassed(true);
                    setFeedback('Smile detected!');
                }
            } else {
                holdStartRef.current = null;
                setProgress(0);
                setFeedback(smileScore > 0.2 ? 'Almost — smile a bit wider' : 'Smile at the camera');
            }
            return;
        }

        // Head turn logic
        const noseTip = faceResults.landmarks.noseTip;
        if (!noseTip) return;

        if (baselineRef.current === null) {
            baselineRef.current = noseTip.x;
            setFeedback('Look straight at the camera first');
            return;
        }

        const displacement = noseTip.x - baselineRef.current;
        // In mirrored video: moving head left moves nose tip to the right (higher x)
        const threshold = 0.08;
        const isCorrectDirection =
            action === 'head_left' ? displacement > threshold :
            action === 'head_right' ? displacement < -threshold :
            false;

        if (isCorrectDirection) {
            if (!holdStartRef.current) holdStartRef.current = Date.now();
            const elapsed = Date.now() - holdStartRef.current;
            const p = Math.min(elapsed / HOLD_DURATION_MS, 1);
            setProgress(p);
            setFeedback('Hold...');

            if (p >= 1) {
                passedRef.current = true;
                setPassed(true);
                setFeedback(action === 'head_left' ? 'Head turn detected!' : 'Head turn detected!');
            }
        } else {
            holdStartRef.current = null;
            const dir = action === 'head_left' ? 'left' : 'right';
            const currentDisp = Math.abs(displacement);
            if (currentDisp > threshold * 0.3) {
                setProgress(Math.min(currentDisp / threshold, 0.8));
                setFeedback(`Keep turning ${dir}...`);
            } else {
                setProgress(0);
                setFeedback(`Turn your head to the ${dir}`);
            }
        }
    }, [action, faceResults]);

    return { passed, progress, feedback };
}

/**
 * Verifies voice challenges by checking the speech recognition challenge state.
 */
export function useVoiceChallenge(
    challenge: ChallengeState | null,
): VerificationState {
    const [passed, setPassed] = useState(false);
    const passedRef = useRef(false);

    useEffect(() => {
        if (passedRef.current) return;
        if (challenge?.matched) {
            passedRef.current = true;
            setPassed(true);
        }
    }, [challenge]);

    const progress = challenge ? challenge.similarity : 0;
    const feedback = passed
        ? 'Phrase matched!'
        : challenge?.matched === false && challenge.similarity > 0
            ? `Listening... (${Math.round(challenge.similarity * 100)}% match)`
            : 'Speak the phrase shown above';

    return { passed, progress, feedback };
}

/**
 * Verifies "show open palm" by checking gesture detection holds for a duration.
 */
export function usePalmChallenge(
    gesture: GestureType,
    positionFeedback: string,
    handDetected: boolean,
): VerificationState {
    const [passed, setPassed] = useState(false);
    const [progress, setProgress] = useState(0);

    const holdStartRef = useRef<number | null>(null);
    const passedRef = useRef(false);

    const getFeedback = useCallback((): string => {
        if (passed) return 'Open palm detected!';
        if (!handDetected) return 'Show your hand to the camera';
        if (positionFeedback !== 'Hand positioned correctly') return positionFeedback;
        if (gesture === 'open_palm') return 'Hold your palm open...';
        return 'Open your palm with fingers spread';
    }, [passed, handDetected, positionFeedback, gesture]);

    useEffect(() => {
        if (passedRef.current) return;

        if (gesture === 'open_palm' && handDetected) {
            if (!holdStartRef.current) holdStartRef.current = Date.now();
            const elapsed = Date.now() - holdStartRef.current;
            const p = Math.min(elapsed / (HOLD_DURATION_MS * 1.5), 1);
            setProgress(p);

            if (p >= 1) {
                passedRef.current = true;
                setPassed(true);
            }
        } else {
            holdStartRef.current = null;
            setProgress(0);
        }
    }, [gesture, handDetected]);

    return { passed, progress, feedback: getFeedback() };
}
