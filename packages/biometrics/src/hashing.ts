import { createHash, randomBytes } from 'crypto';

const LSH_SEED = 0x48756D616E;
const HYPERPLANE_CACHE: Map<number, number[][]> = new Map();
const DEFAULT_NUM_BITS = 128;

const UINT32_MAX = 0xffffffff;
const BASE_SEED = Number((BigInt(LSH_SEED) & BigInt(UINT32_MAX)));

function mulberry32(seed: number): () => number {
    let t = seed >>> 0;
    return () => {
        t += 0x6d2b79f5;
        let x = t;
        x = Math.imul(x ^ (x >>> 15), x | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

function boxMuller(rng: () => number): number {
    let u = 0;
    let v = 0;
    while (u === 0) {
        u = rng();
    }
    while (v === 0) {
        v = rng();
    }
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function deriveSeed(dimension: number): number {
    const mixed = (BASE_SEED ^ Math.imul(dimension, 0x9e3779b9)) >>> 0;
    return mixed === 0 ? 1 : mixed;
}

function getHyperplanes(dimension: number, numBits: number): number[][] {
    const cached = HYPERPLANE_CACHE.get(dimension);
    if (cached && cached.length === numBits) {
        return cached;
    }

    const rng = mulberry32(deriveSeed(dimension));
    const hyperplanes: number[][] = [];

    for (let i = 0; i < numBits; i += 1) {
        const vector: number[] = new Array(dimension);
        let normSquared = 0;

        for (let j = 0; j < dimension; j += 1) {
            const value = boxMuller(rng);
            vector[j] = value;
            normSquared += value * value;
        }

        const norm = normSquared === 0 ? 1 : Math.sqrt(normSquared);
        hyperplanes.push(vector.map((value) => value / norm));
    }

    HYPERPLANE_CACHE.set(dimension, hyperplanes);
    return hyperplanes;
}

export function hashEmbedding(
    embedding: number[],
    salt?: string,
): { hash: string; salt: string } {
    const usedSalt = salt ?? randomBytes(16).toString('hex');
    return {
        hash: hashEmbeddingSHA256(embedding, usedSalt),
        salt: usedSalt,
    };
}

export function hashEmbeddingSHA256(embedding: number[], salt: string): string {
    const data = salt + JSON.stringify(embedding);
    return createHash('sha256').update(data).digest('hex');
}

export function computeLSH(embedding: number[], numBits: number = DEFAULT_NUM_BITS): string {
    if (embedding.length === 0) {
        throw new Error('Embedding must contain at least one dimension.');
    }

    const hyperplanes = getHyperplanes(embedding.length, numBits);
    let bits = '';

    for (let i = 0; i < hyperplanes.length; i += 1) {
        const plane = hyperplanes[i];
        if (!plane) {
            throw new Error('Hyperplane cache returned an invalid vector.');
        }
        let dot = 0;
        for (let j = 0; j < embedding.length; j += 1) {
            const weight = plane[j];
            if (typeof weight !== 'number') {
                throw new Error('Hyperplane vector is missing a component.');
            }
            const component = embedding[j];
            if (typeof component !== 'number') {
                throw new Error('Embedding vector is missing a component.');
            }
            dot += weight * component;
        }
        bits += dot >= 0 ? '1' : '0';
    }

    return bits;
}

export function compareLSH(hash1: string, hash2: string): { distance: number; similarity: number } {
    if (hash1.length !== hash2.length) {
        throw new Error('Cannot compare LSH hashes of different lengths.');
    }

    let distance = 0;
    for (let i = 0; i < hash1.length; i += 1) {
        if (hash1[i] !== hash2[i]) {
            distance += 1;
        }
    }

    const similarity = 1 - distance / hash1.length;
    return { distance, similarity };
}

export function combineModalityHashes(hashes: {
    faceHash?: string;
    voiceHash?: string;
    palmHash?: string;
}): string {
    const combined = [hashes.faceHash ?? '', hashes.voiceHash ?? '', hashes.palmHash ?? ''].join('|');
    return createHash('sha256').update(combined).digest('hex');
}

export function getHyperplaneCacheSize(): number {
    return HYPERPLANE_CACHE.size;
}

export function getHyperplaneCacheDimensions(): number[] {
    return Array.from(HYPERPLANE_CACHE.keys());
}
