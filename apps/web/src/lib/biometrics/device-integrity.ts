import type { DeviceIntegrityInput } from '@amhuman/shared';

// ──────────────────────────────────────────────────────────────────────────────
// WebGL Signal
// ──────────────────────────────────────────────────────────────────────────────

interface WebGLResult {
    score: number;
    renderer: string;
    vendor: string;
}

function collectWebGL(): WebGLResult {
    try {
        const canvas = document.createElement('canvas');
        const gl =
            canvas.getContext('webgl') ??
            canvas.getContext('experimental-webgl') as WebGLRenderingContext | null;

        if (!gl) {
            return { score: 0.0, renderer: '', vendor: '' };
        }

        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (!ext) {
            // No extension — can't identify GPU, treat as unknown (mid score)
            return { score: 0.5, renderer: '', vendor: '' };
        }

        const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string ?? '';
        const vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) as string ?? '';

        const softwarePattern = /swiftshader|llvmpipe|software|mesa|microsoft basic/i;
        const isSoftware = softwarePattern.test(renderer) || softwarePattern.test(vendor);

        return {
            score: isSoftware ? 0.3 : 1.0,
            renderer,
            vendor,
        };
    } catch {
        return { score: 0.0, renderer: '', vendor: '' };
    }
}

// ──────────────────────────────────────────────────────────────────────────────
// Automation Detection Signal
// ──────────────────────────────────────────────────────────────────────────────

interface AutomationResult {
    score: number;
    flags: string[];
}

function collectAutomation(): AutomationResult {
    const flags: string[] = [];

    // Standard WebDriver flag
    if (navigator.webdriver) {
        flags.push('webdriver');
    }

    // Headless indicator: browsers without configured languages
    if (navigator.languages.length === 0) {
        flags.push('no_languages');
    }

    // Nightmare.js / Electron automation
    // Accessing non-standard window properties injected by automation frameworks
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any).__nightmare) {
        flags.push('nightmare');
    }

    // PhantomJS legacy detection
    // PhantomJS injects _phantom and callPhantom onto window
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any)._phantom || (window as any).callPhantom) {
        flags.push('phantom');
    }

    // Selenium / WebDriver DOM markers injected on document
    // Selenium WebDriver injects __selenium_unwrapped, __webdriver_evaluate, __driver_evaluate
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (
        (document as any).__selenium_unwrapped ||
        (document as any).__webdriver_evaluate ||
        (document as any).__driver_evaluate
    ) {
        flags.push('selenium');
    }

    const score = Math.max(0, 1.0 - flags.length * 0.25);

    return { score, flags };
}

// ──────────────────────────────────────────────────────────────────────────────
// Camera Source Signal
// ──────────────────────────────────────────────────────────────────────────────

interface CameraSourceResult {
    score: number;
    deviceLabel: string;
    suspectedVirtual: boolean;
}

const VIRTUAL_CAMERA_PATTERN = /obs|virtual|manycam|snap camera|xsplit|fake/i;

function collectCameraSource(stream: MediaStream | null): CameraSourceResult {
    const label = stream?.getVideoTracks()[0]?.label ?? '';

    if (!label) {
        return { score: 0.5, deviceLabel: '', suspectedVirtual: false };
    }

    const suspectedVirtual = VIRTUAL_CAMERA_PATTERN.test(label);

    return {
        score: suspectedVirtual ? 0.2 : 1.0,
        deviceLabel: label,
        suspectedVirtual,
    };
}

// ──────────────────────────────────────────────────────────────────────────────
// Feed Authenticity Signal
// ──────────────────────────────────────────────────────────────────────────────

interface FeedAuthenticityResult {
    score: number;
    avgFrameDiff: number;
    possibleStatic: boolean;
    possibleLoop: boolean;
}

/**
 * Captures two frames from the video element (separated by one rAF tick)
 * and computes the average absolute pixel difference to detect static or
 * looping video feeds.
 */
