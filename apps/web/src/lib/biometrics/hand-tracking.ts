/**
 * MediaPipe Hand Landmark Detection + Gesture Recognition
 *
 * Uses @mediapipe/tasks-vision GestureRecognizer to detect 21 hand landmarks
 * per hand AND classify gestures via ML in real-time from a video stream.
 * Runs entirely in the browser (WASM + WebGL), no API key needed.
 *
 * GestureRecognizer is a superset of HandLandmarker — same landmarks plus
 * a pretrained gesture classifier with confidence scores.
 *
 * WHAT IT TESTS: Hand detection, landmark tracking, ML gesture recognition,
 *   and palm positioning feedback — the kind of data a palm recognition
 *   API (like Innovatrics) would consume for vein pattern matching.
 *
 * SETUP: `@mediapipe/tasks-vision` is already installed from the face mesh work
 * LIMITATIONS:
 *   - Model loads from CDN (~10MB), first load takes a few seconds
 *   - Performance depends on device GPU
 *   - Vein/print recognition is NOT performed — only landmark detection + gesture
 *
 * USAGE:
 *   const hands = useMediaPipeHands(videoRef, canvasRef);
 *   // hands.start() / hands.stop()
 *   // hands.results, hands.fps, hands.gesture, hands.positionFeedback
 */
'use client';

import { useCallback, useRef, useState } from 'react';
import {
    GestureRecognizer,
    FilesetResolver,
    DrawingUtils,
    type GestureRecognizerResult,
} from '@mediapipe/tasks-vision';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

export interface HandResults {
    /** Number of hands detected */
    handCount: number;
    /** Handedness of each detected hand ('Left' | 'Right') */
    handedness: string[];
    /** Confidence score for the first hand (0-1) */
    confidence: number | null;
    /** Key landmark positions for the first hand */
    landmarks: {
        wrist: { x: number; y: number; z: number } | null;
        indexTip: { x: number; y: number; z: number } | null;
        pinkyTip: { x: number; y: number; z: number } | null;
        middleTip: { x: number; y: number; z: number } | null;
        thumbTip: { x: number; y: number; z: number } | null;
    };
    /** All 21 raw landmarks for the first hand */
    rawLandmarks: Array<{ x: number; y: number; z: number }>;
}

export type GestureType = 'open_palm' | 'fist' | 'peace' | 'thumbs_up' | 'spread_fingers' | 'unknown';

export interface UseHandsReturn {
    /** Processed detection results, updated every frame */
    results: HandResults | null;
    /** Detection frames per second */
    fps: number;
    /** Whether the model is currently loading */
    isLoading: boolean;
    /** Error message if initialization failed */
    error: string | null;
    /** Detected gesture for the first hand */
    gesture: GestureType;
    /** Confidence score from the ML classifier for the current gesture */
    gestureScore: number;
    /** Position feedback message for the user */
    positionFeedback: string;
    /** Start the detection loop */
    start: () => Promise<void>;
    /** Stop the detection loop and clear the overlay */
    stop: () => void;
    /** Whether detection is currently running */
    isRunning: boolean;
}

// ──────────────────────────────────────────────────────────
// Hand landmark indices (21 per hand)
// https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
// ──────────────────────────────────────────────────────────

export const LM = {
    WRIST: 0,
    THUMB_CMC: 1,
    THUMB_MCP: 2,
    THUMB_IP: 3,
    THUMB_TIP: 4,
    INDEX_MCP: 5,
    INDEX_PIP: 6,
    INDEX_DIP: 7,
    INDEX_TIP: 8,
    MIDDLE_MCP: 9,
    MIDDLE_PIP: 10,
    MIDDLE_DIP: 11,
    MIDDLE_TIP: 12,
    RING_MCP: 13,
    RING_PIP: 14,
    RING_DIP: 15,
    RING_TIP: 16,
    PINKY_MCP: 17,
    PINKY_PIP: 18,
    PINKY_DIP: 19,
    PINKY_TIP: 20,
} as const;

// ──────────────────────────────────────────────────────────
// ML gesture mapping
// ──────────────────────────────────────────────────────────

/**
 * Map a MediaPipe GestureRecognizer category name to our GestureType.
 *
 * When the ML model reports Open_Palm, we further check inter-finger spacing
 * to differentiate between a relaxed open palm and deliberately spread fingers.
 */
