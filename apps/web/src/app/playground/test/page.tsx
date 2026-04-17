'use client';

/**
 * Proof of Humanity — Test Page
 *
 * A polished 4-screen experience that puts users through 6 biometric challenges
 * and evaluates their humanity using face mesh, hand tracking, speech recognition,
 * and passive liveness analysis.
 *
 * Screen state machine:
 *   intro → integrityCheck → getReady → active → results
 *
 * Critical layout rule: the camera <video> and all <canvas> overlays are rendered
 * in a single stable DOM location that is NEVER unmounted during screen transitions.
 * Visibility is controlled with CSS `hidden` classes only. See CLAUDE.md for details.
 *
 * z-index stack:
 *   video      — default
 *   overlays   — z-10  (phase overlays: countdown, success flash)
 *   MediaPipe  — z-20  (face mesh canvas, hand skeleton canvas)
 *   HUD badges — z-30  (timer badge, mic indicator, transcript)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMediaStreams } from '../_lib/challenge/use-media-streams';
import { useMediaPipeFaceMesh } from '../_lib/face/mediapipe-face-mesh';
import { useMediaPipeHands } from '../_lib/palm/mediapipe-hands';
import { useSpeechRecognition } from '../_lib/voice/speech-recognition';
import {
    useChallengeSession,
    ChallengeType,
    useBiometricCapture,
    type VoiceRecorderControls,
} from '../_lib/challenge';
import type { ChallengeAction } from '../_lib/challenge';
import { generateHumanityTest, useLivenessScorer, computeVerdict, useDeviceIntegrity } from '../_lib/humanity-test';
import type { HumanityTest, HumanityVerdict, LivenessAnalysis } from '../_lib/humanity-test';
import { hashEmbeddingClient, computeLSHClient } from '@amhuman/biometrics';
import { biometricEmbeddingResponseSchema } from '@amhuman/shared';
import { apiClient } from '@/lib/api';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

type ScreenState = 'intro' | 'integrityCheck' | 'getReady' | 'active' | 'verifying' | 'results';

interface EmbeddingDebugState {
    facePreview: number[] | null;
    voicePreview: number[] | null;
    faceModel: string | null;
    voiceModel: string | null;
    faceDimensions: number | null;
    voiceDimensions: number | null;
    faceHash: string | null;
    voiceHash: string | null;
    faceSalt: string | null;
    voiceSalt: string | null;
    faceLSH: string | null;
    voiceLSH: string | null;
}

function createEmptyEmbeddingDebug(): EmbeddingDebugState {
    return {
        facePreview: null,
        voicePreview: null,
        faceModel: null,
        voiceModel: null,
        faceDimensions: null,
        voiceDimensions: null,
        faceHash: null,
        voiceHash: null,
        faceSalt: null,
        voiceSalt: null,
        faceLSH: null,
        voiceLSH: null,
    };
}

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const CHALLENGE_COUNT = 6;
const COUNTDOWN_SECONDS = 3;
const SUCCESS_DISPLAY_SECONDS = 1.5;
const EMBEDDING_PREVIEW_LENGTH = 32;

// ──────────────────────────────────────────────────────────
// Modality style map (matches challenge-session-ui.tsx)
// ──────────────────────────────────────────────────────────

const MODALITY_STYLE: Record<ChallengeType, { label: string; classes: string }> = {
    [ChallengeType.FACE_MOVEMENT]: { label: 'FACE', classes: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    [ChallengeType.FACE_EXPRESSION]: { label: 'FACE', classes: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
    [ChallengeType.HAND_GESTURE]: { label: 'HAND', classes: 'bg-purple-500/15 text-purple-400 border-purple-500/30' },
    [ChallengeType.VOICE_PHRASE]: { label: 'VOICE', classes: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
    [ChallengeType.VOICE_REPEAT]: { label: 'VOICE', classes: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
    [ChallengeType.DEVICE_TILT]: { label: 'DEVICE', classes: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
    [ChallengeType.CROSS_MODAL]: { label: 'CROSS', classes: 'bg-teal-500/15 text-teal-400 border-teal-500/30' },
};

// ──────────────────────────────────────────────────────────
// Liveness signal metadata (for results display)
// ──────────────────────────────────────────────────────────

const LIVENESS_SIGNAL_LABELS: Record<string, string> = {
    microMovement: 'Micro-Movement',
    reactionTime: 'Reaction Time',
    depthParallax: 'Depth Parallax',
    lightingGradient: 'Lighting Gradient',
    avSync: 'Audio/Video Sync',
};

// ──────────────────────────────────────────────────────────
// Helper: read audio level from an AnalyserNode
// ──────────────────────────────────────────────────────────

/** Reusable buffer for audio frequency data — avoids allocation on every call. */
let audioDataBuf: Uint8Array<ArrayBuffer> | null = null;

function getAudioLevel(analyser: AnalyserNode | null): number {
    if (!analyser) return 0;
    if (!audioDataBuf || audioDataBuf.length !== analyser.frequencyBinCount) {
        audioDataBuf = new Uint8Array(analyser.frequencyBinCount);
    }
    analyser.getByteFrequencyData(audioDataBuf);
    let sum = 0;
    for (let i = 0; i < audioDataBuf.length; i++) {
        sum += audioDataBuf[i]!;
    }
    return sum / audioDataBuf.length;
}

// ──────────────────────────────────────────────────────────
// Helper: modality icon SVG paths (inline, avoids emoji)
// ──────────────────────────────────────────────────────────

function ModalityIcon({ type }: { type: 'face' | 'hand' | 'voice' | 'cross' }): React.JSX.Element {
    if (type === 'face') {
        return (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <circle cx="12" cy="8" r="4" />
                <path strokeLinecap="round" d="M6 20c0-3.314 2.686-6 6-6s6 2.686 6 6" />
            </svg>
        );
    }
    if (type === 'hand') {
        return (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 11V6a2 2 0 114 0v5m0-5a2 2 0 114 0v5m0-3a2 2 0 114 0v8a6 6 0 01-12 0V9a2 2 0 114 0v2" />
            </svg>
        );
    }
    if (type === 'voice') {
        return (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
            </svg>
        );
    }
    // cross-modal
    return (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" />
        </svg>
    );
}

// ──────────────────────────────────────────────────────────
// Helper: progress dots
// ──────────────────────────────────────────────────────────

interface ProgressDotsProps {
    total: number;
    /** Pass/fail results for completed actions */
    results: boolean[];
    /** Index of the currently active action (-1 when not active) */
    activeIndex: number;
}

