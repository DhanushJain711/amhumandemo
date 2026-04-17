/**
 * Web Speech API + Audio Analysis Integration
 *
 * Uses the browser's built-in SpeechRecognition API for real-time speech-to-text,
 * combined with Web Audio AnalyserNode for audio feature extraction. Free, no API
 * key needed, runs entirely in the browser.
 *
 * WHAT IT TESTS: Speech content verification (does the user say the correct phrase?)
 *   and basic audio feature extraction (frequency, volume) that approximate the kind
 *   of data voice biometric APIs like Resemblyzer would use.
 *
 * SETUP: None — uses built-in browser APIs
 * LIMITATIONS:
 *   - SpeechRecognition only works in Chromium browsers (Chrome, Edge, Brave)
 *   - Not available in Firefox or Safari
 *   - Accuracy depends on microphone quality and ambient noise
 *   - Audio features are approximations, not real voice biometric embeddings
 *
 * USAGE:
 *   const speech = useSpeechRecognition(analyserRef);
 *   // speech.start() / speech.stop()
 *   // speech.transcript, speech.confidence, speech.audioFeatures, speech.challenge
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

/** Audio features extracted from the AnalyserNode each frame */
export interface AudioFeatures {
    /** Root mean square volume level (0-1) */
    volumeRms: number;
    /** Average frequency magnitude across all bins */
    avgFrequency: number;
    /** Index of the dominant (loudest) frequency bin */
    dominantBin: number;
    /** Approximate frequency in Hz of the dominant bin */
    dominantFrequencyHz: number;
    /** Spectral centroid — "brightness" of the sound */
    spectralCentroid: number;
}

/** A single recognized phrase with its confidence */
export interface RecognizedPhrase {
    text: string;
    confidence: number;
    timestamp: number;
}

/** Challenge mode state */
export interface ChallengeState {
    /** The phrase the user is asked to say */
    phrase: string;
    /** Whether the user has successfully matched the phrase */
    matched: boolean | null;
    /** How closely the transcript matched (0-1) */
    similarity: number;
}

export interface UseSpeechRecognitionReturn {
    /** Whether the browser supports SpeechRecognition */
    isSupported: boolean;
    /** Whether recognition is currently active */
    isRunning: boolean;
    /** Current interim transcript (updating in real-time as user speaks) */
    interimTranscript: string;
    /** Finalized recognized phrases with confidence scores */
    phrases: RecognizedPhrase[];
    /** Full concatenated transcript of all finalized phrases */
    fullTranscript: string;
    /** Live audio features from the AnalyserNode */
    audioFeatures: AudioFeatures | null;
    /** Current challenge state (null if no challenge active) */
    challenge: ChallengeState | null;
    /** Error message */
    error: string | null;
    /** Start speech recognition */
    start: () => void;
    /** Stop speech recognition */
    stop: () => void;
    /** Generate a new challenge phrase */
    newChallenge: () => void;
    /** Clear the current challenge */
    clearChallenge: () => void;
}

// ──────────────────────────────────────────────────────────
// Challenge phrases — random phrases for content verification
// These mirror the voice challenge pool from @amhuman/biometrics
// ──────────────────────────────────────────────────────────

const CHALLENGE_PHRASES = [
    'blue elephant seven',
    'crystal mountain fox',
    'telescope horizon',
    'silver ocean breeze',
    'quantum purple rain',
    'marble sunset dream',
    'velvet thunder storm',
    'golden compass rose',
    'cosmic firefly dance',
    'silent river stone',
    'orange butterfly nine',
    'frozen desert wind',
] as const;

// ──────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────

/** Calculate similarity between two strings (0-1) using word overlap */
function wordSimilarity(a: string, b: string): number {
    const wordsA = a.toLowerCase().trim().split(/\s+/);
    const wordsB = b.toLowerCase().trim().split(/\s+/);
    if (wordsA.length === 0 || wordsB.length === 0) return 0;

    let matches = 0;
    for (const word of wordsA) {
        if (wordsB.includes(word)) matches++;
    }
    // Use the challenge phrase length as denominator (how many words did they match)
    return matches / Math.max(wordsA.length, wordsB.length);
}

/** Extract audio features from an AnalyserNode */
function extractAudioFeatures(analyser: AnalyserNode): AudioFeatures {
    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const timeData = new Uint8Array(analyser.fftSize);

    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeData);

    // RMS volume from time-domain data
    let rmsSum = 0;
    for (let i = 0; i < timeData.length; i++) {
        const val = (timeData[i]! - 128) / 128;
        rmsSum += val * val;
    }
    const volumeRms = Math.sqrt(rmsSum / timeData.length);

    // Average frequency magnitude
    let freqSum = 0;
    let dominantBin = 0;
    let dominantMag = 0;
    let weightedSum = 0;
    let totalMag = 0;

    for (let i = 0; i < freqData.length; i++) {
        const mag = freqData[i]!;
        freqSum += mag;
        if (mag > dominantMag) {
            dominantMag = mag;
            dominantBin = i;
        }
        weightedSum += i * mag;
        totalMag += mag;
    }

    const avgFrequency = freqSum / freqData.length;
    const spectralCentroid = totalMag > 0 ? weightedSum / totalMag : 0;

    // Convert dominant bin to Hz
    const sampleRate = analyser.context.sampleRate;
    const binWidth = sampleRate / analyser.fftSize;
    const dominantFrequencyHz = Math.round(dominantBin * binWidth);

    return {
        volumeRms: Math.round(volumeRms * 1000) / 1000,
        avgFrequency: Math.round(avgFrequency * 10) / 10,
        dominantBin,
        dominantFrequencyHz,
        spectralCentroid: Math.round(spectralCentroid * 10) / 10,
    };
}

