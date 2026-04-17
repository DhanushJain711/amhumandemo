'use client';

/**
 * Challenge Controls
 *
 * Presentational sidebar controls for the challenge playground panel.
 * All state values and callbacks are passed as props — no hooks are called
 * inside this component.
 *
 * Sections:
 *   Modalities     — checkbox toggles for face, hand, and voice
 *   Time Limit     — optional range slider override (3–10 s)
 *   Auto-advance   — toggle switch; restarts sessions automatically
 *   Debug          — toggle switch for debug panel visibility
 *   Model Status   — live status indicators for face mesh, hand tracking, speech
 */

import React from 'react';

// ──────────────────────────────────────────────────────────
// Props
// ──────────────────────────────────────────────────────────

interface ChallengeControlsProps {
    // Type filter
    includeFace: boolean;
    includeHand: boolean;
    includeVoice: boolean;
    includeCrossModal: boolean;
    onToggleFace: () => void;
    onToggleHand: () => void;
    onToggleVoice: () => void;
    onToggleCrossModal: () => void;
    // Time limit
    timeLimitOverride: number | null;
    onTimeLimitChange: (value: number | null) => void;
    // Auto-advance
    autoAdvance: boolean;
    onToggleAutoAdvance: () => void;
    // Debug panel
    showDebug: boolean;
    onToggleDebug: () => void;
    // Model status
    faceMeshStatus: 'off' | 'loading' | 'running';
    handTrackingStatus: 'off' | 'loading' | 'running';
    speechStatus: 'off' | 'running' | 'unsupported';
    // Stream status
    isStreamActive: boolean;
}

// ──────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────

interface SectionProps {
    title: string;
    children: React.ReactNode;
}

function Section({ title, children }: SectionProps): React.JSX.Element {
    return (
        <div className="py-4 border-b border-gray-800 last:border-b-0">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">
                {title}
            </p>
            {children}
        </div>
    );
}

// ─── Toggle switch ──────────────────────────────────────

interface ToggleSwitchProps {
    enabled: boolean;
    onToggle: () => void;
    label: string;
}

function ToggleSwitch({ enabled, onToggle, label }: ToggleSwitchProps): React.JSX.Element {
    return (
        <button
            role="switch"
            aria-checked={enabled}
            onClick={onToggle}
            className="flex items-center justify-between w-full group"
        >
            <span className="text-sm text-gray-300 group-hover:text-white transition-colors">
                {label}
            </span>
            {/* Track */}
            <span
                className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 transition-colors duration-200 ${
                    enabled
                        ? 'bg-emerald-500 border-emerald-500'
                        : 'bg-gray-700 border-gray-700'
                }`}
            >
                {/* Thumb */}
                <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${
                        enabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                />
            </span>
        </button>
    );
}

// ─── Modality checkbox row ──────────────────────────────

interface ModalityRowProps {
    label: string;
    checked: boolean;
    onToggle: () => void;
    /** Tailwind color class for the enabled dot, e.g. 'bg-blue-400' */
    dotColor: string;
}

function ModalityRow({ label, checked, onToggle, dotColor }: ModalityRowProps): React.JSX.Element {
    return (
        <label className="flex items-center justify-between cursor-pointer group">
            <div className="flex items-center gap-2">
                {/* Colored status dot */}
                <span
                    className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
                        checked ? dotColor : 'bg-gray-600'
                    }`}
                />
                <span className="text-sm text-gray-300 group-hover:text-white transition-colors select-none">
                    {label}
                </span>
            </div>
            {/* Visually hidden native checkbox; custom appearance via span */}
            <input
                type="checkbox"
                checked={checked}
                onChange={onToggle}
                className="sr-only"
            />
            <span
                className={`w-4 h-4 rounded border transition-colors ${
                    checked
                        ? 'bg-emerald-400 border-emerald-400'
                        : 'border-gray-600 bg-transparent'
                }`}
            />
        </label>
    );
}

// ─── Model status indicator ─────────────────────────────

type ModelStatus = 'off' | 'loading' | 'running' | 'unsupported';

const STATUS_DOT: Record<ModelStatus, string> = {
    off:         'bg-gray-600',
    loading:     'bg-amber-400 animate-pulse',
    running:     'bg-emerald-400',
    unsupported: 'bg-red-400',
};

const STATUS_LABEL: Record<ModelStatus, string> = {
    off:         'off',
    loading:     'loading',
    running:     'running',
    unsupported: 'unsupported',
};

interface ModelStatusRowProps {
    label: string;
    status: ModelStatus;
}