function ProgressDots({ total, results, activeIndex }: ProgressDotsProps): React.JSX.Element {
    return (
        <div className="flex items-center justify-center gap-2">
            {Array.from({ length: total }, (_, i) => {
                if (i < results.length) {
                    const passed = results[i] ?? false;
                    return (
                        <span
                            key={i}
                            className={`w-3 h-3 rounded-full ${passed ? 'bg-emerald-400' : 'bg-red-400'}`}
                        />
                    );
                }
                if (i === activeIndex) {
                    return (
                        <span
                            key={i}
                            className="w-3 h-3 rounded-full bg-white animate-pulse"
                        />
                    );
                }
                return (
                    <span
                        key={i}
                        className="w-3 h-3 rounded-full bg-gray-700"
                    />
                );
            })}
        </div>
    );
}

// ──────────────────────────────────────────────────────────
// Helper: liveness signal bar
// ──────────────────────────────────────────────────────────

interface SignalBarProps {
    label: string;
    score: number;
}

function SignalBar({ label, score }: SignalBarProps): React.JSX.Element {
    const pct = Math.round(score * 100);
    const colorClass =
        score >= 0.7 ? 'bg-emerald-400' :
            score >= 0.4 ? 'bg-amber-400' :
                'bg-red-400';

    return (
        <div>
            <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-gray-400">{label}</span>
                <span className="text-xs font-mono text-gray-400">{pct}%</span>
            </div>
            <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                <div
                    className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
                    style={{ width: `${pct}%` }}
                />
            </div>
        </div>
    );
}

interface EmbeddingPreviewProps {
    label: string;
    values: number[];
}

