'use client';

/**
 * Challenge Session Page
 *
 * Wires the multi-modal liveness challenge system into the playground.
 * Acquires camera + microphone, runs MediaPipe Face Mesh and Hand Tracking
 * on the video feed, pipes speech recognition through the audio feed, and
 * orchestrates everything via useChallengeSession.
 *
 * Layout: two-column — left: session UI + debug + history, right: controls sidebar.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMediaPipeFaceMesh } from '../_lib/face/mediapipe-face-mesh';
import { useMediaPipeHands } from '../_lib/palm/mediapipe-hands';
import { useSpeechRecognition } from '../_lib/voice/speech-recognition';
import {
    ChallengeSessionUI,
    ChallengeType,
    useChallengeSession,
    ACTIVE_POOL,
    type ChallengeAction,
} from '../_lib/challenge';
import { useMediaStreams } from '../_lib/challenge/use-media-streams';
import { ChallengeControls } from '../_lib/challenge/challenge-controls';
import { SessionHistory, type SessionHistoryEntry } from '../_lib/challenge/session-history';
import { ChallengeDebugPanel } from '../_lib/challenge/challenge-debug-panel';

// ──────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────

function isFaceType(t: ChallengeType): boolean {
    return t === ChallengeType.FACE_MOVEMENT || t === ChallengeType.FACE_EXPRESSION;
}

function isHandType(t: ChallengeType): boolean {
    return t === ChallengeType.HAND_GESTURE;
}

function isVoiceType(t: ChallengeType): boolean {
    return t === ChallengeType.VOICE_PHRASE || t === ChallengeType.VOICE_REPEAT;
}

function isCrossModalType(t: ChallengeType): boolean {
    return t === ChallengeType.CROSS_MODAL;
}

function activeDetectorFor(
    actionType: ChallengeType | null,
): 'face' | 'hand' | 'voice' | 'cross' | 'none' {
    if (!actionType) return 'none';
    if (isFaceType(actionType)) return 'face';
    if (isHandType(actionType)) return 'hand';
    if (isVoiceType(actionType)) return 'voice';
    if (isCrossModalType(actionType)) return 'cross';
    return 'none';
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export default function ChallengePanel(): React.JSX.Element {
    // ── Media streams ────────────────────────────────────
    const media = useMediaStreams();
    const faceMeshCanvasRef = useRef<HTMLCanvasElement>(null);
    const handCanvasRef = useRef<HTMLCanvasElement>(null);

    // ── MediaPipe models ─────────────────────────────────
    const faceMesh = useMediaPipeFaceMesh(media.videoRef, faceMeshCanvasRef, true);
    const hands = useMediaPipeHands(media.videoRef, handCanvasRef);

    // ── Speech recognition ───────────────────────────────
    const speech = useSpeechRecognition(media.analyserRef);

    // ── Controls state ───────────────────────────────────
    const [includeFace, setIncludeFace] = useState(true);
    const [includeHand, setIncludeHand] = useState(true);
    const [includeVoice, setIncludeVoice] = useState(true);
    const [includeCrossModal, setIncludeCrossModal] = useState(true);
    const [timeLimitOverride, setTimeLimitOverride] = useState<number | null>(null);
    const [autoAdvance, setAutoAdvance] = useState(false);
    const [showDebug, setShowDebug] = useState(false);

    // ── Session history ──────────────────────────────────
    const [sessionHistory, setSessionHistory] = useState<SessionHistoryEntry[]>([]);

    // ── Filtered pool ────────────────────────────────────
    const filteredPool = useMemo<readonly ChallengeAction[]>(() => {
        const pool = ACTIVE_POOL.filter((a) => {
            if (isFaceType(a.type)) return includeFace;
            if (isHandType(a.type)) return includeHand;
            if (isVoiceType(a.type)) return includeVoice;
            if (isCrossModalType(a.type)) return includeCrossModal;
            return false;
        });
        // Fallback: if everything is toggled off, use the full pool
        return pool.length > 0 ? pool : ACTIVE_POOL;
    }, [includeFace, includeHand, includeVoice, includeCrossModal]);

    // ── Apply time limit override ────────────────────────
    const poolWithTimeLimits = useMemo<readonly ChallengeAction[]>(() => {
        if (timeLimitOverride === null) return filteredPool;
        return filteredPool.map((a) => ({ ...a, timeLimit: timeLimitOverride }));
    }, [filteredPool, timeLimitOverride]);

    // ── Challenge session ────────────────────────────────
    const session = useChallengeSession(
        {
            faceMeshResults: faceMesh.results,
            handResults: hands.results,
            handGesture: hands.gesture,
            handGestureScore: hands.gestureScore,
            transcript: speech.fullTranscript,
            interimTranscript: speech.interimTranscript,
            isListening: speech.isRunning,
        },
        {
            pool: poolWithTimeLimits,
        },
    );

    // ── Auto-start models when session enters countdown ──
    useEffect(() => {
        if (session.phase !== 'countdown') return;

        // Start face mesh if not already running
        if (!faceMesh.isRunning && !faceMesh.isLoading && media.isActive) {
            faceMesh.start();
        }
        // Start hand tracking if not already running
        if (!hands.isRunning && !hands.isLoading && media.isActive) {
            hands.start();
        }
        // Start speech recognition if not already running
        if (!speech.isRunning && speech.isSupported) {
            speech.start();
        }
    // Only trigger on phase change, not on model state changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session.phase]);

    // ── Record session to history when complete ──────────
    const lastRecordedSequenceId = useRef<string | null>(null);

    useEffect(() => {
        if (session.phase !== 'complete') return;
        if (!session.sessionResult || !session.sequence) return;
        if (lastRecordedSequenceId.current === session.sequence.id) return;

        lastRecordedSequenceId.current = session.sequence.id;
        setSessionHistory((prev) =>
            [
                {
                    result: session.sessionResult!,
                    sequence: session.sequence!,
                    timestamp: Date.now(),
                },
                ...prev,
            ].slice(0, 20),
        );
    }, [session.phase, session.sessionResult, session.sequence]);

    // ── Auto-advance: restart session after completion ───
    useEffect(() => {
        if (!autoAdvance) return;
        if (session.phase !== 'complete') return;

        const id = setTimeout(() => {
            session.startSession();
        }, 2000);

        return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoAdvance, session.phase, session.startSession]);

    // ── Cleanup ──────────────────────────────────────────
    const handleStop = useCallback(() => {
        if (faceMesh.isRunning) faceMesh.stop();
        if (hands.isRunning) hands.stop();
        if (speech.isRunning) speech.stop();
        media.stop();
    }, [faceMesh, hands, speech, media]);

    // ── Derive model status for controls ─────────────────
    const faceMeshStatus: 'off' | 'loading' | 'running' =
        faceMesh.isRunning ? 'running' : faceMesh.isLoading ? 'loading' : 'off';
    const handTrackingStatus: 'off' | 'loading' | 'running' =
        hands.isRunning ? 'running' : hands.isLoading ? 'loading' : 'off';
    const speechStatus: 'off' | 'running' | 'unsupported' =
        !speech.isSupported ? 'unsupported' : speech.isRunning ? 'running' : 'off';

    // ── Active detector type ─────────────────────────────
    const activeDetector = activeDetectorFor(session.currentAction?.type ?? null);

    // ── FPS badge — show whichever model is active ───────
    const activeFps =
        activeDetector === 'face' && faceMesh.isRunning ? faceMesh.fps
        : activeDetector === 'hand' && hands.isRunning ? hands.fps
        : activeDetector === 'cross' && faceMesh.isRunning && hands.isRunning
            ? Math.min(faceMesh.fps, hands.fps)
        : null;

    return (
        <div className="max-w-6xl mx-auto">
            {/* Header */}
            <div className="mb-6">
                <h1 className="text-xl font-bold text-white mb-1">Challenge Session</h1>
                <p className="text-sm text-gray-400">
                    Multi-modal liveness challenge with real-time face, hand, and voice detection
                </p>
            </div>

            {/* Camera + Mic controls */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
                <button
                    onClick={media.isActive ? handleStop : media.start}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        media.isActive
                            ? 'bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                    }`}
                >
                    {media.isActive ? 'Stop Camera + Mic' : 'Start Camera + Mic'}
                </button>

                {/* Model toggle buttons */}
                {media.isActive && (
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => faceMesh.isRunning ? faceMesh.stop() : faceMesh.start()}
                            disabled={faceMesh.isLoading}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${
                                faceMesh.isRunning
                                    ? 'bg-blue-500/10 text-blue-400 border border-blue-500/30'
                                    : 'bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700'
                            }`}
                        >
                            {faceMesh.isLoading ? 'Loading...' : faceMesh.isRunning ? 'Face Mesh ON' : 'Face Mesh'}
                        </button>
                        <button
                            onClick={() => hands.isRunning ? hands.stop() : hands.start()}
                            disabled={hands.isLoading}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${
                                hands.isRunning
                                    ? 'bg-purple-500/10 text-purple-400 border border-purple-500/30'
                                    : 'bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700'
                            }`}
                        >
                            {hands.isLoading ? 'Loading...' : hands.isRunning ? 'Hand Track ON' : 'Hand Track'}
                        </button>
                        <button
                            onClick={() => speech.isRunning ? speech.stop() : speech.start()}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                                speech.isRunning
                                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                                    : speech.isSupported
                                        ? 'bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700'
                                        : 'bg-gray-800 text-gray-600 border border-gray-700 cursor-not-allowed'
                            }`}
                            disabled={!speech.isSupported}
                        >
                            {speech.isRunning ? 'Speech ON' : speech.isSupported ? 'Speech' : 'Speech (N/A)'}
                        </button>
                    </div>
                )}
            </div>

            {/* Error display */}
            {(media.error || faceMesh.error || hands.error || speech.error) && (
                <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
                    <p className="text-sm text-red-400">
                        {media.error || faceMesh.error || hands.error || speech.error}
                    </p>
                    {media.error && (
                        <button
                            onClick={media.start}
                            className="mt-2 text-xs text-red-300 hover:text-red-200 underline"
                        >
                            Retry
                        </button>
                    )}
                </div>
            )}

            {/* Two-column layout */}
            <div className="flex flex-col lg:flex-row gap-6">

                {/* ── Left column: session UI + debug + history ── */}
                <div className="flex-1 min-w-0">

                    {/* Camera placeholder when stream is inactive */}
                    {!media.isActive && !media.error && (
                        <div className="rounded-xl bg-gray-900 border border-gray-800 mb-4 flex items-center justify-center h-80 text-gray-600">
                            <div className="text-center">
                                <span className="text-4xl block mb-3">🎯</span>
                                <p className="text-sm">Click &ldquo;Start Camera + Mic&rdquo; to begin</p>
                            </div>
                        </div>
                    )}

                    {/* Challenge Session UI — wraps the camera feed as children */}
                    {media.isActive && (
                        <ChallengeSessionUI {...session}>
                            {/* Camera feed with landmark overlays */}
                            <div className="relative">
                                <video
                                    ref={media.videoRef}
                                    autoPlay
                                    playsInline
                                    muted
                                    className="w-full"
                                    style={{ transform: 'scaleX(-1)' }}
                                />
                                {/* Face mesh overlay canvas — z-20 to render above ChallengeSessionUI overlays (z-10) */}
                                <canvas
                                    ref={faceMeshCanvasRef}
                                    className="absolute top-0 left-0 w-full h-full pointer-events-none z-20"
                                    style={{ transform: 'scaleX(-1)' }}
                                />
                                {/* Hand tracking overlay canvas — z-20 to render above ChallengeSessionUI overlays (z-10) */}
                                <canvas
                                    ref={handCanvasRef}
                                    className="absolute top-0 left-0 w-full h-full pointer-events-none z-20"
                                    style={{ transform: 'scaleX(-1)' }}
                                />
                                {/* FPS badge — z-30 to render above canvas overlays */}
                                {activeFps !== null && (
                                    <div className="absolute top-3 left-3 z-30 px-2 py-1 bg-black/60 rounded text-xs font-mono text-emerald-400">
                                        {activeFps} FPS
                                    </div>
                                )}
                                {/* Mic listening indicator for voice challenges */}
                                {activeDetector === 'voice' && speech.isRunning && (
                                    <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 px-2 py-1 bg-black/60 rounded">
                                        <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                                        <span className="text-xs text-gray-300">Listening</span>
                                    </div>
                                )}
                                {/* Speech transcript overlay for voice challenges */}
                                {activeDetector === 'voice' && (speech.fullTranscript || speech.interimTranscript) && (
                                    <div className="absolute bottom-3 right-3 z-30 max-w-[60%] px-3 py-2 bg-black/70 rounded-lg">
                                        {speech.fullTranscript && (
                                            <p className="text-sm text-white leading-snug">
                                                {speech.fullTranscript}
                                            </p>
                                        )}
                                        {speech.interimTranscript && (
                                            <p className="text-sm text-gray-400 italic leading-snug">
                                                {speech.interimTranscript}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </ChallengeSessionUI>
                    )}

                    {/* Debug panel (conditionally rendered) */}
                    {showDebug && media.isActive && (
                        <div className="mt-4">
                            <ChallengeDebugPanel
                                phase={session.phase}
                                currentActionType={session.currentAction?.type ?? null}
                                currentActionId={session.currentAction?.id ?? null}
                                faceDetector={{
                                    detected: session.detection.detected && activeDetector === 'face',
                                    confidence: activeDetector === 'face' ? session.detection.confidence : 0,
                                    baselineReady: activeDetector === 'face' ? session.detection.baselineReady : false,
                                }}
                                handDetector={{
                                    detected: session.detection.detected && activeDetector === 'hand',
                                    confidence: activeDetector === 'hand' ? session.detection.confidence : 0,
                                    baselineReady: activeDetector === 'hand' ? session.detection.baselineReady : false,
                                }}
                                voiceDetector={{
                                    detected: session.detection.detected && activeDetector === 'voice',
                                    confidence: activeDetector === 'voice' ? session.detection.confidence : 0,
                                    baselineReady: activeDetector === 'voice' ? session.detection.baselineReady : false,
                                    transcript: speech.fullTranscript,
                                }}
                                activeDetector={activeDetector}
                            />
                        </div>
                    )}

                    {/* Session history */}
                    <div className="mt-6">
                        <SessionHistory sessions={sessionHistory} />
                    </div>
                </div>

                {/* ── Right column: controls sidebar ── */}
                <div className="lg:w-[300px] lg:flex-shrink-0">
                    <div className="lg:sticky lg:top-4">
                        <ChallengeControls
                            includeFace={includeFace}
                            includeHand={includeHand}
                            includeVoice={includeVoice}
                            includeCrossModal={includeCrossModal}
                            onToggleFace={() => setIncludeFace((v) => !v)}
                            onToggleHand={() => setIncludeHand((v) => !v)}
                            onToggleVoice={() => setIncludeVoice((v) => !v)}
                            onToggleCrossModal={() => setIncludeCrossModal((v) => !v)}
                            timeLimitOverride={timeLimitOverride}
                            onTimeLimitChange={setTimeLimitOverride}
                            autoAdvance={autoAdvance}
                            onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
                            showDebug={showDebug}
                            onToggleDebug={() => setShowDebug((v) => !v)}
                            faceMeshStatus={faceMeshStatus}
                            handTrackingStatus={handTrackingStatus}
                            speechStatus={speechStatus}
                            isStreamActive={media.isActive}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
