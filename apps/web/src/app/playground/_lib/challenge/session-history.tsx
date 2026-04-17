'use client';

/**
 * Session History
 *
 * Presentational component that renders a collapsible list of past
 * ChallengeSessionResult entries. Each row is compact and shows the
 * overall pass/fail badge, actions passed count, average confidence
 * (for passing sessions), duration, and wall-clock time.
 *
 * Renders nothing interactive — all data is passed in as props.
 */

import React, { useState } from 'react';
import type { ChallengeSequence, ChallengeSessionResult } from './types';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

export interface SessionHistoryEntry {
    result: ChallengeSessionResult;
    sequence: ChallengeSequence;
    timestamp: number;
}

interface SessionHistoryProps {
    sessions: SessionHistoryEntry[];
}

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const MAX_DISPLAYED_SESSIONS = 20;

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function SessionHistory({ sessions }: SessionHistoryProps): React.JSX.Element {
    const [isExpanded, setIsExpanded] = useState(false);

    // ── Empty state ────────────────────────────────────────

    if (sessions.length === 0) {
        return (
            <p className="text-sm text-gray-500">No sessions yet</p>
        );
    }

    // ── Populated state ────────────────────────────────────

    const displayedSessions = sessions.slice(0, MAX_DISPLAYED_SESSIONS);

    return (
        <div className="rounded-xl bg-gray-900 border border-gray-800 p-4">
            {/* Collapsible header */}
            <button
                onClick={() => setIsExpanded((prev) => !prev)}
                className="flex items-center justify-between w-full text-left"
            >
                <h2 className="text-sm font-medium text-gray-400">
                    Session History ({sessions.length})
                </h2>
                <span className="text-xs text-gray-600 font-mono">
                    {isExpanded ? '▲ collapse' : '▼ expand'}
                </span>
            </button>

            {/* Session rows — only rendered when expanded */}
            {isExpanded && (
                <div className="mt-3 space-y-2">
                    {displayedSessions.map((entry) => {
                        const { result, sequence, timestamp } = entry;

                        const totalActions = sequence.actions.length;
                        const passedCount = result.results.filter((r) => r.passed).length;

                        // Average confidence across passing results only
                        const passedResults = result.results.filter((r) => r.passed);
                        const avgConfidence =
                            passedResults.length > 0
                                ? passedResults.reduce((sum, r) => sum + r.confidence, 0) /
                                  passedResults.length
                                : null;

                        // Duration from sequence creation to session completion
                        const durationSec = ((result.completedAt - sequence.createdAt) / 1000).toFixed(1);

                        const timeLabel = new Date(timestamp).toLocaleTimeString();

                        return (
                            <div
                                key={result.sequenceId}
                                className="flex items-center justify-between p-3 rounded-lg bg-gray-800/50 text-sm"
                            >
                                {/* Left: pass/fail badge + actions passed */}
                                <div className="flex items-center gap-2">
                                    <span
                                        className={`px-2 py-0.5 rounded text-xs font-bold border ${
                                            result.overallPassed
                                                ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                                : 'bg-red-500/15 text-red-400 border-red-500/30'
                                        }`}
                                    >
                                        {result.overallPassed ? 'PASS' : 'FAIL'}
                                    </span>
                                    <span className="text-xs text-gray-400 font-mono">
                                        {passedCount}/{totalActions}
                                    </span>
                                </div>

                                {/* Right: avg confidence (pass only), duration, timestamp */}
                                <div className="flex items-center gap-3 shrink-0">
                                    {result.overallPassed && avgConfidence !== null && (
                                        <span className="text-xs text-gray-500 font-mono">
                                            {(avgConfidence * 100).toFixed(0)}% conf
                                        </span>
                                    )}
                                    <span className="text-xs text-gray-500 font-mono">
                                        {durationSec}s
                                    </span>
                                    <span className="text-xs text-gray-600">
                                        {timeLabel}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