async function collectFeedAuthenticity(
    videoElement: HTMLVideoElement | null,
): Promise<FeedAuthenticityResult> {
    const fallback: FeedAuthenticityResult = {
        score: 0.5,
        avgFrameDiff: 0,
        possibleStatic: false,
        possibleLoop: false,
    };

    if (!videoElement) return fallback;

    const { videoWidth, videoHeight } = videoElement;
    if (videoWidth === 0 || videoHeight === 0) return fallback;

    // Use a small sample region to stay well under 500ms total budget
    const sampleWidth = Math.min(videoWidth, 64);
    const sampleHeight = Math.min(videoHeight, 64);

    try {
        const canvas = document.createElement('canvas');
        canvas.width = sampleWidth;
        canvas.height = sampleHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return fallback;

        // Capture first frame
        ctx.drawImage(videoElement, 0, 0, sampleWidth, sampleHeight);
        const frame1 = ctx.getImageData(0, 0, sampleWidth, sampleHeight);

        // Wait ~200ms for the camera to produce a genuinely different frame.
        // Cameras at 30fps produce frames every ~33ms, but JPEG compression
        // artifacts and auto-exposure settling mean consecutive frames can
        // look nearly identical. A 200ms gap covers ~6 frames and gives
        // enough time for natural micro-movements to register.
        await new Promise<void>((resolve) => {
            setTimeout(() => requestAnimationFrame(() => resolve()), 180);
        });

        // Capture second frame
        ctx.drawImage(videoElement, 0, 0, sampleWidth, sampleHeight);
        const frame2 = ctx.getImageData(0, 0, sampleWidth, sampleHeight);

        // Compute average absolute difference over RGB channels (skip alpha)
        const data1 = frame1.data;
        const data2 = frame2.data;
        const pixelCount = sampleWidth * sampleHeight;
        let totalDiff = 0;

        for (let i = 0; i < data1.length; i += 4) {
            // Typed array index access is always defined within bounds; non-null assertions
            // are safe here because i is strictly bounded by data1.length (multiple of 4).
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            totalDiff +=
                Math.abs(data1[i]! - data2[i]!) +             // R
                Math.abs(data1[i + 1]! - data2[i + 1]!) +     // G
                Math.abs(data1[i + 2]! - data2[i + 2]!);      // B
        }

        const avgFrameDiff = totalDiff / (pixelCount * 3);
        const possibleStatic = avgFrameDiff < 0.5;

        // Score: linearly scale from 0.3 (avgFrameDiff <= 0.5) to 1.0 (avgFrameDiff >= 2.0)
        const score =
            avgFrameDiff >= 2.0
                ? 1.0
                : avgFrameDiff <= 0.5
                    ? 0.3
                    : 0.3 + ((avgFrameDiff - 0.5) / 1.5) * 0.7;

        return {
            score,
            avgFrameDiff,
            possibleStatic,
            possibleLoop: false, // MVP stub — loop detection requires longer frame history
        };
    } catch {
        return fallback;
    }
}

// ──────────────────────────────────────────────────────────────────────────────
// Canvas Rendering Signal
// ──────────────────────────────────────────────────────────────────────────────

interface CanvasRenderingResult {
    score: number;
    canvasReadable: boolean;
}

function collectCanvasRendering(videoElement: HTMLVideoElement | null): CanvasRenderingResult {
    if (!videoElement) {
        return { score: 0.3, canvasReadable: false };
    }

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 8;
        canvas.height = 8;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return { score: 0.3, canvasReadable: false };
        }

        ctx.drawImage(videoElement, 0, 0, 8, 8);
        // getImageData throws SecurityError if canvas is tainted by cross-origin media
        ctx.getImageData(0, 0, 8, 8);

        return { score: 1.0, canvasReadable: true };
    } catch {
        return { score: 0.3, canvasReadable: false };
    }
}

// ──────────────────────────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Collects the five device integrity signals required by `DeviceIntegrityInput`.
 *
 * Designed to complete in under 500ms. The feedAuthenticity check uses a single
 * requestAnimationFrame gap between two frame captures; all other checks are
 * synchronous.
 *
 * @param stream - Active MediaStream from the user's camera, or null if unavailable.
 * @param videoElement - The HTMLVideoElement playing the stream, or null if unavailable.
 */
export async function collectDeviceIntegrity(
    stream: MediaStream | null,
    videoElement: HTMLVideoElement | null,
): Promise<DeviceIntegrityInput> {
    const [webgl, automation, cameraSource, feedAuthenticity, canvasRendering] = await Promise.all([
        Promise.resolve(collectWebGL()),
        Promise.resolve(collectAutomation()),
        Promise.resolve(collectCameraSource(stream)),
        collectFeedAuthenticity(videoElement),
        Promise.resolve(collectCanvasRendering(videoElement)),
    ]);

    return {
        webgl,
        automation,
        cameraSource,
        feedAuthenticity,
        canvasRendering,
    };
}
