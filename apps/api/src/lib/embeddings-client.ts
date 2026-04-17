import { biometricEmbeddingResponseSchema } from '@amhuman/shared';

export interface EmbeddingServicePayload {
    buffer: Buffer;
    filename: string;
    contentType: string;
}

interface EmbeddingServiceResponse {
    embedding: number[];
    dimensions: number;
    model: string;
}

export class EmbeddingsServiceError extends Error {
    public readonly statusCode: number;

    constructor(message: string, statusCode: number) {
        super(message);
        this.statusCode = statusCode;
        Object.setPrototypeOf(this, EmbeddingsServiceError.prototype);
    }
}

const DEFAULT_TIMEOUT_MS = parseInt(process.env.EMBEDDINGS_TIMEOUT_MS ?? '30000', 10);
const DEFAULT_SERVICE_URL = 'http://localhost:5050';
const RETRY_DELAY_MS = 2000;

function getEmbeddingsServiceUrl(): string {
    return process.env.EMBEDDINGS_SERVICE_URL ?? DEFAULT_SERVICE_URL;
}

function getAuthHeaders(): Record<string, string> {
    const apiKey = process.env.EMBEDDINGS_API_KEY;
    return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

function joinUrl(base: string, path: string): string {
    return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

async function parseErrorMessage(response: Response): Promise<string> {
    try {
        const data = await response.json() as { detail?: unknown; error?: unknown; message?: unknown };
        if (typeof data.detail === 'string') return data.detail;
        if (typeof data.error === 'string') return data.error;
        if (typeof data.message === 'string') return data.message;
    } catch {
        // Ignore parse failures and fall back to status text.
    }
    return response.statusText || 'Embedding service request failed';
}

async function attemptFetch(url: string, formData: FormData): Promise<Response> {
    return fetch(url, {
        method: 'POST',
        body: formData,
        headers: getAuthHeaders(),
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });
}

async function postEmbedding(path: string, payload: EmbeddingServicePayload): Promise<EmbeddingServiceResponse> {
    const formData = new FormData();
    const blob = new Blob([payload.buffer], { type: payload.contentType });
    formData.append('file', blob, payload.filename);

    const url = joinUrl(getEmbeddingsServiceUrl(), path);
    let response: Response;
    try {
        response = await attemptFetch(url, formData);
    } catch {
        // Single retry after delay — handles cold starts on containerized deploys
        try {
            await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
            response = await attemptFetch(url, formData);
        } catch {
            const unavailableMessage = 'Embeddings service is unavailable. For local development rerun `pnpm dev` or start `python3 services/embeddings/scripts/run-local.py` manually.';
            throw new EmbeddingsServiceError(unavailableMessage, 502);
        }
    }

    if (!response.ok) {
        const message = await parseErrorMessage(response);
        throw new EmbeddingsServiceError(message, response.status);
    }

    let data: Partial<EmbeddingServiceResponse>;
    try {
        data = await response.json() as Partial<EmbeddingServiceResponse>;
    } catch {
        throw new EmbeddingsServiceError('Invalid JSON from embeddings service', 502);
    }
    if (!Array.isArray(data.embedding) || typeof data.dimensions !== 'number' || typeof data.model !== 'string') {
        throw new EmbeddingsServiceError('Invalid response from embeddings service', 502);
    }

    return {
        embedding: data.embedding,
        dimensions: data.dimensions,
        model: data.model,
    };
}

export async function fetchFaceEmbedding(payload: EmbeddingServicePayload): Promise<EmbeddingServiceResponse> {
    return postEmbedding('/embed/face', payload);
}

export async function fetchVoiceEmbedding(payload: EmbeddingServicePayload): Promise<EmbeddingServiceResponse> {
    return postEmbedding('/embed/voice', payload);
}

export function buildBiometricEmbedResponse(input: {
    faceEmbedding: number[];
    faceDimensions: number;
    faceModel: string;
    voiceEmbedding: number[];
    voiceDimensions: number;
    voiceModel: string;
}) {
    return biometricEmbeddingResponseSchema.parse(input);
}
