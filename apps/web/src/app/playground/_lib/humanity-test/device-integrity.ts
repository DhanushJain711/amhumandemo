'use client';

/**
 * Device Integrity Check Layer
 *
 * Pre-gate checks that run before biometric challenges to detect VMs,
 * headless browsers, virtual cameras, and injected feeds.
 *
 * 5 checks:
 *   1. WebGL renderer — flags SwiftShader/llvmpipe/VirtualBox
 *   2. Automation detection — navigator.webdriver, automation globals
 *   3. Camera source — virtual camera pattern matching
 *   4. Feed authenticity — static/looped feed detection via frame diffs
 *   5. Canvas rendering — verifies canvas readback works normally
 */

import { useCallback, useRef, useState } from 'react';
import type { IntegrityCheckResult, IntegrityResult } from './types';

// ──────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────

const SOFT_SCORE_THRESHOLD = 0.5;

/** Weighted average weights for soft scoring (automation is blocker-only). */
const WEIGHTS = {
    webglRenderer: 0.25,
    cameraSource: 0.30,
    feedAuthenticity: 0.30,
    canvasRendering: 0.15,
} as const;

/** Virtual camera label patterns (case-insensitive). */
const VIRTUAL_CAMERA_PATTERNS = [
    /obs/i,
    /virtual/i,
    /manycam/i,
    /xsplit/i,
    /snap\s*camera/i,
    /camtwist/i,
    /fake/i,
    /ndi/i,
    /vmix/i,
    /droidcam/i,
    /iriun/i,
    /epoccam/i,
];

/** GPU renderer strings that indicate a VM or software renderer. */
const SUSPICIOUS_RENDERERS = [
    /swiftshader/i,
    /llvmpipe/i,
    /virtualbox/i,
    /vmware/i,
    /parallels/i,
    /chromium/i,
    /mesa\s+offscreen/i,
    /software/i,
];

/** Automation globals injected by browser automation tools. */
const AUTOMATION_GLOBALS = [
    '__playwright',
    '__selenium_unwrapped',
    '__webdriver_evaluate',
    '__driver_evaluate',
    '__webdriver_script_function',
    '__webdriver_script_func',
    '__webdriver_script_fn',
    '_phantom',
    '__nightmare',
    '_selenium',
    'callPhantom',
    'callSelenium',
    '__cyp_agent',
    '__puppeteer_evaluation_script__',
] as const;

// ──────────────────────────────────────────────────────────
// Check 1: WebGL Renderer
// ──────────────────────────────────────────────────────────

function checkWebGLRenderer(): IntegrityCheckResult {
    const result: IntegrityCheckResult = {
        name: 'webglRenderer',
        score: 1.0,
        passed: true,
        isBlocker: false,
        detail: '',
        rawData: {},
    };

    try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl') as WebGLRenderingContext | null;

        if (!gl) {
            result.score = 0.5;
            result.detail = 'WebGL not available';
            result.rawData = { renderer: null, vendor: null };
            return result;
        }

        const debugInfo = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
        if (!debugInfo) {
            result.score = 0.5;
            result.detail = 'Debug renderer info not available';
            result.rawData = { renderer: null, vendor: null };
            // Clean up
            const ext = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
            ext?.loseContext();
            return result;
        }

        const renderer = (gl as WebGLRenderingContext).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) as string;
        const vendor = (gl as WebGLRenderingContext).getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) as string;
        result.rawData = { renderer, vendor };

        const isSuspicious = SUSPICIOUS_RENDERERS.some((pattern) => pattern.test(renderer));
        if (isSuspicious) {
            result.score = 0.0;
            result.passed = false;
            result.isBlocker = true;
            result.detail = `Suspicious GPU renderer: ${renderer}`;
        } else {
            result.detail = `GPU: ${renderer}`;
        }

        // Clean up WebGL context
        const ext = (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context');
        ext?.loseContext();
    } catch (e) {
        result.score = 0.5;
        result.detail = 'WebGL check failed';
        result.rawData = { error: String(e) };
    }

    return result;
}

// ──────────────────────────────────────────────────────────
// Check 2: Automation Detection
// ──────────────────────────────────────────────────────────

