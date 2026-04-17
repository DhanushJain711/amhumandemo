/**
 * Challenge Sequence Generator
 *
 * Builds a randomized ChallengeSequence from the static pool, enforcing two
 * invariants before returning:
 *
 *   1. No duplicate action IDs in the selected set.
 *   2. At least two distinct top-level modalities are represented
 *      (face, hand, voice, device).
 *
 * VOICE_REPEAT actions are "hydrated" — their detectionCriteria.targetContent
 * and instruction are populated with a fresh generatePhrase() value so every
 * session gets a unique prompt.
 */

import {
    ChallengeType,
    CHALLENGE_POOL,
    generatePhrase,
    type ChallengeAction,
    type ChallengeSequence,
    type VoiceRepeatCriteria,
} from '@amhuman/biometrics';

// ──────────────────────────────────────────────────────────
// Modality grouping
// ──────────────────────────────────────────────────────────

type Modality = 'face' | 'hand' | 'voice' | 'device' | 'cross';

function modalityOf(type: ChallengeType): Modality {
    switch (type) {
        case ChallengeType.FACE_MOVEMENT:
        case ChallengeType.FACE_EXPRESSION:
            return 'face';
        case ChallengeType.HAND_GESTURE:
            return 'hand';
        case ChallengeType.VOICE_PHRASE:
        case ChallengeType.VOICE_REPEAT:
            return 'voice';
        case ChallengeType.DEVICE_TILT:
            return 'device';
        case ChallengeType.CROSS_MODAL:
            return 'cross';
    }
}

// ──────────────────────────────────────────────────────────
// Fisher-Yates shuffle (in-place, returns the same array)
// ──────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        // Non-null assertion is safe: i and j are both within arr bounds
        const tmp = arr[i]!;
        arr[i] = arr[j]!;
        arr[j] = tmp;
    }
    return arr;
}

// ──────────────────────────────────────────────────────────
// Voice-repeat hydration
// ──────────────────────────────────────────────────────────

/**
 * Deep-clone a ChallengeAction and, if it is a VOICE_REPEAT, replace the
 * empty targetContent with a fresh generated value and update the instruction
 * to display it.
 */
function hydrateAction(action: ChallengeAction): ChallengeAction {
    if (action.type !== ChallengeType.VOICE_REPEAT) {
        // Shallow clone is sufficient for non-repeat actions
        return { ...action, detectionCriteria: { ...action.detectionCriteria } };
    }

    const criteria = action.detectionCriteria as VoiceRepeatCriteria;
    const targetContent = generatePhrase(criteria.generator);

    const instruction =
        criteria.generator === 'digits'
            ? `Repeat these digits: "${targetContent}"`
            : `Say the word: "${targetContent}"`;

    return {
        ...action,
        instruction,
        detectionCriteria: {
            ...criteria,
            targetContent,
        },
    };
}

// ──────────────────────────────────────────────────────────
// Sequence ID generation
// ──────────────────────────────────────────────────────────

/** Generates an ID like `seq_lrz4kj8_a3f9d2` */
function generateSequenceId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
    return `seq_${timestamp}_${random}`;
}

// ──────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────

export interface SequenceGeneratorOptions {
    minActions?: number;
    maxActions?: number;
    pool?: readonly ChallengeAction[];
    /** If true, preserve pool order instead of shuffling. Default false. */
    preserveOrder?: boolean;
}

/**
 * Build a randomized ChallengeSequence ready for use in the liveness flow.
 *
 * @param options.minActions — Minimum number of actions to include (default 3)
 * @param options.maxActions — Maximum number of actions to include (default 4)
 * @param options.pool       — Action pool to draw from (default CHALLENGE_POOL)
 */
export function generateChallengeSequence(options: SequenceGeneratorOptions = {}): ChallengeSequence {
    const {
        minActions = 3,
        maxActions = 4,
        pool = CHALLENGE_POOL,
        preserveOrder = false,
    } = options;

    if (minActions > maxActions) {
        throw new Error(`minActions (${minActions}) must not exceed maxActions (${maxActions})`);
    }

    // Clamp count to what the pool can actually supply
    const safeMin = Math.min(minActions, pool.length);
    const safeMax = Math.min(maxActions, pool.length);

    // Pick a random count between min and max (inclusive)
    const count = safeMin + Math.floor(Math.random() * (safeMax - safeMin + 1));

    // Shuffle a copy of the pool so the original is never mutated,
    // unless preserveOrder is true (used by humanity test to keep its ordering constraints)
    const ordered = preserveOrder ? [...pool] : shuffle([...pool]);

    // Pick `count` actions ensuring no duplicate IDs
    const seenIds = new Set<string>();
    const selected: ChallengeAction[] = [];

    for (const action of ordered) {
        if (selected.length >= count) break;
        if (!seenIds.has(action.id)) {
            seenIds.add(action.id);
            selected.push(action);
        }
    }

    // ── Diversity check ───────────────────────────────────
    // Guarantee at least 2 distinct top-level modalities.
    const modalitiesInSelection = new Set(selected.map((a) => modalityOf(a.type)));

    if (modalitiesInSelection.size < 2) {
        // Find an action from the pool that introduces a new modality
        const replacement = ordered.find(
            (a) => !seenIds.has(a.id) && !modalitiesInSelection.has(modalityOf(a.type)),
        );

        if (replacement) {
            // Swap the last action for the diversity replacement
            const removed = selected[selected.length - 1]!;
            seenIds.delete(removed.id);
            selected[selected.length - 1] = replacement;
            seenIds.add(replacement.id);
        }
        // If no replacement is available (pool is too small / all same modality),
        // we accept the selection as-is rather than failing.
    }

    // ── Hydrate VOICE_REPEAT actions ──────────────────────
    // Skip hydration when preserveOrder is true — the caller (e.g., humanity test
    // config generator) has already hydrated the actions with specific content.
    const hydrated = preserveOrder ? selected : selected.map(hydrateAction);

    // ── Compute total time budget ─────────────────────────
    const totalTimeLimit = hydrated.reduce((sum, a) => sum + a.timeLimit, 0);

    return {
        id: generateSequenceId(),
        actions: hydrated,
        totalTimeLimit,
        createdAt: Date.now(),
    };
}