export function mapGesture(
    categoryName: string,
    landmarks: Array<{ x: number; y: number; z: number }>,
): GestureType {
    switch (categoryName) {
        case 'Closed_Fist':
            return 'fist';
        case 'Victory':
            return 'peace';
        case 'Thumb_Up':
            return 'thumbs_up';
        case 'Open_Palm': {
            if (landmarks.length < 21) return 'open_palm';

            const indexTip = landmarks[LM.INDEX_TIP]!;
            const middleTip = landmarks[LM.MIDDLE_TIP]!;
            const ringTip = landmarks[LM.RING_TIP]!;
            const pinkyTip = landmarks[LM.PINKY_TIP]!;

            const d1 = Math.hypot(indexTip.x - middleTip.x, indexTip.y - middleTip.y);
            const d2 = Math.hypot(middleTip.x - ringTip.x, middleTip.y - ringTip.y);
            const d3 = Math.hypot(ringTip.x - pinkyTip.x, ringTip.y - pinkyTip.y);
            const avgSpacing = (d1 + d2 + d3) / 3;

            return avgSpacing > 0.12 ? 'spread_fingers' : 'open_palm';
        }
        default:
            return 'unknown';
    }
}

/** Generate position feedback based on hand landmarks relative to frame */
function getPositionFeedback(
    landmarks: Array<{ x: number; y: number; z: number }>,
): string {
    if (landmarks.length === 0) return 'No hand detected';

    // Check if wrist is in frame
    const wrist = landmarks[LM.WRIST]!;
    if (wrist.x < 0.05 || wrist.x > 0.95 || wrist.y < 0.05 || wrist.y > 0.95) {
        return 'Hand at edge of frame — center your hand';
    }

    // Check hand size (spread between wrist and middle tip)
    const middleTip = landmarks[LM.MIDDLE_TIP]!;
    const spread = Math.hypot(middleTip.x - wrist.x, middleTip.y - wrist.y);

    if (spread < 0.12) return 'Move hand closer to camera';
    if (spread > 0.45) return 'Move hand further from camera';

    return 'Hand detected — hold steady ✓';
}

// ──────────────────────────────────────────────────────────
// Gesture label + emoji mapping
// ──────────────────────────────────────────────────────────

export const GESTURE_LABELS: Record<GestureType, { label: string; emoji: string }> = {
    open_palm: { label: 'Open Palm', emoji: '🖐️' },
    fist: { label: 'Fist', emoji: '✊' },
    peace: { label: 'Peace Sign', emoji: '✌️' },
    thumbs_up: { label: 'Thumbs Up', emoji: '👍' },
    spread_fingers: { label: 'Spread Fingers', emoji: '🖐️' },
    unknown: { label: 'Unknown', emoji: '❓' },
};

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * React hook that runs MediaPipe GestureRecognizer on a video element,
 * draws hand landmarks + connections on an overlay canvas, and classifies
 * gestures using the built-in ML model.
 *
 * @param videoRef — Ref to the <video> element with the camera feed
 * @param canvasRef — Ref to the overlay <canvas> for drawing landmarks
 */
