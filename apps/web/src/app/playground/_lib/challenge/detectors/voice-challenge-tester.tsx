'use client';

/**
 * Voice Challenge Tester
 *
 * Interactive component for testing voice phrase challenge detection against
 * live speech recognition output. Select a challenge, then speak the target
 * phrase within the time limit to see a PASS result.
 *
 * Requires speech recognition to be running (isListening=true). Shows a
 * prompt to enable it when not active.
 *
 * For use inside the /playground/voice page only.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ChallengeAction, VoiceRepeatCriteria } from '../types';
import { ChallengeType } from '../types';
import { CHALLENGE_POOL, generatePhrase } from '../challenge-pool';
import { useVoiceChallengeDetector } from './voice-detector';

// ──────────────────────────────────────────────────────────
// Derived challenge lists
// ──────────────────────────────────────────────────────────

const VOICE_CHALLENGES = CHALLENGE_POOL.filter(
    (a) => a.type === ChallengeType.VOICE_PHRASE || a.type === ChallengeType.VOICE_REPEAT,
);

const PHRASE_CHALLENGES = VOICE_CHALLENGES.filter((a) => a.type === ChallengeType.VOICE_PHRASE);

const REPEAT_CHALLENGES = VOICE_CHALLENGES.filter((a) => a.type === ChallengeType.VOICE_REPEAT);

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

interface VoiceChallengeTesterProps {
    transcript: string;
    interimTranscript: string;
    isListening: boolean;
}

type ChallengeResult = 'pending' | 'pass' | 'fail';

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function VoiceChallengeTester({
    transcript,
    interimTranscript,
    isListening,
}: VoiceChallengeTesterProps): React.JSX.Element {
    const [currentAction, setCurrentAction] = useState<ChallengeAction | null>(null);
    const [timerSecondsLeft, setTimerSecondsLeft] = useState(0);
    const [timerActive, setTimerActive] = useState(false);
    const [result, setResult] = useState<ChallengeResult>('pending');
    const [showDebug, setShowDebug] = useState(false);
    const [resetKey, setResetKey] = useState(0);

    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const { detected, confidence, baselineReady, transcript: matchedTranscript, debugData } =
        useVoiceChallengeDetector(
            currentAction,
            resetKey,
            transcript,
            interimTranscript,
            isListening,
        );

    // ── Start a challenge ──────────────────────────────────
    const startChallenge = useCallback((action: ChallengeAction) => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }

        // For VOICE_REPEAT challenges, hydrate the targetContent with a fresh
        // generated phrase and update the instruction to reflect it.
        let hydratedAction = action;
        if (action.type === ChallengeType.VOICE_REPEAT) {
            const criteria = action.detectionCriteria as VoiceRepeatCriteria;
            const generatedContent = generatePhrase(criteria.generator);
            const updatedInstruction =
                criteria.generator === 'digits'
                    ? `Repeat the digits: ${generatedContent}`
                    : `Say the word: ${generatedContent}`;

            hydratedAction = {
                ...action,
                instruction: updatedInstruction,
                detectionCriteria: {
                    ...criteria,
                    targetContent: generatedContent,
                },
            };
        }

        setCurrentAction(hydratedAction);
        setResetKey((k) => k + 1);
        setTimerSecondsLeft(hydratedAction.timeLimit);
        setResult('pending');
        setTimerActive(true);

        const id = setInterval(() => {
            setTimerSecondsLeft((prev) => {
                if (prev <= 1) {
                    clearInterval(id);
                    timerRef.current = null;
                    setTimerActive(false);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        timerRef.current = id;
    }, []);

    // ── Timer expiry → fail (only if not already passed) ──
    useEffect(() => {
        if (!timerActive && timerSecondsLeft === 0 && result === 'pending' && currentAction) {
            setResult('fail');
        }
    }, [timerActive, timerSecondsLeft, result, currentAction]);

    // ── Detection → pass ───────────────────────────────────
    useEffect(() => {
        if (detected && baselineReady && result === 'pending') {
            setResult('pass');
            setTimerActive(false);
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
        }
    }, [detected, baselineReady, result]);

    // ── Cleanup on unmount ─────────────────────────────────
    useEffect(() => {
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, []);

    // ── Random voice challenge ─────────────────────────────
    const startRandom = useCallback(() => {
        const idx = Math.floor(Math.random() * VOICE_CHALLENGES.length);
        const action = VOICE_CHALLENGES[idx];
        if (action) startChallenge(action);
    }, [startChallenge]);

    // ── Helpers ────────────────────────────────────────────
    const progressPct =
        currentAction && currentAction.timeLimit > 0
            ? (timerSecondsLeft / currentAction.timeLimit) * 100
            : 0;

    // Extract generated content for VOICE_REPEAT display
    const repeatContent =
        currentAction?.type === ChallengeType.VOICE_REPEAT
            ? (currentAction.detectionCriteria as VoiceRepeatCriteria).targetContent
            : null;

    // New transcript since challenge started (from the detector's matched segment)
    // For live display we use the full transcript sliced from when challenge started.
    // debugData.normalizedTranscript is post-normalization; show raw slice instead.
    const newRawTranscript = matchedTranscript || debugData.normalizedTranscript;

    if (!isListening) {
        return (
            <div className="text-center py-6">
                <p className="text-sm text-gray-500">
                    Enable Speech Recognition above to use the challenge detector.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* ── Challenge selection ─────────────────────────── */}
            <div className="space-y-3">
                {/* Phrases group */}
                <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
                        Phrases
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {PHRASE_CHALLENGES.map((action) => (
                            <button
                                key={action.id}
                                onClick={() => startChallenge(action)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                                    currentAction?.id === action.id
                                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/40'
                                        : 'bg-gray-800 text-gray-400 border-gray-700 hover:bg-gray-700 hover:text-gray-300'
                                }`}
                            >
                                {action.instruction}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Repeat After Me group */}
                <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
                        Repeat After Me
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {REPEAT_CHALLENGES.map((action) => (
                            <button
                                key={action.id}
                                onClick={() => startChallenge(action)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                                    currentAction?.id === action.id
                                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/40'
                                        : 'bg-gray-800 text-gray-400 border-gray-700 hover:bg-gray-700 hover:text-gray-300'
                                }`}
                            >
                                {action.instruction}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Random button */}
                <div>
                    <button
                        onClick={startRandom}
                        className="px-4 py-2 rounded-lg text-xs font-medium bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700 transition-colors"
                    >
                        Random Voice Challenge
                    </button>
                </div>
            </div>

            {/* ── Active challenge panel ──────────────────────── */}
            {currentAction && (
                <div className="rounded-xl bg-gray-900 border border-gray-800 p-5 space-y-4">
                    {/* Instruction */}
                    <p className="text-lg font-semibold text-white">{currentAction.instruction}</p>

                    {/* Generated content for VOICE_REPEAT challenges */}
                    {repeatContent && (
                        <p className="text-2xl font-bold text-emerald-400 text-center py-1">
                            &ldquo;{repeatContent}&rdquo;
                        </p>
                    )}

                    {/* Timer + progress */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500 uppercase tracking-wide">Time left</span>
                            <span
                                className={`text-2xl font-mono font-bold ${
                                    timerSecondsLeft <= 3 ? 'text-red-400' : 'text-emerald-400'
                                }`}
                            >
                                {timerSecondsLeft}s
                            </span>
                        </div>
                        <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                            <div
                                className={`h-full transition-all duration-1000 ease-linear rounded-full ${
                                    timerSecondsLeft <= 3 ? 'bg-red-400' : 'bg-emerald-400'
                                }`}
                                style={{ width: `${progressPct}%` }}
                            />
                        </div>
                    </div>

                    {/* Baseline / speech status */}
                    <div className="flex items-center gap-2">
                        {!baselineReady ? (
                            <span className="text-xs text-gray-500 italic">Speak to begin detection...</span>
                        ) : (
                            <span className="text-xs text-emerald-400">&#10003; Speech detected</span>
                        )}
                    </div>

                    {/* Detection badge + confidence */}
                    <div className="space-y-2">
                        <div className="flex items-center gap-3">
                            {result === 'pass' ? (
                                <span className="px-3 py-1 rounded-full text-xs font-bold bg-green-500/15 text-green-400 border border-green-500/30">
                                    PASS
                                </span>
                            ) : result === 'fail' ? (
                                <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-500/15 text-red-400 border border-red-500/30">
                                    FAIL
                                </span>
                            ) : detected ? (
                                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                    Detected!
                                </span>
                            ) : (
                                <span className="px-3 py-1 rounded-full text-xs font-bold bg-gray-800 text-gray-500 border border-gray-700">
                                    Waiting...
                                </span>
                            )}
                            <span className="text-xs text-gray-500">
                                {(confidence * 100).toFixed(0)}% similarity
                            </span>
                        </div>

                        {/* Confidence bar */}
                        <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-blue-400 rounded-full transition-all duration-100"
                                style={{ width: `${confidence * 100}%` }}
                            />
                        </div>
                    </div>

                    {/* Live transcript display (speech received after challenge started) */}
                    {baselineReady && (
                        <div>
                            <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">
                                Heard
                            </p>
                            <div className="max-h-20 overflow-y-auto p-2 rounded-lg bg-gray-950 border border-gray-800 text-xs text-gray-300 font-mono">
                                {newRawTranscript || (
                                    <span className="text-gray-600 italic">...</span>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Debug panel */}
                    <div>
                        <button
                            onClick={() => setShowDebug((v) => !v)}
                            className="text-xs text-gray-600 hover:text-gray-400 transition-colors underline"
                        >
                            {showDebug ? 'Hide Debug' : 'Debug'}
                        </button>

                        {showDebug && (
                            <div className="mt-3 rounded-lg bg-gray-950 border border-gray-800 p-3">
                                <div className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs">
                                    <span className="text-gray-500">targetPhrase</span>
                                    <span className="text-gray-300 break-all">{debugData.targetPhrase || '—'}</span>

                                    <span className="text-gray-500">normalizedTarget</span>
                                    <span className="text-gray-300 break-all">{debugData.normalizedTarget || '—'}</span>

                                    <span className="text-gray-500">normalizedTranscript</span>
                                    <span className="text-gray-300 break-all">{debugData.normalizedTranscript || '—'}</span>

                                    <span className="text-gray-500">similarity</span>
                                    <span className="text-gray-300">{debugData.similarity.toFixed(3)}</span>

                                    <span className="text-gray-500">threshold</span>
                                    <span className="text-gray-300">{debugData.threshold.toFixed(2)}</span>

                                    <span className="text-gray-500">matchMethod</span>
                                    <span className="text-gray-300">{debugData.matchMethod}</span>

                                    <span className="text-gray-500">speechReceived</span>
                                    <span className={debugData.speechReceived ? 'text-emerald-400' : 'text-gray-500'}>
                                        {String(debugData.speechReceived)}
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
