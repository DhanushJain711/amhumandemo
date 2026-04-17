/**
 * External Biometric API Provider Stubs
 *
 * This module documents which external APIs will be integrated for each
 * biometric modality. All functions are stubs that throw "not implemented"
 * errors — they will be replaced with real API calls during Phase 1.
 *
 * ┌──────────────┬────────────────────────────────────────────────────────────┐
 * │ Modality     │ Provider(s)                                              │
 * ├──────────────┼────────────────────────────────────────────────────────────┤
 * │ Face         │ Amazon Rekognition Face Liveness, InsightFace, MediaPipe  │
 * │ Voice        │ Resemblyzer (speaker embedding), SpeechBrain,            │
 * │              │ OpenAI Whisper (speech-to-text content verification)      │
 * │ Palm         │ Innovatrics, FacePlugin SDK                              │
 * │ Device       │ Apple App Attest, Google Play Integrity API              │
 * └──────────────┴────────────────────────────────────────────────────────────┘
 */

import type { FaceEmbedding, VoiceEmbedding, PalmEmbedding, DeviceSensorData } from './types';

// ────────────────────────────────────────────────────────────
// Face Liveness — Amazon Rekognition
// ────────────────────────────────────────────────────────────

/**
 * Perform face liveness detection using Amazon Rekognition Face Liveness.
 *
 * TODO: Integrate with @aws-sdk/client-rekognition
 * - CreateFaceLivenessSession → get sessionId
 * - GetFaceLivenessSessionResults → get confidence score + reference image
 *
 * @param _videoFrames - Video frames from the liveness challenge
 * @returns Face embedding with liveness confidence
 */
export async function detectFaceLiveness(
    _videoFrames: ArrayBuffer[],
): Promise<FaceEmbedding> {
    // TODO: Implement Amazon Rekognition Face Liveness integration
    throw new Error('Face liveness detection not yet implemented — plug in Amazon Rekognition');
}

// ────────────────────────────────────────────────────────────
// Voice Biometrics — Resemblyzer / SpeechBrain + Whisper
// ────────────────────────────────────────────────────────────

/**
 * Extract speaker embedding from voice sample using Resemblyzer.
 *
 * TODO: Call a Python microservice running Resemblyzer/SpeechBrain
 * - Send audio buffer
 * - Receive 256-dimensional speaker embedding
 * - Also run Whisper for content verification (what they said matches the prompt)
 *
 * @param _audioBuffer - Raw audio data
 * @param _expectedPhrase - The phrase the user was asked to say (for content verification)
 * @returns Voice embedding with transcription
 */
export async function extractVoiceEmbedding(
    _audioBuffer: ArrayBuffer,
    _expectedPhrase?: string,
): Promise<VoiceEmbedding> {
    // TODO: Implement Resemblyzer/SpeechBrain + Whisper integration
    throw new Error('Voice embedding extraction not yet implemented — plug in Resemblyzer + Whisper');
}

// ────────────────────────────────────────────────────────────
// Palm Scan — Innovatrics / FacePlugin
// ────────────────────────────────────────────────────────────

/**
 * Extract palm vein pattern embedding from palm image.
 *
 * TODO: Integrate with Innovatrics DOT SDK or FacePlugin Palm Recognition SDK
 * - Send palm image
 * - Receive palm embedding vector
 *
 * @param _palmImage - Image data of the palm scan
 * @param _hand - Which hand ('left' | 'right')
 * @returns Palm embedding
 */
export async function extractPalmEmbedding(
    _palmImage: ArrayBuffer,
    _hand: 'left' | 'right',
): Promise<PalmEmbedding> {
    // TODO: Implement Innovatrics/FacePlugin palm recognition integration
    throw new Error('Palm embedding extraction not yet implemented — plug in Innovatrics/FacePlugin');
}

// ────────────────────────────────────────────────────────────
// Device Attestation — App Attest / Play Integrity
// ────────────────────────────────────────────────────────────

/**
 * Verify device attestation to ensure the app is running on a real,
 * non-rooted, non-emulated device.
 *
 * TODO: Implement platform-specific attestation:
 * - iOS: Apple App Attest (DeviceCheck framework)
 * - Android: Google Play Integrity API
 *
 * @param _attestationToken - Platform-specific attestation token
 * @param _platform - 'ios' or 'android'
 * @returns Attestation result
 */
export async function verifyDeviceAttestation(
    _attestationToken: string,
    _platform: 'ios' | 'android',
): Promise<{ attested: boolean; isEmulator: boolean; isRooted: boolean }> {
    // TODO: Implement App Attest / Play Integrity verification
    throw new Error('Device attestation not yet implemented — plug in App Attest / Play Integrity');
}

// ────────────────────────────────────────────────────────────
// Sensor Fusion — Anti-spoofing
// ────────────────────────────────────────────────────────────

/**
 * Analyze device sensor data to verify a real human is holding the device
 * during the liveness check. Checks accelerometer and gyroscope patterns
 * for natural micro-movements.
 *
 * TODO: Implement ML-based sensor fusion analysis
 *
 * @param _sensorData - Accelerometer, gyroscope, and touch pressure data
 * @returns Confidence score (0-1) that the device is being held naturally
 */
export async function analyzeSensorData(
    _sensorData: DeviceSensorData,
): Promise<{ confidence: number; isNatural: boolean }> {
    // TODO: Implement sensor fusion analysis
    throw new Error('Sensor data analysis not yet implemented');
}