export function useMediaPipeHands(
    videoRef: React.RefObject<HTMLVideoElement | null>,
    canvasRef: React.RefObject<HTMLCanvasElement | null>,
): UseHandsReturn {
    const [results, setResults] = useState<HandResults | null>(null);
    const [fps, setFps] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isRunning, setIsRunning] = useState(false);
    const [gesture, setGesture] = useState<GestureType>('unknown');
    const [gestureScore, setGestureScore] = useState(0);
    const [positionFeedback, setPositionFeedback] = useState('No hand detected');

    const recognizerRef = useRef<GestureRecognizer | null>(null);
    const animFrameRef = useRef<number>(0);
    const lastTimeRef = useRef<number>(0);
    const frameCountRef = useRef<number>(0);
    const fpsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    /**
     * Initialize the GestureRecognizer model from the MediaPipe CDN.
     * This is a superset of HandLandmarker: same 21 landmarks + ML gesture classifier.
     */
    const initializeRecognizer = useCallback(async (): Promise<GestureRecognizer> => {
        const vision = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );

        const recognizer = await GestureRecognizer.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/latest/gesture_recognizer.task',
                delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
        });

        return recognizer;
    }, []);

    /**
     * Draw hand landmarks and connections on the overlay canvas.
     */
    const drawLandmarks = useCallback((
        result: GestureRecognizerResult,
        canvas: HTMLCanvasElement,
        video: HTMLVideoElement,
    ) => {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (result.landmarks.length === 0) return;

        const drawingUtils = new DrawingUtils(ctx);

        for (const landmarks of result.landmarks) {
            // Draw connections between landmarks
            drawingUtils.drawConnectors(
                landmarks,
                GestureRecognizer.HAND_CONNECTIONS,
                { color: '#10b981', lineWidth: 2 }
            );

            // Draw landmark points
            drawingUtils.drawLandmarks(
                landmarks,
                {
                    color: '#34d399',
                    lineWidth: 1,
                    radius: 3,
                }
            );
        }
    }, []);

    /**
     * Extract structured results from raw MediaPipe output.
     */
    const extractResults = useCallback((result: GestureRecognizerResult): HandResults => {
        const handCount = result.landmarks.length;

        if (handCount === 0) {
            return {
                handCount: 0,
                handedness: [],
                confidence: null,
                landmarks: { wrist: null, indexTip: null, pinkyTip: null, middleTip: null, thumbTip: null },
                rawLandmarks: [],
            };
        }

        const handLandmarks = result.landmarks[0]!;

        const getLandmark = (index: number) => {
            const lm = handLandmarks[index];
            return lm ? { x: lm.x, y: lm.y, z: lm.z } : null;
        };

        // Extract handedness labels
        const handedness = result.handednesses.map((h) => h[0]?.categoryName ?? 'Unknown');

        // Confidence from handedness score
        const confidence = result.handednesses[0]?.[0]?.score ?? null;

        return {
            handCount,
            handedness,
            confidence,
            landmarks: {
                wrist: getLandmark(LM.WRIST),
                indexTip: getLandmark(LM.INDEX_TIP),
                pinkyTip: getLandmark(LM.PINKY_TIP),
                middleTip: getLandmark(LM.MIDDLE_TIP),
                thumbTip: getLandmark(LM.THUMB_TIP),
            },
            rawLandmarks: handLandmarks.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z })),
        };
    }, []);

    /**
     * Per-frame detection + drawing loop.
     */
    const detectFrame = useCallback(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        const recognizer = recognizerRef.current;

        if (!video || !canvas || !recognizer || video.readyState < 2) {
            animFrameRef.current = requestAnimationFrame(detectFrame);
            return;
        }

        const now = performance.now();
        if (now === lastTimeRef.current) {
            animFrameRef.current = requestAnimationFrame(detectFrame);
            return;
        }
        lastTimeRef.current = now;
        frameCountRef.current++;

        const result = recognizer.recognizeForVideo(video, now);
        drawLandmarks(result, canvas, video);

        const extracted = extractResults(result);
        setResults(extracted);

        // Use ML gesture classification from GestureRecognizer
        if (extracted.rawLandmarks.length >= 21 && result.gestures.length > 0 && result.gestures[0]!.length > 0) {
            const [topGesture] = result.gestures[0]!;
            const mlGesture = topGesture!.categoryName;
            const mlScore = topGesture!.score ?? 0;
            setGesture(mapGesture(mlGesture, extracted.rawLandmarks));
            setGestureScore(mlScore);
            setPositionFeedback(getPositionFeedback(extracted.rawLandmarks));
        } else if (extracted.rawLandmarks.length >= 21) {
            setGesture('unknown');
            setGestureScore(0);
            setPositionFeedback(getPositionFeedback(extracted.rawLandmarks));
        } else {
            setGesture('unknown');
            setGestureScore(0);
            setPositionFeedback('No hand detected');
        }

        animFrameRef.current = requestAnimationFrame(detectFrame);
    }, [videoRef, canvasRef, drawLandmarks, extractResults]);

    const start = useCallback(async () => {
        try {
            setError(null);
            setIsLoading(true);

            if (!recognizerRef.current) {
                recognizerRef.current = await initializeRecognizer();
            }

            setIsLoading(false);
            setIsRunning(true);

            frameCountRef.current = 0;
            fpsIntervalRef.current = setInterval(() => {
                setFps(frameCountRef.current);
                frameCountRef.current = 0;
            }, 1000);

            detectFrame();
        } catch (err) {
            setIsLoading(false);
            setError(err instanceof Error ? err.message : 'Failed to load hand tracking model');
        }
    }, [initializeRecognizer, detectFrame]);

    const stop = useCallback(() => {
        cancelAnimationFrame(animFrameRef.current);
        if (fpsIntervalRef.current) clearInterval(fpsIntervalRef.current);

        const canvas = canvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, canvas.width, canvas.height);
        }

        setIsRunning(false);
        setResults(null);
        setFps(0);
        setGesture('unknown');
        setGestureScore(0);
        setPositionFeedback('No hand detected');
    }, [canvasRef]);

    return {
        results,
        fps,
        isLoading,
        error,
        gesture,
        gestureScore,
        positionFeedback,
        start,
        stop,
        isRunning,
    };
}
