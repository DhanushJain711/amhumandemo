'use client';

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
    ChallengeSessionUI,
    ChallengeType,
    useChallengeSession,
    type ChallengeResult,
} from '@/app/playground/_lib/challenge';
import { useMediaStreams } from '@/app/playground/_lib/challenge/use-media-streams';
import { useMediaPipeFaceMesh } from '@/app/playground/_lib/face/mediapipe-face-mesh';
import { useMediaPipeHands } from '@/app/playground/_lib/palm/mediapipe-hands';
import { useSpeechRecognition } from '@/app/playground/_lib/voice/speech-recognition';

export interface LivenessChallengeDetails {
    passed: number;
    total: number;
    averageConfidence: number;
    sequenceId: string;
    results: ChallengeResult[];
    failureReasons: string[];
}

interface LivenessChallengeProps {
    onPass: (score: number, details?: LivenessChallengeDetails) => void;
    onFail: (score: number, details?: LivenessChallengeDetails) => void;
    onProgress?: (challengeIndex: number, total: number) => void;
    className?: string;
}

function isFaceType(type: ChallengeType): boolean {
    return type === ChallengeType.FACE_MOVEMENT || type === ChallengeType.FACE_EXPRESSION;
}

function isHandType(type: ChallengeType): boolean {
    return type === ChallengeType.HAND_GESTURE;
}

function isVoiceType(type: ChallengeType): boolean {
    return type === ChallengeType.VOICE_PHRASE || type === ChallengeType.VOICE_REPEAT;
}

function isCrossModalType(type: ChallengeType): boolean {
    return type === ChallengeType.CROSS_MODAL;
}

function activeDetectorFor(
    type: ChallengeType | null,
): 'face' | 'hand' | 'voice' | 'cross' | 'none' {
    if (type === null) return 'none';
    if (isFaceType(type)) return 'face';
    if (isHandType(type)) return 'hand';
    if (isVoiceType(type)) return 'voice';
    if (isCrossModalType(type)) return 'cross';
    return 'none';
}

function extractFailureReason(data: Record<string, unknown> | undefined): string | null {
    if (!data) return null;
    const reason = (data as { reason?: unknown }).reason;
    if (typeof reason === 'string' && reason.trim().length > 0) {
        return reason;
    }
    return null;
}

