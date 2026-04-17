'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface AudioFeatures {
    volumeRms: number;
    avgFrequency: number;
    dominantBin: number;
    dominantFrequencyHz: number;
    spectralCentroid: number;
}

export interface RecognizedPhrase {
    text: string;
    confidence: number;
    timestamp: number;
}

export interface ChallengeState {
    phrase: string;
    matched: boolean | null;
    similarity: number;
}

export interface UseSpeechRecognitionReturn {
    isSupported: boolean;
    isRunning: boolean;
    interimTranscript: string;
    phrases: RecognizedPhrase[];
    fullTranscript: string;
    audioFeatures: AudioFeatures | null;
    challenge: ChallengeState | null;
    error: string | null;
    start: () => void;
    stop: () => void;
    setTargetPhrase: (phrase: string) => void;
    clearChallenge: () => void;
}

function wordSimilarity(a: string, b: string): number {
    const wordsA = a.toLowerCase().trim().split(/\s+/);
    const wordsB = b.toLowerCase().trim().split(/\s+/);
    if (wordsA.length === 0 || wordsB.length === 0) return 0;

    let matches = 0;
    for (const word of wordsA) {
        if (wordsB.includes(word)) matches++;
    }
    return matches / Math.max(wordsA.length, wordsB.length);
}

function extractAudioFeatures(analyser: AnalyserNode): AudioFeatures {
    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const timeData = new Uint8Array(analyser.fftSize);

    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeData);

    let rmsSum = 0;
    for (let i = 0; i < timeData.length; i++) {
        const val = (timeData[i]! - 128) / 128;
        rmsSum += val * val;
    }
    const volumeRms = Math.sqrt(rmsSum / timeData.length);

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

export function useSpeechRecognition(
    analyserRef: React.RefObject<AnalyserNode | null>,
): UseSpeechRecognitionReturn {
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

    const checkChallenge = useCallback((transcript: string) => {
        const currentChallenge = challengeRef.current;
        if (!currentChallenge) return;
        const similarity = wordSimilarity(transcript, currentChallenge.phrase);
        const matched = similarity >= 0.8;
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

    const setTargetPhrase = useCallback((phrase: string) => {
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
    // browser releases the microphone.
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
        setTargetPhrase,
        clearChallenge,
    };
}
