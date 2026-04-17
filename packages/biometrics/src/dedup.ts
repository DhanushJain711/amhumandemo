import { BIOMETRIC_THRESHOLDS } from '@amhuman/shared';
import { compareLSH } from './hashing';

const BINARY_HASH_REGEX = /^[01]+$/;

const {
    DEDUP_COMPOSITE_MIN = 0.78,
    DEDUP_FACE_FLOOR = 0.65,
    DEDUP_VOICE_FLOOR = 0.65,
    DEDUP_SUSPICIOUS_MIN = 0.70,
    FACE_DEDUP_WEIGHT = 0.6,
    VOICE_DEDUP_WEIGHT = 0.4,
} = BIOMETRIC_THRESHOLDS as {
    DEDUP_COMPOSITE_MIN?: number;
    DEDUP_FACE_FLOOR?: number;
    DEDUP_VOICE_FLOOR?: number;
    DEDUP_SUSPICIOUS_MIN?: number;
    FACE_DEDUP_WEIGHT?: number;
    VOICE_DEDUP_WEIGHT?: number;
};

export interface DedupEntry {
    userId: string;
    faceLSH: string;
    voiceLSH: string;
}

export interface DeduplicationResult {
    isDuplicate: boolean;
    isSuspicious: boolean;
    matchedUserId: string | null;
    faceSimilarity: number | null;
    voiceSimilarity: number | null;
    compositeSimilarity: number;
    details: string;
}

// TODO: Replace linear scan with LSH bucket lookup when user count exceeds ~10K.
// Current O(N) scan is fine for the 500-user pilot — 128-bit Hamming distance is fast.
export function checkDuplicate(
    newHashes: { faceLSH: string; voiceLSH: string },
    existingEntries: DedupEntry[],
): DeduplicationResult {
    const faceReference = newHashes.faceLSH;
    const voiceReference = newHashes.voiceLSH;

    const faceReferenceLength = faceReference.length;
    const voiceReferenceLength = voiceReference.length;
    const faceReferenceValid = BINARY_HASH_REGEX.test(faceReference);
    const voiceReferenceValid = BINARY_HASH_REGEX.test(voiceReference);

    if (!faceReferenceValid || !voiceReferenceValid) {
        return {
            isDuplicate: false,
            isSuspicious: false,
            matchedUserId: null,
            faceSimilarity: null,
            voiceSimilarity: null,
            compositeSimilarity: 0,
            details: 'New LSH hashes are not in a comparable format.',
        };
    }

    let closestEntry: DedupEntry | null = null;
    let closestFaceSim = 0;
    let closestVoiceSim = 0;
    let highestComposite = 0;

    for (const entry of existingEntries) {
        if (
            !BINARY_HASH_REGEX.test(entry.faceLSH) ||
            !BINARY_HASH_REGEX.test(entry.voiceLSH) ||
            entry.faceLSH.length !== faceReferenceLength ||
            entry.voiceLSH.length !== voiceReferenceLength
        ) {
            continue;
        }

        const { similarity: faceSimilarity } = compareLSH(newHashes.faceLSH, entry.faceLSH);
        const { similarity: voiceSimilarity } = compareLSH(newHashes.voiceLSH, entry.voiceLSH);
        const compositeSimilarity =
            faceSimilarity * FACE_DEDUP_WEIGHT + voiceSimilarity * VOICE_DEDUP_WEIGHT;

        if (compositeSimilarity > highestComposite) {
            highestComposite = compositeSimilarity;
            closestFaceSim = faceSimilarity;
            closestVoiceSim = voiceSimilarity;
            closestEntry = entry;
        }
    }

    if (!closestEntry) {
        return {
            isDuplicate: false,
            isSuspicious: false,
            matchedUserId: null,
            faceSimilarity: null,
            voiceSimilarity: null,
            compositeSimilarity: 0,
            details: 'No duplicates detected.',
        };
    }

    const aboveFaceFloor = closestFaceSim >= DEDUP_FACE_FLOOR;
    const aboveVoiceFloor = closestVoiceSim >= DEDUP_VOICE_FLOOR;
    const bothAboveFloors = aboveFaceFloor && aboveVoiceFloor;

    const isDuplicate = highestComposite >= DEDUP_COMPOSITE_MIN && bothAboveFloors;

    const isSuspicious = !isDuplicate
        && highestComposite >= DEDUP_SUSPICIOUS_MIN
        && bothAboveFloors;

    const details = isDuplicate
        ? `Duplicate detected: composite ${highestComposite.toFixed(4)} (face ${closestFaceSim.toFixed(4)}, voice ${closestVoiceSim.toFixed(4)})`
        : `Closest match: composite ${highestComposite.toFixed(4)} (face ${closestFaceSim.toFixed(4)}, voice ${closestVoiceSim.toFixed(4)})`;

    return {
        isDuplicate,
        isSuspicious,
        matchedUserId: closestEntry.userId,
        faceSimilarity: closestFaceSim,
        voiceSimilarity: closestVoiceSim,
        compositeSimilarity: highestComposite,
        details,
    };
}
