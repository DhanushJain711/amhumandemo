/**
 * Challenge Pool
 *
 * Defines the static pool of 19 ChallengeActions that the sequence generator
 * draws from, plus the generatePhrase() helper that produces randomized voice
 * content at sequence-generation time.
 *
 * VOICE_REPEAT actions in this pool have empty targetContent — the sequence
 * generator hydrates them with a fresh generatePhrase() call before returning
 * a HumanityTest so every session gets a unique prompt.
 *
 * Ported from apps/web/src/app/playground/_lib/challenge/challenge-pool.ts.
 */

import { ChallengeAction, ChallengeType, CrossModalCriteria } from './challenge-types';

// ──────────────────────────────────────────────────────────
// Word lists
// ──────────────────────────────────────────────────────────

const PHRASE_WORDS = [
    'telescope', 'mountain', 'butterfly', 'crystal', 'thunder',
    'ocean', 'silver', 'golden', 'purple', 'velvet',
    'cosmic', 'frozen', 'marble', 'silent', 'orange',
] as const;

const RANDOM_WORDS = [
    'elephant', 'horizon', 'cascade', 'lantern', 'prism',
    'compass', 'feather', 'granite', 'dolphin', 'crimson',
] as const;

// ──────────────────────────────────────────────────────────
// Phrase generator
// ──────────────────────────────────────────────────────────

/**
 * Generate random voice content for a challenge prompt.
 *
 * - 'phrase'  → two distinct words from PHRASE_WORDS, space-separated
 * - 'digits'  → four single digits (0-9), space-separated
 * - 'word'    → one word from RANDOM_WORDS
 */
export function generatePhrase(kind: 'phrase' | 'digits' | 'word'): string {
    if (kind === 'digits') {
        return Array.from({ length: 4 }, () => String(Math.floor(Math.random() * 10))).join(' ');
    }

    if (kind === 'word') {
        return RANDOM_WORDS[Math.floor(Math.random() * RANDOM_WORDS.length)]!;
    }

    // 'phrase': pick two distinct words
    const firstIdx = Math.floor(Math.random() * PHRASE_WORDS.length);
    let secondIdx = Math.floor(Math.random() * (PHRASE_WORDS.length - 1));
    // Shift to avoid duplicate index
    if (secondIdx >= firstIdx) secondIdx++;
    return `${PHRASE_WORDS[firstIdx]} ${PHRASE_WORDS[secondIdx]}`;
}

// ──────────────────────────────────────────────────────────
// Static challenge pool (19 actions)
// ──────────────────────────────────────────────────────────

/**
 * Full pool of ChallengeActions.
 *
 * Composition:
 *   - 5 face movements   (FACE_MOVEMENT)
 *   - 4 face expressions (FACE_EXPRESSION)
 *   - 3 hand gestures    (HAND_GESTURE)
 *   - 1 voice phrase     (VOICE_PHRASE)
 *   - 2 voice repeats    (VOICE_REPEAT) — targetContent hydrated at generation time
 *   - 1 device tilt      (DEVICE_TILT)
 *   - 4 cross-modal      (CROSS_MODAL)
 */
