'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, AlertCircle, CheckCircle } from 'lucide-react';
import { useSpeechRecognition } from '@/lib/biometrics/speech-recognition';
import { useVoiceChallenge } from '@/lib/biometrics/challenge-verification';

interface VoiceChallengeViewProps {
    phrase: string;
    onComplete: () => void;
}

export function VoiceChallengeView({ phrase, onComplete }: VoiceChallengeViewProps): React.JSX.Element {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const analyserRef = useRef<AnalyserNode | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const animFrameRef = useRef<number>(0);

    const [stream, setStream] = useState<MediaStream | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [level, setLevel] = useState(0);
    const completedRef = useRef(false);

    const speech = useSpeechRecognition(analyserRef);
    const verification = useVoiceChallenge(speech.challenge);

    const startMic = useCallback(async () => {
        try {
            setError(null);
            const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            setStream(mediaStream);

            const audioCtx = new AudioContext();
            audioCtxRef.current = audioCtx;
            const source = audioCtx.createMediaStreamSource(mediaStream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 2048;
            source.connect(analyser);
            analyserRef.current = analyser;

            drawWaveform(analyser);
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Microphone access denied';
            setError(message.includes('NotAllowed') || message.includes('Permission')
                ? 'Microphone permission denied. Please allow mic access.'
                : `Mic error: ${message}`);
        }
    }, []);

    const drawWaveform = useCallback((analyser: AnalyserNode) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const draw = () => {
            animFrameRef.current = requestAnimationFrame(draw);
            analyser.getByteTimeDomainData(dataArray);

            let sum = 0;
            for (let i = 0; i < bufferLength; i++) {
                const val = (dataArray[i]! - 128) / 128;
                sum += val * val;
            }
            setLevel(Math.sqrt(sum / bufferLength));

            const { width, height } = canvas;
            ctx.fillStyle = '#f0f9ff';
            ctx.fillRect(0, 0, width, height);

            ctx.lineWidth = 2;
            ctx.strokeStyle = '#38bdf8';
            ctx.beginPath();

            const sliceWidth = width / bufferLength;
            let x = 0;
            for (let i = 0; i < bufferLength; i++) {
                const v = dataArray[i]! / 128.0;
                const y = (v * height) / 2;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
                x += sliceWidth;
            }
            ctx.lineTo(width, height / 2);
            ctx.stroke();
        };
        draw();
    }, []);

    // Auto-start mic on mount
    useEffect(() => {
        startMic();
        return () => {
            cancelAnimationFrame(animFrameRef.current);
            audioCtxRef.current?.close();
            // eslint-disable-next-line react-hooks/exhaustive-deps
            stream?.getTracks().forEach((t) => t.stop());
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Start speech recognition + set challenge phrase once mic is ready
    useEffect(() => {
        if (stream && !speech.isRunning) {
            speech.setTargetPhrase(phrase);
            speech.start();
        }
    }, [stream]); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-complete when verification passes
    useEffect(() => {
        if (verification.passed && !completedRef.current) {
            completedRef.current = true;
            const timeout = setTimeout(() => {
                speech.stop();
                cancelAnimationFrame(animFrameRef.current);
                audioCtxRef.current?.close();
                stream?.getTracks().forEach((t) => t.stop());
                onComplete();
            }, 600);
            return () => clearTimeout(timeout);
        }
    }, [verification.passed]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div className="space-y-4">
            {/* Challenge phrase display */}
            <div className={`p-5 rounded-2xl border text-center transition-colors ${
                verification.passed
                    ? 'bg-green-50 border-green-200'
                    : 'bg-white border-slate-200'
            }`}>
                <p className="text-xs text-slate-400 uppercase tracking-wider mb-2">Say this phrase:</p>
                <p className={`text-xl font-semibold ${
                    verification.passed ? 'text-green-700' : 'text-sky-900'
                }`}>
                    &ldquo;{phrase}&rdquo;
                </p>
                {verification.passed && (
                    <div className="flex items-center justify-center gap-2 mt-3">
                        <CheckCircle className="w-5 h-5 text-green-500" />
                        <span className="text-sm font-medium text-green-600">Phrase matched!</span>
                    </div>
                )}
            </div>

            {/* Waveform */}
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-sky-50">
                {!stream && !error ? (
                    <div className="flex items-center justify-center h-32">
                        <div className="text-center text-slate-400">
                            <Mic className="w-10 h-10 mx-auto mb-2 opacity-40" strokeWidth={1.5} />
                            <p className="text-sm">Starting microphone...</p>
                        </div>
                    </div>
                ) : (
                    <canvas ref={canvasRef} width={640} height={120} className="w-full" />
                )}
            </div>

            {/* Volume level */}
            {stream && (
                <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                        <span>Volume Level</span>
                        <span className="font-mono">{(level * 100).toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-sky-400 transition-all duration-75 rounded-full"
                            style={{ width: `${Math.min(level * 300, 100)}%` }}
                        />
                    </div>
                </div>
            )}

            {/* Error */}
            {(error || speech.error) && (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200">
                    <AlertCircle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
                    <div>
                        <p className="text-sm text-red-600">{error || speech.error}</p>
                        {error && (
                            <button onClick={startMic} className="mt-1 text-xs text-red-500 hover:text-red-700 underline">
                                Retry
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Live transcript */}
            {speech.isRunning && !verification.passed && (
                <div className="p-4 rounded-xl bg-white border border-slate-200">
                    <p className="text-xs text-slate-400 uppercase tracking-wider mb-2">Live Transcript</p>
                    <div className="min-h-[2.5rem]">
                        {speech.fullTranscript ? (
                            <p className="text-sm text-sky-900">
                                {speech.fullTranscript}
                                {speech.interimTranscript && (
                                    <span className="text-slate-400 italic"> {speech.interimTranscript}</span>
                                )}
                            </p>
                        ) : (
                            <p className="text-sm text-slate-400 italic">
                                {speech.interimTranscript || 'Listening...'}
                            </p>
                        )}
                    </div>
                    {speech.challenge && speech.challenge.similarity > 0 && !speech.challenge.matched && (
                        <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-sky-400 rounded-full transition-all duration-200"
                                style={{ width: `${speech.challenge.similarity * 100}%` }}
                            />
                        </div>
                    )}
                </div>
            )}

            {/* Not supported warning */}
            {!speech.isSupported && (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
                    <AlertCircle className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
                    <p className="text-sm text-amber-700">
                        Speech Recognition requires Chrome or Edge. Please switch browsers to complete this step.
                    </p>
                </div>
            )}
        </div>
    );
}
