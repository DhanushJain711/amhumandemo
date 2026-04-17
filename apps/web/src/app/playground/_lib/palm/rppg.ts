/**
 * Remote Photoplethysmography (rPPG) Signal Processing
 *
 * Extracts pulse signals from palm video by analyzing subtle periodic
 * color changes in the green channel caused by blood flow. A real hand
 * produces a periodic signal at 0.75–3.0 Hz (45–180 BPM). Printed photos,
 * screens, and 3D molds cannot replicate this.
 *
 * All functions are pure — no React or DOM dependencies.
 */

// ──────────────────────────────────────────────────────────
// FFT — Radix-2 Cooley-Tukey (in-place)
// ──────────────────────────────────────────────────────────

/** Pad array length to next power of 2 */
function nextPow2(n: number): number {
    let p = 1;
    while (p < n) p <<= 1;
    return p;
}

/**
 * In-place radix-2 FFT. Input arrays are modified.
 * @param re - Real part
 * @param im - Imaginary part
 */
function fft(re: Float64Array, im: Float64Array): void {
    const n = re.length;
    if (n <= 1) return;

    // Bit-reversal permutation
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) {
            j ^= bit;
        }
        j ^= bit;
        if (i < j) {
            [re[i], re[j]] = [re[j]!, re[i]!];
            [im[i], im[j]] = [im[j]!, im[i]!];
        }
    }

    // Butterfly stages
    for (let len = 2; len <= n; len <<= 1) {
        const halfLen = len >> 1;
        const angle = (-2 * Math.PI) / len;
        const wRe = Math.cos(angle);
        const wIm = Math.sin(angle);

        for (let i = 0; i < n; i += len) {
            let curRe = 1;
            let curIm = 0;
            for (let j = 0; j < halfLen; j++) {
                const a = i + j;
                const b = a + halfLen;
                const tRe = curRe * re[b]! - curIm * im[b]!;
                const tIm = curRe * im[b]! + curIm * re[b]!;
                re[b] = re[a]! - tRe;
                im[b] = im[a]! - tIm;
                re[a] = re[a]! + tRe;
                im[a] = im[a]! + tIm;
                const newCurRe = curRe * wRe - curIm * wIm;
                curIm = curRe * wIm + curIm * wRe;
                curRe = newCurRe;
            }
        }
    }
}

// ──────────────────────────────────────────────────────────
// Signal processing
// ──────────────────────────────────────────────────────────

/**
 * Apply a bandpass filter using FFT: zero out frequency bins outside the
 * passband, then inverse FFT.
 *
 * @param signal - Time-domain signal
 * @param fps - Sampling rate (frames per second)
 * @param lowHz - Low cutoff frequency
 * @param highHz - High cutoff frequency
 * @returns Filtered signal (same length as input, zero-padded portion trimmed)
 */
export function bandpassFilter(
    signal: number[],
    fps: number,
    lowHz: number,
    highHz: number,
): number[] {
    const origLen = signal.length;
    const n = nextPow2(origLen);

    // Zero-mean the signal first
    const mean = signal.reduce((a, b) => a + b, 0) / origLen;

    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < origLen; i++) {
        re[i] = signal[i]! - mean;
    }

    fft(re, im);

    // Zero out bins outside passband
    const freqResolution = fps / n;
    for (let i = 0; i < n; i++) {
        const freq = i * freqResolution;
        const mirrorFreq = (n - i) * freqResolution;
        if (
            (freq < lowHz || freq > highHz) &&
            (mirrorFreq < lowHz || mirrorFreq > highHz)
        ) {
            re[i] = 0;
            im[i] = 0;
        }
    }

    // Inverse FFT: conjugate → FFT → conjugate → divide by n
    for (let i = 0; i < n; i++) im[i] = -im[i]!;
    fft(re, im);
    const result: number[] = [];
    for (let i = 0; i < origLen; i++) {
        result.push(re[i]! / n);
    }
    return result;
}

