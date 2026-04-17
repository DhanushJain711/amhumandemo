'use client';

/**
 * Voice Phrase Challenge Detector
 *
 * React hook that consumes speech recognition output (transcript, interimTranscript,
 * isListening) and determines whether the user has spoken the target phrase for a
 * VOICE_PHRASE or VOICE_REPEAT challenge.
 *
 * Detection strategy:
 *   1. Warm-up gate: record the transcript length at reset time. baselineReady
 *      becomes true only when new speech has arrived after the reset (transcript
 *      length exceeds the stored baseline). If speech recognition restarts and
 *      the transcript shrinks, update the baseline accordingly.
 *   2. Normalize both target and transcript (lowercase, punctuation removal,
 *      digit-to-word mapping, STT homophone corrections).
 *   3. Tokenize and run fuzzy Jaccard similarity (character-level Levenshtein
 *      tolerance per token). For single-token targets use character-level
 *      normalized Levenshtein directly.
 *   4. Match threshold: 0.7. No sliding-window debounce — voice matching is a
 *      single-event detection, not per-frame.
 *   5. detected is sticky once true, same pattern as hand/face detectors.
 */

import { useEffect, useRef, useState } from 'react';
import {
    ChallengeType,
    type ChallengeAction,
    type VoicePhraseCriteria,
    type VoiceRepeatCriteria,
} from '@amhuman/biometrics';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const MATCH_THRESHOLD = 0.7;

// ──────────────────────────────────────────────────────────
// Public types
// ──────────────────────────────────────────────────────────

export interface AudioFeatures {
    volume: number;
    frequencyData: Uint8Array | null;
}

export interface VoiceChallengeDebugData {
    targetPhrase: string;
    normalizedTarget: string;
    normalizedTranscript: string;
    similarity: number;
    threshold: number;
    matchMethod: 'jaccard' | 'token-levenshtein' | 'none';
    speechReceived: boolean;
}

export interface UseVoiceChallengeDetectorReturn {
    detected: boolean;
    confidence: number;
    baselineReady: boolean;
    transcript: string;
    debugData: VoiceChallengeDebugData;
}

// ──────────────────────────────────────────────────────────
// Pure text-processing helpers (exported for testability)
// ──────────────────────────────────────────────────────────

/** Map of digit characters to their spoken word equivalents */
const DIGIT_TO_WORD: Record<string, string> = {
    '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four',
    '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine',
};

/**
 * Map of common STT homophones and alternate spellings to canonical forms.
 * Applied after digit replacement, before tokenization.
 */
const HOMOPHONE_MAP: Record<string, string> = {
    'to': 'two',
    'too': 'two',
    'for': 'four',
    'fore': 'four',
    'won': 'one',
    'ate': 'eight',
    'oh': 'zero',
};

/** Number words sorted by length descending for greedy matching */
const NUMBER_WORDS_DESC = [
    'seven', 'eight', 'three', 'zero', 'four', 'five', 'nine',
    'one', 'six', 'two',
];

/**
 * Split a token into separate number words if it is entirely composed of
 * concatenated number words. E.g. "onefivefivetwo" → "one five five two".
 * Returns the original token unchanged if it cannot be fully decomposed.
 * Safe against false positives like "someone", "fortune", "fourteen" because
 * the entire token must decompose — any leftover characters abort the split.
 */
function splitConcatenatedNumberWords(token: string): string {
    const parts: string[] = [];
    let remaining = token;
    while (remaining.length > 0) {
        const match = NUMBER_WORDS_DESC.find((w) => remaining.startsWith(w));
        if (match) {
            parts.push(match);
            remaining = remaining.slice(match.length);
        } else {
            // Cannot fully decompose — return the original token unchanged
            return token;
        }
    }
    return parts.join(' ');
}

/**
 * Normalize a text string for fuzzy matching.
 *
 * Steps:
 *   1. Lowercase + trim
 *   2. Replace digit characters with their word equivalents
 *   3. Remove all punctuation
 *   4. Collapse consecutive whitespace to a single space
 *   5. Apply STT homophone corrections token-by-token
 *   6. Split concatenated number words (e.g. "onefivefivetwo" → "one five five two")
 */
export function normalizeText(text: string): string {
    // 1. Lowercase + trim
    let result = text.toLowerCase().trim();

    // 2. Replace digit characters with words
    result = result.replace(/\d/g, (d) => DIGIT_TO_WORD[d] ?? d);

    // 3. Remove punctuation (anything that is not a letter, digit, or space)
    result = result.replace(/[^\w\s]/g, '');

    // 4. Collapse whitespace
    result = result.replace(/\s+/g, ' ').trim();

    // 5. Apply homophone corrections token-by-token
    // 6. Split concatenated number words (STT often returns "onefivefivetwo"
    //    as a single token when the user speaks digits in sequence)
    const corrected = result
        .split(' ')
        .map((token) => HOMOPHONE_MAP[token] ?? token)
        .map(splitConcatenatedNumberWords)
        .join(' ');

    return corrected;
}