function ModelStatusRow({ label, status }: ModelStatusRowProps): React.JSX.Element {
    return (
        <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">{label}</span>
            <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[status]}`} />
                <span className="text-xs font-mono text-gray-500">{STATUS_LABEL[status]}</span>
            </div>
        </div>
    );
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function ChallengeControls({
    includeFace,
    includeHand,
    includeVoice,
    includeCrossModal,
    onToggleFace,
    onToggleHand,
    onToggleVoice,
    onToggleCrossModal,
    timeLimitOverride,
    onTimeLimitChange,
    autoAdvance,
    onToggleAutoAdvance,
    showDebug,
    onToggleDebug,
    faceMeshStatus,
    handTrackingStatus,
    speechStatus,
    isStreamActive,
}: ChallengeControlsProps): React.JSX.Element {

    const isOverrideEnabled = timeLimitOverride !== null;
    // Displayed slider value — fall back to 5 when override is disabled so the
    // thumb lands at a sensible position the first time it is enabled.
    const sliderValue = timeLimitOverride ?? 5;

    return (
        <div className="rounded-xl bg-gray-900 border border-gray-800 px-4 py-1">

            {/* ── Modalities ──────────────────────────────── */}
            <Section title="Modalities">
                <div className="space-y-2.5">
                    <ModalityRow
                        label="Face"
                        checked={includeFace}
                        onToggle={onToggleFace}
                        dotColor="bg-blue-400"
                    />
                    <ModalityRow
                        label="Hand"
                        checked={includeHand}
                        onToggle={onToggleHand}
                        dotColor="bg-purple-400"
                    />
                    <ModalityRow
                        label="Voice"
                        checked={includeVoice}
                        onToggle={onToggleVoice}
                        dotColor="bg-amber-400"
                    />
                    <ModalityRow
                        label="Cross-Modal"
                        checked={includeCrossModal}
                        onToggle={onToggleCrossModal}
                        dotColor="bg-teal-400"
                    />
                </div>
            </Section>

            {/* ── Time Limit ──────────────────────────────── */}
            <Section title="Time Limit">
                <div className="space-y-3">
                    {/* Override checkbox */}
                    <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={isOverrideEnabled}
                            onChange={() =>
                                onTimeLimitChange(isOverrideEnabled ? null : 5)
                            }
                            className="sr-only"
                        />
                        <span
                            className={`w-4 h-4 rounded border transition-colors shrink-0 ${
                                isOverrideEnabled
                                    ? 'bg-emerald-400 border-emerald-400'
                                    : 'border-gray-600 bg-transparent'
                            }`}
                        />
                        <span className="text-sm text-gray-300 group-hover:text-white transition-colors select-none">
                            Override time limit
                        </span>
                    </label>

                    {/* Slider — only rendered when override is active */}
                    {isOverrideEnabled && (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-gray-500">3 s</span>
                                <span className="text-xs font-mono text-gray-300">
                                    {sliderValue} s
                                </span>
                                <span className="text-xs text-gray-500">10 s</span>
                            </div>
                            <input
                                type="range"
                                min={3}
                                max={10}
                                step={1}
                                value={sliderValue}
                                onChange={(e) =>
                                    onTimeLimitChange(Number(e.target.value))
                                }
                                className="w-full h-1.5 rounded-full appearance-none bg-gray-700 accent-emerald-400 cursor-pointer"
                            />
                        </div>
                    )}

                    {/* Default label when override is disabled */}
                    {!isOverrideEnabled && (
                        <p className="text-xs text-gray-600">
                            Using per-action default from challenge pool
                        </p>
                    )}
                </div>
            </Section>

            {/* ── Auto-advance ────────────────────────────── */}
            <Section title="Session">
                <div className="space-y-2">
                    <ToggleSwitch
                        enabled={autoAdvance}
                        onToggle={onToggleAutoAdvance}
                        label="Auto-advance"
                    />
                    {autoAdvance && (
                        <p className="text-xs text-gray-600 pl-0.5">
                            Sessions restart automatically after completion
                        </p>
                    )}
                </div>
            </Section>

            {/* ── Debug ───────────────────────────────────── */}
            <Section title="Debug">
                <ToggleSwitch
                    enabled={showDebug}
                    onToggle={onToggleDebug}
                    label="Show debug panel"
                />
            </Section>

            {/* ── Model Status ────────────────────────────── */}
            <Section title="Model Status">
                <div className="space-y-2">
                    <ModelStatusRow label="Face Mesh" status={faceMeshStatus} />
                    <ModelStatusRow label="Hand Tracking" status={handTrackingStatus} />
                    <ModelStatusRow label="Speech" status={speechStatus} />
                    {/* Stream liveness indicator */}
                    <div className="flex items-center justify-between pt-1 border-t border-gray-800 mt-1">
                        <span className="text-xs text-gray-400">Camera stream</span>
                        <div className="flex items-center gap-1.5">
                            <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                    isStreamActive
                                        ? 'bg-emerald-400 animate-pulse'
                                        : 'bg-gray-600'
                                }`}
                            />
                            <span className="text-xs font-mono text-gray-500">
                                {isStreamActive ? 'active' : 'inactive'}
                            </span>
                        </div>
                    </div>
                </div>
            </Section>
        </div>
    );
}
