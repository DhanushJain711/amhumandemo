/**
 * MediaPipe Face Mesh Integration
 *
 * Uses @mediapipe/tasks-vision FaceLandmarker to detect 478 facial landmarks
 * in real-time from a video stream. Runs entirely in the browser (WASM + WebGL),
 * no API key or server-side processing needed.
 *
 * WHAT IT TESTS: Face landmark detection, mesh overlay, detection confidence
 * SETUP: `pnpm add @mediapipe/tasks-vision --filter @amhuman/web` (already installed)
 * LIMITATIONS:
 *   - Model loads from CDN (~5MB), first load takes a few seconds
 *   - Performance depends on device GPU (30-60 FPS on modern hardware)
 *   - Detection may struggle in very low light or extreme head angles
 *
 * USAGE:
 *   const { results, fps, isLoading, error, start, stop } = useMediaPipeFaceMesh(videoRef, canvasRef);
 */
'use client';

import { useCallback, useRef, useState } from 'react';
import {
    FaceLandmarker,
    FilesetResolver,
    DrawingUtils,
    FaceLandmarkerResult,
} from '@mediapipe/tasks-vision';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

export interface FaceMeshResults {
    /** Number of faces detected in the current frame */
    faceCount: number;
    /** Detection confidence (0-1) for the first face, null if none */
    confidence: number | null;
    /** Key landmark positions for the first detected face */
    landmarks: {
        noseTip: { x: number; y: number; z: number } | null;
        leftEye: { x: number; y: number; z: number } | null;
        rightEye: { x: number; y: number; z: number } | null;
        chin: { x: number; y: number; z: number } | null;
    };
    /** Raw landmark array for the first face (478 points) */
    rawLandmarks: Array<{ x: number; y: number; z: number }>;
}

export interface UseFaceMeshReturn {
    /** Processed detection results, updated every frame */
    results: FaceMeshResults | null;
    /** Detection frames per second */
    fps: number;
    /** Whether the model is currently loading */
    isLoading: boolean;
    /** Error message if initialization failed */
    error: string | null;
    /** Start the detection loop */
    start: () => Promise<void>;
    /** Stop the detection loop and clear the overlay */
    stop: () => void;
    /** Whether detection is currently running */
    isRunning: boolean;
}

// ──────────────────────────────────────────────────────────
// Key landmark indices from the 478-point mesh
// See: https://github.com/google/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model_uv_visualization.png
// ──────────────────────────────────────────────────────────

const LANDMARK_INDICES = {
    noseTip: 1,
    leftEye: 33,    // Left eye inner corner
    rightEye: 263,  // Right eye inner corner
    chin: 152,      // Bottom of chin
} as const;

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * React hook that runs MediaPipe Face Landmarker on a video element
 * and draws the face mesh wireframe on an overlay canvas.
 *
 * @param videoRef — Ref to the <video> element with the camera feed
 * @param canvasRef — Ref to the overlay <canvas> for drawing landmarks
 * @param mirrored — Whether the video is mirrored (for correct landmark drawing)
 */
