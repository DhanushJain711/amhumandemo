/**
 * Humanity Test Generator
 *
 * Implements generateHumanityTest(), which draws exactly 6 challenges from the
 * static pool with mandatory modality distribution:
 *
 *   - 1x FACE_MOVEMENT
 *   - 1x FACE_EXPRESSION
 *   - 1x HAND_GESTURE
 *   - 1x VOICE (VOICE_PHRASE or VOICE_REPEAT)
 *   - 1x CROSS_MODAL
 *   - 1x WILDCARD (any type, no duplicate action IDs with the 5 above)
 *
 * Ordering constraints are applied after selection:
 *   - No voice challenge at position 0
 *   - No two adjacent voice challenges (guards against wildcard also being voice)
 *
 * DEVICE_TILT entries are filtered from the pool because no detector exists yet.
 * VOICE_REPEAT actions are hydrated with fresh targetContent from generatePhrase().
 *
 * Ported from apps/web/src/app/playground/_lib/humanity-test/humanity-test-config.ts.
 */

import { ChallengeAction, ChallengeType, HumanityTest, VoiceRepeatCriteria } from './challenge-types';
import { CHALLENGE_POOL, generatePhrase } from './challenge-pool';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const HUMANITY_TEST_TIME_LIMIT = 5;
const HUMANITY_TEST_ACTION_COUNT = 6;

// ──────────────────────────────────────────────────────────
// Voice type guard
// ──────────────────────────────────────────────────────────

function isVoiceType(type: ChallengeType): boolean {
    return type === ChallengeType.VOICE_PHRASE || type === ChallengeType.VOICE_REPEAT;
}

// ──────────────────────────────────────────────────────────
// Fisher-Yates shuffle (returns a new array, does not mutate)
// ──────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        // Non-null assertion is safe: i and j are always within bounds
        const tmp = copy[i]!;
        copy[i] = copy[j]!;
        copy[j] = tmp;
    }
    return copy;
}

// ──────────────────────────────────────────────────────────
// Pick one random element from an array
// ──────────────────────────────────────────────────────────

function pickRandom<T>(arr: T[]): T {
    if (arr.length === 0) {
        throw new Error('Cannot pick from an empty array');
    }
    return arr[Math.floor(Math.random() * arr.length)]!;
}

// ──────────────────────────────────────────────────────────
// Clone and hydrate a single action
// ──────────────────────────────────────────────────────────

/**
 * Deep-clone a ChallengeAction, override timeLimit to HUMANITY_TEST_TIME_LIMIT,
 * and — if it is a VOICE_REPEAT — hydrate the criteria with a fresh generated
 * value and update the instruction to display it.
 */
function cloneAndHydrate(action: ChallengeAction): ChallengeAction {
    if (action.type !== ChallengeType.VOICE_REPEAT) {
        return {
            ...action,
            timeLimit: HUMANITY_TEST_TIME_LIMIT,
            detectionCriteria: { ...action.detectionCriteria },
        };
    }

    const criteria = action.detectionCriteria as VoiceRepeatCriteria;
    const targetContent = generatePhrase(criteria.generator);

    const instruction =
        criteria.generator === 'digits'
            ? `Repeat these digits: "${targetContent}"`
            : `Say the word: "${targetContent}"`;

    return {
        ...action,
        timeLimit: HUMANITY_TEST_TIME_LIMIT,
        instruction,
        detectionCriteria: {
            ...criteria,
            targetContent,
        },
    };
}

// ──────────────────────────────────────────────────────────
// Ordering constraint fixup
// ──────────────────────────────────────────────────────────

/**
 * Enforce ordering constraints in-place on the 6-action array:
 *
 *   1. Voice must not be at position 0 — swap it with the first non-voice action
 *      found further into the array.
 *   2. No two adjacent voice challenges — walk the array and swap any adjacent
 *      voice pair with a non-voice action that separates them.
 *
 * The function mutates the array and returns it for convenience.
 */
function applyOrderingConstraints(actions: ChallengeAction[]): ChallengeAction[] {
    // ── Constraint 1: voice must not be at index 0 ────────
    if (actions.length > 0 && isVoiceType(actions[0]!.type)) {
        const swapIdx = actions.findIndex((a, i) => i > 0 && !isVoiceType(a.type));
        if (swapIdx !== -1) {
            const tmp = actions[0]!;
            actions[0] = actions[swapIdx]!;
            actions[swapIdx] = tmp;
        }
        // If every action is voice (degenerate — only 1 voice mandatory, so effectively
        // unreachable), leave the array unchanged rather than failing.
    }

    // ── Constraint 2: no adjacent voice challenges ────────
    // Walk positions 1..n-1 and separate any pair (i-1, i) that are both voice.
    for (let i = 1; i < actions.length; i++) {
        if (isVoiceType(actions[i]!.type) && isVoiceType(actions[i - 1]!.type)) {
            // Find a non-voice action after index i to swap in
            const swapIdx = actions.findIndex((a, idx) => idx > i && !isVoiceType(a.type));
            if (swapIdx !== -1) {
                const tmp = actions[i]!;
                actions[i] = actions[swapIdx]!;
                actions[swapIdx] = tmp;
            }
            // No suitable swap target means we cannot separate them; accept as-is.
        }
    }

    return actions;
}

