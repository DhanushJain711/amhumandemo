'use client';

/**
 * Challenge Debug Panel
 *
 * Compact presentational panel that surfaces raw detector outputs in real time.
 * Receives all data as props — no hooks are called inside this component.
 *
 * Sections:
 *   Session        — current phase, active action type and ID
 *   Active Detector — highlighted view of whichever detector is currently in use
 *   All Detectors  — grid overview of all three detectors' states
 */

import React from 'react';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

interface DetectorState {
    detected: boolean;
    confidence: number;
    baselineReady: boolean;
}

interface VoiceDetectorState extends DetectorState {
    transcript: string;
}

interface ChallengeDebugPanelProps {
    phase: string;
    currentActionType: string | null;
    currentActionId: string | null;
    faceDetector: DetectorState;
    handDetector: DetectorState;
    voiceDetector: VoiceDetectorState;
    activeDetector: 'face' | 'hand' | 'voice' | 'cross' | 'none';
}

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

// Dot color per active detector
const ACTIVE_DETECTOR_DOT: Record<ChallengeDebugPanelProps['activeDetector'], string> = {
    face:  'bg-blue-400',
    hand:  'bg-purple-400',
    voice: 'bg-amber-400',
    cross: 'bg-teal-400',
    none:  'bg-gray-600',
};

// Accent color for the confidence bar per detector type
const DETECTOR_BAR_COLOR: Record<'face' | 'hand' | 'voice', string> = {
    face:  'bg-blue-400',
    hand:  'bg-purple-400',
    voice: 'bg-amber-400',
};

// ──────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────