// ──────────────────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────────────────

/**
 * React hook for real-time speech recognition + audio feature extraction.
 *
 * @param analyserRef — Ref to the Web Audio AnalyserNode from the voice panel
 */
export function useSpeechRecognition(
    analyserRef: React.RefObject<AnalyserNode | null>,
): UseSpeechRecognitionReturn {
    // Check browser support
    const isSupported = typeof window !== 'undefined' && (
        'SpeechRecognition' in window || 'webkitSpeechRecognition' in window
    );

    const [isRunning, setIsRunning] = useState(false);
    const [interimTranscript, setInterimTranscript] = useState('');
    const [phrases, setPhrases] = useState<RecognizedPhrase[]>([]);
    const [audioFeatures, setAudioFeatures] = useState<AudioFeatures | null>(null);
    const [challenge, setChallenge] = useState<ChallengeState | null>(null);
    const [error, setError] = useState<string | null>(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognitionRef = useRef<any>(null);
    const audioIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const challengeRef = useRef<ChallengeState | null>(null);

    /** Update challenge match status when new phrases come in */
    const checkChallenge = useCallback((transcript: string) => {
        const currentChallenge = challengeRef.current;
        if (!currentChallenge) return;
        const similarity = wordSimilarity(transcript, currentChallenge.phrase);
        const matched = similarity >= 0.8; // 80% word match = pass
        const updated = { ...currentChallenge, matched, similarity };
        challengeRef.current = updated;
        setChallenge(updated);
    }, []);

    const start = useCallback(() => {
        if (!isSupported) {
            setError('Speech Recognition requires Chrome or Edge.');
            return;
        }

        try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const recognition: any = new SpeechRecognitionCtor();

            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = 'en-US';
            recognition.maxAlternatives = 1;

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            recognition.onresult = (event: any) => {
                let interim = '';
                const newPhrases: RecognizedPhrase[] = [];

                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const result = event.results[i]!;
                    const transcript = result[0]!.transcript;

                    if (result.isFinal) {
                        newPhrases.push({
                            text: transcript.trim(),
                            confidence: result[0]!.confidence,
                            timestamp: Date.now(),
                        });
                    } else {
                        interim += transcript;
                    }
                }

                setInterimTranscript(interim);

                if (newPhrases.length > 0) {
                    setPhrases((prev) => {
                        const updated = [...prev, ...newPhrases];
                        // Check challenge against full transcript via ref
                        // (avoids stale closure over challenge state)
                        const fullText = updated.map((p) => p.text).join(' ');
                        checkChallenge(fullText);
                        return updated;
                    });
                }
            };

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            recognition.onerror = (event: any) => {
                if (event.error !== 'no-speech' && event.error !== 'aborted') {
                    setError(`Speech recognition error: ${event.error}`);
                }
            };

            recognition.onend = () => {
                // Restart if still supposed to be running (browser auto-stops after silence)
                if (recognitionRef.current) {
                    try { recognition.start(); } catch { /* already started */ }
                }
            };

            recognition.start();
            recognitionRef.current = recognition;
            setIsRunning(true);
            setError(null);
            setPhrases([]);
            setInterimTranscript('');

            // Start audio feature extraction loop (10 Hz)
            audioIntervalRef.current = setInterval(() => {
                if (analyserRef.current) {
                    setAudioFeatures(extractAudioFeatures(analyserRef.current));
                }
            }, 100);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to start speech recognition');
        }
    }, [isSupported, analyserRef, checkChallenge]);

    const stop = useCallback(() => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
            recognitionRef.current = null;
        }
        if (audioIntervalRef.current) {
            clearInterval(audioIntervalRef.current);
            audioIntervalRef.current = null;
        }
        setIsRunning(false);
        setAudioFeatures(null);
    }, []);

    const newChallenge = useCallback(() => {
        const phrase = CHALLENGE_PHRASES[Math.floor(Math.random() * CHALLENGE_PHRASES.length)]!;
        const state: ChallengeState = { phrase, matched: null, similarity: 0 };
        challengeRef.current = state;
        setChallenge(state);
        setPhrases([]);
        setInterimTranscript('');
    }, []);

    const clearChallenge = useCallback(() => {
        challengeRef.current = null;
        setChallenge(null);
    }, []);

    // Cleanup on unmount — stop recognition and audio feature interval so the
    // browser releases the microphone. Without this, the SpeechRecognition
    // instance survives component unmount and its onend handler keeps
    // restarting it, leaving the mic indicator on indefinitely.
    useEffect(() => {
        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
                recognitionRef.current = null;
            }
            if (audioIntervalRef.current) {
                clearInterval(audioIntervalRef.current);
                audioIntervalRef.current = null;
            }
        };
    }, []);

    const fullTranscript = phrases.map((p) => p.text).join(' ');

    return {
        isSupported,
        isRunning,
        interimTranscript,
        phrases,
        fullTranscript,
        audioFeatures,
        challenge,
        error,
        start,
        stop,
        newChallenge,
        clearChallenge,
    };
}
