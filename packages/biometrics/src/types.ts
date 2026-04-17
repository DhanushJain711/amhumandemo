// ────────────────────────────────────────────────────────────
// Biometric Embedding Types
// ────────────────────────────────────────────────────────────

/** Raw face embedding vector from face recognition model (e.g., Amazon Rekognition) */
export interface FaceEmbedding {
    /** Embedding vector (128-512 dimensional float array) */
    vector: number[];
    /** Confidence score from the face detection model (0-1) */
    confidence: number;
    /** Source model/API that produced this embedding */
    source: 'rekognition' | 'insightface' | 'mediapipe' | 'mock';
}

/** Raw voice embedding vector from speaker recognition model (e.g., Resemblyzer / SpeechBrain) */
export interface VoiceEmbedding {
    /** Embedding vector (256-dimensional float array typical for Resemblyzer) */
    vector: number[];
    /** Spoken content (transcribed via Whisper) for content verification */
    transcription?: string;
    /** Duration of the voice sample in seconds */
    durationSeconds: number;
    /** Source model/API */
    source: 'resemblyzer' | 'speechbrain' | 'whisper' | 'mock';
}

/** Raw palm vein/print embedding from palm recognition (e.g., Innovatrics, FacePlugin) */
export interface PalmEmbedding {
    /** Embedding vector */
    vector: number[];
    /** Which hand was scanned */
    hand: 'left' | 'right';
    /** Source model/API */
    source: 'innovatrics' | 'faceplugin' | 'mock';
}

// ────────────────────────────────────────────────────────────
// Liveness & Challenge Types
// ────────────────────────────────────────────────────────────

/** Result of a single liveness challenge step */
export interface LivenessStepResult {
    type: 'face' | 'voice' | 'palm';
    action: string;
    passed: boolean;
    confidence: number;
    /** Time taken to complete this step in milliseconds */
    durationMs: number;
}

/** Overall result of a complete liveness check session */
export interface LivenessResult {
    sessionId: string;
    passed: boolean;
    /** Overall confidence score (0-1) — average of individual step confidences */
    overallConfidence: number;
    steps: LivenessStepResult[];
    /** Device attestation result */
    deviceAttestation?: {
        platform: 'ios' | 'android';
        attested: boolean;
        isEmulator: boolean;
        isRooted: boolean;
    };
}

/** A single challenge prompt sent to the user during liveness check */
export interface ChallengePrompt {
    type: 'face' | 'voice' | 'palm';
    action: string;
    /** Human-readable instruction displayed to the user */
    instruction: string;
    /** Maximum time allowed for this step in seconds */
    timeoutSeconds: number;
}

// ────────────────────────────────────────────────────────────
// Device Sensor Data
// ────────────────────────────────────────────────────────────

/** Sensor data collected during liveness check for anti-spoofing */
export interface DeviceSensorData {
    accelerometer: Array<{ x: number; y: number; z: number; timestamp: number }>;
    gyroscope: Array<{ x: number; y: number; z: number; timestamp: number }>;
    /** Touch pressure data (if available) */
    touchPressure?: Array<{ force: number; timestamp: number }>;
}