export function LivenessChallenge({
    onPass,
    onFail,
    onProgress,
    className,
}: LivenessChallengeProps): React.JSX.Element {
    const media = useMediaStreams();
    const faceMeshCanvasRef = useRef<HTMLCanvasElement>(null);
    const handCanvasRef = useRef<HTMLCanvasElement>(null);

    const faceMesh = useMediaPipeFaceMesh(media.videoRef, faceMeshCanvasRef, true);
    const hands = useMediaPipeHands(media.videoRef, handCanvasRef);
    const speech = useSpeechRecognition(media.analyserRef);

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
            minActions: 6,
            maxActions: 6,
        },
    );

    const {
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
        startSession: startSessionInternal,
        skipAction,
        resetSession,
    } = session;

    const lastSequenceIdRef = useRef<string | null>(null);
    const lastProgressStepRef = useRef<number>(-1);

    const startMedia = useCallback(async () => {
        if (media.isActive) return;
        try {
            await media.start();
        } catch (error) {
            // Hook surfaces the error state — no-op here.
        }
    }, [media]);

    const startSession = useCallback(() => {
        if (media.isActive) {
            startSessionInternal();
            return;
        }
        void media
            .start()
            .then(() => {
                startSessionInternal();
            })
            .catch(() => {
                // Swallow — error is stored on the media hook state.
            });
    }, [media, startSessionInternal]);

    const stopAll = useCallback(() => {
        if (faceMesh.isRunning) faceMesh.stop();
        if (hands.isRunning) hands.stop();
        if (speech.isRunning) speech.stop();
        media.stop();
        resetSession();
    }, [faceMesh, hands, speech, media, resetSession]);

    useEffect(() => {
        if (phase !== 'countdown') return;

        if (!faceMesh.isRunning && !faceMesh.isLoading && media.isActive) {
            faceMesh.start();
        }
        if (!hands.isRunning && !hands.isLoading && media.isActive) {
            hands.start();
        }
        if (!speech.isRunning && speech.isSupported) {
            speech.start();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase]);

    useEffect(() => {
        if (media.isActive) return;
        if (faceMesh.isRunning) faceMesh.stop();
        if (hands.isRunning) hands.stop();
        if (speech.isRunning) speech.stop();
    }, [media.isActive, faceMesh, hands, speech]);

    const stopAllRef = useRef(stopAll);
    stopAllRef.current = stopAll;
    useEffect(() => () => stopAllRef.current(), []);

    useEffect(() => {
        if (!onProgress) return;
        if (totalActions === 0) return;

        let step: number | null = null;
        if (phase === 'active' || phase === 'success') {
            step = currentActionIndex + 1;
        } else if (phase === 'complete') {
            step = totalActions;
        }

        if (step === null) return;
        if (lastProgressStepRef.current === step) return;
        lastProgressStepRef.current = step;
        onProgress(step, totalActions);
    }, [onProgress, phase, currentActionIndex, totalActions]);

    useEffect(() => {
        if (phase !== 'complete') return;
        if (!sessionResult) return;
        if (lastSequenceIdRef.current === sessionResult.sequenceId) return;

        lastSequenceIdRef.current = sessionResult.sequenceId;

        const { results, sequenceId, overallPassed } = sessionResult;
        const total = results.length;
        const passed = results.filter((r) => r.passed).length;
        const passedResults = results.filter((r) => r.passed);
        const averageConfidence =
            passedResults.length > 0
                ? passedResults.reduce((acc, r) => acc + r.confidence, 0) / passedResults.length
                : 0;
        const failureReasons = results
            .filter((r) => !r.passed)
            .map((r) => extractFailureReason(r.detectionData as Record<string, unknown> | undefined))
            .filter((reason): reason is string => Boolean(reason));

        const details: LivenessChallengeDetails = {
            passed,
            total,
            averageConfidence,
            sequenceId,
            results,
            failureReasons,
        };

        const score = total === 0 ? 0 : passed / total;

        if (overallPassed) {
            onPass(score, details);
        } else {
            onFail(score, details);
        }
    }, [phase, sessionResult, onPass, onFail]);

    const activeDetector = useMemo(() => {
        return activeDetectorFor(currentAction?.type ?? null);
    }, [currentAction?.type]);

    const activeFps = useMemo(() => {
        if (activeDetector === 'face' && faceMesh.isRunning) return faceMesh.fps;
        if (activeDetector === 'hand' && hands.isRunning) return hands.fps;
        if (activeDetector === 'cross' && faceMesh.isRunning && hands.isRunning) {
            return Math.min(faceMesh.fps, hands.fps);
        }
        return null;
    }, [activeDetector, faceMesh, hands]);

    return (
        <div className={['space-y-4', className].filter(Boolean).join(' ')}>
            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={media.isActive ? stopAll : startMedia}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        media.isActive
                            ? 'bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                    }`}
                >
                    {media.isActive ? 'Stop Camera + Mic' : 'Start Camera + Mic'}
                </button>
            </div>

            {(media.error || faceMesh.error || hands.error || speech.error) && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-300">
                    {media.error || faceMesh.error || hands.error || speech.error}
                </div>
            )}

            <ChallengeSessionUI
                phase={phase}
                sequence={sequence}
                currentAction={currentAction}
                currentActionIndex={currentActionIndex}
                totalActions={totalActions}
                countdownRemaining={countdownRemaining}
                actionTimeRemaining={actionTimeRemaining}
                results={results}
                sessionResult={sessionResult}
                detection={detection}
                startSession={startSession}
                skipAction={skipAction}
                resetSession={resetSession}
            >
                <div className="relative">
                    <video
                        ref={media.videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full rounded-xl"
                        style={{ transform: 'scaleX(-1)' }}
                    />
                    <canvas
                        ref={faceMeshCanvasRef}
                        className="absolute inset-0 w-full h-full pointer-events-none z-20"
                        style={{ transform: 'scaleX(-1)' }}
                    />
                    <canvas
                        ref={handCanvasRef}
                        className="absolute inset-0 w-full h-full pointer-events-none z-20"
                        style={{ transform: 'scaleX(-1)' }}
                    />
                    {activeFps !== null && (
                        <div className="absolute top-3 left-3 z-30 px-2 py-1 bg-black/60 rounded text-xs font-mono text-emerald-400">
                            {activeFps} FPS
                        </div>
                    )}
                    {activeDetector === 'voice' && speech.isRunning && (
                        <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 px-2 py-1 bg-black/60 rounded">
                            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                            <span className="text-xs text-gray-300">Listening</span>
                        </div>
                    )}
                    {activeDetector === 'voice' && (speech.fullTranscript || speech.interimTranscript) && (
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
            </ChallengeSessionUI>
        </div>
    );
}