/**
 * Compute the FFT and return the peak SNR (peak magnitude / mean magnitude)
 * in the heart-rate frequency band.
 *
 * @param signal - Time-domain signal (should be bandpass filtered already)
 * @param fps - Sampling rate
 * @returns { snr, peakFreqHz, bpm }
 */
export function computeFFTSnr(
    signal: number[],
    fps: number,
): { snr: number; peakFreqHz: number; bpm: number } {
    const n = nextPow2(signal.length);
    const re = new Float64Array(n);
    const im = new Float64Array(n);

    const mean = signal.reduce((a, b) => a + b, 0) / signal.length;
    for (let i = 0; i < signal.length; i++) {
        re[i] = signal[i]! - mean;
    }

    fft(re, im);

    // Only look at positive frequencies up to Nyquist
    const halfN = Math.floor(n / 2);
    const freqResolution = fps / n;

    // Find bins corresponding to 0.75–3.0 Hz (45–180 BPM)
    const lowBin = Math.ceil(0.75 / freqResolution);
    const highBin = Math.floor(3.0 / freqResolution);

    let peakMag = 0;
    let peakBin = lowBin;
    let totalMag = 0;
    let count = 0;

    for (let i = lowBin; i <= Math.min(highBin, halfN); i++) {
        const mag = Math.sqrt(re[i]! * re[i]! + im[i]! * im[i]!);
        totalMag += mag;
        count++;
        if (mag > peakMag) {
            peakMag = mag;
            peakBin = i;
        }
    }

    const meanMag = count > 0 ? totalMag / count : 1;
    const snr = meanMag > 0 ? peakMag / meanMag : 0;
    const peakFreqHz = peakBin * freqResolution;
    const bpm = peakFreqHz * 60;

    return { snr, peakFreqHz, bpm };
}

// ──────────────────────────────────────────────────────────
// Green channel extraction from video
// ──────────────────────────────────────────────────────────

/**
 * Extract mean green channel value from a rectangular ROI of the video frame.
 * Uses an offscreen canvas to read pixel data.
 *
 * @param video - The video element
 * @param roi - Region of interest { x, y, width, height } in pixel coordinates
 * @param scratchCanvas - Reusable offscreen canvas (avoids allocation per frame)
 * @returns Mean green channel value (0–255), or null if extraction fails
 */
export function extractGreenChannel(
    video: HTMLVideoElement,
    roi: { x: number; y: number; width: number; height: number },
    scratchCanvas: HTMLCanvasElement,
): number | null {
    const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || video.readyState < 2) return null;

    // Ensure canvas matches ROI size
    scratchCanvas.width = roi.width;
    scratchCanvas.height = roi.height;

    try {
        ctx.drawImage(
            video,
            roi.x, roi.y, roi.width, roi.height,
            0, 0, roi.width, roi.height,
        );

        const imageData = ctx.getImageData(0, 0, roi.width, roi.height);
        const data = imageData.data;

        let greenSum = 0;
        const pixelCount = data.length / 4;

        for (let i = 0; i < data.length; i += 4) {
            greenSum += data[i + 1]!; // Green channel
        }

        return pixelCount > 0 ? greenSum / pixelCount : null;
    } catch {
        return null;
    }
}

/**
 * Compute the mean brightness (average of R, G, B) of a video frame ROI.
 * Useful as a quality gate — reject frames with brightness outside 60–200.
 */
export function extractBrightness(
    video: HTMLVideoElement,
    roi: { x: number; y: number; width: number; height: number },
    scratchCanvas: HTMLCanvasElement,
): number | null {
    const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || video.readyState < 2) return null;

    scratchCanvas.width = roi.width;
    scratchCanvas.height = roi.height;

    try {
        ctx.drawImage(
            video,
            roi.x, roi.y, roi.width, roi.height,
            0, 0, roi.width, roi.height,
        );

        const imageData = ctx.getImageData(0, 0, roi.width, roi.height);
        const data = imageData.data;

        let sum = 0;
        const pixelCount = data.length / 4;

        for (let i = 0; i < data.length; i += 4) {
            sum += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
        }

        return pixelCount > 0 ? sum / pixelCount : null;
    } catch {
        return null;
    }
}