/**
 * Split a normalized string into tokens, filtering out empty strings.
 */
export function tokenize(text: string): string[] {
    return text.split(/\s+/).filter((t) => t.length > 0);
}

/**
 * Compute the standard character-level Levenshtein edit distance between two strings.
 * Uses a classic dynamic-programming matrix approach.
 */
export function levenshteinDistance(a: string, b: string): number {
    if (a === b) return 0;
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;

    // Allocate a (a.length+1) x (b.length+1) matrix
    const matrix: number[][] = [];

    for (let i = 0; i <= a.length; i++) {
        matrix[i] = [i];
    }
    for (let j = 0; j <= b.length; j++) {
        matrix[0]![j] = j;
    }

    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            matrix[i]![j] = Math.min(
                matrix[i - 1]![j]! + 1,      // deletion
                matrix[i]![j - 1]! + 1,       // insertion
                matrix[i - 1]![j - 1]! + cost, // substitution
            );
        }
    }

    return matrix[a.length]![b.length]!;
}

/**
 * Determine whether two tokens are "fuzzy equal".
 *
 * Rules:
 *   - Always true when strictly equal.
 *   - For tokens >= 4 chars: true when Levenshtein distance <= 2.
 *   - For shorter tokens: true when Levenshtein distance <= 1.
 */
export function fuzzyTokenMatch(tokenA: string, tokenB: string): boolean {
    if (tokenA === tokenB) return true;
    const dist = levenshteinDistance(tokenA, tokenB);
    const minLen = Math.min(tokenA.length, tokenB.length);
    if (minLen >= 4) return dist <= 2;
    return dist <= 1;
}

/**
 * Compute a fuzzy Jaccard similarity between two token arrays.
 *
 * Uses fuzzyTokenMatch for pairwise comparison instead of strict equality.
 * Each token in tokensA can match at most one token in tokensB and vice-versa
 * (greedy left-to-right matching).
 *
 * Similarity = matchCount / max(tokensA.length, tokensB.length)
 *
 * Returns 1.0 when both arrays are empty (both silence, both match).
 */
export function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
    if (tokensA.length === 0 && tokensB.length === 0) return 1.0;
    if (tokensA.length === 0 || tokensB.length === 0) return 0;

    // Track which tokensB positions have already been matched
    const matchedB = new Set<number>();
    let matchCount = 0;

    for (const tokenA of tokensA) {
        for (let j = 0; j < tokensB.length; j++) {
            if (!matchedB.has(j) && fuzzyTokenMatch(tokenA, tokensB[j]!)) {
                matchedB.add(j);
                matchCount++;
                break;
            }
        }
    }

    return matchCount / Math.max(tokensA.length, tokensB.length);
}

/**
 * Compute a fuzzy match score between a transcript and a target phrase.
 *
 * Both inputs are normalized and tokenized before comparison.
 *
 * For single-token targets the similarity is the character-level normalized
 * Levenshtein: 1 - (dist / max(len_a, len_b)).
 *
 * For multi-token targets the fuzzy Jaccard similarity is used.
 *
 * Threshold for match: MATCH_THRESHOLD (0.7).
 */
