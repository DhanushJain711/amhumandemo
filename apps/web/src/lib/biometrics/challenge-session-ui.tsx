'use client';

/**
 * Challenge Session UI
 *
 * Presentational component that renders the full visual interface for a
 * liveness challenge session. Receives all data and callbacks as props —
 * no hooks are called inside this component.
 *
 * IMPORTANT: The {children} block (video + canvas overlays) is rendered in
 * a single stable DOM location that is NEVER unmounted between phase
 * transitions. Phase-specific content is layered on top as overlays or
 * rendered outside the video container. This prevents React from destroying
 * and recreating the <video> and <canvas> DOM elements, which would kill
 * the camera feed (srcObject lost) and MediaPipe detection loops.
 *
 * Phase rendering map:
 *   idle       → camera feed dimmed, "Start Liveness Test" overlay
 *   countdown  → live feed, large countdown number centered on feed
 *   active     → instruction bar above feed, timer overlay, progress/confidence bars below
 *   success    → green flash overlay on feed
 *   complete   → results summary card (feed hidden via CSS, not unmounted)
 */

import React from 'react';
import { ChallengeType } from '@amhuman/biometrics';
import type { UseChallengeSessionReturn } from '@/lib/biometrics/use-challenge-session';

// ──────────────────────────────────────────────────────────
// Modality style map
// ──────────────────────────────────────────────────────────

