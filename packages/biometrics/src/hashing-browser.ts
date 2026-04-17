const HEX_ALPHABET = '0123456789abcdef';

type SubtleCryptoLike = {
    digest(algorithm: string, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer>;
};

type CryptoLike = {
    subtle: SubtleCryptoLike;
    getRandomValues<T extends ArrayBufferView>(array: T): T;
};

type TextEncoderLike = {
    encode(input?: string): Uint8Array;
};

function ensureCrypto(): CryptoLike {
    if (typeof globalThis === 'undefined') {
        throw new Error('Web Crypto API is not available in this environment.');
    }
    const { crypto } = globalThis as { crypto?: CryptoLike };
    if (!crypto || !crypto.subtle) {
        throw new Error('Web Crypto API is not available in this environment.');
    }
    return crypto;
}

function getTextEncoder(): TextEncoderLike {
    const ctor = (globalThis as { TextEncoder?: new () => TextEncoderLike }).TextEncoder;
    if (!ctor) {
        throw new Error('TextEncoder is not available in this environment.');
    }
    return new ctor();
}

function bufferToHex(buffer: ArrayBuffer): string {
    const view = new Uint8Array(buffer);
    let hex = '';
    for (let i = 0; i < view.length; i += 1) {
        const byte = view[i]!;
        hex += HEX_ALPHABET[(byte >> 4) & 0xf]!;
        hex += HEX_ALPHABET[byte & 0xf]!;
    }
    return hex;
}

function randomSalt(bytes = 16): string {
    const cryptoRef = ensureCrypto();
    const data = new Uint8Array(bytes);
    cryptoRef.getRandomValues(data);
    return bufferToHex(data.buffer);
}

export async function hashEmbeddingClient(
    embedding: number[],
    salt?: string,
): Promise<{ hash: string; salt: string }> {
    const cryptoRef = ensureCrypto();
    const usedSalt = salt ?? randomSalt(16);
    const payload = JSON.stringify(embedding) + usedSalt;
    const encoder = getTextEncoder();
    const digest = await cryptoRef.subtle.digest('SHA-256', encoder.encode(payload));
    return { hash: bufferToHex(digest), salt: usedSalt };
}

export async function computeLSHClient(
    embedding: number[],
    numBuckets = 256,
): Promise<string> {
    if (numBuckets <= 0) {
        throw new Error('numBuckets must be greater than zero.');
    }
    const cryptoRef = ensureCrypto();
    const quantized = embedding.map((value) => Math.round(value * 100) / 100);
    const encoder = getTextEncoder();
    const digest = await cryptoRef.subtle.digest('SHA-256', encoder.encode(JSON.stringify(quantized)));
    const hashHex = bufferToHex(digest);
    const bucketNum = parseInt(hashHex.slice(0, 8), 16) % numBuckets;
    return `lsh_${bucketNum.toString().padStart(4, '0')}`;
}

export function generateSaltClient(bytes = 16): string {
    return randomSalt(bytes);
}
