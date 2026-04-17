'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Camera, AlertCircle, CheckCircle } from 'lucide-react';
import { useMediaPipeFaceMesh } from '@/lib/biometrics/face-mesh';
import { useFaceChallenge } from '@/lib/biometrics/challenge-verification';

interface FaceChallengeViewProps {
    instruction: string;
    action: 'head_left' | 'head_right' | 'smile';
    onComplete: () => void;
}

export function FaceChallengeView({ instruction, action, onComplete }: FaceChallengeViewProps): React.JSX.Element {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [error, setError] = useState<string | null>(null);
    const completedRef = useRef(false);

    const faceMesh = useMediaPipeFaceMesh(videoRef, canvasRef);
    const verification = useFaceChallenge(action, faceMesh.results);

    const startCamera = useCallback(async () => {
        try {
            setError(null);
            const mediaStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            });
            setStream(mediaStream);
            if (videoRef.current) {
                videoRef.current.srcObject = mediaStream;
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Camera access denied';
            setError(message.includes('NotAllowed') || message.includes('Permission')
                ? 'Camera permission denied. Please allow camera access.'
                : `Camera error: ${message}`);
        }
    }, []);

    // Auto-start camera on mount
    useEffect(() => {
        startCamera();
        return () => {
            // eslint-disable-next-line react-hooks/exhaustive-deps
            stream?.getTracks().forEach((t) => t.stop());
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-start face mesh once stream is ready
    useEffect(() => {
        if (stream && !faceMesh.isRunning && !faceMesh.isLoading) {
            faceMesh.start();
        }
    }, [stream]); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-complete when verification passes
    useEffect(() => {
        if (verification.passed && !completedRef.current) {
            completedRef.current = true;
            const timeout = setTimeout(() => {
                faceMesh.stop();
                stream?.getTracks().forEach((t) => t.stop());
                onComplete();
            }, 600);
            return () => clearTimeout(timeout);
        }
    }, [verification.passed]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div className="space-y-4">
            {/* Video feed */}
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200">
                {!stream && !error && (
                    <div className="flex items-center justify-center h-64 sm:h-80">
                        <div className="text-center text-slate-400">
                            <Camera className="w-12 h-12 mx-auto mb-2 opacity-40" strokeWidth={1.5} />
                            <p className="text-sm">Starting camera...</p>
                        </div>
                    </div>
                )}
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full ${!stream ? 'hidden' : ''}`}
                    style={{ transform: 'scaleX(-1)' }}
                />
                <canvas
                    ref={canvasRef}
                    className="absolute top-0 left-0 w-full h-full pointer-events-none"
                    style={{ transform: 'scaleX(-1)' }}
                />

                {/* Loading model overlay */}
                {faceMesh.isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-900/70">
                        <div className="text-center">
                            <Loader2 className="w-8 h-8 text-sky-400 animate-spin mx-auto mb-2" />
                            <p className="text-sm text-slate-300">Loading face detection model...</p>
                        </div>
                    </div>
                )}

                {/* Pass overlay */}
                {verification.passed && (
                    <div className="absolute inset-0 flex items-center justify-center bg-green-500/20">
                        <CheckCircle className="w-16 h-16 text-green-400" strokeWidth={1.5} />
                    </div>
                )}
            </div>

            {/* Error */}
            {(error || faceMesh.error) && (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200">
                    <AlertCircle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
                    <div>
                        <p className="text-sm text-red-600">{error || faceMesh.error}</p>
                        {error && (
                            <button onClick={startCamera} className="mt-1 text-xs text-red-500 hover:text-red-700 underline">
                                Retry
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Feedback + progress */}
            {!error && !faceMesh.error && (
                <div className={`p-4 rounded-xl border transition-colors ${verification.passed
                        ? 'bg-green-50 border-green-200'
                        : verification.progress > 0
                            ? 'bg-sky-50 border-sky-200'
                            : 'bg-white border-slate-200'
                    }`}>
                    <p className={`text-sm font-medium ${verification.passed ? 'text-green-700' : 'text-sky-900'
                        }`}>
                        {verification.feedback}
                    </p>
                    {!verification.passed && verification.progress > 0 && (
                        <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-sky-400 rounded-full transition-all duration-100"
                                style={{ width: `${verification.progress * 100}%` }}
                            />
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