/** Small colored status dot. */
function StatusDot({ active }: { active: boolean }): React.JSX.Element {
    return (
        <span
            className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                active ? 'bg-emerald-400' : 'bg-red-400'
            }`}
        />
    );
}

/** Thin horizontal confidence bar. */
function ConfidenceBar({
    confidence,
    colorClass,
}: {
    confidence: number;
    colorClass: string;
}): React.JSX.Element {
    const pct = Math.max(0, Math.min(1, confidence)) * 100;
    return (
        <div className="h-0.5 w-full bg-gray-800 rounded-full overflow-hidden">
            <div
                className={`h-full rounded-full transition-all duration-100 ${colorClass}`}
                style={{ width: `${pct}%` }}
            />
        </div>
    );
}

/** Section header with consistent spacing and label style. */
function SectionHeader({ label }: { label: string }): React.JSX.Element {
    return (
        <p className="text-gray-600 uppercase tracking-wider text-[10px] font-semibold mb-1.5">
            {label}
        </p>
    );
}

/** Key/value row used in the session and active detector sections. */
function Row({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
    return (
        <div className="flex items-baseline gap-2">
            <span className="text-gray-500 w-28 shrink-0">{label}</span>
            <span className="text-gray-300 break-all">{children}</span>
        </div>
    );
}

/** Highlighted block for the active detector, with its full state. */
function ActiveDetectorBlock({
    name,
    detector,
    barColor,
    showTranscript,
    transcript,
}: {
    name: string;
    detector: DetectorState;
    barColor: string;
    showTranscript?: boolean;
    transcript?: string;
}): React.JSX.Element {
    const confidencePct = (Math.max(0, Math.min(1, detector.confidence)) * 100).toFixed(0);

    return (
        <div className="rounded-md bg-gray-900 border border-gray-700 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
                <span className="text-gray-200 font-semibold">{name}</span>
                <StatusDot active={detector.detected} />
            </div>

            <div className="space-y-1">
                <Row label="detected">
                    <span className={detector.detected ? 'text-emerald-400' : 'text-red-400'}>
                        {String(detector.detected)}
                    </span>
                </Row>
                <Row label="confidence">
                    <span className={detector.confidence >= 0.5 ? 'text-emerald-400' : 'text-gray-400'}>
                        {confidencePct}%
                    </span>
                </Row>
                <Row label="baselineReady">
                    <span className={detector.baselineReady ? 'text-emerald-400' : 'text-gray-500'}>
                        {String(detector.baselineReady)}
                    </span>
                </Row>
            </div>

            <ConfidenceBar confidence={detector.confidence} colorClass={barColor} />

            {showTranscript && (
                <div>
                    <p className="text-gray-600 text-[10px] uppercase tracking-wider mb-0.5">transcript</p>
                    <p className="text-gray-400 break-all leading-relaxed">
                        {transcript?.trim() !== '' ? transcript : (
                            <span className="text-gray-700 italic">—</span>
                        )}
                    </p>
                </div>
            )}
        </div>
    );
}

/** Compact single-detector card for the "All Detectors" grid. */
function DetectorCard({
    name,
    detector,
    barColor,
    showTranscript,
    transcript,
}: {
    name: string;
    detector: DetectorState;
    barColor: string;
    showTranscript?: boolean;
    transcript?: string;
}): React.JSX.Element {
    const confidencePct = (Math.max(0, Math.min(1, detector.confidence)) * 100).toFixed(0);

    return (
        <div className="rounded-md bg-gray-900/60 border border-gray-800 p-2 space-y-1.5">
            {/* Name + detected dot */}
            <div className="flex items-center justify-between">
                <span className="text-gray-400 font-medium">{name}</span>
                <StatusDot active={detector.detected} />
            </div>

            {/* Confidence bar */}
            <ConfidenceBar confidence={detector.confidence} colorClass={barColor} />

            {/* Stats row */}
            <div className="flex items-center justify-between">
                <span className="text-gray-500">{confidencePct}%</span>
                <span className={`${detector.baselineReady ? 'text-emerald-400' : 'text-gray-600'}`}>
                    {detector.baselineReady ? 'ready' : 'calibrating'}
                </span>
            </div>

            {/* Transcript (voice only) */}
            {showTranscript && (
                <p className="text-gray-500 break-all leading-tight">
                    {transcript?.trim() !== '' ? transcript : (
                        <span className="text-gray-700 italic">—</span>
                    )}
                </p>
            )}
        </div>
    );
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function ChallengeDebugPanel({
    phase,
    currentActionType,
    currentActionId,
    faceDetector,
    handDetector,
    voiceDetector,
    activeDetector,
}: ChallengeDebugPanelProps): React.JSX.Element {
    const activeDotClass = ACTIVE_DETECTOR_DOT[activeDetector];

    // Resolve the active detector's data for the highlighted section
    const activeDetectorData: { name: string; state: DetectorState; barColor: string; isVoice: boolean } | null =
        activeDetector === 'face'
            ? { name: 'Face', state: faceDetector, barColor: DETECTOR_BAR_COLOR.face, isVoice: false }
            : activeDetector === 'hand'
            ? { name: 'Hand', state: handDetector, barColor: DETECTOR_BAR_COLOR.hand, isVoice: false }
            : activeDetector === 'voice'
            ? { name: 'Voice', state: voiceDetector, barColor: DETECTOR_BAR_COLOR.voice, isVoice: true }
            : activeDetector === 'cross'
            ? { name: 'Cross-Modal (Face + Hand)', state: faceDetector, barColor: 'bg-teal-400', isVoice: false }
            : null;

    return (
        <div className="rounded-xl bg-gray-950 border border-gray-800 text-xs font-mono text-gray-400 overflow-hidden">
            {/* ── Header ─────────────────────────────────────────── */}
            <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-800 bg-black/40">
                <span
                    className={`w-2 h-2 rounded-full shrink-0 ${activeDotClass}`}
                />
                <span className="text-gray-300 font-semibold tracking-wide">Debug Panel</span>
                <span className="ml-auto text-gray-600 text-[10px] uppercase tracking-wider">
                    {activeDetector !== 'none' ? activeDetector : 'idle'}
                </span>
            </div>

            {/* ── Body — scrollable ───────────────────────────────── */}
            <div className="max-h-[480px] overflow-y-auto p-3 space-y-4">

                {/* ── Session ──────────────────────────────────────── */}
                <div>
                    <SectionHeader label="Session" />
                    <div className="space-y-0.5">
                        <Row label="phase">
                            <span className="text-gray-200">{phase}</span>
                        </Row>
                        <Row label="actionType">
                            {currentActionType !== null ? (
                                <span className="text-gray-200">{currentActionType}</span>
                            ) : (
                                <span className="text-gray-700">—</span>
                            )}
                        </Row>
                        <Row label="actionId">
                            {currentActionId !== null ? (
                                <span className="text-gray-200">{currentActionId}</span>
                            ) : (
                                <span className="text-gray-700">—</span>
                            )}
                        </Row>
                    </div>
                </div>

                {/* ── Active Detector ───────────────────────────────── */}
                <div>
                    <SectionHeader label="Active Detector" />
                    {activeDetectorData !== null ? (
                        <ActiveDetectorBlock
                            name={activeDetectorData.name}
                            detector={activeDetectorData.state}
                            barColor={activeDetectorData.barColor}
                            showTranscript={activeDetectorData.isVoice}
                            transcript={activeDetectorData.isVoice ? voiceDetector.transcript : undefined}
                        />
                    ) : (
                        <p className="text-gray-700 italic">No detector active</p>
                    )}
                </div>

                {/* ── All Detectors ─────────────────────────────────── */}
                <div>
                    <SectionHeader label="All Detectors" />
                    <div className="grid grid-cols-1 gap-2">
                        <DetectorCard
                            name="Face"
                            detector={faceDetector}
                            barColor={DETECTOR_BAR_COLOR.face}
                        />
                        <DetectorCard
                            name="Hand"
                            detector={handDetector}
                            barColor={DETECTOR_BAR_COLOR.hand}
                        />
                        <DetectorCard
                            name="Voice"
                            detector={voiceDetector}
                            barColor={DETECTOR_BAR_COLOR.voice}
                            showTranscript
                            transcript={voiceDetector.transcript}
                        />
                    </div>
                </div>

            </div>
        </div>
    );
}
