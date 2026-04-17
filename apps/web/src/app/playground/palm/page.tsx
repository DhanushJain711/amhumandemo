'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StreamInfo } from '../_components/StreamInfo';
import { MediaControls } from '../_components/MediaControls';
import { IntegrationSlot } from '../_components/IntegrationSlot';
import { useMediaPipeHands, GESTURE_LABELS } from '../_lib/palm/mediapipe-hands';
import { usePalmLiveness } from '../_lib/palm/liveness-detection';
import { HandChallengeTester } from '../_lib/challenge/detectors/hand-challenge-tester';

export default function PalmPanel(): React.JSX.Element {
    const videoRef = useRef<HTMLVideoElement>(null);
    const overlayRef = useRef<HTMLCanvasElement>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [streamInfo, setStreamInfo] = useState<Record<string, string | number | null>>({});

    // MediaPipe Hands integration
    const hands = useMediaPipeHands(videoRef, overlayRef);

    // Liveness detection
    const liveness = usePalmLiveness(
        videoRef,
        hands.results?.rawLandmarks ?? [],
        hands.gesture,
        hands.isRunning,
    );

    const startCamera = useCallback(async () => {
        try {
            setError(null);
            const constraints: MediaStreamConstraints = {
                video: {
                    facingMode: 'environment', // Rear camera by default for palm
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                    ...(selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : {}),
                },
            };
            const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
            setStream(mediaStream);

            if (videoRef.current) {
                videoRef.current.srcObject = mediaStream;
            }

            const track = mediaStream.getVideoTracks()[0];
            if (track) {
                const settings = track.getSettings();
                setStreamInfo({
                    Device: track.label || 'Unknown',
                    Resolution: `${settings.width ?? '?'}×${settings.height ?? '?'}`,
                    'Facing Mode': settings.facingMode ?? 'environment',
                });
            }

            const allDevices = await navigator.mediaDevices.enumerateDevices();
            setDevices(allDevices.filter((d) => d.kind === 'videoinput'));
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Camera access denied';
            setError(message.includes('NotAllowed') || message.includes('Permission')
                ? 'Camera permission denied. Please allow camera access in your browser settings.'
                : `Camera error: ${message}`);
        }
    }, [selectedDeviceId]);

    const stopCamera = useCallback(() => {
        // Stop liveness test first
        if (liveness.state.phase !== 'idle' && liveness.state.phase !== 'complete') {
            liveness.resetTest();
        }
        // Stop hand tracking
        if (hands.isRunning) hands.stop();

        stream?.getTracks().forEach((t) => t.stop());
        setStream(null);
        setStreamInfo({});
        if (videoRef.current) videoRef.current.srcObject = null;
    }, [stream, hands, liveness]);

    // Toggle hand tracking
    const toggleHandTracking = useCallback(async () => {
        if (hands.isRunning) {
            hands.stop();
        } else {
            await hands.start();
        }
    }, [hands]);

    // Cleanup
    useEffect(() => {
        return () => {
            // eslint-disable-next-line react-hooks/exhaustive-deps
            stream?.getTracks().forEach((t) => t.stop());
        };
    }, [stream]);

    // Format landmark coordinate for display
    const fmtCoord = (v: number | undefined) => v !== undefined ? (v * 100).toFixed(1) : '—';

    const gestureInfo = GESTURE_LABELS[hands.gesture];
    const ls = liveness.state;
    const isTestActive = ls.phase !== 'idle' && ls.phase !== 'complete';

    return (
        <div className="max-w-3xl mx-auto">
            <div className="mb-6">
                <h1 className="text-xl font-bold text-white mb-1">Palm Panel</h1>
                <p className="text-sm text-gray-400">Camera feed with hand tracking and liveness detection</p>
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <MediaControls
                    isActive={!!stream}
                    onToggle={stream ? stopCamera : startCamera}
                    devices={devices}
                    selectedDeviceId={selectedDeviceId}
                    onDeviceChange={(id) => setSelectedDeviceId(id)}
                    startLabel="Start Camera"
                    stopLabel="Stop Camera"
                />
                <div className="flex items-center gap-2">
                    {/* Hand Tracking toggle */}
                    {stream && (
                        <button
                            onClick={toggleHandTracking}
                            disabled={hands.isLoading || isTestActive}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${hands.isRunning
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                : 'bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700'
                                }`}
                        >
                            {hands.isLoading ? 'Loading model...' : hands.isRunning ? 'Tracking ON' : 'Hand Tracking'}
                        </button>
                    )}
                    {/* Liveness Test button */}
                    {hands.isRunning && ls.phase === 'idle' && (
                        <button
                            onClick={liveness.startTest}
                            className="px-3 py-2 rounded-lg text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 transition-colors"
                        >
                            Start Liveness Test
                        </button>
                    )}
                    {isTestActive && (
                        <button
                            onClick={liveness.resetTest}
                            className="px-3 py-2 rounded-lg text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20 transition-colors"
                        >
                            Cancel Test
                        </button>
                    )}
                    {ls.phase === 'complete' && (
                        <button
                            onClick={liveness.resetTest}
                            className="px-3 py-2 rounded-lg text-xs font-medium bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700 transition-colors"
                        >
                            Reset
                        </button>
                    )}
                </div>
            </div>

            {(error || hands.error || ls.error) && (
                <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
                    <p className="text-sm text-red-400">{error || hands.error || ls.error}</p>
                    {error && (
                        <button onClick={startCamera} className="mt-2 text-xs text-red-300 hover:text-red-200 underline">Retry</button>
                    )}
                </div>
            )}

            {/* Video + Overlay */}
            <div className="relative rounded-xl overflow-hidden bg-gray-900 border border-gray-800 mb-4">
                {!stream && !error ? (
                    <div className="flex items-center justify-center h-80 text-gray-600">
                        <div className="text-center">
                            <span className="text-4xl block mb-3">🖐️</span>
                            <p className="text-sm">Click &ldquo;Start Camera&rdquo; to begin</p>
                        </div>
                    </div>
                ) : null}
                <video ref={videoRef} autoPlay playsInline muted className={`w-full ${!stream ? 'hidden' : ''}`} />
                <canvas ref={overlayRef} className="absolute top-0 left-0 w-full h-full pointer-events-none" />
                {/* FPS badge */}
                {hands.isRunning && (
                    <div className="absolute top-3 right-3 px-2 py-1 bg-black/60 rounded text-xs font-mono text-emerald-400">
                        {hands.fps} FPS
                    </div>
                )}
                {/* Gesture badge */}
                {hands.isRunning && hands.gesture !== 'unknown' && !isTestActive && (
                    <div className="absolute top-3 left-3 px-2 py-1 bg-black/60 rounded text-xs font-medium text-white">
                        {gestureInfo.emoji} {gestureInfo.label}
                    </div>
                )}
                {/* Challenge overlay — show current gesture prompt on video */}
                {ls.phase === 'challenge' && ls.currentChallenge && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="bg-black/70 rounded-2xl px-8 py-6 text-center min-w-64">
                            <p className="text-xs text-gray-500 uppercase tracking-wide mb-2">Show this gesture:</p>
                            <p className="text-5xl mb-2">{ls.currentChallenge.emoji}</p>
                            <p className="text-white font-semibold text-lg">{ls.currentChallenge.label}</p>
                            <p className="text-gray-400 text-sm mt-1">{ls.timeLeft}s remaining</p>
                            {/* Hold progress bar */}
                            {ls.holdProgress > 0 && (
                                <div className="mt-3 w-48 mx-auto h-2 bg-gray-700 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-emerald-400 rounded-full transition-all duration-100"
                                        style={{ width: `${ls.holdProgress * 100}%` }}
                                    />
                                </div>
                            )}
                            {/* Show what the detector currently sees */}
                            <div className="mt-4 pt-3 border-t border-gray-600/50">
                                <p className="text-xs text-gray-500 mb-1">Detector sees:</p>
                                {ls.detectedGesture !== 'unknown' ? (
                                    <p className={`text-sm font-medium ${ls.holdProgress > 0 ? 'text-emerald-400' : 'text-amber-400'
                                        }`}>
                                        {GESTURE_LABELS[ls.detectedGesture].emoji} {GESTURE_LABELS[ls.detectedGesture].label}
                                        {ls.holdProgress > 0 ? ' (matching!)' : ' (wrong gesture)'}
                                    </p>
                                ) : (
                                    <p className="text-sm text-red-400">No gesture detected</p>
                                )}
                            </div>
                        </div>
                    </div>
                )}
                {/* rPPG phase overlay */}
                {ls.phase === 'rppg' && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="bg-black/70 rounded-2xl px-8 py-6 text-center">
                            <div className="inline-block w-8 h-8 border-3 border-red-400/30 border-t-red-400 rounded-full animate-spin mb-3" />
                            <p className="text-white font-semibold text-lg">Detecting Pulse</p>
                            <p className="text-gray-400 text-sm mt-1">Hold palm steady...</p>
                            <div className="mt-3 w-48 mx-auto h-2 bg-gray-700 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-red-400 rounded-full transition-all duration-200"
                                    style={{ width: `${ls.rppgProgress * 100}%` }}
                                />
                            </div>
                            <p className="text-gray-500 text-xs mt-2">{Math.round(ls.rppgProgress * 100)}%</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Status message during liveness test */}
            {ls.phase !== 'idle' && (
                <div className={`p-3 rounded-xl mb-4 text-sm ${ls.phase === 'complete'
                        ? ls.overallResult === 'pass'
                            ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                            : 'bg-red-500/10 border border-red-500/20 text-red-400'
                        : ls.phase === 'rppg'
                            ? 'bg-red-500/5 border border-red-500/10 text-red-400/80'
                            : 'bg-blue-500/5 border border-blue-500/10 text-blue-400/80'
                    }`}>
                    {ls.statusMessage}
                </div>
            )}

            {/* Position feedback (only when NOT in liveness test) */}
            {hands.isRunning && ls.phase === 'idle' && (
                <div className={`p-3 rounded-xl mb-4 text-sm ${hands.positionFeedback.includes('\u2713')
                    ? 'bg-emerald-500/5 border border-emerald-500/10 text-emerald-400/80'
                    : hands.positionFeedback.includes('No hand')
                        ? 'bg-gray-800/50 border border-gray-700/50 text-gray-500'
                        : 'bg-amber-500/5 border border-amber-500/10 text-amber-400/80'
                    }`}>
                    {hands.positionFeedback}
                </div>
            )}

            {/* Static instructions (only when hand tracking is off) */}
            {stream && !hands.isRunning && (
                <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/10 mb-4">
                    <p className="text-sm text-emerald-400/80">
                        Position your palm within the guide. Keep your hand flat and fingers spread, about 6 inches from the camera.
                    </p>
                </div>
            )}

            {stream && <StreamInfo label="Camera Stream" active={true} details={streamInfo} />}

            {/* ── Liveness Test Results ── */}
            {ls.phase === 'complete' && (
                <IntegrationSlot title="Liveness Test Results">
                    <div className="space-y-4">
                        {/* Overall result badge */}
                        <div className="text-center py-3">
                            <div className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-base font-bold ${ls.overallResult === 'pass'
                                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-red-500/15 text-red-400 border border-red-500/30'
                                }`}>
                                {ls.overallResult === 'pass' ? 'PASS' : 'FAIL'}
                            </div>
                        </div>

                        {/* Challenge results */}
                        <div>
                            <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Gesture Challenges</h4>
                            <div className="space-y-2">
                                {ls.challengeResults.map((r, i) => (
                                    <div key={i} className={`p-2.5 rounded-lg bg-gray-800/50 ${!r.passed ? 'border border-red-500/20' : ''}`}>
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm text-gray-300">
                                                {GESTURE_LABELS[r.gesture].emoji} {r.label}
                                            </span>
                                            <span className={`text-xs font-medium px-2 py-0.5 rounded ${r.passed
                                                    ? 'bg-emerald-500/10 text-emerald-400'
                                                    : 'bg-red-500/10 text-red-400'
                                                }`}>
                                                {r.passed ? 'Passed' : 'Failed'}
                                            </span>
                                        </div>
                                        {!r.passed && r.failReason && (
                                            <p className="text-xs text-red-400/70 mt-1.5 pl-1">
                                                {r.failReason}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* rPPG results */}
                        {ls.rppgResult && (
                            <div>
                                <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">
                                    Pulse Detection (rPPG) <span className="text-gray-600 normal-case">— supplementary signal</span>
                                </h4>
                                <div className="grid grid-cols-3 gap-2">
                                    <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                        <p className="text-xs text-gray-500 mb-1">Pulse</p>
                                        <p className={`text-lg font-bold ${ls.rppgResult.detected ? 'text-emerald-400' : 'text-amber-400'}`}>
                                            {ls.rppgResult.detected ? 'Detected' : 'Weak'}
                                        </p>
                                    </div>
                                    <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                        <p className="text-xs text-gray-500 mb-1">SNR</p>
                                        <p className={`text-lg font-bold font-mono ${ls.rppgResult.snr > 1.8 ? 'text-emerald-400' : 'text-amber-400'}`}>
                                            {ls.rppgResult.snr.toFixed(1)}
                                        </p>
                                    </div>
                                    <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                        <p className="text-xs text-gray-500 mb-1">Est. BPM</p>
                                        <p className="text-lg font-bold text-red-400 font-mono">
                                            {ls.rppgResult.bpm !== null ? ls.rppgResult.bpm : '—'}
                                        </p>
                                    </div>
                                </div>
                                <p className="text-xs text-gray-600 mt-2">
                                    {ls.rppgResult.sampleCount} frames analyzed · SNR threshold: 1.8
                                    {!ls.rppgResult.detected && ' · Pulse signal too weak to confirm (lighting-dependent)'}
                                </p>
                            </div>
                        )}

                        {/* Quality metrics */}
                        <div>
                            <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Quality Metrics</h4>
                            <div className="grid grid-cols-3 gap-2 text-xs">
                                <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                    <span className="text-gray-400">Brightness</span>
                                    <span className={`font-mono ${ls.qualityMetrics.brightness >= 60 && ls.qualityMetrics.brightness <= 200
                                            ? 'text-emerald-400' : 'text-amber-400'
                                        }`}>
                                        {ls.qualityMetrics.brightness}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                    <span className="text-gray-400">In Frame</span>
                                    <span className={ls.qualityMetrics.inFrame ? 'text-emerald-400' : 'text-red-400'}>
                                        {ls.qualityMetrics.inFrame ? 'Yes' : 'No'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                    <span className="text-gray-400">Palm Facing</span>
                                    <span className={ls.qualityMetrics.palmFacing ? 'text-emerald-400' : 'text-red-400'}>
                                        {ls.qualityMetrics.palmFacing ? 'Yes' : 'No'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Palm ROI preview */}
                        {ls.palmROI && (
                            <div>
                                <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Extracted Palm ROI</h4>
                                <div className="flex justify-center">
                                    <div className="rounded-lg overflow-hidden border border-gray-700 bg-gray-900">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={ls.palmROI}
                                            alt="Palm ROI"
                                            className="w-48 h-48 object-contain"
                                        />
                                    </div>
                                </div>
                                <p className="text-xs text-gray-600 mt-2 text-center">
                                    256x256 rotation-normalized crop (for future identity matching)
                                </p>
                            </div>
                        )}

                        {/* Debug log */}
                        {ls.debugLog.length > 0 && (
                            <div>
                                <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Debug Log</h4>
                                <div className="bg-gray-900/80 rounded-lg border border-gray-800 p-3 max-h-48 overflow-y-auto">
                                    <div className="space-y-1">
                                        {ls.debugLog.map((entry, i) => {
                                            const time = new Date(entry.timestamp);
                                            const timeStr = `${time.getMinutes().toString().padStart(2, '0')}:${time.getSeconds().toString().padStart(2, '0')}.${time.getMilliseconds().toString().padStart(3, '0')}`;
                                            const isError = entry.event.includes('fail');
                                            const isSuccess = entry.event.includes('pass');
                                            return (
                                                <div key={i} className="flex gap-2 text-xs font-mono">
                                                    <span className="text-gray-600 shrink-0">{timeStr}</span>
                                                    <span className={`shrink-0 w-28 ${isError ? 'text-red-400' : isSuccess ? 'text-emerald-400' : 'text-blue-400'
                                                        }`}>
                                                        {entry.event}
                                                    </span>
                                                    <span className="text-gray-400 break-all">{entry.detail}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </IntegrationSlot>
            )}

            {/* ── Hand Tracking Data ── */}
            <IntegrationSlot title="MediaPipe Hand Tracking">
                {hands.isRunning && hands.results ? (
                    <div className="space-y-4">
                        {/* Detection summary */}
                        <div className="grid grid-cols-3 gap-4">
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Hands</p>
                                <p className={`text-2xl font-bold ${hands.results.handCount > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                                    {hands.results.handCount}
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Gesture</p>
                                <p className="text-2xl font-bold">
                                    {hands.gesture !== 'unknown'
                                        ? <span title={gestureInfo.label}>{gestureInfo.emoji}</span>
                                        : <span className="text-gray-600">&mdash;</span>
                                    }
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Detection FPS</p>
                                <p className="text-2xl font-bold text-blue-400">{hands.fps}</p>
                            </div>
                        </div>

                        {/* Handedness + confidence */}
                        {hands.results.handCount > 0 && (
                            <>
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                    <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                        <span className="text-gray-400">Handedness</span>
                                        <span className="text-gray-300 font-medium">
                                            {hands.results.handedness.join(', ') || '—'}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                        <span className="text-gray-400">Confidence</span>
                                        <span className="text-emerald-400 font-mono">
                                            {hands.results.confidence !== null
                                                ? `${(hands.results.confidence * 100).toFixed(0)}%`
                                                : '—'}
                                        </span>
                                    </div>
                                </div>

                                {/* Key landmarks */}
                                <div>
                                    <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Key Landmarks</h4>
                                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                                        <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                            <span className="text-gray-400">Wrist</span>
                                            <span className="text-gray-300">
                                                ({fmtCoord(hands.results.landmarks.wrist?.x)}, {fmtCoord(hands.results.landmarks.wrist?.y)})
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                            <span className="text-gray-400">Index Tip</span>
                                            <span className="text-gray-300">
                                                ({fmtCoord(hands.results.landmarks.indexTip?.x)}, {fmtCoord(hands.results.landmarks.indexTip?.y)})
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                            <span className="text-gray-400">Pinky Tip</span>
                                            <span className="text-gray-300">
                                                ({fmtCoord(hands.results.landmarks.pinkyTip?.x)}, {fmtCoord(hands.results.landmarks.pinkyTip?.y)})
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                            <span className="text-gray-400">Thumb Tip</span>
                                            <span className="text-gray-300">
                                                ({fmtCoord(hands.results.landmarks.thumbTip?.x)}, {fmtCoord(hands.results.landmarks.thumbTip?.y)})
                                            </span>
                                        </div>
                                    </div>
                                    <p className="text-xs text-gray-600 mt-2">
                                        21 landmarks detected · Coordinates are normalized (0-100%)
                                    </p>
                                </div>
                            </>
                        )}
                    </div>
                ) : hands.isLoading ? (
                    <div className="text-center py-4">
                        <div className="inline-block w-5 h-5 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin mb-2" />
                        <p className="text-sm text-gray-400">Loading MediaPipe Hand Landmarker model (~5 MB)...</p>
                    </div>
                ) : !hands.isRunning ? (
                    <div className="text-center py-4">
                        <p className="text-sm text-gray-500">
                            {stream ? 'Click "Hand Tracking" above to enable real-time hand detection.' : 'Start the camera first, then enable Hand Tracking.'}
                        </p>
                        <p className="text-xs text-gray-600 mt-1">
                            Uses MediaPipe HandLandmarker (21 landmarks, gesture detection, runs locally).
                            See <code className="text-gray-400">_lib/palm/mediapipe-hands.ts</code>
                        </p>
                    </div>
                ) : null}
            </IntegrationSlot>

            {/* ── Hand Gesture Challenge Detector ── */}
            <IntegrationSlot title="Hand Gesture Challenge Detector">
                <HandChallengeTester
                    handResults={hands.results}
                    isHandTrackingRunning={hands.isRunning}
                />
            </IntegrationSlot>
        </div>
    );
}