function checkAutomation(): IntegrityCheckResult {
    const result: IntegrityCheckResult = {
        name: 'automation',
        score: 1.0,
        passed: true,
        isBlocker: false,
        detail: '',
        rawData: {},
    };

    const flags: string[] = [];

    // navigator.webdriver
    if (navigator.webdriver) {
        flags.push('navigator.webdriver is true');
    }

    // Check automation globals
    const foundGlobals: string[] = [];
    for (const key of AUTOMATION_GLOBALS) {
        if (key in window) {
            foundGlobals.push(key);
        }
    }
    if (foundGlobals.length > 0) {
        flags.push(`automation globals: ${foundGlobals.join(', ')}`);
    }

    // Check plugins count (headless browsers typically have 0)
    if (navigator.plugins.length === 0) {
        flags.push('no browser plugins');
    }

    // Check languages (headless browsers may have empty or single-entry)
    if (navigator.languages.length === 0) {
        flags.push('no navigator.languages');
    }

    result.rawData = {
        webdriver: navigator.webdriver,
        foundGlobals,
        pluginCount: navigator.plugins.length,
        languageCount: navigator.languages.length,
    };

    if (navigator.webdriver || foundGlobals.length > 0) {
        // Hard blocker — definitive automation signal
        result.score = 0.0;
        result.passed = false;
        result.isBlocker = true;
        result.detail = `Automation detected: ${flags.join('; ')}`;
    } else if (flags.length > 0) {
        // Soft warning
        result.score = 0.5;
        result.detail = `Minor flags: ${flags.join('; ')}`;
    } else {
        result.detail = 'No automation signals detected';
    }

    return result;
}

// ──────────────────────────────────────────────────────────
// Check 3: Camera Source
// ──────────────────────────────────────────────────────────

async function checkCameraSource(videoTrack: MediaStreamTrack | null): Promise<IntegrityCheckResult> {
    const result: IntegrityCheckResult = {
        name: 'cameraSource',
        score: 1.0,
        passed: true,
        isBlocker: false,
        detail: '',
        rawData: {},
    };

    if (!videoTrack) {
        result.score = 0.5;
        result.detail = 'No video track available';
        result.rawData = { trackLabel: null, devices: [] };
        return result;
    }

    const trackLabel = videoTrack.label;
    result.rawData = { trackLabel };

    // Check track label against virtual camera patterns
    const isVirtual = VIRTUAL_CAMERA_PATTERNS.some((pattern) => pattern.test(trackLabel));

    if (isVirtual) {
        result.score = 0.0;
        result.passed = false;
        result.isBlocker = true;
        result.detail = `Virtual camera detected: ${trackLabel}`;
        return result;
    }

    if (!trackLabel || trackLabel.trim() === '') {
        result.score = 0.7;
        result.detail = 'Camera label is empty (may be privacy-restricted)';
        return result;
    }

    // Also check enumerated devices
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices
            .filter((d) => d.kind === 'videoinput')
            .map((d) => d.label);
        result.rawData = { trackLabel, videoDevices };

        const anyVirtual = videoDevices.some((label) =>
            VIRTUAL_CAMERA_PATTERNS.some((pattern) => pattern.test(label)),
        );

        if (anyVirtual) {
            result.score = 0.3;
            result.detail = 'Virtual camera device found in device list';
            return result;
        }
    } catch {
        // enumerateDevices failed — non-fatal
    }

    result.detail = `Camera: ${trackLabel}`;
    return result;
}

// ──────────────────────────────────────────────────────────
// Check 4: Feed Authenticity (static/loop detection)
// ──────────────────────────────────────────────────────────