// ──────────────────────────────────────────────────────────
// Test ID generation
// ──────────────────────────────────────────────────────────

/** Generates an ID like `ht_lrz4kj8_a3f9d2` */
function generateTestId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
    return `ht_${timestamp}_${random}`;
}

// ──────────────────────────────────────────────────────────
// Modality breakdown
// ──────────────────────────────────────────────────────────

function computeModalityBreakdown(actions: ChallengeAction[]): Record<string, number> {
    const breakdown: Record<string, number> = {};
    for (const action of actions) {
        breakdown[action.type] = (breakdown[action.type] ?? 0) + 1;
    }
    return breakdown;
}

// ──────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────

/**
 * Generate a HumanityTest with exactly 6 challenges drawn from the static pool.
 *
 * Modality distribution is mandatory — one slot is reserved for each of:
 * FACE_MOVEMENT, FACE_EXPRESSION, HAND_GESTURE, a voice type (VOICE_PHRASE or
 * VOICE_REPEAT), and CROSS_MODAL. The sixth slot is a wildcard drawn from any
 * remaining unused pool entry.
 *
 * DEVICE_TILT entries are excluded because no detector exists yet.
 */
export function generateHumanityTest(): HumanityTest {
    // ── Filter out DEVICE_TILT (no detector exists) ───────
    const eligiblePool = CHALLENGE_POOL.filter(
        (a) => a.type !== ChallengeType.DEVICE_TILT,
    );

    // ── Group eligible entries by ChallengeType ───────────
    const byType = new Map<ChallengeType, ChallengeAction[]>();
    for (const action of eligiblePool) {
        const bucket = byType.get(action.type) ?? [];
        bucket.push(action);
        byType.set(action.type, bucket);
    }

    const faceMovements = byType.get(ChallengeType.FACE_MOVEMENT) ?? [];
    const faceExpressions = byType.get(ChallengeType.FACE_EXPRESSION) ?? [];
    const handGestures = byType.get(ChallengeType.HAND_GESTURE) ?? [];
    const voicePhrases = byType.get(ChallengeType.VOICE_PHRASE) ?? [];
    const voiceRepeats = byType.get(ChallengeType.VOICE_REPEAT) ?? [];
    const crossModals = byType.get(ChallengeType.CROSS_MODAL) ?? [];

    // Combined voice pool for mandatory voice slot
    const voiceCombined = [...voicePhrases, ...voiceRepeats];

    if (faceMovements.length === 0) throw new Error('generateHumanityTest: no FACE_MOVEMENT entries in pool');
    if (faceExpressions.length === 0) throw new Error('generateHumanityTest: no FACE_EXPRESSION entries in pool');
    if (handGestures.length === 0) throw new Error('generateHumanityTest: no HAND_GESTURE entries in pool');
    if (voiceCombined.length === 0) throw new Error('generateHumanityTest: no VOICE entries in pool');
    if (crossModals.length === 0) throw new Error('generateHumanityTest: no CROSS_MODAL entries in pool');

    // ── Pick one from each mandatory category ─────────────
    const mandatory: ChallengeAction[] = [
        pickRandom(faceMovements),
        pickRandom(faceExpressions),
        pickRandom(handGestures),
        pickRandom(voiceCombined),
        pickRandom(crossModals),
    ];

    const usedIds = new Set(mandatory.map((a) => a.id));

    // ── Pick wildcard from all unused eligible entries ────
    const wildcardPool = eligiblePool.filter((a) => !usedIds.has(a.id));

    if (wildcardPool.length === 0) {
        throw new Error(
            `generateHumanityTest: pool too small — need at least ${HUMANITY_TEST_ACTION_COUNT} eligible entries`,
        );
    }

    const wildcard = pickRandom(wildcardPool);

    // ── Combine and shuffle all 6 ─────────────────────────
    const selected = shuffle([...mandatory, wildcard]);

    // ── Clone with timeLimit override + hydrate VOICE_REPEAT
    const hydrated = selected.map(cloneAndHydrate);

    // ── Apply ordering constraints ─────────────────────────
    applyOrderingConstraints(hydrated);

    return {
        id: generateTestId(),
        challenges: hydrated,
        modalityBreakdown: computeModalityBreakdown(hydrated),
        createdAt: Date.now(),
    };
}