// ──────────────────────────────────────────────────────────
// ROI computation from landmarks
// ──────────────────────────────────────────────────────────

/**
 * Compute a palm ROI rectangle from MediaPipe hand landmarks.
 * Uses wrist (0) and middle MCP (9) to define the palm center and scale.
 *
 * @param landmarks - Raw 21 landmarks (normalized 0–1 coordinates)
 * @param videoWidth - Video frame width in pixels
 * @param videoHeight - Video frame height in pixels
 * @returns Pixel-coordinate ROI, or null if landmarks are insufficient
 */
export function computePalmROI(
    landmarks: Array<{ x: number; y: number; z: number }>,
    videoWidth: number,
    videoHeight: number,
): { x: number; y: number; width: number; height: number } | null {
    if (landmarks.length < 21) return null;

    const wrist = landmarks[0]!;
    const middleMcp = landmarks[9]!;

    // Palm center is midpoint between wrist and middle MCP
    const cx = ((wrist.x + middleMcp.x) / 2) * videoWidth;
    const cy = ((wrist.y + middleMcp.y) / 2) * videoHeight;

    // Palm size estimated from wrist-to-middle-MCP distance
    const palmLen = Math.hypot(
        (middleMcp.x - wrist.x) * videoWidth,
        (middleMcp.y - wrist.y) * videoHeight,
    );

    // ROI is a square centered on the palm, sized ~1.2x palm length
    const roiSize = Math.max(Math.round(palmLen * 1.2), 64);
    const half = Math.round(roiSize / 2);

    const x = Math.max(0, Math.round(cx - half));
    const y = Math.max(0, Math.round(cy - half));
    const width = Math.min(roiSize, videoWidth - x);
    const height = Math.min(roiSize, videoHeight - y);

    return { x, y, width, height };
}

/**
 * Extract a rotation-normalized 256x256 palm ROI and return as base64 data URL.
 * Aligns the wrist→middle-MCP vector to vertical.
 */
export function extractPalmROIImage(
    video: HTMLVideoElement,
    landmarks: Array<{ x: number; y: number; z: number }>,
    scratchCanvas: HTMLCanvasElement,
    outputSize: number = 256,
): string | null {
    if (landmarks.length < 21 || video.readyState < 2) return null;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    const wrist = landmarks[0]!;
    const middleMcp = landmarks[9]!;

    const wristPx = { x: wrist.x * vw, y: wrist.y * vh };
    const mcpPx = { x: middleMcp.x * vw, y: middleMcp.y * vh };

    // Compute rotation angle to align wrist→MCP to vertical
    const angle = Math.atan2(mcpPx.y - wristPx.y, mcpPx.x - wristPx.x) - Math.PI / 2;

    // Palm center
    const cx = (wristPx.x + mcpPx.x) / 2;
    const cy = (wristPx.y + mcpPx.y) / 2;

    // Palm length for crop sizing
    const palmLen = Math.hypot(mcpPx.x - wristPx.x, mcpPx.y - wristPx.y);
    const cropSize = palmLen * 1.4;

    scratchCanvas.width = outputSize;
    scratchCanvas.height = outputSize;

    const ctx = scratchCanvas.getContext('2d');
    if (!ctx) return null;

    try {
        ctx.clearRect(0, 0, outputSize, outputSize);
        ctx.save();

        // Move origin to output center, apply rotation, then draw video offset
        ctx.translate(outputSize / 2, outputSize / 2);
        ctx.rotate(-angle);
        ctx.scale(outputSize / cropSize, outputSize / cropSize);
        ctx.translate(-cx, -cy);
        ctx.drawImage(video, 0, 0);

        ctx.restore();

        return scratchCanvas.toDataURL('image/png');
    } catch {
        return null;
    }
}
