import { FACE_ACTIONS, VOICE_PHRASES, PALM_ACTIONS } from '@amhuman/shared';
import type { ChallengePrompt } from './types';

/**
 * Human-readable instruction templates for each challenge type.
 */
const FACE_INSTRUCTIONS: Record<string, string> = {
    turn_head_left: 'Slowly turn your head to the left',
    turn_head_right: 'Slowly turn your head to the right',
    look_up: 'Look upward',
    look_down: 'Look downward',
    blink_twice: 'Blink twice slowly',
    smile: 'Smile naturally',
    raise_eyebrows: 'Raise your eyebrows',
    nod_yes: 'Nod your head yes',
    shake_no: 'Shake your head no',
    close_eyes: 'Close your eyes for 2 seconds',
};

const PALM_INSTRUCTIONS: Record<string, string> = {
    show_palm: 'Hold your palm flat facing the camera',
    spread_fingers: 'Spread your fingers wide',
    make_fist: 'Make a fist and then open your hand',
    bend_index_finger: 'Bend your index finger',
    wave: 'Wave your hand slowly',
};

/**
 * Generate a randomized multi-modal biometric challenge session.
 *
 * Produces 3-5 challenge prompts across face, voice, and palm modalities.
 * The challenge space is effectively unbounded — making it extremely difficult
 * for pre-generated deepfakes to match the exact sequence.
 *
 * @param options - Configuration for challenge generation
 * @returns Array of challenge prompts in execution order
 */
export function generateRandomChallenge(options?: {
    /** Include face challenges (default: true) */
    includeFace?: boolean;
    /** Include voice challenges (default: true) */
    includeVoice?: boolean;
    /** Include palm challenges (default: true) */
    includePalm?: boolean;
    /** Minimum number of challenges (default: 3) */
    minChallenges?: number;
    /** Maximum number of challenges (default: 5) */
    maxChallenges?: number;
    /** Timeout per step in seconds (default: 15) */
    stepTimeoutSeconds?: number;
}): ChallengePrompt[] {
    const {
        includeFace = true,
        includeVoice = true,
        includePalm = true,
        minChallenges = 3,
        maxChallenges = 5,
        stepTimeoutSeconds = 15,
    } = options ?? {};

    const challenges: ChallengePrompt[] = [];

    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;

    // Always include at least one face challenge
    if (includeFace) {
        const action = pick(FACE_ACTIONS);
        challenges.push({
            type: 'face',
            action,
            instruction: FACE_INSTRUCTIONS[action] ?? action,
            timeoutSeconds: stepTimeoutSeconds,
        });
    }

    // Always include a voice challenge
    if (includeVoice) {
        const phrase = pick(VOICE_PHRASES);
        challenges.push({
            type: 'voice',
            action: `say_"${phrase}"`,
            instruction: `Say the word: "${phrase}"`,
            timeoutSeconds: stepTimeoutSeconds,
        });
    }

    // Include a palm challenge
    if (includePalm) {
        const action = pick(PALM_ACTIONS);
        challenges.push({
            type: 'palm',
            action,
            instruction: PALM_INSTRUCTIONS[action] ?? action,
            timeoutSeconds: stepTimeoutSeconds,
        });
    }

    // Add additional random challenges up to maxChallenges
    const targetCount =
        minChallenges + Math.floor(Math.random() * (maxChallenges - minChallenges + 1));

    while (challenges.length < targetCount) {
        const modality = pick(['face', 'voice', 'palm'] as const);
        if (modality === 'face' && includeFace) {
            const action = pick(FACE_ACTIONS);
            challenges.push({
                type: 'face',
                action,
                instruction: FACE_INSTRUCTIONS[action] ?? action,
                timeoutSeconds: stepTimeoutSeconds,
            });
        } else if (modality === 'voice' && includeVoice) {
            const phrase = pick(VOICE_PHRASES);
            challenges.push({
                type: 'voice',
                action: `say_"${phrase}"`,
                instruction: `Say the word: "${phrase}"`,
                timeoutSeconds: stepTimeoutSeconds,
            });
        } else if (modality === 'palm' && includePalm) {
            const action = pick(PALM_ACTIONS);
            challenges.push({
                type: 'palm',
                action,
                instruction: PALM_INSTRUCTIONS[action] ?? action,
                timeoutSeconds: stepTimeoutSeconds,
            });
        }
    }

    // Shuffle the order for unpredictability
    for (let i = challenges.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [challenges[i], challenges[j]] = [challenges[j]!, challenges[i]!];
    }

    return challenges;
}