function EmbeddingPreview({ label, values }: EmbeddingPreviewProps): React.JSX.Element {
    if (values.length === 0) {
        return (
            <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-gray-500">
                    <span>{label}</span>
                    <span>no data</span>
                </div>
            </div>
        );
    }

    const maxMagnitude = Math.max(...values.map((val) => Math.abs(val)), 1);

    return (
        <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-gray-500">
                <span>{label}</span>
                <span>|max| {maxMagnitude.toFixed(2)}</span>
            </div>
            <div className="flex items-end gap-[2px] h-12">
                {values.map((value, index) => {
                    const magnitude = Math.min(1, Math.abs(value) / maxMagnitude);
                    const height = Math.max(4, magnitude * 100);
                    return (
                        <div
                            key={index}
                            className="w-1.5 flex items-end rounded-sm bg-gray-800/70 overflow-hidden"
                        >
                            <div
                                className={`${value >= 0 ? 'bg-emerald-400' : 'bg-amber-400'}`}
                                style={{ height: `${height}%`, width: '100%' }}
                            />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// ──────────────────────────────────────────────────────────
// Main component
// ──────────────────────────────────────────────────────────

export default function HumanityTestPage(): React.JSX.Element {

    // ── Screen state machine ──────────────────────────────
    const [screen, setScreen] = useState<ScreenState>('intro');

    // ── Media streams ─────────────────────────────────────
    const media = useMediaStreams();

    // ── Canvas refs (stable — never remounted) ────────────
    const faceMeshCanvasRef = useRef<HTMLCanvasElement>(null);
    const handCanvasRef = useRef<HTMLCanvasElement>(null);

    // ── MediaPipe models ──────────────────────────────────
    const faceMesh = useMediaPipeFaceMesh(media.videoRef, faceMeshCanvasRef, true);
    const hands = useMediaPipeHands(media.videoRef, handCanvasRef);

    // ── Speech recognition ────────────────────────────────
    const speech = useSpeechRecognition(media.analyserRef);

    // ── Humanity test state ───────────────────────────────
    const [humanityTest, setHumanityTest] = useState<HumanityTest | null>(null);
    const [isStartingTest, setIsStartingTest] = useState(false);
    const [startError, setStartError] = useState<string | null>(null);

    // ── Challenge session ─────────────────────────────────
    // Pool is derived from the humanity test's challenges with preserveOrder.
    // We hold the pool in a ref to avoid useMemo recalculations while
    // challenges reference identity remains stable.
    const testChallengesRef = useRef<readonly ChallengeAction[]>([]);
    testChallengesRef.current = humanityTest?.challenges ?? [];

    // The pool passed to useChallengeSession. We use a stable array ref
    // so the session hook does not see new object identity on each render.
    const [sessionPool, setSessionPool] = useState<readonly ChallengeAction[]>([]);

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
            pool: sessionPool,
            countdownSeconds: COUNTDOWN_SECONDS,
            successDisplaySeconds: SUCCESS_DISPLAY_SECONDS,
            minActions: CHALLENGE_COUNT,
            maxActions: CHALLENGE_COUNT,
            preserveOrder: true,
        },
    );

    // ── Liveness scorer inputs (via refs to avoid re-render on each frame) ──
    //
    // actionStartedAt and detectionTriggered update at challenge transitions,
    // not per-frame, but we use refs here to keep the scorer's inputs stable.
    const actionStartedAtRef = useRef(0);
    const detectionTriggeredRef = useRef(false);

    // Track when the active challenge began (for reaction-time measurement).
    useEffect(() => {
        if (session.phase === 'active') {
            actionStartedAtRef.current = Date.now();
            detectionTriggeredRef.current = false;
        }
    }, [session.phase, session.currentActionIndex]);

    // Mirror detection state into a ref each render.
    detectionTriggeredRef.current = session.detection.detected;

    // Build scorer inputs — audio level is read from the analyserRef on demand.
    const audioLevelRef = useRef(0);
    // Update audio level every render (cheap, no allocation)
    audioLevelRef.current = getAudioLevel(media.analyserRef.current);

    const livenessScorer = useLivenessScorer({
        faceMeshResults: faceMesh.results,
        audioLevel: audioLevelRef.current,
        isActive: session.phase === 'active',
        actionStartedAt: actionStartedAtRef.current,
        detectionTriggered: detectionTriggeredRef.current,
        videoElement: media.videoRef.current,
    });

    // ── Device integrity ─────────────────────────────────
    const integrity = useDeviceIntegrity();
    const [integrityFailed, setIntegrityFailed] = useState(false);
    const [bypassIntegrity, setBypassIntegrity] = useState(false);

    // ── Results state ─────────────────────────────────────
    const [verdict, setVerdict] = useState<HumanityVerdict | null>(null);
    const [finalLiveness, setFinalLiveness] = useState<LivenessAnalysis | null>(null);
    const [showDebug, setShowDebug] = useState(false);
    const [showLivenessDetails, setShowLivenessDetails] = useState(false);
    const [showIntegrityDetails, setShowIntegrityDetails] = useState(false);
    const hasComputedVerdictRef = useRef(false);
    const biometricCapture = useBiometricCapture(media.videoRef);
    const [isEmbeddingRequestPending, setIsEmbeddingRequestPending] = useState(false);
    const [embeddingDebug, setEmbeddingDebug] = useState<EmbeddingDebugState>(() => createEmptyEmbeddingDebug());
    const [embeddingError, setEmbeddingError] = useState<string | null>(null);
    const voiceRecorderControlsRef = useRef<VoiceRecorderControls | null>(null);
    const previousResultsLengthRef = useRef(0);

    // ── Transition: intro → getReady ─────────────────────
    const handleBeginTest = useCallback(async () => {
        setIsStartingTest(true);
        setStartError(null);

        try {
            // 1. Start camera + mic (skip if already active from previous test)
            if (!media.isActive) {
                await media.start();
            }
        } catch {
            setStartError('Could not access camera and microphone. Please allow permissions and try again.');
            setIsStartingTest(false);
            return;
        }

        // 2. Generate the humanity test (6 challenges with mandatory modality distribution)
        const test = generateHumanityTest();
        setHumanityTest(test);

        // 3. Update the session pool to the humanity test's ordered challenges
        setSessionPool(test.challenges);

        // 4. Start face mesh and hand models (skip if already running from previous test)
        try {
            const startPromises: Promise<void>[] = [];
            if (!faceMesh.isRunning && !faceMesh.isLoading) startPromises.push(faceMesh.start());
            if (!hands.isRunning && !hands.isLoading) startPromises.push(hands.start());
            if (startPromises.length > 0) await Promise.all(startPromises);
        } catch {
            // Models failing is non-fatal — face mesh and hand errors are shown separately
        }

        // 5. Start speech recognition (skip if already running)
        if (speech.isSupported && !speech.isRunning) {
            speech.start();
        }

        // 6. Move to integrity check screen (checks run via useEffect below)
        setScreen('integrityCheck');
        setIsStartingTest(false);
    }, [media, faceMesh, hands, speech]);

    // ── Transition: integrityCheck → getReady (run device checks) ──
    const hasRunIntegrityRef = useRef(false);

    useEffect(() => {
        if (screen !== 'integrityCheck') return;
        if (hasRunIntegrityRef.current) return;

        hasRunIntegrityRef.current = true;

        const videoEl = media.videoRef.current;
        const videoTrack = videoEl?.srcObject instanceof MediaStream
            ? videoEl.srcObject.getVideoTracks()[0] ?? null
            : null;

        integrity.run(videoEl, videoTrack);
        // integrity.run is a stable callback. screen is the intentional trigger.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screen]);

    // When integrity checks complete, decide whether to proceed or block.
    useEffect(() => {
        if (screen !== 'integrityCheck') return;
        if (!integrity.result) return;

        if (integrity.result.passed || bypassIntegrity) {
            setScreen('getReady');
        } else {
            setIntegrityFailed(true);
        }
    }, [screen, integrity.result, bypassIntegrity]);

    // ── Transition: getReady → active (start session + liveness scorer) ──
    //
    // When the screen becomes 'getReady', kick off the challenge session.
    // useChallengeSession will run its own 3-second countdown then enter 'active'.
    const hasStartedSessionRef = useRef(false);

    useEffect(() => {
        if (screen !== 'getReady') return;
        if (hasStartedSessionRef.current) return;

        hasStartedSessionRef.current = true;
        livenessScorer.start();
        session.startSession();
        // session.startSession and livenessScorer.start are stable callbacks — safe as deps.
        // screen is the intentional trigger.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screen]);

    // ── Transition: active → results (when session completes) ────────────
    useEffect(() => {
        if (screen !== 'active' && screen !== 'getReady') return;
        if (session.phase !== 'complete') return;
        if (hasComputedVerdictRef.current) return;

        const liveness = livenessScorer.stop();
        setFinalLiveness(liveness);

        const v = computeVerdict(session.results, liveness, integrity.result);
        setVerdict(v);

        if (!v.passed) {
            hasComputedVerdictRef.current = true;
            setScreen('results');
            return;
        }

        if (!biometricCapture.isComplete) {
            hasComputedVerdictRef.current = true;
            setEmbeddingError('Unable to capture required biometric samples. Please try again.');
            biometricCapture.reset();
            setScreen('results');
            return;
        }

        const faceFrame = biometricCapture.samples.faceFrames[0] ?? null;
        const voiceClip = biometricCapture.samples.voiceClip;
        if (!faceFrame || !voiceClip) {
            hasComputedVerdictRef.current = true;
            setEmbeddingError('Unable to capture required biometric samples. Please try again.');
            biometricCapture.reset();
            setScreen('results');
            return;
        }

        hasComputedVerdictRef.current = true;

        setScreen('verifying');
        setIsEmbeddingRequestPending(true);
        setEmbeddingError(null);

        const formData = new FormData();
        formData.append('faceImage', faceFrame, 'face.jpg');
        formData.append('voiceAudio', voiceClip, 'voice.webm');

        void (async () => {
            try {
                const response = await apiClient.post<{ success?: boolean; data?: unknown }>('/api/biometric/embed', formData);
                const parsed = biometricEmbeddingResponseSchema.safeParse(response.data);
                if (!parsed.success) {
                    throw new Error('Failed to parse embedding response');
                }

                const { data } = parsed;
                const [faceHashResult, voiceHashResult, faceLSH, voiceLSH] = await Promise.all([
                    hashEmbeddingClient(data.faceEmbedding),
                    hashEmbeddingClient(data.voiceEmbedding),
                    computeLSHClient(data.faceEmbedding),
                    computeLSHClient(data.voiceEmbedding),
                ]);

                setEmbeddingDebug({
                    facePreview: data.faceEmbedding.slice(0, EMBEDDING_PREVIEW_LENGTH),
                    voicePreview: data.voiceEmbedding.slice(0, EMBEDDING_PREVIEW_LENGTH),
                    faceModel: data.faceModel,
                    voiceModel: data.voiceModel,
                    faceDimensions: data.faceDimensions,
                    voiceDimensions: data.voiceDimensions,
                    faceHash: faceHashResult.hash,
                    voiceHash: voiceHashResult.hash,
                    faceSalt: faceHashResult.salt,
                    voiceSalt: voiceHashResult.salt,
                    faceLSH,
                    voiceLSH,
                });
                setEmbeddingError(null);
            } catch (error) {
                console.error('Embedding extraction failed', error);
                setEmbeddingDebug(createEmptyEmbeddingDebug());
                setEmbeddingError('Unable to extract embeddings. Please retry the test.');
            } finally {
                setIsEmbeddingRequestPending(false);
                biometricCapture.reset();
                setScreen('results');
            }
        })();

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screen, session.phase, session.results, biometricCapture.samples.faceFrames, biometricCapture.samples.voiceClip]);

    // ── Transition: getReady → active (when countdown ends) ─────────────
    // When the challenge session moves from 'countdown' to 'active', mirror
    // that by updating the page screen state.
    useEffect(() => {
        if (screen !== 'getReady') return;
        if (session.phase !== 'active') return;
        setScreen('active');
    }, [screen, session.phase]);

    // ── Try again (reset everything) ─────────────────────
    const handleTryAgain = useCallback(() => {
        hasStartedSessionRef.current = false;
        hasComputedVerdictRef.current = false;
        hasRunIntegrityRef.current = false;
        setIsEmbeddingRequestPending(false);
        setEmbeddingError(null);
        previousResultsLengthRef.current = 0;
        if (voiceRecorderControlsRef.current) {
            voiceRecorderControlsRef.current.cancel();
            voiceRecorderControlsRef.current = null;
        }
        biometricCapture.reset();
        setEmbeddingDebug(createEmptyEmbeddingDebug());
        session.resetSession();
        livenessScorer.reset();
        integrity.reset();
        // Stop speech recognition; it will be restarted on the next test run.
        // Stopping and restarting clears the transcript for a fresh session.
        if (speech.isRunning) speech.stop();
        setVerdict(null);
        setFinalLiveness(null);
        setHumanityTest(null);
        setSessionPool([]);
        setShowLivenessDetails(false);
        setShowIntegrityDetails(false);
        setIntegrityFailed(false);
        setBypassIntegrity(false);
        setScreen('intro');
        // session.resetSession, livenessScorer.reset, integrity.reset, speech.stop/reset are stable callbacks
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session.resetSession, livenessScorer.reset, integrity.reset]);

    // ── Derived values for the active screen ─────────────
    const isVoiceChallenge =
        session.currentAction?.type === ChallengeType.VOICE_PHRASE ||
        session.currentAction?.type === ChallengeType.VOICE_REPEAT;

    const currentStyle = session.currentAction
        ? MODALITY_STYLE[session.currentAction.type]
        : null;

    useEffect(() => {
        const action = session.currentAction;
        const isVoiceAction =
            action?.type === ChallengeType.VOICE_PHRASE ||
            action?.type === ChallengeType.VOICE_REPEAT;

        if (
            isVoiceAction &&
            !biometricCapture.samples.voiceClip &&
            media.stream &&
            !voiceRecorderControlsRef.current
        ) {
            try {
                const controls = biometricCapture.captureVoice(media.stream);
                controls.start();
                voiceRecorderControlsRef.current = controls;
            } catch {
                voiceRecorderControlsRef.current?.cancel();
                voiceRecorderControlsRef.current = null;
            }
        }

        if (
            !isVoiceAction &&
            voiceRecorderControlsRef.current &&
            voiceRecorderControlsRef.current.isRecording()
        ) {
            voiceRecorderControlsRef.current.cancel();
            voiceRecorderControlsRef.current = null;
        }
    }, [session.currentAction, biometricCapture, biometricCapture.samples.voiceClip, media.stream]);

    useEffect(() => {
        if (session.results.length === previousResultsLengthRef.current) return;
        if (session.results.length < previousResultsLengthRef.current) {
            previousResultsLengthRef.current = session.results.length;
            return;
        }

        previousResultsLengthRef.current = session.results.length;

        const latestResult = session.results[session.results.length - 1];
        if (!latestResult) return;

        const correspondingAction = session.sequence?.actions.find(
            (candidate) => candidate.id === latestResult.actionId,
        );
        if (!correspondingAction) return;

        const isFaceAction =
            correspondingAction.type === ChallengeType.FACE_MOVEMENT ||
            correspondingAction.type === ChallengeType.FACE_EXPRESSION;
        if (
            isFaceAction &&
            latestResult.passed &&
            biometricCapture.samples.faceFrames.length === 0
        ) {
            void biometricCapture.captureFace().catch(() => undefined);
        }

        const isVoiceAction =
            correspondingAction.type === ChallengeType.VOICE_PHRASE ||
            correspondingAction.type === ChallengeType.VOICE_REPEAT;
        if (isVoiceAction && voiceRecorderControlsRef.current) {
            if (latestResult.passed) {
                void voiceRecorderControlsRef.current
                    .stop()
                    .then(() => {
                        voiceRecorderControlsRef.current = null;
                    })
                    .catch(() => {
                        voiceRecorderControlsRef.current?.cancel();
                        voiceRecorderControlsRef.current = null;
                    });
            } else {
                voiceRecorderControlsRef.current.cancel();
                voiceRecorderControlsRef.current = null;
            }
        }
    }, [session.results, session.sequence, biometricCapture]);

    const timerPct =
        session.currentAction && session.currentAction.timeLimit > 0
            ? (session.actionTimeRemaining / session.currentAction.timeLimit) * 100
            : 0;

    const isTimerLow = session.actionTimeRemaining <= 2;

    // Build a flat boolean array for ProgressDots from session results
    const resultBooleans = useMemo(
        () => session.results.map((r) => r.passed),
        [session.results],
    );

    // Active index for the progress dots. Use -1 when not in active/success.
    const activeProgressIndex =
        session.phase === 'active' || session.phase === 'success'
            ? session.currentActionIndex
            : -1;

    // ── Debug: active detection confidence ────────────────
    const debugConfidence = session.detection.confidence;
    const debugFlags = livenessScorer.currentAnalysis?.flags ?? [];

    useEffect(() => {
        return () => {
            if (voiceRecorderControlsRef.current) {
                voiceRecorderControlsRef.current.cancel();
                voiceRecorderControlsRef.current = null;
            }
        };
    }, []);

    // ──────────────────────────────────────────────────────────
    // Render
    // ──────────────────────────────────────────────────────────

    return (
        <div className="max-w-2xl mx-auto">

            {/* ── Debug toggle ─────────────────────────────── */}
            <div className="flex items-center justify-between mb-4">
                <div>
                    <h1 className="text-xl font-bold text-white">Proof of Humanity</h1>
                    <p className="text-sm text-gray-500">6-challenge biometric verification</p>
                </div>
                <button
                    onClick={() => setShowDebug((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${showDebug
                            ? 'bg-gray-800 text-gray-300 border-gray-600'
                            : 'bg-transparent text-gray-600 border-gray-800 hover:border-gray-700 hover:text-gray-500'
                        }`}
                    aria-label="Toggle developer debug panel"
                >
                    {showDebug ? 'Debug ON' : 'Debug'}
                </button>
            </div>

            {/* ── Error banner ──────────────────────────────── */}
            {(startError || media.error || faceMesh.error || hands.error) && (
                <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
                    <p className="text-sm text-red-400">
                        {startError ?? media.error ?? faceMesh.error ?? hands.error}
                    </p>
                </div>
            )}

            {/* ═══════════════════════════════════════════════
                STABLE CAMERA CONTAINER
                Hidden via CSS only — never unmounted.
                Visible during: getReady, active
                Hidden during:  intro, results
            ═══════════════════════════════════════════════ */}
            <div className={screen === 'intro' || screen === 'results' || screen === 'verifying' ? 'hidden' : ''}>

                {/* ── Integrity check overlay (z-10) ─────── */}
                {screen === 'integrityCheck' && (
                    <div className="mb-3">
                        {!integrityFailed ? (
                            <div className="flex items-center gap-2 px-1">
                                <svg className="w-4 h-4 animate-spin text-gray-400" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                </svg>
                                <span className="text-sm text-gray-400">Setting up...</span>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20">
                                    <p className="text-sm text-amber-300 font-medium mb-1">
                                        We couldn&apos;t verify your device environment
                                    </p>
                                    <p className="text-xs text-gray-400 leading-relaxed">
                                        This may happen if you&apos;re using a virtual machine, VPN with
                                        certain configurations, or non-standard browser setup. Please try
                                        again with a standard browser on a physical device.
                                    </p>

                                    {/* Expandable details */}
                                    {integrity.result && (
                                        <details className="mt-3">
                                            <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-400">
                                                Technical details
                                            </summary>
                                            <div className="mt-2 space-y-1.5">
                                                {integrity.result.checks.map((check) => (
                                                    <div key={check.name} className="flex items-center justify-between text-xs">
                                                        <span className="text-gray-500">{check.name}</span>
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-gray-400 font-mono">
                                                                {Math.round(check.score * 100)}%
                                                            </span>
                                                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${check.passed
                                                                    ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                                                    : 'bg-red-500/15 text-red-400 border-red-500/30'
                                                                }`}>
                                                                {check.passed ? 'OK' : 'FAIL'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                                {integrity.result.blockers.length > 0 && (
                                                    <p className="text-[10px] text-red-400 mt-1">
                                                        Blockers: {integrity.result.blockers.join(', ')}
                                                    </p>
                                                )}
                                            </div>
                                        </details>
                                    )}
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        onClick={handleTryAgain}
                                        className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-gray-800 text-white hover:bg-gray-700 transition-colors border border-gray-700"
                                    >
                                        Try Again
                                    </button>
                                    {showDebug && (
                                        <button
                                            onClick={() => {
                                                setBypassIntegrity(true);
                                                setIntegrityFailed(false);
                                            }}
                                            className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-colors border border-amber-500/20"
                                        >
                                            Proceed Anyway
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── Instruction bar (active only) ─────────── */}
                {session.phase === 'active' && session.currentAction && currentStyle && (
                    <div className="flex items-center gap-3 mb-3 px-1">
                        <span
                            className={`shrink-0 px-2 py-0.5 rounded text-xs font-bold border ${currentStyle.classes}`}
                        >
                            {currentStyle.label}
                        </span>
                        <span className="text-lg font-semibold text-white leading-tight">
                            {session.currentAction.instruction}
                        </span>
                    </div>
                )}

                {/* ── Video container ───────────────────────── */}
                <div className="relative rounded-xl overflow-hidden bg-gray-900 border border-gray-800">

                    {/* Camera feed */}
                    <video
                        ref={media.videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full"
                        style={{ transform: 'scaleX(-1)' }}
                        aria-label="Live camera feed"
                    />

                    {/* Face mesh overlay — z-20 */}
                    <canvas
                        ref={faceMeshCanvasRef}
                        className="absolute top-0 left-0 w-full h-full pointer-events-none z-20"
                        style={{ transform: 'scaleX(-1)' }}
                    />

                    {/* Hand skeleton overlay — z-20 */}
                    <canvas
                        ref={handCanvasRef}
                        className="absolute top-0 left-0 w-full h-full pointer-events-none z-20"
                        style={{ transform: 'scaleX(-1)' }}
                    />

                    {/* ── Phase overlays (z-10) ─────────────── */}

                    {/* integrityCheck: spinner overlay */}
                    {screen === 'integrityCheck' && !integrityFailed && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/30">
                            <svg className="w-10 h-10 animate-spin text-white mb-3" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                            <span className="text-lg text-white/80 font-medium">Setting up...</span>
                        </div>
                    )}

                    {/* getReady / countdown phase: large countdown number */}
                    {(screen === 'getReady' || session.phase === 'countdown') && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/30">
                            <span className="text-8xl font-bold text-white drop-shadow-lg tabular-nums">
                                {session.countdownRemaining > 0 ? session.countdownRemaining : '...'}
                            </span>
                        </div>
                    )}

                    {/* Active: timer badge — z-30 */}
                    {session.phase === 'active' && (
                        <div className="absolute top-3 right-3 z-30">
                            <span
                                className={`text-2xl font-mono font-bold bg-black/60 rounded px-3 py-1 ${isTimerLow ? 'text-red-400' : 'text-emerald-400'
                                    }`}
                            >
                                {session.actionTimeRemaining}s
                            </span>
                        </div>
                    )}

                    {/* Success: green flash — z-10 */}
                    {session.phase === 'success' && (
                        <div className="absolute inset-0 bg-emerald-500/20 z-10 flex items-center justify-center">
                            <span className="px-5 py-2 rounded-xl text-xl font-bold bg-green-500/20 text-green-400 border border-green-500/30 z-10">
                                PASS
                            </span>
                        </div>
                    )}

                    {/* Voice: microphone indicator — z-30 (bottom-left) */}
                    {isVoiceChallenge && speech.isRunning && session.phase === 'active' && (
                        <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 px-2 py-1 bg-black/60 rounded">
                            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                            <span className="text-xs text-gray-300">Listening</span>
                        </div>
                    )}

                    {/* Voice: transcript overlay — z-30 (bottom-right) */}
                    {isVoiceChallenge && (speech.fullTranscript || speech.interimTranscript) && session.phase === 'active' && (
                        <div className="absolute bottom-3 right-3 z-30 max-w-[60%] px-3 py-2 bg-black/70 rounded-lg">
                            {speech.fullTranscript && (
                                <p className="text-sm text-white leading-snug">{speech.fullTranscript}</p>
                            )}
                            {speech.interimTranscript && (
                                <p className="text-sm text-gray-400 italic leading-snug">{speech.interimTranscript}</p>
                            )}
                        </div>
                    )}
                </div>

                {/* ── Below-video content ───────────────────── */}

                {/* getReady: "Get ready..." + empty dots */}
                {(screen === 'getReady' || session.phase === 'countdown') && (
                    <div className="mt-3 space-y-3">
                        <p className="text-lg text-gray-400 text-center">Get ready...</p>
                        <ProgressDots
                            total={CHALLENGE_COUNT}
                            results={[]}
                            activeIndex={-1}
                        />
                    </div>
                )}

                {/* Active: timer bar, confidence bar, progress dots */}
                {session.phase === 'active' && session.currentAction && (
                    <div className="mt-3 space-y-2">
                        {/* Timer progress bar */}
                        <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                            <div
                                className={`h-full rounded-full transition-all duration-1000 ease-linear ${isTimerLow ? 'bg-red-400' : 'bg-emerald-400'
                                    }`}
                                style={{ width: `${timerPct}%` }}
                            />
                        </div>

                        {/* Confidence bar */}
                        <div>
                            <div className="h-1 bg-gray-800 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-blue-400 rounded-full transition-all duration-100"
                                    style={{ width: `${session.detection.confidence * 100}%` }}
                                />
                            </div>
                            <p className="text-xs text-gray-600 mt-1">
                                {(session.detection.confidence * 100).toFixed(0)}% confidence
                                {session.detection.baselineReady ? ' · baseline ready' : ' · calibrating...'}
                            </p>
                        </div>

                        {/* Progress dots */}
                        <ProgressDots
                            total={session.totalActions}
                            results={resultBooleans}
                            activeIndex={activeProgressIndex}
                        />
                    </div>
                )}

                {/* Success: progress dots */}
                {session.phase === 'success' && (
                    <div className="mt-3">
                        <ProgressDots
                            total={session.totalActions}
                            results={resultBooleans}
                            activeIndex={activeProgressIndex}
                        />
                    </div>
                )}
            </div>

            {/* ═══════════════════════════════════════════════
                SCREEN 1: INTRO
            ═══════════════════════════════════════════════ */}
            {screen === 'intro' && (
                <div className="space-y-8">
                    {/* Hero */}
                    <div className="text-center py-8">
                        <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-5">
                            <svg className="w-8 h-8 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                            </svg>
                        </div>
                        <h2 className="text-3xl font-bold text-white mb-3">Prove You&apos;re Human</h2>
                        <p className="text-gray-400 text-base max-w-md mx-auto leading-relaxed">
                            Complete 6 quick challenges using your camera, microphone, and hands.
                            Each takes about 5 seconds.
                        </p>
                    </div>

                    {/* Modality preview icons */}
                    <div className="flex items-center justify-center gap-6">
                        {(
                            [
                                { type: 'face' as const, label: 'Face' },
                                { type: 'hand' as const, label: 'Hand' },
                                { type: 'voice' as const, label: 'Voice' },
                                { type: 'cross' as const, label: 'Cross' },
                            ] as const
                        ).map(({ type, label }) => (
                            <div key={type} className="flex flex-col items-center gap-2">
                                <div className="w-11 h-11 rounded-xl bg-gray-800/80 border border-gray-700 flex items-center justify-center text-gray-400">
                                    <ModalityIcon type={type} />
                                </div>
                                <span className="text-xs text-gray-500">{label}</span>
                            </div>
                        ))}
                    </div>

                    {/* How it works */}
                    <div className="rounded-xl bg-gray-900 border border-gray-800 p-5 space-y-3">
                        <h3 className="text-sm font-semibold text-gray-300">How it works</h3>
                        <ul className="space-y-2 text-sm text-gray-500">
                            <li className="flex items-start gap-2">
                                <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-center mt-0.5">1</span>
                                <span>Camera and microphone access will be requested</span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-center mt-0.5">2</span>
                                <span>A 3-second countdown gives you time to get ready</span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-center mt-0.5">3</span>
                                <span>Follow each instruction — detection is automatic</span>
                            </li>
                            <li className="flex items-start gap-2">
                                <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-center mt-0.5">4</span>
                                <span>Pass 5 of 6 challenges and the liveness check to verify</span>
                            </li>
                        </ul>
                    </div>

                    {/* Begin button */}
                    <button
                        onClick={handleBeginTest}
                        disabled={isStartingTest}
                        className="w-full py-4 rounded-xl text-base font-semibold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        aria-label="Begin humanity test"
                    >
                        {isStartingTest ? (
                            <>
                                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                </svg>
                                Starting...
                            </>
                        ) : (
                            'Begin Test'
                        )}
                    </button>
                </div>
            )}

            {/* ═══════════════════════════════════════════════
                SCREEN 4: VERIFYING
            ═══════════════════════════════════════════════ */}
            {screen === 'verifying' && (
                <div className="space-y-5">
                    <div className="rounded-xl bg-gray-900 border border-gray-800 p-6 space-y-4 text-center">
                        <div className="flex justify-center">
                            <svg className="w-8 h-8 text-emerald-400 animate-spin" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                        </div>
                        <div className="space-y-2">
                            <h2 className="text-xl font-semibold text-white">Generating Embeddings</h2>
                            <p className="text-sm text-gray-400">
                                We&apos;re extracting secure face and voice embeddings. Please keep this tab open.
                            </p>
                        </div>
                        {isEmbeddingRequestPending && (
                            <p className="text-xs text-gray-500">This typically takes a few seconds.</p>
                        )}
                    </div>
                </div>
            )}

            {/* ═══════════════════════════════════════════════
                SCREEN 5: RESULTS
            ═══════════════════════════════════════════════ */}
            {screen === 'results' && verdict && finalLiveness && (
                <div className="space-y-5">

                    {embeddingError && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-sm text-amber-200">
                            {embeddingError}
                        </div>
                    )}

                    {/* ── Verdict card ───────────────────────── */}
                    <div
                        className={`rounded-xl border p-6 space-y-5 ${verdict.passed
                                ? 'bg-emerald-500/5 border-emerald-500/20'
                                : 'bg-red-500/5 border-red-500/20'
                            }`}
                    >
                        {/* Badge + title */}
                        <div className="flex items-center gap-4">
                            <div
                                className={`w-12 h-12 rounded-2xl flex items-center justify-center ${verdict.passed
                                        ? 'bg-emerald-500/15 border border-emerald-500/30'
                                        : 'bg-red-500/15 border border-red-500/30'
                                    }`}
                            >
                                {verdict.passed ? (
                                    <svg className="w-6 h-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                                    </svg>
                                ) : (
                                    <svg className="w-6 h-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                )}
                            </div>
                            <div>
                                <h2 className="text-xl font-bold text-white">
                                    {verdict.passed ? 'Humanity Verified' : 'Verification Failed'}
                                </h2>
                                <span
                                    className={`inline-block px-2 py-0.5 rounded text-xs font-bold border mt-1 ${verdict.passed
                                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                            : 'bg-red-500/15 text-red-400 border-red-500/30'
                                        }`}
                                >
                                    {verdict.passed ? 'PASS' : 'FAIL'}
                                </span>
                            </div>
                        </div>

                        {/* Stats grid */}
                        <div className="grid grid-cols-4 gap-3">
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Challenges</p>
                                <p className="text-2xl font-bold text-white tabular-nums">
                                    {verdict.challengesPassed}/{CHALLENGE_COUNT}
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Liveness</p>
                                <p className="text-2xl font-bold text-white tabular-nums">
                                    {Math.round(verdict.livenessScore * 100)}%
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Integrity</p>
                                <p className="text-2xl font-bold text-white tabular-nums">
                                    {verdict.integrityResult
                                        ? `${Math.round(verdict.integrityResult.overallScore * 100)}%`
                                        : '--'}
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Session</p>
                                <p className="text-2xl font-bold text-white tabular-nums">
                                    {CHALLENGE_COUNT * 5}s
                                </p>
                            </div>
                        </div>

                        {/* Failure reason */}
                        {!verdict.passed && verdict.marginNotes && (
                            <div className="p-3 rounded-lg bg-red-500/8 border border-red-500/15">
                                <p className="text-xs text-red-300 leading-relaxed">{verdict.marginNotes}</p>
                            </div>
                        )}
                    </div>

                    {/* ── Per-challenge results list ──────────── */}
                    {session.sequence && (
                        <div className="rounded-xl bg-gray-900 border border-gray-800 overflow-hidden">
                            <div className="px-4 py-3 border-b border-gray-800">
                                <h3 className="text-sm font-semibold text-gray-300">Challenge Results</h3>
                            </div>
                            <div className="divide-y divide-gray-800/60">
                                {session.results.map((result) => {
                                    const action = session.sequence?.actions.find(
                                        (a) => a.id === result.actionId,
                                    );
                                    if (!action) return null;

                                    const style = MODALITY_STYLE[action.type];
                                    const responseMs =
                                        result.completedAt !== null
                                            ? result.completedAt - result.startedAt
                                            : null;
                                    const responseSec =
                                        responseMs !== null
                                            ? (responseMs / 1000).toFixed(1)
                                            : null;

                                    return (
                                        <div
                                            key={result.actionId}
                                            className="flex items-center justify-between px-4 py-3"
                                        >
                                            {/* Left: badge + instruction */}
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span
                                                    className={`shrink-0 px-2 py-0.5 rounded text-xs font-bold border ${style.classes}`}
                                                >
                                                    {style.label}
                                                </span>
                                                <span className="text-sm text-gray-300 truncate">
                                                    {action.instruction}
                                                </span>
                                            </div>

                                            {/* Right: pass/fail + confidence + response time */}
                                            <div className="flex items-center gap-2 shrink-0 ml-3">
                                                <span
                                                    className={`px-2 py-0.5 rounded text-xs font-bold border ${result.passed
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
                        </div>
                    )}

                    {/* ── Liveness Analysis (expandable) ────────── */}
                    <div className="rounded-xl bg-gray-900 border border-gray-800 overflow-hidden">
                        <button
                            onClick={() => setShowLivenessDetails((v) => !v)}
                            className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-800/30 transition-colors"
                            aria-expanded={showLivenessDetails}
                            aria-label="Toggle liveness analysis details"
                        >
                            <span className="text-sm font-semibold text-gray-300">Liveness Analysis</span>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 font-mono">
                                    {Math.round(finalLiveness.overallScore * 100)}%
                                </span>
                                <svg
                                    className={`w-4 h-4 text-gray-500 transition-transform ${showLivenessDetails ? 'rotate-180' : ''}`}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={2}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                </svg>
                            </div>
                        </button>

                        {showLivenessDetails && (
                            <div className="px-4 pb-4 pt-1 space-y-3 border-t border-gray-800/60">
                                {(Object.entries(finalLiveness.signals) as Array<[string, { score: number }]>).map(
                                    ([key, signal]) => (
                                        <SignalBar
                                            key={key}
                                            label={LIVENESS_SIGNAL_LABELS[key] ?? key}
                                            score={signal.score}
                                        />
                                    ),
                                )}

                                {/* Flags */}
                                {finalLiveness.flags.length > 0 && (
                                    <div className="pt-1">
                                        <p className="text-xs text-gray-500 mb-2">Flags</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {finalLiveness.flags.map((flag) => (
                                                <span
                                                    key={flag}
                                                    className="px-2 py-0.5 rounded text-xs bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                                >
                                                    {flag}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* ── Device Integrity (expandable) ─────────── */}
                    {verdict.integrityResult && (
                        <div className="rounded-xl bg-gray-900 border border-gray-800 overflow-hidden">
                            <button
                                onClick={() => setShowIntegrityDetails((v) => !v)}
                                className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-800/30 transition-colors"
                                aria-expanded={showIntegrityDetails}
                                aria-label="Toggle device integrity details"
                            >
                                <span className="text-sm font-semibold text-gray-300">Device Integrity</span>
                                <div className="flex items-center gap-2">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${verdict.integrityResult.passed
                                            ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                            : 'bg-red-500/15 text-red-400 border-red-500/30'
                                        }`}>
                                        {verdict.integrityResult.passed ? 'PASS' : 'FAIL'}
                                    </span>
                                    <span className="text-xs text-gray-500 font-mono">
                                        {Math.round(verdict.integrityResult.overallScore * 100)}%
                                    </span>
                                    <svg
                                        className={`w-4 h-4 text-gray-500 transition-transform ${showIntegrityDetails ? 'rotate-180' : ''}`}
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={2}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                    </svg>
                                </div>
                            </button>

                            {showIntegrityDetails && (
                                <div className="px-4 pb-4 pt-1 space-y-3 border-t border-gray-800/60">
                                    {verdict.integrityResult.checks.map((check) => (
                                        <div key={check.name}>
                                            <div className="flex items-center justify-between mb-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-xs text-gray-400">{check.name}</span>
                                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${check.passed
                                                            ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                                            : 'bg-red-500/15 text-red-400 border-red-500/30'
                                                        }`}>
                                                        {check.passed ? 'PASS' : 'FAIL'}
                                                    </span>
                                                </div>
                                                <span className="text-xs font-mono text-gray-400">
                                                    {Math.round(check.score * 100)}%
                                                </span>
                                            </div>
                                            <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${check.score >= 0.7 ? 'bg-emerald-400' :
                                                            check.score >= 0.4 ? 'bg-amber-400' :
                                                                'bg-red-400'
                                                        }`}
                                                    style={{ width: `${Math.round(check.score * 100)}%` }}
                                                />
                                            </div>
                                            <p className="text-[10px] text-gray-600 mt-0.5">{check.detail}</p>
                                        </div>
                                    ))}

                                    {/* Blockers */}
                                    {verdict.integrityResult.blockers.length > 0 && (
                                        <div className="pt-1">
                                            <p className="text-xs text-gray-500 mb-1.5">Blockers</p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {verdict.integrityResult.blockers.map((b) => (
                                                    <span
                                                        key={b}
                                                        className="px-2 py-0.5 rounded text-xs bg-red-500/10 text-red-400 border border-red-500/20"
                                                    >
                                                        {b}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Warnings */}
                                    {verdict.integrityResult.warnings.length > 0 && (
                                        <div className="pt-1">
                                            <p className="text-xs text-gray-500 mb-1.5">Warnings</p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {verdict.integrityResult.warnings.map((w) => (
                                                    <span
                                                        key={w}
                                                        className="px-2 py-0.5 rounded text-xs bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                                    >
                                                        {w}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    <p className="text-[10px] text-gray-600">
                                        Completed in {verdict.integrityResult.durationMs}ms
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── Try again ─────────────────────────────── */}
                    <button
                        onClick={handleTryAgain}
                        className="w-full py-3 rounded-xl text-sm font-semibold bg-gray-800 text-white hover:bg-gray-700 transition-colors border border-gray-700"
                        aria-label="Try the test again"
                    >
                        Try Again
                    </button>
                </div>
            )}

            {/* ═══════════════════════════════════════════════
                DEVELOPER DEBUG PANEL
                Shown when showDebug is toggled on.
            ═══════════════════════════════════════════════ */}
            {showDebug && (
                <div className="mt-6 rounded-xl bg-gray-900 border border-gray-700 p-4 space-y-3 font-mono text-xs">
                    <p className="text-gray-400 font-sans text-xs font-semibold">Developer Debug</p>

                    <div className="space-y-1 text-gray-500">
                        <div className="flex justify-between">
                            <span>Screen</span>
                            <span className="text-gray-300">{screen}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Session phase</span>
                            <span className="text-gray-300">{session.phase}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Frame count</span>
                            <span className="text-gray-300">{livenessScorer.frameCount}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Detection confidence</span>
                            <span className="text-gray-300">{(debugConfidence * 100).toFixed(1)}%</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Baseline ready</span>
                            <span className="text-gray-300">{session.detection.baselineReady ? 'yes' : 'no'}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Liveness scorer</span>
                            <span className="text-gray-300">{livenessScorer.isRunning ? 'running' : 'stopped'}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Integrity check</span>
                            <span className="text-gray-300">
                                {integrity.isRunning ? 'running' : integrity.result ? (integrity.result.passed ? 'passed' : 'failed') : 'pending'}
                            </span>
                        </div>
                        {integrity.result && (
                            <div className="flex justify-between">
                                <span>Integrity score</span>
                                <span className="text-gray-300">{(integrity.result.overallScore * 100).toFixed(1)}%</span>
                            </div>
                        )}
                    </div>

                    {/* Integrity check details */}
                    {integrity.result && (
                        <div className="space-y-1 border-t border-gray-800 pt-3">
                            <p className="text-gray-500">Integrity checks</p>
                            {integrity.result.checks.map((check) => (
                                <div key={check.name} className="flex justify-between">
                                    <span className="text-gray-600">{check.name}</span>
                                    <span className={check.passed ? 'text-gray-400' : 'text-red-400'}>
                                        {(check.score * 100).toFixed(0)}% {check.passed ? '' : '(BLOCKED)'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Bypass integrity toggle */}
                    <div className="border-t border-gray-800 pt-3">
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={bypassIntegrity}
                                onChange={(e) => setBypassIntegrity(e.target.checked)}
                                className="rounded border-gray-600"
                            />
                            <span className="text-gray-500 text-xs">Bypass integrity check</span>
                        </label>
                    </div>

                    {/* Live liveness signals */}
                    {livenessScorer.currentAnalysis && (
                        <div className="space-y-1 border-t border-gray-800 pt-3">
                            <p className="text-gray-500">Liveness signals (live)</p>
                            {(Object.entries(livenessScorer.currentAnalysis.signals) as Array<[string, { score: number }]>).map(
                                ([key, signal]) => (
                                    <div key={key} className="flex justify-between">
                                        <span className="text-gray-600">{key}</span>
                                        <span className="text-gray-400">{(signal.score * 100).toFixed(1)}%</span>
                                    </div>
                                ),
                            )}
                            <div className="flex justify-between border-t border-gray-800 pt-1 mt-1">
                                <span className="text-gray-500">overall</span>
                                <span className="text-gray-300">
                                    {(livenessScorer.currentAnalysis.overallScore * 100).toFixed(1)}%
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Active flags */}
                    {debugFlags.length > 0 && (
                        <div className="border-t border-gray-800 pt-3">
                            <p className="text-gray-500 mb-1">Active flags</p>
                            {debugFlags.map((flag) => (
                                <p key={flag} className="text-amber-500">{flag}</p>
                            ))}
                        </div>
                    )}

                    {(embeddingDebug.faceModel || embeddingDebug.voiceModel) && (
                        <div className="border-t border-gray-800 pt-3 space-y-3">
                            <p className="text-gray-500">Embeddings</p>
                            {embeddingDebug.faceModel && (
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-[10px] text-gray-500">
                                        <span>Face model</span>
                                        <span>{embeddingDebug.faceModel} · {embeddingDebug.faceDimensions}</span>
                                    </div>
                                    <EmbeddingPreview
                                        label="Face embedding"
                                        values={embeddingDebug.facePreview ?? []}
                                    />
                                    <div className="text-[10px] text-gray-500 space-y-0.5">
                                        <div className="flex justify-between">
                                            <span>hash</span>
                                            <span className="text-gray-400 break-all">{embeddingDebug.faceHash ?? '—'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>salt</span>
                                            <span className="text-gray-400 break-all">{embeddingDebug.faceSalt ?? '—'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>LSH</span>
                                            <span className="text-gray-400 break-all">{embeddingDebug.faceLSH ?? '—'}</span>
                                        </div>
                                    </div>
                                </div>
                            )}
                            {embeddingDebug.voiceModel && (
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-[10px] text-gray-500">
                                        <span>Voice model</span>
                                        <span>{embeddingDebug.voiceModel} · {embeddingDebug.voiceDimensions}</span>
                                    </div>
                                    <EmbeddingPreview
                                        label="Voice embedding"
                                        values={embeddingDebug.voicePreview ?? []}
                                    />
                                    <div className="text-[10px] text-gray-500 space-y-0.5">
                                        <div className="flex justify-between">
                                            <span>hash</span>
                                            <span className="text-gray-400 break-all">{embeddingDebug.voiceHash ?? '—'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>salt</span>
                                            <span className="text-gray-400 break-all">{embeddingDebug.voiceSalt ?? '—'}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>LSH</span>
                                            <span className="text-gray-400 break-all">{embeddingDebug.voiceLSH ?? '—'}</span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Full JSON result after completion */}
                    {screen === 'results' && verdict && finalLiveness && (
                        <div className="border-t border-gray-800 pt-3">
                            <p className="text-gray-500 mb-1">Full result JSON</p>
                            <pre className="text-gray-400 text-[10px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-words">
                                {JSON.stringify({ verdict, liveness: finalLiveness, integrity: integrity.result }, null, 2)}
                            </pre>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