export function fuzzyMatch(
    transcript: string,
    target: string,
): { match: boolean; similarity: number } {
    const normTarget = normalizeText(target);
    const normTranscript = normalizeText(transcript);

    const targetTokens = tokenize(normTarget);
    const transcriptTokens = tokenize(normTranscript);

    let similarity: number;

    if (targetTokens.length <= 1) {
        // Single-token target: find the best-matching token in the transcript
        // via character-level normalized Levenshtein. Comparing against the full
        // transcript string would penalise any extra words the user said.
        const target = targetTokens[0];
        if (!target) {
            similarity = transcriptTokens.length === 0 ? 1.0 : 0;
        } else if (transcriptTokens.length === 0) {
            similarity = 0;
        } else {
            similarity = transcriptTokens.reduce((best, tok) => {
                const dist = levenshteinDistance(target, tok);
                const maxLen = Math.max(target.length, tok.length);
                const sim = maxLen === 0 ? 1.0 : 1 - dist / maxLen;
                return Math.max(best, sim);
            }, 0);
        }
    } else {
        // Multi-token target: fuzzy Jaccard
        similarity = jaccardSimilarity(targetTokens, transcriptTokens);
    }

    return { match: similarity >= MATCH_THRESHOLD, similarity };
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

const DEFAULT_DEBUG: VoiceChallengeDebugData = {
    targetPhrase: '',
    normalizedTarget: '',
    normalizedTranscript: '',
    similarity: 0,
    threshold: MATCH_THRESHOLD,
    matchMethod: 'none',
    speechReceived: false,
};

/**
 * Voice phrase challenge detector.
 *
 * Consumes speech recognition output and determines whether the user has spoken
 * the target phrase for a VOICE_PHRASE or VOICE_REPEAT challenge.
 *
 * @param currentAction — The active challenge action, or null when idle
 * @param resetKey — Increment to force a full reset
 * @param transcript — Accumulated final transcript from useSpeechRecognition
 * @param interimTranscript — Current partial transcript (not yet finalized)
 * @param isListening — Whether speech recognition is currently active
 */
export function useVoiceChallengeDetector(
    currentAction: ChallengeAction | null,
    resetKey: number,
    transcript: string,
    interimTranscript: string,
    isListening: boolean,
): UseVoiceChallengeDetectorReturn {
    // ── State ──────────────────────────────────────────────
    const [detected, setDetected] = useState(false);
    const [confidence, setConfidence] = useState(0);
    const [baselineReady, setBaselineReady] = useState(false);
    const [matchedTranscript, setMatchedTranscript] = useState('');
    const [debugData, setDebugData] = useState<VoiceChallengeDebugData>(DEFAULT_DEBUG);

    // ── Refs ───────────────────────────────────────────────
    /**
     * Transcript length captured at reset time.
     * We only consider speech that arrived *after* the challenge was started,
     * slicing off everything before this offset.
     */
    const baselineLengthRef = useRef(0);

    // ── Reset effect ───────────────────────────────────────
    // Runs when the active challenge changes or resetKey is bumped.
    // Captures the current transcript length so we can ignore pre-existing speech.
    useEffect(() => {
        baselineLengthRef.current = transcript.length;
        setDetected(false);
        setConfidence(0);
        setBaselineReady(false);
        setMatchedTranscript('');
        setDebugData(DEFAULT_DEBUG);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentAction?.id, resetKey]);

    // ── Detection effect ───────────────────────────────────
    useEffect(() => {
        // Guard: need an active action of the correct type, and must be listening
        if (!currentAction) return;
        if (
            currentAction.type !== ChallengeType.VOICE_PHRASE &&
            currentAction.type !== ChallengeType.VOICE_REPEAT
        ) return;
        if (!isListening) return;

        const storedLength = baselineLengthRef.current;

        // Handle speech recognition restart: if the transcript shrinks (e.g. the
        // SpeechRecognition instance was stopped and restarted, clearing history),
        // update our baseline so we don't consider stale speech.
        if (transcript.length < storedLength) {
            baselineLengthRef.current = transcript.length;
            return;
        }

        // Warm-up gate: only proceed once new speech has arrived after reset
        if (transcript.length <= storedLength) {
            return;
        }

        // New speech has arrived — mark baseline as ready
        setBaselineReady(true);

        // Extract target phrase from criteria
        let targetPhrase: string;
        if (currentAction.type === ChallengeType.VOICE_PHRASE) {
            const criteria = currentAction.detectionCriteria as VoicePhraseCriteria;
            targetPhrase = criteria.targetPhrase;
        } else {
            const criteria = currentAction.detectionCriteria as VoiceRepeatCriteria;
            targetPhrase = criteria.targetContent;
        }

        // Only the speech that arrived *after* the challenge started
        const newTranscript = transcript.slice(storedLength).trim();

        // Also evaluate final + interim combined in case the final hasn't committed yet
        const combinedTranscript = (newTranscript + ' ' + interimTranscript).trim();

        // Run fuzzy match on both variants, take the better similarity
        const finalResult = fuzzyMatch(newTranscript, targetPhrase);
        const combinedResult = fuzzyMatch(combinedTranscript, targetPhrase);

        const bestSimilarity = Math.max(finalResult.similarity, combinedResult.similarity);
        const isMatch = finalResult.match || combinedResult.match;

        // Determine which method was used for debug display
        const normTarget = normalizeText(targetPhrase);
        const targetTokenCount = tokenize(normTarget).length;
        const matchMethod: VoiceChallengeDebugData['matchMethod'] =
            targetTokenCount <= 1 ? 'token-levenshtein' : 'jaccard';

        // Sticky detection: once matched, stay matched.
        // After detection, freeze confidence and debug data so the UI doesn't
        // show a decreasing confidence bar as the user keeps talking.
        if (isMatch && !detected) {
            setDetected(true);
            setMatchedTranscript(newTranscript);
            setConfidence(bestSimilarity);
        } else if (!detected) {
            setConfidence(bestSimilarity);
        }
        // Only update debug data while still undetected
        if (detected) return;
        setDebugData({
            targetPhrase,
            normalizedTarget: normTarget,
            normalizedTranscript: normalizeText(combinedTranscript),
            similarity: bestSimilarity,
            threshold: MATCH_THRESHOLD,
            matchMethod,
            speechReceived: true,
        });
    }, [transcript, interimTranscript, currentAction, isListening, detected]);

    return {
        detected,
        confidence,
        baselineReady,
        transcript: matchedTranscript,
        debugData,
    };
}
