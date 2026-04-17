'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import React from 'react';

// ──────────────────────────────────────────────────────────
// Public interface
// ──────────────────────────────────────────────────────────

export interface UseMediaStreamsReturn {
    videoRef: React.RefObject<HTMLVideoElement | null>;
    analyserRef: React.RefObject<AnalyserNode | null>;
    stream: MediaStream | null;
    error: string | null;
    isActive: boolean;
    start: () => Promise<void>;
    stop: () => void;
}

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
    facingMode: 'user',
    width: { ideal: 640 },
    height: { ideal: 480 },
};

// ──────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────

/**
 * Produce a user-friendly error message from a getUserMedia rejection.
 * Distinguishes permission denials from other failures.
 */
function formatMediaError(err: unknown, modality: 'camera and microphone' | 'camera' | 'microphone'): string {
    const message = err instanceof Error ? err.message : String(err);
    const isDenied =
        message.includes('NotAllowed') ||
        message.includes('Permission') ||
        message.includes('PermissionDenied') ||
        (err instanceof DOMException && err.name === 'NotAllowedError');

    if (isDenied) {
        return `${modality.charAt(0).toUpperCase() + modality.slice(1)} permission denied. Please allow access in your browser settings.`;
    }

    return `Failed to access ${modality}: ${message}`;
}

/**
 * Wire a MediaStream's audio into a new AudioContext and AnalyserNode.
 * Returns both so the caller can store references and close them on cleanup.
 */
function createAudioGraph(
    mediaStream: MediaStream,
): { audioCtx: AudioContext; analyser: AnalyserNode } {
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(mediaStream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    return { audioCtx, analyser };
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * Acquires camera + microphone in a single `getUserMedia` call, binds the
 * video track to a `<video>` element, and creates an AudioContext +
 * AnalyserNode for downstream voice processing.
 *
 * Fallback strategy: if the combined request is denied, the hook retries
 * with video-only, then audio-only, to surface the most accurate error
 * message rather than failing silently on a partial permission denial.
 *
 * Always call `stop()` before component unmount — the hook also registers
 * its own cleanup effect as a safety net.
 */
export function useMediaStreams(): UseMediaStreamsReturn {
    // Public refs — consumed by callers (video element binding, analyser reads)
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const analyserRef = useRef<AnalyserNode | null>(null);

    // Internal refs — not exposed; hold resources that must be closed on stop
    const audioCtxRef = useRef<AudioContext | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const startingRef = useRef(false);

    // State
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isActive, setIsActive] = useState(false);

    // ── stop ────────────────────────────────────────────────

    const stop = useCallback(() => {
        // Tear down audio graph first so the AudioContext is closed before the
        // underlying stream tracks are stopped.
        audioCtxRef.current?.close();
        audioCtxRef.current = null;
        analyserRef.current = null;

        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }

        setStream(null);
        setIsActive(false);
    }, []);

    // ── start ───────────────────────────────────────────────

    const start = useCallback(async () => {
        // Prevent concurrent start() calls — a second getUserMedia while the
        // first is pending would create an orphaned stream whose tracks are
        // never stopped, causing the browser camera/mic indicator to stay on.
        if (startingRef.current) return;

        // If a stream already exists, check whether its tracks are still alive.
        // Tracks can die after page backgrounding, browser permission revocation,
        // or OS-level device disconnection.
        if (streamRef.current) {
            const hasLiveVideo = streamRef.current.getVideoTracks().some(
                (t) => t.readyState === 'live',
            );
            const hasLiveAudio = streamRef.current.getAudioTracks().some(
                (t) => t.readyState === 'live',
            );
            if (hasLiveVideo && hasLiveAudio) return;

            // Some tracks are dead — tear down and re-acquire below
            audioCtxRef.current?.close();
            audioCtxRef.current = null;
            analyserRef.current = null;
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
            if (videoRef.current) {
                videoRef.current.srcObject = null;
            }
            setStream(null);
            setIsActive(false);
        }

        startingRef.current = true;

        try {
            setError(null);

            let mediaStream: MediaStream;

            // Phase 1: try to get both camera and microphone in one call.
            // A single combined call is preferred so the browser shows one
            // permission prompt instead of two.
            try {
                mediaStream = await navigator.mediaDevices.getUserMedia({
                    video: VIDEO_CONSTRAINTS,
                    audio: true,
                });
            } catch (combinedErr) {
                // Phase 2: retry modalities individually to determine which
                // permission was denied and surface a precise error message.

                let videoStream: MediaStream | null = null;
                let audioStream: MediaStream | null = null;
                let videoErr: unknown = null;
                let audioErr: unknown = null;

                try {
                    videoStream = await navigator.mediaDevices.getUserMedia({ video: VIDEO_CONSTRAINTS });
                } catch (e) {
                    videoErr = e;
                }

                try {
                    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                } catch (e) {
                    audioErr = e;
                }

                if (videoStream && audioStream) {
                    // Both succeeded individually — merge into one composite stream.
                    // This can happen when the browser rejects the combined request
                    // but accepts individual ones (rare, but observed on some versions).
                    const combined = new MediaStream([
                        ...videoStream.getTracks(),
                        ...audioStream.getTracks(),
                    ]);
                    mediaStream = combined;
                } else {
                    // Clean up whichever partial stream was acquired
                    videoStream?.getTracks().forEach((t) => t.stop());
                    audioStream?.getTracks().forEach((t) => t.stop());

                    // Report the most meaningful error
                    if (videoErr && audioErr) {
                        setError(formatMediaError(combinedErr, 'camera and microphone'));
                    } else if (videoErr) {
                        setError(formatMediaError(videoErr, 'camera'));
                    } else {
                        setError(formatMediaError(audioErr ?? combinedErr, 'microphone'));
                    }
                    return;
                }
            }

            // Bind video track to the element
            if (videoRef.current) {
                videoRef.current.srcObject = mediaStream;
            }

            // Wire audio track into Web Audio for downstream analysis
            const { audioCtx, analyser } = createAudioGraph(mediaStream);
            audioCtxRef.current = audioCtx;
            analyserRef.current = analyser;

            // Persist stream in ref so stop() can clean up even if state is stale
            streamRef.current = mediaStream;

            setStream(mediaStream);
            setIsActive(true);
        } finally {
            startingRef.current = false;
        }
    }, []);

    // ── Re-sync srcObject on video element ref changes ──────
    // Defensive measure: if the video DOM element is destroyed and recreated
    // (e.g., due to parent component unmount/remount during phase transitions),
    // the new element will have no srcObject. This effect re-binds it.
    // Runs on every render, but only does work when there's a mismatch.
    useEffect(() => {
        const video = videoRef.current;
        const activeStream = streamRef.current;
        if (video && activeStream && video.srcObject !== activeStream) {
            video.srcObject = activeStream;
        }
    });

    // ── Cleanup on unmount ───────────────────────────────────
    // Safety net — callers should call stop() explicitly, but this guards
    // against unmounts that bypass the normal control flow.
    useEffect(() => {
        return () => {
            audioCtxRef.current?.close();
            audioCtxRef.current = null;
            analyserRef.current = null;
            // eslint-disable-next-line react-hooks/exhaustive-deps
            streamRef.current?.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        };
    }, []);

    return {
        videoRef,
        analyserRef,
        stream,
        error,
        isActive,
        start,
        stop,
    };
}
