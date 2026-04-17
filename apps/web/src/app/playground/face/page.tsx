'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StreamInfo } from '../_components/StreamInfo';
import { MediaControls } from '../_components/MediaControls';
import { IntegrationSlot } from '../_components/IntegrationSlot';
import { useMediaPipeFaceMesh } from '../_lib/face/mediapipe-face-mesh';
import { FaceChallengeTester } from '../_lib/challenge/detectors/face-challenge-tester';

export default function FacePanel(): React.JSX.Element {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
    const [mirrored, setMirrored] = useState(true);
    const [screenshot, setScreenshot] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [streamInfo, setStreamInfo] = useState<Record<string, string | number | null>>({});

    // MediaPipe Face Mesh integration
    const faceMesh = useMediaPipeFaceMesh(videoRef, canvasRef, mirrored);

    const enumerateDevices = useCallback(async () => {
        try {
            const allDevices = await navigator.mediaDevices.enumerateDevices();
            const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
            setDevices(videoDevices);
            if (!selectedDeviceId && videoDevices.length > 0) {
                setSelectedDeviceId(videoDevices[0]!.deviceId);
            }
        } catch {
            // Devices not enumerable until permission is granted
        }
    }, [selectedDeviceId]);

    const startCamera = useCallback(async () => {
        try {
            setError(null);
            const constraints: MediaStreamConstraints = {
                video: {
                    facingMode: 'user',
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

            // Update stream info
            const track = mediaStream.getVideoTracks()[0];
            if (track) {
                const settings = track.getSettings();
                setStreamInfo({
                    Device: track.label || 'Unknown',
                    Resolution: `${settings.width ?? '?'}×${settings.height ?? '?'}`,
                    'Frame Rate': settings.frameRate ?? null,
                    'Facing Mode': settings.facingMode ?? 'user',
                });
            }

            await enumerateDevices();
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Camera access denied';
            setError(message.includes('NotAllowed') || message.includes('Permission')
                ? 'Camera permission denied. Please allow camera access in your browser settings.'
                : `Camera error: ${message}`);
        }
    }, [selectedDeviceId, enumerateDevices]);

    const stopCamera = useCallback(() => {
        // Stop face mesh first
        if (faceMesh.isRunning) faceMesh.stop();

        if (stream) {
            stream.getTracks().forEach((track) => track.stop());
            setStream(null);
            setStreamInfo({});
            if (videoRef.current) {
                videoRef.current.srcObject = null;
            }
        }
    }, [stream, faceMesh]);

    const takeScreenshot = useCallback(() => {
        if (!videoRef.current) return;
        const canvas = document.createElement('canvas');
        canvas.width = videoRef.current.videoWidth;
        canvas.height = videoRef.current.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        if (mirrored) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
        }
        ctx.drawImage(videoRef.current, 0, 0);
        setScreenshot(canvas.toDataURL('image/png'));
    }, [mirrored]);

    const handleDeviceChange = useCallback((deviceId: string) => {
        setSelectedDeviceId(deviceId);
        if (stream) {
            stopCamera();
            setTimeout(() => startCamera(), 100);
        }
    }, [stream, stopCamera, startCamera]);

    // Toggle face mesh on/off
    const toggleFaceMesh = useCallback(async () => {
        if (faceMesh.isRunning) {
            faceMesh.stop();
        } else {
            await faceMesh.start();
        }
    }, [faceMesh]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            // eslint-disable-next-line react-hooks/exhaustive-deps
            stream?.getTracks().forEach((track) => track.stop());
        };
    }, [stream]);

    // Format a landmark coordinate for display
    const fmtCoord = (v: number | undefined) => v !== undefined ? (v * 100).toFixed(1) : '—';

    return (
        <div className="max-w-3xl mx-auto">
            <div className="mb-6">
                <h1 className="text-xl font-bold text-white mb-1">Face Panel</h1>
                <p className="text-sm text-gray-400">Camera feed for face liveness API testing</p>
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <MediaControls
                    isActive={!!stream}
                    onToggle={stream ? stopCamera : startCamera}
                    devices={devices}
                    selectedDeviceId={selectedDeviceId}
                    onDeviceChange={handleDeviceChange}
                    startLabel="Start Camera"
                    stopLabel="Stop Camera"
                />
                <div className="flex items-center gap-2">
                    {/* Face Mesh toggle */}
                    {stream && (
                        <button
                            onClick={toggleFaceMesh}
                            disabled={faceMesh.isLoading}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${faceMesh.isRunning
                                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700'
                                }`}
                        >
                            {faceMesh.isLoading ? '⏳ Loading model...' : faceMesh.isRunning ? '🧠 Face Mesh ON' : '🧠 Face Mesh'}
                        </button>
                    )}
                    <button
                        onClick={() => setMirrored((m) => !m)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${mirrored
                                ? 'bg-blue-500/10 text-blue-400 border border-blue-500/30'
                                : 'bg-gray-800 text-gray-400 border border-gray-700'
                            }`}
                    >
                        {mirrored ? '↔ Mirrored' : '↔ Normal'}
                    </button>
                    {stream && (
                        <button
                            onClick={takeScreenshot}
                            className="px-3 py-2 rounded-lg text-xs font-medium bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700 transition-colors"
                        >
                            📸 Screenshot
                        </button>
                    )}
                </div>
            </div>

            {/* Error state */}
            {(error || faceMesh.error) && (
                <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
                    <p className="text-sm text-red-400">{error || faceMesh.error}</p>
                    {error && (
                        <button onClick={startCamera} className="mt-2 text-xs text-red-300 hover:text-red-200 underline">
                            Retry
                        </button>
                    )}
                </div>
            )}

            {/* Video Feed with Overlay Canvas */}
            <div className="relative rounded-xl overflow-hidden bg-gray-900 border border-gray-800 mb-4">
                {!stream && !error && (
                    <div className="flex items-center justify-center h-80 text-gray-600">
                        <div className="text-center">
                            <span className="text-4xl block mb-3">👤</span>
                            <p className="text-sm">Click &ldquo;Start Camera&rdquo; to begin</p>
                        </div>
                    </div>
                )}
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full ${!stream ? 'hidden' : ''}`}
                    style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
                />
                {/* Overlay canvas for face landmarks */}
                <canvas
                    ref={canvasRef}
                    className="absolute top-0 left-0 w-full h-full pointer-events-none"
                    style={{ transform: mirrored ? 'scaleX(-1)' : 'none' }}
                />
                {/* Face Mesh FPS badge */}
                {faceMesh.isRunning && (
                    <div className="absolute top-3 right-3 px-2 py-1 bg-black/60 rounded text-xs font-mono text-emerald-400">
                        {faceMesh.fps} FPS
                    </div>
                )}
            </div>

            {/* Stream Info */}
            {stream && (
                <StreamInfo label="Camera Stream" active={true} details={streamInfo} />
            )}

            {/* Screenshot preview */}
            {screenshot && (
                <div className="mt-4 rounded-xl bg-gray-900 border border-gray-800 p-4">
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-medium text-gray-400">Screenshot</h3>
                        <button onClick={() => setScreenshot(null)} className="text-xs text-gray-500 hover:text-gray-300">
                            ✕ Clear
                        </button>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={screenshot} alt="Screenshot" className="rounded-lg w-full max-w-sm" />
                </div>
            )}

            {/* Integration Output — Face Mesh Results */}
            <IntegrationSlot title="MediaPipe Face Mesh">
                {faceMesh.isRunning && faceMesh.results ? (
                    <div className="space-y-4">
                        {/* Detection summary */}
                        <div className="grid grid-cols-3 gap-4">
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Faces</p>
                                <p className={`text-2xl font-bold ${faceMesh.results.faceCount > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                                    {faceMesh.results.faceCount}
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Confidence</p>
                                <p className="text-2xl font-bold text-emerald-400">
                                    {faceMesh.results.confidence !== null
                                        ? `${(faceMesh.results.confidence * 100).toFixed(0)}%`
                                        : '—'}
                                </p>
                            </div>
                            <div className="text-center p-3 rounded-lg bg-gray-800/50">
                                <p className="text-xs text-gray-500 mb-1">Detection FPS</p>
                                <p className="text-2xl font-bold text-blue-400">{faceMesh.fps}</p>
                            </div>
                        </div>

                        {/* Key landmark positions */}
                        {faceMesh.results.faceCount > 0 && (
                            <div>
                                <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Key Landmarks</h4>
                                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                                    <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                        <span className="text-gray-400">👃 Nose Tip</span>
                                        <span className="text-gray-300">
                                            ({fmtCoord(faceMesh.results.landmarks.noseTip?.x)}, {fmtCoord(faceMesh.results.landmarks.noseTip?.y)})
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                        <span className="text-gray-400">👁 Left Eye</span>
                                        <span className="text-gray-300">
                                            ({fmtCoord(faceMesh.results.landmarks.leftEye?.x)}, {fmtCoord(faceMesh.results.landmarks.leftEye?.y)})
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                        <span className="text-gray-400">👁 Right Eye</span>
                                        <span className="text-gray-300">
                                            ({fmtCoord(faceMesh.results.landmarks.rightEye?.x)}, {fmtCoord(faceMesh.results.landmarks.rightEye?.y)})
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                        <span className="text-gray-400">🔽 Chin</span>
                                        <span className="text-gray-300">
                                            ({fmtCoord(faceMesh.results.landmarks.chin?.x)}, {fmtCoord(faceMesh.results.landmarks.chin?.y)})
                                        </span>
                                    </div>
                                </div>
                                <p className="text-xs text-gray-600 mt-2">
                                    478 landmarks detected · Coordinates are normalized (0-100%)
                                </p>
                            </div>
                        )}
                    </div>
                ) : faceMesh.isLoading ? (
                    <div className="text-center py-4">
                        <div className="inline-block w-5 h-5 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin mb-2" />
                        <p className="text-sm text-gray-400">Loading MediaPipe Face Landmarker model (~5 MB)...</p>
                    </div>
                ) : !faceMesh.isRunning ? (
                    <div className="text-center py-4">
                        <p className="text-sm text-gray-500">
                            {stream ? 'Click "🧠 Face Mesh" above to enable real-time face detection.' : 'Start the camera first, then enable Face Mesh.'}
                        </p>
                        <p className="text-xs text-gray-600 mt-1">
                            Uses MediaPipe Face Landmarker (478 landmarks, runs locally in browser).
                            See <code className="text-gray-400">_lib/face/mediapipe-face-mesh.ts</code> for the integration code.
                        </p>
                    </div>
                ) : null}
            </IntegrationSlot>

            <IntegrationSlot title="Face Challenge Detector">
                <FaceChallengeTester
                    faceMeshResults={faceMesh.results}
                    isFaceMeshRunning={faceMesh.isRunning}
                />
            </IntegrationSlot>
        </div>
    );
}
