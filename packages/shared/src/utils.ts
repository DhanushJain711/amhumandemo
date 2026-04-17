import {
    HANDLE_REGEX,
    MAX_HANDLE_LENGTH,
    MIN_HANDLE_LENGTH,
    RESERVED_HANDLES,
    FACE_ACTIONS,
    VOICE_PHRASES,
    PALM_ACTIONS,
} from './constants';
import type { ChallengePrompt } from './types';

/**
 * Format a handle by lowercasing and stripping the @ prefix if present.
 */
export function formatHandle(handle: string): string {
    return handle.replace(/^@/, '').toLowerCase().trim();
}

/**
 * Check if a handle is syntactically valid (does NOT check database availability).
 * Returns an error message if invalid, or null if valid.
 */
export function validateHandle(handle: string): string | null {
    const formatted = formatHandle(handle);

    if (formatted.length < MIN_HANDLE_LENGTH) {
        return `Handle must be at least ${MIN_HANDLE_LENGTH} characters`;
    }

    if (formatted.length > MAX_HANDLE_LENGTH) {
        return `Handle must be at most ${MAX_HANDLE_LENGTH} characters`;
    }

    if (!HANDLE_REGEX.test(formatted)) {
        return 'Handle can only contain letters, numbers, and underscores';
    }

    if ((RESERVED_HANDLES as readonly string[]).includes(formatted)) {
        return 'This handle is reserved';
    }

    return null;
}

/**
 * Check if a handle string appears syntactically available (local check only).
 * For actual availability, query the database via the API.
 */
export function isHandleValid(handle: string): boolean {
    return validateHandle(handle) === null;
}

/**
 * Generate a randomized multi-modal biometric challenge.
 * Produces 2-4 random prompts from face, voice, and palm categories.
 */
export function generateChallenge(): ChallengePrompt[] {
    const challenges: ChallengePrompt[] = [];

    // Always include at least one face action
    const faceAction = FACE_ACTIONS[Math.floor(Math.random() * FACE_ACTIONS.length)]!;
    challenges.push({ type: 'face', action: faceAction });

    // Always include a voice phrase
    const voicePhrase = VOICE_PHRASES[Math.floor(Math.random() * VOICE_PHRASES.length)]!;
    challenges.push({ type: 'voice', action: `say "${voicePhrase}"` });

    // 70% chance of a second face action
    if (Math.random() < 0.7) {
        const secondFaceAction = FACE_ACTIONS[Math.floor(Math.random() * FACE_ACTIONS.length)]!;
        if (secondFaceAction !== faceAction) {
            challenges.push({ type: 'face', action: secondFaceAction });
        }
    }

    // 60% chance of a palm action
    if (Math.random() < 0.6) {
        const palmAction = PALM_ACTIONS[Math.floor(Math.random() * PALM_ACTIONS.length)]!;
        challenges.push({ type: 'palm', action: palmAction });
    }

    return challenges;
}

/**
 * Generate a unique request ID (simple stub — use cuid/uuid in production).
 */
export function generateRequestId(): string {
    return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Format a Date into an ISO date string (YYYY-MM-DD).
 */
export function formatDateShort(date: Date): string {
    return date.toISOString().split('T')[0]!;
}