const MODALITY_STYLE: Record<ChallengeType, { label: string; classes: string }> = {
    [ChallengeType.FACE_MOVEMENT]:   { label: 'FACE',   classes: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    [ChallengeType.FACE_EXPRESSION]: { label: 'FACE',   classes: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    [ChallengeType.HAND_GESTURE]:    { label: 'HAND',   classes: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
    [ChallengeType.VOICE_PHRASE]:    { label: 'VOICE',  classes: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
    [ChallengeType.VOICE_REPEAT]:    { label: 'VOICE',  classes: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
    [ChallengeType.DEVICE_TILT]:     { label: 'DEVICE', classes: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
    [ChallengeType.CROSS_MODAL]:     { label: 'CROSS',  classes: 'bg-teal-500/15 text-teal-400 border-teal-500/30' },
};

// ──────────────────────────────────────────────────────────
// Props
// ──────────────────────────────────────────────────────────

interface ChallengeSessionUIProps extends UseChallengeSessionReturn {
    children: React.ReactNode;
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function ChallengeSessionUI({
    phase,
    sequence,
    currentAction,
    currentActionIndex,
    totalActions,
    countdownRemaining,
    actionTimeRemaining,
    results,
    sessionResult,
    detection,
    startSession,
    skipAction,
    resetSession,
    children,
}: ChallengeSessionUIProps): React.JSX.Element {

    // ── Progress dots ──────────────────────────────────────

    function renderProgressDots(): React.ReactNode {
        if (totalActions === 0) return null;

        return (
            <div className="flex items-center justify-center gap-2">
                {Array.from({ length: totalActions }, (_, i) => {
                    // Completed action — check pass/fail from results array
                    if (i < results.length) {
                        const result = results[i];
                        const passed = result?.passed ?? false;
                        return (
                            <span
                                key={i}
                                className={`w-3 h-3 rounded-full ${passed ? 'bg-emerald-400' : 'bg-red-400'}`}
                            />
                        );
                    }

                    // Current action in active phase
                    if (i === currentActionIndex && phase === 'active') {
                        return (
                            <span
                                key={i}
                                className="w-3 h-3 rounded-full bg-white animate-pulse"
                            />
                        );
                    }

                    // Future action
                    return (
                        <span
                            key={i}
                            className="w-3 h-3 rounded-full bg-gray-300"
                        />
                    );
                })}
            </div>
        );
    }

    // ── Derived values ────────────────────────────────────

    const isActive = phase === 'active' && currentAction !== null;
    const style = isActive ? MODALITY_STYLE[currentAction.type] : null;
    const timerPct = isActive && currentAction.timeLimit > 0
        ? (actionTimeRemaining / currentAction.timeLimit) * 100
        : 0;
    const isTimerLow = actionTimeRemaining <= 3;

    // ── Complete phase data ───────────────────────────────

    const isComplete = phase === 'complete' && sequence !== null;
    const passed = sessionResult?.overallPassed ?? false;
    const passedCount = results.filter((r) => r.passed).length;
    const passedResults = results.filter((r) => r.passed);
    const avgConfidence =
        passedResults.length > 0
            ? passedResults.reduce((sum, r) => sum + r.confidence, 0) / passedResults.length
            : 0;
    const durationSec =
        isComplete && sessionResult !== null
            ? ((sessionResult.completedAt - sequence.createdAt) / 1000).toFixed(1)
            : '—';

    // ── Render ────────────────────────────────────────────

    return (
        <div className="space-y-3">

            {/* ── Instruction bar (active phase only) ────────────── */}
            {isActive && style && (
                <div className="flex items-center gap-3 px-1">
                    <span className={`px-2 py-0.5 rounded text-xs font-bold border ${style.classes}`}>
                        {style.label}
                    </span>
                    <span className="text-lg font-semibold text-gray-900">
                        {currentAction.instruction}
                    </span>
                </div>
            )}

            {/* ── Stable video container — NEVER unmounted ────────── */}
            {/* Hidden via CSS (not conditional rendering) during complete phase */}
            {/* to preserve video srcObject and canvas refs across all phases. */}
            <div
                className={`relative rounded-xl overflow-hidden bg-gray-900 border border-gray-800 ${
                    isComplete ? 'hidden' : ''
                }`}
            >
                {children}

                {/* ── Phase overlays (layered on top of video) ──────── */}

                {/* Idle: dimmed overlay with start button */}
                {phase === 'idle' && (
                    <div className="absolute inset-0 bg-black/50 z-10 flex items-center justify-center">
                        <button
                            onClick={startSession}
                            className="px-6 py-3 rounded-xl text-sm font-semibold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors"
                        >
                            Start Liveness Test
                        </button>
                    </div>
                )}

                {/* Countdown: large number */}
                {phase === 'countdown' && (
                    <div className="absolute inset-0 flex items-center justify-center z-10">
                        <span className="text-8xl font-bold text-white drop-shadow-lg">
                            {countdownRemaining}
                        </span>
                    </div>
                )}

                {/* Active: timer badge */}
                {isActive && (
                    <div className="absolute top-3 right-3 z-10">
                        <span
                            className={`text-2xl font-mono font-bold bg-black/60 rounded px-3 py-1 ${
                                isTimerLow ? 'text-red-400' : 'text-emerald-400'
                            }`}
                        >
                            {actionTimeRemaining}s
                        </span>
                    </div>
                )}

                {/* Success: green flash */}
                {phase === 'success' && (
                    <div className="absolute inset-0 bg-emerald-500/20 z-10 flex items-center justify-center">
                        <span className="px-4 py-2 rounded-xl text-lg font-bold bg-green-500/20 text-green-400 border border-green-500/30">
                            PASS
                        </span>
                    </div>
                )}
            </div>

            {/* ── Phase-specific content below video ──────────────── */}

            {/* Idle: description */}
            {phase === 'idle' && (
                <p className="text-sm text-gray-500 text-center">
                    Complete a randomized sequence of face, hand, and voice challenges.
                </p>
            )}

            {/* Countdown: "Get ready" text + progress dots */}
            {phase === 'countdown' && (
                <>
                    <p className="text-lg text-gray-600 text-center">Get ready...</p>
                    {totalActions > 0 && (
                        <div className="flex items-center justify-center gap-2">
                            {Array.from({ length: totalActions }, (_, i) => (
                                <span key={i} className="w-3 h-3 rounded-full bg-gray-300" />
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* Active: timer bar, confidence bar, progress dots, skip button */}
            {isActive && (
                <>
                    {/* Timer progress bar */}
                    <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                                isTimerLow ? 'bg-red-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${timerPct}%` }}
                        />
                    </div>

                    {/* Confidence bar */}
                    <div>
                        <div className="h-1 bg-gray-200 rounded-full overflow-hidden mt-2">
                            <div
                                className="h-full bg-blue-500 rounded-full transition-all duration-100"
                                style={{ width: `${detection.confidence * 100}%` }}
                            />
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                            {(detection.confidence * 100).toFixed(0)}% confidence
                            {detection.baselineReady ? ' · baseline ready' : ' · calibrating...'}
                        </p>
                    </div>

                    {/* Progress dots */}
                    {renderProgressDots()}

                    {/* Skip button */}
                    <div className="text-center">
                        <button
                            onClick={skipAction}
                            className="text-xs text-gray-600 hover:text-gray-400 underline transition-colors"
                        >
                            Skip
                        </button>
                    </div>
                </>
            )}

            {/* Success: progress dots */}
            {phase === 'success' && renderProgressDots()}

            {/* Complete: results summary card */}
            {isComplete && (
                <div className="rounded-xl bg-white border border-gray-200 p-6 space-y-5">
                    {/* Header row */}
                    <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold text-gray-900">Session Complete</h2>
                        <span
                            className={`px-3 py-1 rounded-full text-xs font-bold border ${
                                passed
                                    ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                    : 'bg-red-500/15 text-red-400 border-red-500/30'
                            }`}
                        >
                            {passed ? 'PASS' : 'FAIL'}
                        </span>
                    </div>

                    {/* Stats grid */}
                    <div className="grid grid-cols-3 gap-4">
                        <div className="text-center p-3 rounded-lg bg-gray-50 border border-gray-100">
                            <p className="text-xs text-gray-500 mb-1">Passed</p>
                            <p className="text-2xl font-bold text-gray-900">
                                {passedCount}/{totalActions}
                            </p>
                        </div>
                        <div className="text-center p-3 rounded-lg bg-gray-50 border border-gray-100">
                            <p className="text-xs text-gray-500 mb-1">Avg Confidence</p>
                            <p className="text-2xl font-bold text-gray-900">
                                {(avgConfidence * 100).toFixed(0)}%
                            </p>
                        </div>
                        <div className="text-center p-3 rounded-lg bg-gray-50 border border-gray-100">
                            <p className="text-xs text-gray-500 mb-1">Duration</p>
                            <p className="text-2xl font-bold text-gray-900">{durationSec}s</p>
                        </div>
                    </div>

                    {/* Per-action results list */}
                    <div className="space-y-2">
                        {results.map((result) => {
                            const action = sequence.actions.find((a) => a.id === result.actionId);
                            if (!action) return null;

                            const actionStyle = MODALITY_STYLE[action.type];
                            const responseSec =
                                result.completedAt !== null
                                    ? ((result.completedAt - result.startedAt) / 1000).toFixed(1)
                                    : null;

                            return (
                                <div
                                    key={result.actionId}
                                    className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-100"
                                >
                                    {/* Left: modality badge + instruction */}
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span
                                            className={`shrink-0 px-2 py-0.5 rounded text-xs font-bold border ${actionStyle.classes}`}
                                        >
                                            {actionStyle.label}
                                        </span>
                                        <span className="text-sm text-gray-700 truncate">
                                            {action.instruction}
                                        </span>
                                    </div>

                                    {/* Right: pass/fail + confidence + response time */}
                                    <div className="flex items-center gap-2 shrink-0 ml-3">
                                        <span
                                            className={`px-2 py-0.5 rounded text-xs font-bold border ${
                                                result.passed
                                                    ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                                    : 'bg-red-500/15 text-red-400 border-red-500/30'
                                            }`}
                                        >
                                            {result.passed ? 'PASS' : 'FAIL'}
                                        </span>
                                        <span className="text-xs text-gray-500 font-mono">
                                            {(result.confidence * 100).toFixed(0)}%
                                        </span>
                                        {responseSec !== null && (
                                            <span className="text-xs text-gray-600 font-mono">
                                                {responseSec}s
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-3 pt-1">
                        <button
                            onClick={startSession}
                            className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors"
                        >
                            Try Again
                        </button>
                        <button
                            onClick={resetSession}
                            className="px-4 py-2 rounded-lg text-sm font-medium bg-transparent text-gray-600 border border-gray-300 hover:border-gray-400 hover:text-gray-800 transition-colors"
                        >
                            Reset
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
