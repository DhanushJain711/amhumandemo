'use client';

/**
 * Hand Challenge Tester
 *
 * Interactive component for testing hand gesture challenge detection against
 * a live MediaPipe hand tracking feed. Select a challenge, then perform the
 * gesture within the time limit to see a PASS result.
 *
 * Pure hand gestures only (open palm, peace, thumbs up). Face-dependent
 * challenges (touch nose, cover eye) are handled by the cross-modal detector.
 *
 * For use inside the /playground/palm page only — requires isHandTrackingRunning.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { HandResults } from '../../palm/mediapipe-hands';
import type { ChallengeAction } from '../types';
import { ChallengeType } from '../types';
import { CHALLENGE_POOL } from '../challenge-pool';
import { useHandChallengeDetector } from './hand-detector';

// ──────────────────────────────────────────────────────────
// Derived challenge lists
// ──────────────────────────────────────────────────────────

const HAND_CHALLENGES = CHALLENGE_POOL.filter((a) => a.type === ChallengeType.HAND_GESTURE);

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

interface HandChallengeTesterProps {
    handResults: HandResults | null;
    isHandTrackingRunning: boolean;
}

type ChallengeResult = 'pending' | 'pass' | 'fail';

// ──────────────────────────────────────────────────────────
// Helper: short label for a challenge button
// ──────────────────────────────────────────────────────────

function challengeLabel(action: ChallengeAction): string {
    return action.instruction;
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function HandChallengeTester({
    handResults,
    isHandTrackingRunning,
}: HandChallengeTesterProps): React.JSX.Element {
    const [currentAction, setCurrentAction] = useState<ChallengeAction | null>(null);
    const [timerSecondsLeft, setTimerSecondsLeft] = useState(0);
    const [timerActive, setTimerActive] = useState(false);
    const [result, setResult] = useState<ChallengeResult>('pending');
    const [showDebug, setShowDebug] = useState(false);
    const [resetKey, setResetKey] = useState(0);

    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const { detected, confidence, baselineReady, fingerStates, debugData } = useHandChallengeDetector(
        handResults,
        'unknown',
        0,
        currentAction,
        resetKey,
    );

    // ── Start a challenge ──────────────────────────────────
    const startChallenge = useCallback((action: ChallengeAction) => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }

        setCurrentAction(action);
        setResetKey((k) => k + 1);
        setTimerSecondsLeft(action.timeLimit);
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
    // Gate on baselineReady (always true for hand gestures, but kept for
    // consistency with the face tester pattern).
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

    // ── Random hand challenge ──────────────────────────────
    const startRandom = useCallback(() => {
        const idx = Math.floor(Math.random() * HAND_CHALLENGES.length);
        const action = HAND_CHALLENGES[idx];
        if (action) startChallenge(action);
    }, [startChallenge]);

    // ── Helpers ────────────────────────────────────────────
    const progressPct =
        currentAction && currentAction.timeLimit > 0
            ? (timerSecondsLeft / currentAction.timeLimit) * 100
            : 0;

    if (!isHandTrackingRunning) {
        return (
            <div className="text-center py-6">
                <p className="text-sm text-gray-500">
                    Enable Hand Tracking above to use the challenge detector.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* ── Challenge selection ─────────────────────────── */}
            <div className="space-y-3">
                {/* Gesture challenges */}
                <div>
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
                        Gestures
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {HAND_CHALLENGES.map((action) => (
                            <button
                                key={action.id}
                                onClick={() => startChallenge(action)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                                    currentAction?.id === action.id
                                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/40'
                                        : 'bg-gray-800 text-gray-400 border-gray-700 hover:bg-gray-700 hover:text-gray-300'
                                }`}
                            >
                                {challengeLabel(action)}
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
                        Random Hand Challenge
                    </button>
                </div>
            </div>

            {/* ── Active challenge panel ──────────────────────── */}
            {currentAction && (
                <div className="rounded-xl bg-gray-900 border border-gray-800 p-5 space-y-4">
                    {/* Instruction */}
                    <p className="text-lg font-semibold text-white">{currentAction.instruction}</p>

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
                                {(confidence * 100).toFixed(0)}% confidence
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

                    {/* Finger state indicators */}
                    {fingerStates !== null && (
                        <div>
                            <p className="text-xs text-gray-500 uppercase tracking-wide mb-2">Finger States</p>
                            <div className="flex gap-4">
                                {(
                                    [
                                        ['Thumb', fingerStates.thumb],
                                        ['Index', fingerStates.index],
                                        ['Middle', fingerStates.middle],
                                        ['Ring', fingerStates.ring],
                                        ['Pinky', fingerStates.pinky],
                                    ] as const
                                ).map(([label, state]) => (
                                    <div key={label} className="flex flex-col items-center gap-1">
                                        <span
                                            className={`w-2.5 h-2.5 rounded-full ${
                                                state === 'extended' ? 'bg-emerald-400' : 'bg-gray-700'
                                            }`}
                                        />
                                        <span className="text-xs text-gray-500">{label}</span>
                                    </div>
                                ))}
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
                                    <span className="text-gray-500">gesture</span>
                                    <span className="text-gray-300">{debugData.gesture || '—'}</span>

                                    <span className="text-gray-500">handDetected</span>
                                    <span className={debugData.handDetected ? 'text-emerald-400' : 'text-gray-500'}>
                                        {String(debugData.handDetected)}
                                    </span>

                                    <span className="text-gray-500">fingerStates</span>
                                    <span className="text-gray-300">
                                        {debugData.fingerStates
                                            ? Object.entries(debugData.fingerStates)
                                                .map(([k, v]) => `${k[0]?.toUpperCase()}:${v === 'extended' ? 'E' : 'C'}`)
                                                .join(' ')
                                            : '—'}
                                    </span>

                                    <span className="text-gray-500">distanceToTarget</span>
                                    <span className="text-gray-300">
                                        {debugData.distanceToTarget != null
                                            ? debugData.distanceToTarget.toFixed(5)
                                            : '—'}
                                    </span>

                                    <span className="text-gray-500">consecutive</span>
                                    <span className="text-gray-300">{debugData.consecutiveFrames}</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