export const CHALLENGE_POOL: readonly ChallengeAction[] = [
    // ── Face movements ────────────────────────────────────
    {
        id: 'face-move-left',
        type: ChallengeType.FACE_MOVEMENT,
        instruction: 'Turn your head to the left',
        timeLimit: 4,
        detectionCriteria: {
            direction: 'left',
            minAngleDegrees: 15,
        },
    },
    {
        id: 'face-move-right',
        type: ChallengeType.FACE_MOVEMENT,
        instruction: 'Turn your head to the right',
        timeLimit: 4,
        detectionCriteria: {
            direction: 'right',
            minAngleDegrees: 15,
        },
    },
    {
        id: 'face-move-up',
        type: ChallengeType.FACE_MOVEMENT,
        instruction: 'Tilt your head up',
        timeLimit: 4,
        detectionCriteria: {
            direction: 'up',
            minAngleDegrees: 10,
        },
    },
    {
        id: 'face-move-down',
        type: ChallengeType.FACE_MOVEMENT,
        instruction: 'Tilt your head down',
        timeLimit: 4,
        detectionCriteria: {
            direction: 'down',
            minAngleDegrees: 10,
        },
    },
    {
        id: 'face-move-nod',
        type: ChallengeType.FACE_MOVEMENT,
        instruction: 'Nod your head slowly',
        timeLimit: 5,
        detectionCriteria: {
            direction: 'nod',
            minAngleDegrees: 20,
        },
    },

    // ── Face expressions ──────────────────────────────────
    {
        id: 'face-expr-smile',
        type: ChallengeType.FACE_EXPRESSION,
        instruction: 'Give a natural smile',
        timeLimit: 3,
        detectionCriteria: {
            expression: 'smile',
            minConfidence: 0.65,
        },
    },
    {
        id: 'face-expr-eyebrows',
        type: ChallengeType.FACE_EXPRESSION,
        instruction: 'Raise your eyebrows',
        timeLimit: 3,
        detectionCriteria: {
            expression: 'eyebrows_raised',
            minConfidence: 0.60,
        },
    },
    {
        id: 'face-expr-mouth-open',
        type: ChallengeType.FACE_EXPRESSION,
        instruction: 'Open your mouth wide',
        timeLimit: 4,
        detectionCriteria: {
            expression: 'mouth_open',
            minConfidence: 0.70,
        },
    },

    // ── Hand gestures ─────────────────────────────────────
    {
        id: 'hand-open-palm',
        type: ChallengeType.HAND_GESTURE,
        instruction: 'Show an open palm to the camera',
        timeLimit: 4,
        detectionCriteria: {
            gesture: 'open_palm',
            requiredHand: 'either',
        },
    },
    {
        id: 'hand-peace',
        type: ChallengeType.HAND_GESTURE,
        instruction: 'Make a peace sign',
        timeLimit: 4,
        detectionCriteria: {
            gesture: 'peace',
            requiredHand: 'either',
        },
    },
    {
        id: 'hand-thumbs-up',
        type: ChallengeType.HAND_GESTURE,
        instruction: 'Give a thumbs up',
        timeLimit: 4,
        detectionCriteria: {
            gesture: 'thumbs_up',
            requiredHand: 'either',
        },
    },

    // ── Voice phrase ──────────────────────────────────────
    {
        id: 'voice-phrase-crystal-thunder',
        type: ChallengeType.VOICE_PHRASE,
        instruction: 'Say the phrase: "crystal thunder"',
        timeLimit: 5,
        detectionCriteria: {
            targetPhrase: 'crystal thunder',
            minSimilarity: 0.8,
        },
    },

    // ── Voice repeats (targetContent hydrated at generation time) ──
    {
        id: 'voice-repeat-digits',
        type: ChallengeType.VOICE_REPEAT,
        instruction: 'Repeat the digits shown on screen',
        timeLimit: 5,
        detectionCriteria: {
            generator: 'digits',
            targetContent: '',
            minSimilarity: 0.75,
        },
    },
    {
        id: 'voice-repeat-word',
        type: ChallengeType.VOICE_REPEAT,
        instruction: 'Say the word shown on screen',
        timeLimit: 4,
        detectionCriteria: {
            generator: 'word',
            targetContent: '',
            minSimilarity: 0.8,
        },
    },

    // ── Device tilt ───────────────────────────────────────
    {
        id: 'device-tilt-left',
        type: ChallengeType.DEVICE_TILT,
        instruction: 'Tilt your device to the left',
        timeLimit: 4,
        detectionCriteria: {
            direction: 'left',
            minAngleDegrees: 25,
        },
    },

    // ── Cross-modal gestures ──────────────────────────────
    {
        id: 'cross-cover-left-eye',
        type: ChallengeType.CROSS_MODAL,
        instruction: 'Cover your left eye with your hand',
        timeLimit: 8,
        detectionCriteria: {
            gesture: 'cover_left_eye',
            requiredHand: 'either',
            proximityThreshold: 0.055,
        } as CrossModalCriteria,
    },
    {
        id: 'cross-cover-right-eye',
        type: ChallengeType.CROSS_MODAL,
        instruction: 'Cover your right eye with your hand',
        timeLimit: 8,
        detectionCriteria: {
            gesture: 'cover_right_eye',
            requiredHand: 'either',
            proximityThreshold: 0.055,
        } as CrossModalCriteria,
    },
    {
        id: 'cross-touch-nose',
        type: ChallengeType.CROSS_MODAL,
        instruction: 'Touch the tip of your nose with one finger',
        timeLimit: 8,
        detectionCriteria: {
            gesture: 'touch_nose',
            requiredHand: 'either',
            proximityThreshold: 0.035,
        } as CrossModalCriteria,
    },
    {
        id: 'cross-hand-near-face',
        type: ChallengeType.CROSS_MODAL,
        instruction: 'Hold your hand next to your face',
        timeLimit: 6,
        detectionCriteria: {
            gesture: 'hand_near_face',
            requiredHand: 'either',
            proximityThreshold: 0.12,
        } as CrossModalCriteria,
    },
];
