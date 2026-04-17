'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StreamInfo } from '../_components/StreamInfo';
import { MediaControls } from '../_components/MediaControls';
import { IntegrationSlot } from '../_components/IntegrationSlot';
import { useSpeechRecognition } from '../_lib/voice/speech-recognition';
import { VoiceChallengeTester } from '../_lib/challenge/detectors/voice-challenge-tester';

export default function VoicePanel(): React.JSX.Element {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const analyserRef = useRef<AnalyserNode | null>(null);
    const animFrameRef = useRef<number>(0);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);

    const [stream, setStream] = useState<MediaStream | null>(null);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [streamInfo, setStreamInfo] = useState<Record<string, string | number | null>>({});
    const [level, setLevel] = useState(0);

    // Recording state
    const [isRecording, setIsRecording] = useState(false);
    const [recordingDuration, setRecordingDuration] = useState(0);
    const [_audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Speech Recognition integration
    const speech = useSpeechRecognition(analyserRef);

    // Waveform drawing
    const drawWaveform = useCallback(function drawWaveform(analyser: AnalyserNode) {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const draw = () => {
            animFrameRef.current = requestAnimationFrame(draw);
            analyser.getByteTimeDomainData(dataArray);

            // Calculate RMS level
            let sum = 0;
            for (let i = 0; i < bufferLength; i++) {
                const val = (dataArray[i]! - 128) / 128;
                sum += val * val;
            }
            setLevel(Math.sqrt(sum / bufferLength));

            // Draw
            const { width, height } = canvas;
            ctx.fillStyle = '#111';
            ctx.fillRect(0, 0, width, height);

            ctx.lineWidth = 2;
            ctx.strokeStyle = '#10b981';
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

    // Recording
    const startRecording = useCallback(() => {
        if (!stream) return;
        const chunks: Blob[] = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
        recorder.onstop = () => {
            const blob = new Blob(chunks, { type: 'audio/webm' });
            setAudioBlob(blob);
            setAudioUrl(URL.createObjectURL(blob));
        };
        recorder.start();
        mediaRecorderRef.current = recorder;
        setIsRecording(true);
        setRecordingDuration(0);
        setAudioBlob(null);
        setAudioUrl(null);
        recordingTimerRef.current = setInterval(() => {
            setRecordingDuration((d) => d + 1);
        }, 1000);
    }, [stream]);

    const stopRecording = useCallback(function stopRecording() {
        if (mediaRecorderRef.current?.state === 'recording') {
            mediaRecorderRef.current.stop();
        }
        mediaRecorderRef.current = null;
        setIsRecording(false);
        if (recordingTimerRef.current) {
            clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
        }
    }, []);

    const startMic = useCallback(async () => {
        try {
            setError(null);
            const constraints: MediaStreamConstraints = {
                audio: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
            };
            const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
            setStream(mediaStream);

            // Set up Web Audio for visualization
            const audioCtx = new AudioContext();
            audioCtxRef.current = audioCtx;
            const source = audioCtx.createMediaStreamSource(mediaStream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 2048;
            source.connect(analyser);
            analyserRef.current = analyser;

            const track = mediaStream.getAudioTracks()[0];
            if (track) {
                const settings = track.getSettings();
                setStreamInfo({
                    Device: track.label || 'Unknown',
                    'Sample Rate': settings.sampleRate ?? audioCtx.sampleRate,
                    Channels: settings.channelCount ?? 1,
                });
            }

            // Enumerate devices
            const allDevices = await navigator.mediaDevices.enumerateDevices();
            setDevices(allDevices.filter((d) => d.kind === 'audioinput'));

            // Start visualization
            drawWaveform(analyser);
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Microphone access denied';
            setError(message.includes('NotAllowed') || message.includes('Permission')
                ? 'Microphone permission denied. Please allow mic access in your browser settings.'
                : `Mic error: ${message}`);
        }
    }, [selectedDeviceId, drawWaveform]);

    const stopMic = useCallback(() => {
        // Stop speech recognition first
        if (speech.isRunning) speech.stop();

        cancelAnimationFrame(animFrameRef.current);
        audioCtxRef.current?.close();
        audioCtxRef.current = null;
        analyserRef.current = null;
        stream?.getTracks().forEach((t) => t.stop());
        setStream(null);
        setStreamInfo({});
        setLevel(0);
        stopRecording();
    }, [stream, speech, stopRecording]);

    // Toggle speech recognition
    const toggleSpeech = useCallback(() => {
        if (speech.isRunning) {
            speech.stop();
        } else {
            speech.start();
        }
    }, [speech]);

    // Cleanup
    useEffect(() => {
        return () => {
            cancelAnimationFrame(animFrameRef.current);
            audioCtxRef.current?.close();
            // eslint-disable-next-line react-hooks/exhaustive-deps
            stream?.getTracks().forEach((t) => t.stop());
        };
    }, [stream]);

    return (
        <div className="max-w-6xl mx-auto">
            <div className="mb-6">
                <h1 className="text-xl font-bold text-white mb-1">Voice Panel</h1>
                <p className="text-sm text-gray-400">Microphone feed with waveform visualizer for voice API testing</p>
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <MediaControls
                    isActive={!!stream}
                    onToggle={stream ? stopMic : startMic}
                    devices={devices}
                    selectedDeviceId={selectedDeviceId}
                    onDeviceChange={(id) => setSelectedDeviceId(id)}
                    startLabel="Start Mic"
                    stopLabel="Stop Mic"
                />
                <div className="flex items-center gap-2">
                    {/* Speech Recognition toggle */}
                    {stream && (
                        <button
                            onClick={toggleSpeech}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${speech.isRunning
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                : 'bg-gray-800 text-gray-400 border border-gray-700 hover:bg-gray-700'
                                }`}
                        >
                            {speech.isRunning ? '🎙️ Speech ON' : '🎙️ Speech Rec'}
                        </button>
                    )}
                    {stream && (
                        <button
                            onClick={isRecording ? stopRecording : startRecording}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${isRecording
                                ? 'bg-red-500 text-white animate-pulse'
                                : 'bg-gray-800 text-gray-300 border border-gray-700 hover:bg-gray-700'
                                }`}
                        >
                            {isRecording ? `⏹ Stop (${recordingDuration}s)` : '⏺ Record'}
                        </button>
                    )}
                </div>
            </div>

            {(error || speech.error) && (
                <div className="mb-4 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
                    <p className="text-sm text-red-400">{error || speech.error}</p>
                    {error && (
                        <button onClick={startMic} className="mt-2 text-xs text-red-300 hover:text-red-200 underline">Retry</button>
                    )}
                </div>
            )}

            <div className="flex flex-col lg:flex-row gap-6">
                {/* Left column */}
                <div className="flex-1 min-w-0">
                    {/* Waveform */}
                    <div className="rounded-xl overflow-hidden bg-gray-900 border border-gray-800 mb-4">
                        {!stream && !error ? (
                            <div className="flex items-center justify-center h-48 text-gray-600">
                                <div className="text-center">
                                    <span className="text-4xl block mb-3">🗣️</span>
                                    <p className="text-sm">Click &ldquo;Start Mic&rdquo; to begin</p>
                                </div>
                            </div>
                        ) : (
                            <canvas ref={canvasRef} width={640} height={200} className="w-full" />
                        )}
                    </div>

                    {/* Volume Level */}
                    {stream && (
                        <div className="mb-4">
                            <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                                <span>Volume Level</span>
                                <span className="font-mono">{(level * 100).toFixed(0)}%</span>
                            </div>
                            <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-emerald-400 transition-all duration-75 rounded-full"
                                    style={{ width: `${Math.min(level * 300, 100)}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {/* Stream info */}
                    {stream && <StreamInfo label="Audio Stream" active={true} details={streamInfo} />}

                    {/* Playback */}
                    {audioUrl && (
                        <div className="mt-4 p-4 rounded-xl bg-gray-900 border border-gray-800">
                            <h3 className="text-sm font-medium text-gray-400 mb-2">Recording ({recordingDuration}s)</h3>
                            <audio controls src={audioUrl} className="w-full" />
                        </div>
                    )}

                    {/* Integration Output — Speech Recognition Results */}
                    <IntegrationSlot title="Speech Recognition + Audio Analysis">
                        {speech.isRunning ? (
                            <div className="space-y-4">
                                {/* Challenge mode */}
                                <div className="flex items-center gap-2 mb-2">
                                    {speech.challenge ? (
                                        <button
                                            onClick={speech.newChallenge}
                                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 transition-colors"
                                        >
                                            🔄 New Challenge
                                        </button>
                                    ) : (
                                        <button
                                            onClick={speech.newChallenge}
                                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30 hover:bg-amber-500/20 transition-colors"
                                        >
                                            🎯 Start Challenge
                                        </button>
                                    )}
                                    {speech.challenge && (
                                        <button
                                            onClick={speech.clearChallenge}
                                            className="px-2 py-1.5 text-xs text-gray-500 hover:text-gray-300"
                                        >
                                            ✕ Clear
                                        </button>
                                    )}
                                </div>

                                {/* Challenge display */}
                                {speech.challenge && (
                                    <div className={`p-4 rounded-xl border ${speech.challenge.matched === true
                                        ? 'bg-emerald-500/10 border-emerald-500/30'
                                        : speech.challenge.matched === false
                                            ? 'bg-red-500/10 border-red-500/30'
                                            : 'bg-gray-800/50 border-gray-700'
                                        }`}>
                                        <p className="text-xs text-gray-500 uppercase tracking-wide mb-1">Say this phrase:</p>
                                        <p className="text-lg font-medium text-white mb-2">&ldquo;{speech.challenge.phrase}&rdquo;</p>
                                        <div className="flex items-center gap-2">
                                            {speech.challenge.matched === true && (
                                                <span className="text-emerald-400 text-sm font-medium">✅ Match! ({(speech.challenge.similarity * 100).toFixed(0)}% similarity)</span>
                                            )}
                                            {speech.challenge.matched === false && speech.fullTranscript.length > 0 && (
                                                <span className="text-red-400 text-sm font-medium">❌ Not matched ({(speech.challenge.similarity * 100).toFixed(0)}% similarity)</span>
                                            )}
                                            {speech.challenge.matched === null && (
                                                <span className="text-gray-500 text-sm">Listening...</span>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Live transcript */}
                                <div>
                                    <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Live Transcript</h4>
                                    <div className="p-3 rounded-lg bg-gray-800/50 min-h-[3rem]">
                                        {speech.fullTranscript ? (
                                            <p className="text-sm text-white">
                                                {speech.fullTranscript}
                                                {speech.interimTranscript && (
                                                    <span className="text-gray-400 italic"> {speech.interimTranscript}</span>
                                                )}
                                            </p>
                                        ) : (
                                            <p className="text-sm text-gray-500 italic">
                                                {speech.interimTranscript || 'Speak to see transcription...'}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Phrase confidence breakdown */}
                                {speech.phrases.length > 0 && (
                                    <div>
                                        <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Phrase Confidence</h4>
                                        <div className="space-y-1">
                                            {speech.phrases.slice(-5).map((phrase, i) => (
                                                <div key={i} className="flex items-center justify-between text-xs p-2 rounded bg-gray-800/50">
                                                    <span className="text-gray-300 truncate max-w-[60%]">&ldquo;{phrase.text}&rdquo;</span>
                                                    <span className={`font-mono ${phrase.confidence > 0.8 ? 'text-emerald-400' : phrase.confidence > 0.5 ? 'text-amber-400' : 'text-red-400'}`}>
                                                        {(phrase.confidence * 100).toFixed(0)}%
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Audio features */}
                                {speech.audioFeatures && (
                                    <div>
                                        <h4 className="text-xs text-gray-500 uppercase tracking-wide mb-2">Audio Features</h4>
                                        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                                            <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                                <span className="text-gray-400">Volume RMS</span>
                                                <span className="text-gray-300">{speech.audioFeatures.volumeRms.toFixed(3)}</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                                <span className="text-gray-400">Avg Frequency</span>
                                                <span className="text-gray-300">{speech.audioFeatures.avgFrequency.toFixed(1)}</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                                <span className="text-gray-400">Dominant Hz</span>
                                                <span className="text-gray-300">{speech.audioFeatures.dominantFrequencyHz}</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded bg-gray-800/50">
                                                <span className="text-gray-400">Spectral Centroid</span>
                                                <span className="text-gray-300">{speech.audioFeatures.spectralCentroid.toFixed(1)}</span>
                                            </div>
                                        </div>
                                        <p className="text-xs text-gray-600 mt-2">
                                            These approximate the kind of features voice biometric APIs extract for speaker verification.
                                        </p>
                                    </div>
                                )}
                            </div>
                        ) : !speech.isRunning ? (
                            <div className="text-center py-4">
                                {!speech.isSupported ? (
                                    <>
                                        <p className="text-sm text-amber-400 mb-1">⚠️ Speech Recognition requires Chrome or Edge.</p>
                                        <p className="text-xs text-gray-600">Audio feature extraction will still work when enabled.</p>
                                    </>
                                ) : (
                                    <>
                                        <p className="text-sm text-gray-500">
                                            {stream ? 'Click "🎙️ Speech Rec" above to enable live speech recognition.' : 'Start the mic first, then enable Speech Recognition.'}
                                        </p>
                                        <p className="text-xs text-gray-600 mt-1">
                                            Uses Web Speech API for transcription + Web Audio for feature extraction.
                                            See <code className="text-gray-400">_lib/voice/speech-recognition.ts</code>
                                        </p>
                                    </>
                                )}
                            </div>
                        ) : null}
                    </IntegrationSlot>
                </div>

                {/* Right column */}
                <div className="lg:w-[380px] lg:flex-shrink-0">
                    <div className="lg:sticky lg:top-4">
                        <IntegrationSlot title="Voice Challenge Detector">
                            <VoiceChallengeTester
                                transcript={speech.fullTranscript}
                                interimTranscript={speech.interimTranscript}
                                isListening={speech.isRunning}
                            />
                        </IntegrationSlot>
                    </div>
                </div>
            </div>
        </div>
    );
}