async function checkFeedAuthenticity(videoElement: HTMLVideoElement | null): Promise<IntegrityCheckResult> {
    const result: IntegrityCheckResult = {
        name: 'feedAuthenticity',
        score: 1.0,
        passed: true,
        isBlocker: false,
        detail: '',
        rawData: {},
    };

    if (!videoElement || videoElement.videoWidth === 0 || videoElement.videoHeight === 0) {
        result.score = 0.5;
        result.detail = 'Video not ready for analysis';
        return result;
    }

    const FRAME_COUNT = 30;
    const FRAME_INTERVAL_MS = 50;
    const THUMB_SIZE = 64;

    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    if (!ctx) {
        result.score = 0.5;
        result.detail = 'Could not create canvas context';
        return result;
    }

    // Capture frames as grayscale pixel arrays
    const frames: number[][] = [];

    try {
        for (let i = 0; i < FRAME_COUNT; i++) {
            ctx.drawImage(videoElement, 0, 0, THUMB_SIZE, THUMB_SIZE);
            const imageData = ctx.getImageData(0, 0, THUMB_SIZE, THUMB_SIZE);
            const grayscale: number[] = [];
            for (let p = 0; p < imageData.data.length; p += 4) {
                // Luminance: 0.299R + 0.587G + 0.114B
                grayscale.push(
                    0.299 * imageData.data[p]! +
                    0.587 * imageData.data[p + 1]! +
                    0.114 * imageData.data[p + 2]!,
                );
            }
            frames.push(grayscale);

            if (i < FRAME_COUNT - 1) {
                await new Promise((resolve) => setTimeout(resolve, FRAME_INTERVAL_MS));
            }
        }
    } catch {
        // CORS or canvas tainted — non-fatal
        result.score = 0.5;
        result.detail = 'Could not read video pixels (possible CORS restriction)';
        return result;
    }

    // Compute mean absolute pixel difference between consecutive frames
    const diffs: number[] = [];
    for (let i = 1; i < frames.length; i++) {
        const prev = frames[i - 1]!;
        const curr = frames[i]!;
        let diffSum = 0;
        for (let p = 0; p < prev.length; p++) {
            diffSum += Math.abs(curr[p]! - prev[p]!);
        }
        diffs.push(diffSum / prev.length);
    }

    const meanDiff = diffs.reduce((s, d) => s + d, 0) / diffs.length;
    const maxDiff = Math.max(...diffs);

    result.rawData = { meanDiff, maxDiff, frameCount: frames.length, diffCount: diffs.length };

    // Static detection: all diffs very small
    if (maxDiff < 0.5) {
        result.score = 0.0;
        result.passed = false;
        result.isBlocker = true;
        result.detail = `Static feed detected (max pixel diff: ${maxDiff.toFixed(3)})`;
        return result;
    }

    // Loop detection: compare first frame to later frames
    const firstFrame = frames[0]!;
    let loopDetected = false;
    // Check frames in the second half
    for (let i = Math.floor(frames.length / 2); i < frames.length; i++) {
        const frame = frames[i]!;
        let diffSum = 0;
        for (let p = 0; p < firstFrame.length; p++) {
            diffSum += Math.abs(frame[p]! - firstFrame[p]!);
        }
        const frameDiff = diffSum / firstFrame.length;
        if (frameDiff < 0.3) {
            loopDetected = true;
            break;
        }
    }

    if (loopDetected) {
        result.score = 0.2;
        result.detail = 'Possible looped feed detected';
        result.rawData = { ...result.rawData, loopDetected: true };
        return result;
    }

    // Noise std dev check
    const diffMean = diffs.reduce((s, d) => s + d, 0) / diffs.length;
    const diffVariance = diffs.reduce((s, d) => s + (d - diffMean) ** 2, 0) / diffs.length;
    const diffStdDev = Math.sqrt(diffVariance);
    result.rawData = { ...result.rawData, diffStdDev };

    // Very low noise variation is suspicious (synthetic feeds have uniform noise)
    if (diffStdDev < 0.1 && meanDiff > 0.5) {
        result.score = 0.5;
        result.detail = 'Suspiciously uniform frame differences';
        return result;
    }

    result.detail = `Live feed (mean diff: ${meanDiff.toFixed(2)}, std: ${diffStdDev.toFixed(2)})`;
    return result;
}

// ──────────────────────────────────────────────────────────
// Check 5: Canvas Rendering
// ──────────────────────────────────────────────────────────

function checkCanvasRendering(): IntegrityCheckResult {
    const result: IntegrityCheckResult = {
        name: 'canvasRendering',
        score: 1.0,
        passed: true,
        isBlocker: false,
        detail: '',
        rawData: {},
    };

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        if (!ctx) {
            result.score = 0.0;
            result.passed = false;
            result.isBlocker = true;
            result.detail = 'Cannot create 2D canvas context';
            return result;
        }

        // Draw a gradient
        const gradient = ctx.createLinearGradient(0, 0, 64, 64);
        gradient.addColorStop(0, '#ff0000');
        gradient.addColorStop(0.5, '#00ff00');
        gradient.addColorStop(1, '#0000ff');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 64, 64);

        // Draw shapes
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(32, 32, 10, 0, Math.PI * 2);
        ctx.fill();

        // Draw text
        ctx.fillStyle = '#000000';
        ctx.font = '12px sans-serif';
        ctx.fillText('test', 5, 55);

        // Read back pixels
        const imageData = ctx.getImageData(0, 0, 64, 64);
        const pixels = imageData.data;

        // Check for non-zero pixels
        let nonZeroCount = 0;
        let totalValue = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i]!;
            const g = pixels[i + 1]!;
            const b = pixels[i + 2]!;
            if (r > 0 || g > 0 || b > 0) nonZeroCount++;
            totalValue += r + g + b;
        }

        const totalPixels = 64 * 64;
        const nonZeroRatio = nonZeroCount / totalPixels;

        result.rawData = { nonZeroCount, totalPixels, nonZeroRatio, totalValue };

        // Check if canvas is blank
        if (nonZeroRatio < 0.01 || totalValue === 0) {
            result.score = 0.0;
            result.passed = false;
            result.isBlocker = true;
            result.detail = 'Canvas rendering returned blank pixels';
            return result;
        }

        // Check if canvas is uniform (all same color)
        const firstR = pixels[0]!;
        const firstG = pixels[1]!;
        const firstB = pixels[2]!;
        let isUniform = true;
        for (let i = 4; i < pixels.length; i += 4) {
            if (pixels[i] !== firstR || pixels[i + 1] !== firstG || pixels[i + 2] !== firstB) {
                isUniform = false;
                break;
            }
        }

        if (isUniform) {
            result.score = 0.0;
            result.passed = false;
            result.isBlocker = true;
            result.detail = 'Canvas rendering returned uniform pixels';
            return result;
        }

        result.detail = `Canvas OK (${Math.round(nonZeroRatio * 100)}% non-zero pixels)`;
    } catch (e) {
        result.score = 0.0;
        result.passed = false;
        result.isBlocker = true;
        result.detail = 'Canvas rendering check threw an error';
        result.rawData = { error: String(e) };
    }

    return result;
}

