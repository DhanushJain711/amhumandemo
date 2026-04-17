import { useCallback, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';

export interface BiometricSamples {
    faceFrames: Blob[];
    voiceClip: Blob | null;
    capturedAt: number | null;
}

export interface VoiceRecorderControls {
    start: () => void;
    stop: () => Promise<Blob>;
    cancel: () => void;
    isRecording: () => boolean;
}

function createCanvas(video: HTMLVideoElement): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    return canvas;
}

function createAudioOnlyStream(stream: MediaStream): MediaStream {
    const audioTracks = stream
        .getAudioTracks()
        .filter((track) => track.readyState === 'live' && track.enabled);

    if (audioTracks.length === 0) {
        throw new Error('Microphone stream is unavailable. Please allow microphone access and try again.');
    }

    return new MediaStream(audioTracks);
}

export function useBiometricCapture(
    videoRef: RefObject<HTMLVideoElement | null>,
): {
    samples: BiometricSamples;
    isComplete: boolean;
    captureFace: () => Promise<Blob | null>;
    captureVoice: (stream: MediaStream) => VoiceRecorderControls;
    reset: () => void;
    clearVoiceSample: () => void;
    isRecordingVoice: boolean;
} {
    const [samples, setSamples] = useState<BiometricSamples>({
        faceFrames: [],
        voiceClip: null,
        capturedAt: null,
    });
    const [isRecordingVoice, setIsRecordingVoice] = useState(false);

    const recorderRef = useRef<MediaRecorder | null>(null);
    const recorderSessionRef = useRef<symbol | null>(null);
    const recorderChunksRef = useRef<BlobPart[]>([]);
    const recorderResolveRef = useRef<((blob: Blob) => void) | null>(null);
    const recorderRejectRef = useRef<((error: Error) => void) | null>(null);
    const recorderPersistRef = useRef(false);
    const recorderStartTimeRef = useRef(0);
    const recorderStopPromiseRef = useRef<Promise<Blob> | null>(null);

    const MIN_VOICE_RECORDING_MS = 1_200;
    const VOICE_TIMESLICE_MS = 250;

    const resetRecorderRefs = useCallback((sessionId?: symbol) => {
        if (sessionId && recorderSessionRef.current !== sessionId) {
            return;
        }

        recorderSessionRef.current = null;
        recorderRef.current = null;
        recorderChunksRef.current = [];
        recorderResolveRef.current = null;
        recorderRejectRef.current = null;
        recorderStartTimeRef.current = 0;
        recorderStopPromiseRef.current = null;
    }, []);

    const updateSamples = useCallback((partial: Partial<BiometricSamples>) => {
        setSamples((prev) => {
            const next: BiometricSamples = {
                faceFrames: partial.faceFrames ?? prev.faceFrames,
                voiceClip: partial.voiceClip ?? prev.voiceClip,
                capturedAt: prev.capturedAt,
            };

            if (next.faceFrames.length > 0 && next.voiceClip) {
                next.capturedAt = Date.now();
            } else if (partial.capturedAt !== undefined) {
                next.capturedAt = partial.capturedAt;
            }

            return next;
        });
    }, []);

    const addFaceFrame = useCallback((blob: Blob) => {
        setSamples((prev) => {
            const faceFrames = [...prev.faceFrames, blob];
            const next: BiometricSamples = {
                faceFrames,
                voiceClip: prev.voiceClip,
                capturedAt: prev.capturedAt,
            };
            if (faceFrames.length > 0 && next.voiceClip) {
                next.capturedAt = Date.now();
            }
            return next;
        });
    }, []);

    const captureFace = useCallback(async (): Promise<Blob | null> => {
        const video = videoRef.current;
        if (!video) return null;
        if (video.videoWidth === 0 || video.videoHeight === 0) return null;

        const canvas = createCanvas(video);
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const blob: Blob | null = await new Promise((resolve) => {
            canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.95);
        });

        if (blob) {
            addFaceFrame(blob);
        }

        return blob;
    }, [addFaceFrame, videoRef]);

    const captureVoice = useCallback((stream: MediaStream): VoiceRecorderControls => {
        if (recorderRef.current) {
            throw new Error('Voice recorder already active');
        }

        const recordingStream = createAudioOnlyStream(stream);

        const preferredMimeTypes = [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/ogg;codecs=opus',
            'audio/ogg',
            'audio/mp4;codecs=mp4a.40.2',
            'audio/mp4',
        ];

        let mimeType = '';
        for (const candidate of preferredMimeTypes) {
            if (MediaRecorder.isTypeSupported(candidate)) {
                mimeType = candidate;
                break;
            }
        }

        const sessionId = Symbol('voice-recorder');
        recorderSessionRef.current = sessionId;

        const recorder = new MediaRecorder(recordingStream, mimeType ? { mimeType } : undefined);
        recorderRef.current = recorder;
        recorderChunksRef.current = [];
        recorderPersistRef.current = false;
        recorderStartTimeRef.current = 0;
        recorderStopPromiseRef.current = null;

        recorder.ondataavailable = (event) => {
            if (recorderSessionRef.current !== sessionId) {
                return;
            }
            if (event.data.size > 0) {
                recorderChunksRef.current.push(event.data);
            }
        };

        recorder.onstop = () => {
            if (recorderSessionRef.current !== sessionId) {
                return;
            }
            setIsRecordingVoice(false);
            const finalMime = recorder.mimeType || mimeType || 'audio/webm';
            const blob = new Blob(recorderChunksRef.current, { type: finalMime });

            if (blob.size === 0) {
                const error = new Error('Voice recording was empty. Please try again.');
                if (recorderRejectRef.current) {
                    recorderRejectRef.current(error);
                }
                resetRecorderRefs(sessionId);
                return;
            }

            if (recorderPersistRef.current) {
                updateSamples({ voiceClip: blob });
            }

            if (recorderResolveRef.current) {
                recorderResolveRef.current(blob);
            }
            resetRecorderRefs(sessionId);
        };

        recorder.onerror = (event) => {
            if (recorderSessionRef.current !== sessionId) {
                return;
            }
            setIsRecordingVoice(false);
            const error = event.error instanceof Error ? event.error : new Error('MediaRecorder error');
            if (recorderRejectRef.current) {
                recorderRejectRef.current(error);
            }
            resetRecorderRefs(sessionId);
        };

        const start = () => {
            if (recorderSessionRef.current !== sessionId) {
                return;
            }
            recorderChunksRef.current = [];
            recorderPersistRef.current = false;
            recorderStartTimeRef.current = Date.now();
            recorderStopPromiseRef.current = null;

            try {
                recorder.start(VOICE_TIMESLICE_MS);
            } catch {
                recorder.start();
            }

            setIsRecordingVoice(true);
        };

        const stop = (): Promise<Blob> => {
            if (recorderSessionRef.current !== sessionId || !recorderRef.current) {
                return Promise.reject(new Error('Recorder not active'));
            }
            if (recorderStopPromiseRef.current) {
                return recorderStopPromiseRef.current;
            }
            const stopPromise = new Promise<Blob>((resolve, reject) => {
                if (recorderSessionRef.current !== sessionId) {
                    reject(new Error('Recorder not active'));
                    return;
                }

                recorderResolveRef.current = resolve;
                recorderRejectRef.current = reject;
                recorderPersistRef.current = true;

                const executeStop = () => {
                    if (recorderSessionRef.current !== sessionId) {
                        reject(new Error('Recorder not active'));
                        return;
                    }

                    const activeRecorder = recorderRef.current;
                    if (!activeRecorder) {
                        return;
                    }
                    if (typeof activeRecorder.requestData === 'function') {
                        try {
                            activeRecorder.requestData();
                        } catch {
                            // Continue even if requestData throws — some browsers object to invalid states.
                        }
                    }
                    activeRecorder.stop();
                };

                const elapsed = Date.now() - recorderStartTimeRef.current;
                const remaining = Math.max(0, MIN_VOICE_RECORDING_MS - elapsed);
                if (remaining === 0) {
                    executeStop();
                } else {
                    setTimeout(executeStop, remaining);
                }
            });

            recorderStopPromiseRef.current = stopPromise.finally(() => {
                recorderStopPromiseRef.current = null;
            });
            return recorderStopPromiseRef.current;
        };

        const cancel = () => {
            if (recorderSessionRef.current !== sessionId) {
                return;
            }

            const activeRecorder = recorderRef.current;
            recorderPersistRef.current = false;

            if (activeRecorder && activeRecorder.state !== 'inactive') {
                try {
                    activeRecorder.stop();
                } catch {
                    // Ignore DOMException when stopping an already-stopped recorder.
                }
            }

            resetRecorderRefs(sessionId);
            setIsRecordingVoice(false);
        };

        return {
            start,
            stop,
            cancel,
            isRecording: () => recorderRef.current?.state === 'recording',
        };
    }, [resetRecorderRefs, updateSamples]);

    const reset = useCallback(() => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
        }
        resetRecorderRefs();
        setIsRecordingVoice(false);
        setSamples({
            faceFrames: [],
            voiceClip: null,
            capturedAt: null,
        });
    }, [resetRecorderRefs]);

    const clearVoiceSample = useCallback(() => {
        setSamples((prev) => ({
            faceFrames: prev.faceFrames,
            voiceClip: null,
            capturedAt: null,
        }));
    }, []);

    const isComplete = useMemo(
        () => samples.faceFrames.length > 0 && samples.voiceClip !== null,
        [samples.faceFrames.length, samples.voiceClip],
    );

    return {
        samples,
        isComplete,
        captureFace,
        captureVoice,
        reset,
        clearVoiceSample,
        isRecordingVoice,
    };
}
