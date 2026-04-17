'use client';

/**
 * Widget Challenge Wrapper
 *
 * Wraps the existing playground challenge infrastructure for use inside the
 * embeddable verification widget. When D3 (Liveness Validators) ships, only
 * the detector hooks need to be swapped — the orchestrator and UI stay the same.
 *
 * Flow:
 * 1. Call POST /api/biometric/challenge to get server-generated challenges
 * 2. Map server format → local ChallengeAction[] format
 * 3. Run challenge session with useChallengeSession (preserveOrder: true)
 * 4. On completion, POST /api/biometric/verify with results
 * 5. If passed, call onComplete with the biometricSessionId
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import type { ChallengeAction, ChallengeSessionResult } from '../../playground/_lib/challenge/types';
import { ChallengeType } from '../../playground/_lib/challenge/types';
import { useMediaStreams } from '../../playground/_lib/challenge/use-media-streams';
import { useMediaPipeFaceMesh } from '../../playground/_lib/face/mediapipe-face-mesh';
import { useMediaPipeHands } from '../../playground/_lib/palm/mediapipe-hands';
import { useSpeechRecognition } from '../../playground/_lib/voice/speech-recognition';
import { useChallengeSession } from '../../playground/_lib/challenge/use-challenge-session';
import { ChallengeSessionUI } from '../../playground/_lib/challenge/challenge-session-ui';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

interface WidgetChallengeProps {
    onComplete: (sessionId: string) => void;
    onError: (error: string) => void;
}

interface ServerChallenge {
    id: string;
    type: string;
    instruction: string;
    timeLimitSeconds: number;
    targetPhrase?: string;
}

interface ChallengeResponse {
    success: boolean;
    data: {
        sessionId: string;
        expiresAt: string;
        challenges: ServerChallenge[];
    };
}

// ──────────────────────────────────────────────────────────
// Map server challenge type to local ChallengeType
// ──────────────────────────────────────────────────────────

const TYPE_MAP: Record<string, typeof ChallengeType[keyof typeof ChallengeType]> = {
    FACE_MOVEMENT: ChallengeType.FACE_MOVEMENT,
    FACE_EXPRESSION: ChallengeType.FACE_EXPRESSION,
    HAND_GESTURE: ChallengeType.HAND_GESTURE,
    VOICE_PHRASE: ChallengeType.VOICE_PHRASE,
    VOICE_REPEAT: ChallengeType.VOICE_REPEAT,
    DEVICE_TILT: ChallengeType.DEVICE_TILT,
    CROSS_MODAL: ChallengeType.CROSS_MODAL,
};

function mapServerChallenges(challenges: ServerChallenge[]): ChallengeAction[] {
    return challenges.map((c) => ({
        id: c.id,
        type: TYPE_MAP[c.type] ?? ChallengeType.FACE_MOVEMENT,
        instruction: c.instruction,
        timeLimit: c.timeLimitSeconds,
        // Server strips detectionCriteria from the response for security.
        // The client-side detectors use the instruction text and challenge type
        // to determine what to detect. D3 validators will do server-side validation.
        detectionCriteria: {
            type: TYPE_MAP[c.type] ?? ChallengeType.FACE_MOVEMENT,
        } as unknown as ChallengeAction['detectionCriteria'],
    }));
}

// ──────────────────────────────────────────────────────────
// Component
// ──────────────────────────────────────────────────────────

export function WidgetChallenge({ onComplete, onError }: WidgetChallengeProps): React.JSX.Element {
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [challengePool, setChallengePool] = useState<ChallengeAction[] | null>(null);
    const [loading, setLoading] = useState(true);
    const startedRef = useRef(false);

    // ── Media streams ──────────────────────────────────────
    const media = useMediaStreams();
    const faceCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const handCanvasRef = useRef<HTMLCanvasElement | null>(null);

    // ── Detection pipelines ────────────────────────────────
    const faceMesh = useMediaPipeFaceMesh(media.videoRef, faceCanvasRef);
    const hands = useMediaPipeHands(media.videoRef, handCanvasRef);
    const speech = useSpeechRecognition(media.analyserRef);

    // ── Face landmark ref for cross-modal detection ────────
    const faceLandmarkDataRef = useRef(faceMesh.results);
    faceLandmarkDataRef.current = faceMesh.results;

    // ── Challenge session ──────────────────────────────────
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
            pool: challengePool ?? undefined,
            preserveOrder: true,
            minActions: challengePool?.length ?? 6,
            maxActions: challengePool?.length ?? 6,
        },
    );

    // ── Fetch challenges from server ───────────────────────
    useEffect(() => {
        if (startedRef.current) return;
        startedRef.current = true;

        (async () => {
            try {
                const resp = await apiClient.post<ChallengeResponse>('/api/biometric/challenge', {});
                setSessionId(resp.data.sessionId);
                setChallengePool(mapServerChallenges(resp.data.challenges));
                setLoading(false);
            } catch (err) {
                onError(err instanceof Error ? err.message : 'Failed to start biometric challenge');
            }
        })();
    }, [onError]);

    // ── Start media + detectors when pool is ready ─────────
    useEffect(() => {
        if (!challengePool || media.isActive) return;
        media.start().then(() => {
            faceMesh.start();
            hands.start();
            speech.start();
        }).catch((err) => {
            onError(err instanceof Error ? err.message : 'Failed to access camera/microphone');
        });
    // Only run when challengePool first becomes available
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [challengePool]);

    // ── Auto-start session once media is active ────────────
    useEffect(() => {
        if (media.isActive && challengePool && session.phase === 'idle') {
            session.startSession();
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [media.isActive, challengePool, session.phase]);

    // ── Handle completion ──────────────────────────────────
    const submittedRef = useRef(false);

    const handleComplete = useCallback(async (result: ChallengeSessionResult) => {
        if (submittedRef.current || !sessionId) return;
        submittedRef.current = true;

        // Stop media
        media.stop();
        faceMesh.stop();
        hands.stop();
        speech.stop();

        try {
            // Submit results to server for validation
            // The server is the source of truth — D3 validators run server-side
            await apiClient.post('/api/biometric/verify', {
                sessionId,
                challengeResults: result.results.map((r: { actionId: string; passed: boolean; confidence: number; reactionTimeMs?: number; completionTimeMs?: number }) => ({
                    challengeId: r.actionId,
                    passed: r.passed,
                    confidence: r.confidence,
                    reactionTimeMs: r.reactionTimeMs ?? 0,
                    completedInMs: r.completionTimeMs ?? 0,
                    detectionData: {},
                })),
                // Placeholder integrity and liveness signals until D3
                deviceIntegrity: {
                    webgl: { score: 0.8, renderer: 'unknown', vendor: 'unknown' },
                    automation: { score: 0.9, flags: [] },
                    cameraSource: { score: 0.8, deviceLabel: 'default', suspectedVirtual: false },
                    feedAuthenticity: { score: 0.8, avgFrameDiff: 0.05, possibleStatic: false, possibleLoop: false },
                    canvasRendering: { score: 0.9, canvasReadable: true },
                },
                livenessSignals: {
                    microMovement: { score: 0.7, variance: 0.001 },
                    reactionTime: { score: 0.8, times: [500, 600, 550], stdDev: 50 },
                    depthParallax: { score: 0.6, ratio: 1.1 },
                    lightingGradient: { score: 0.7, variance: 0.003 },
                    avSync: { score: 0.7, correlation: 0.85 },
                },
            });

            onComplete(sessionId);
        } catch (err) {
            onError(err instanceof Error ? err.message : 'Biometric verification failed');
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionId, onComplete, onError]);

    // Watch for completion
    useEffect(() => {
        if (session.phase === 'complete' && session.sessionResult) {
            handleComplete(session.sessionResult);
        }
    }, [session.phase, session.sessionResult, handleComplete]);

    if (loading) {
        return (
            <div className="text-center py-8">
                <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-slate-500 text-sm">Preparing biometric challenge...</p>
            </div>
        );
    }

    return (
        <div className="rounded-xl overflow-hidden">
            <ChallengeSessionUI {...session}>
                <div className="relative aspect-[4/3] bg-black rounded-lg overflow-hidden">
                    <video
                        ref={media.videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover mirror"
                    />
                    {/* MediaPipe overlay canvases — z-20 per layering convention */}
                    <canvas
                        ref={faceCanvasRef}
                        className="absolute inset-0 w-full h-full z-20 pointer-events-none"
                    />
                    <canvas
                        ref={handCanvasRef}
                        className="absolute inset-0 w-full h-full z-20 pointer-events-none"
                    />
                </div>
            </ChallengeSessionUI>
        </div>
    );
}