export function useMediaPipeFaceMesh(
    videoRef: React.RefObject<HTMLVideoElement | null>,
    canvasRef: React.RefObject<HTMLCanvasElement | null>,
    mirrored: boolean = true,
): UseFaceMeshReturn {
    const [results, setResults] = useState<FaceMeshResults | null>(null);
    const [fps, setFps] = useState(0);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isRunning, setIsRunning] = useState(false);

    const landmarkerRef = useRef<FaceLandmarker | null>(null);
    const animFrameRef = useRef<number>(0);
    const lastTimeRef = useRef<number>(0);
    const frameCountRef = useRef<number>(0);
    const fpsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    /**
     * Initialize the FaceLandmarker model from the MediaPipe CDN.
     * Uses the "lite" model for faster loading and inference.
     */
    const initializeLandmarker = useCallback(async (): Promise<FaceLandmarker> => {
        // Load WASM runtime from CDN
        const vision = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );

        // Create the face landmarker with the lite model from CDN
        const landmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
                delegate: 'GPU', // Use WebGL for hardware acceleration
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
        });

        return landmarker;
    }, []);

    /**
     * Draw the face mesh wireframe on the overlay canvas.
     * Uses thin green lines connecting the 478 landmarks.
     */
    const drawLandmarks = useCallback((
        result: FaceLandmarkerResult,
        canvas: HTMLCanvasElement,
        video: HTMLVideoElement,
    ) => {
        // Match canvas resolution to video
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (result.faceLandmarks.length === 0) return;

        const drawingUtils = new DrawingUtils(ctx);

        for (const landmarks of result.faceLandmarks) {
            // Draw the face mesh tesselation (the wireframe connecting all landmarks)
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_TESSELATION,
                { color: '#10b98130', lineWidth: 0.5 } // Semi-transparent emerald
            );

            // Draw face contours (jawline, eyebrows, etc.) with brighter lines
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
                { color: '#10b981', lineWidth: 1.5 }
            );

            // Draw eye contours
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
                { color: '#34d399', lineWidth: 1 }
            );
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
                { color: '#34d399', lineWidth: 1 }
            );

            // Draw lip contours
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_LIPS,
                { color: '#6ee7b7', lineWidth: 1 }
            );

            // Draw eyebrow contours
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
                { color: '#34d399', lineWidth: 1 }
            );
            drawingUtils.drawConnectors(
                landmarks,
                FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
                { color: '#34d399', lineWidth: 1 }
            );
        }
    }, []);

    /**
     * Extract structured results from raw MediaPipe output.
     */
    const extractResults = useCallback((result: FaceLandmarkerResult): FaceMeshResults => {
        const faceCount = result.faceLandmarks.length;

        if (faceCount === 0) {
            return {
                faceCount: 0,
                confidence: null,
                landmarks: { noseTip: null, leftEye: null, rightEye: null, chin: null },
                rawLandmarks: [],
            };
        }

        const faceLandmarks = result.faceLandmarks[0]!;

        // Extract key landmarks
        const getLandmark = (index: number) => {
            const lm = faceLandmarks[index];
            return lm ? { x: lm.x, y: lm.y, z: lm.z } : null;
        };

        // MediaPipe doesn't provide a single confidence score for face detection
        // in FaceLandmarker. We estimate it from the face blendshapes or use
        // the visibility of key landmarks as a proxy.
        // For now, we use a heuristic: if all key landmarks are present and
        // within frame bounds, confidence is high.
        const keyLandmarks = [
            faceLandmarks[LANDMARK_INDICES.noseTip],
            faceLandmarks[LANDMARK_INDICES.leftEye],
            faceLandmarks[LANDMARK_INDICES.rightEye],
        ];
        const inFrame = keyLandmarks.every(
            (lm) => lm && lm.x > 0.05 && lm.x < 0.95 && lm.y > 0.05 && lm.y < 0.95
        );
        const confidence = inFrame ? 0.95 : 0.7;

        // The video feed is displayed mirrored (scaleX(-1)), so the user's
        // perceived left/right is swapped relative to MediaPipe's anatomical
        // left/right. We swap the eye assignments here so "leftEye" in our
        // system matches what the user sees as their left eye in the mirror.
        return {
            faceCount,
            confidence,
            landmarks: {
                noseTip: getLandmark(LANDMARK_INDICES.noseTip),
                leftEye: getLandmark(LANDMARK_INDICES.rightEye),
                rightEye: getLandmark(LANDMARK_INDICES.leftEye),
                chin: getLandmark(LANDMARK_INDICES.chin),
            },
            rawLandmarks: faceLandmarks.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z })),
        };
    }, []);

    /**
     * The per-frame detection + drawing loop.
     */
    const detectFrame = useCallback(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        const landmarker = landmarkerRef.current;

        if (!video || !canvas || !landmarker || video.readyState < 2) {
            animFrameRef.current = requestAnimationFrame(detectFrame);
            return;
        }

        const now = performance.now();

        // Avoid processing the same frame twice
        if (now === lastTimeRef.current) {
            animFrameRef.current = requestAnimationFrame(detectFrame);
            return;
        }
        lastTimeRef.current = now;
        frameCountRef.current++;

        // Run detection
        const result = landmarker.detectForVideo(video, now);

        // Draw landmarks on overlay
        drawLandmarks(result, canvas, video);

        // Extract and publish results
        setResults(extractResults(result));

        // Continue loop
        animFrameRef.current = requestAnimationFrame(detectFrame);
    }, [videoRef, canvasRef, drawLandmarks, extractResults]);

    /**
     * Start: load model (if needed) and begin the detection loop.
     */
    const start = useCallback(async () => {
        try {
            setError(null);
            setIsLoading(true);

            // Initialize the model if we haven't already
            if (!landmarkerRef.current) {
                landmarkerRef.current = await initializeLandmarker();
            }

            setIsLoading(false);
            setIsRunning(true);

            // Start FPS counter
            frameCountRef.current = 0;
            fpsIntervalRef.current = setInterval(() => {
                setFps(frameCountRef.current);
                frameCountRef.current = 0;
            }, 1000);

            // Start detection loop
            detectFrame();
        } catch (err) {
            setIsLoading(false);
            setError(err instanceof Error ? err.message : 'Failed to load face mesh model');
        }
    }, [initializeLandmarker, detectFrame]);

    /**
     * Stop: cancel the detection loop, clear the overlay, release the model.
     */
    const stop = useCallback(() => {
        cancelAnimationFrame(animFrameRef.current);
        if (fpsIntervalRef.current) clearInterval(fpsIntervalRef.current);

        // Clear the overlay canvas
        const canvas = canvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, canvas.width, canvas.height);
        }

        setIsRunning(false);
        setResults(null);
        setFps(0);
    }, [canvasRef]);

    return { results, fps, isLoading, error, start, stop, isRunning };
}