// ──────────────────────────────────────────────────────────
// Orchestrator
// ──────────────────────────────────────────────────────────

export async function runIntegrityChecks(
    videoElement: HTMLVideoElement | null,
    videoTrack: MediaStreamTrack | null,
): Promise<IntegrityResult> {
    const startTime = performance.now();

    // Run all 5 checks in parallel
    const [webgl, automation, cameraSource, feedAuthenticity, canvasRender] = await Promise.all([
        Promise.resolve(checkWebGLRenderer()),
        Promise.resolve(checkAutomation()),
        checkCameraSource(videoTrack),
        checkFeedAuthenticity(videoElement),
        Promise.resolve(checkCanvasRendering()),
    ]);

    const checks = [webgl, automation, cameraSource, feedAuthenticity, canvasRender];
    const durationMs = Math.round(performance.now() - startTime);

    // Compute blockers and warnings
    const blockers = checks
        .filter((c) => c.isBlocker && !c.passed)
        .map((c) => c.name);

    const warnings = checks
        .filter((c) => !c.isBlocker && c.score < 0.7 && c.name !== 'automation')
        .map((c) => c.name);

    // Soft score: weighted average of non-automation checks
    const softChecks = {
        webglRenderer: webgl,
        cameraSource,
        feedAuthenticity,
        canvasRendering: canvasRender,
    } as const;

    let weightedSum = 0;
    let weightTotal = 0;
    for (const [key, check] of Object.entries(softChecks)) {
        const weight = WEIGHTS[key as keyof typeof WEIGHTS];
        weightedSum += check.score * weight;
        weightTotal += weight;
    }

    const overallScore = weightTotal > 0 ? weightedSum / weightTotal : 0;

    // Pass if no hard blockers AND soft score >= threshold
    const passed = blockers.length === 0 && overallScore >= SOFT_SCORE_THRESHOLD;

    return {
        passed,
        overallScore,
        checks,
        blockers,
        warnings,
        durationMs,
    };
}

// ──────────────────────────────────────────────────────────
// React Hook
// ──────────────────────────────────────────────────────────

export interface UseDeviceIntegrityReturn {
    /** Run the integrity checks. Resolves when done. */
    run: (videoElement: HTMLVideoElement | null, videoTrack: MediaStreamTrack | null) => Promise<void>;
    /** The result of the most recent check run, or null if not run yet. */
    result: IntegrityResult | null;
    /** Whether checks are currently running. */
    isRunning: boolean;
    /** Reset state for a fresh run. */
    reset: () => void;
}

export function useDeviceIntegrity(): UseDeviceIntegrityReturn {
    const [result, setResult] = useState<IntegrityResult | null>(null);
    const [isRunning, setIsRunning] = useState(false);
    const abortRef = useRef(0);

    const run = useCallback(async (
        videoElement: HTMLVideoElement | null,
        videoTrack: MediaStreamTrack | null,
    ) => {
        const runId = ++abortRef.current;
        setIsRunning(true);
        setResult(null);

        const integrityResult = await runIntegrityChecks(videoElement, videoTrack);

        // Only update state if this run hasn't been superseded
        if (abortRef.current === runId) {
            setResult(integrityResult);
            setIsRunning(false);
        }
    }, []);

    const reset = useCallback(() => {
        abortRef.current++;
        setResult(null);
        setIsRunning(false);
    }, []);

    return { run, result, isRunning, reset };
}
