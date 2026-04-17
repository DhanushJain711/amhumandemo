import { createClient } from '@/lib/supabase';
import { getApiBaseUrl } from '@/lib/api-base-url';
import { ApiError, getToken } from '@/lib/api';
import type { ChallengeVerifyRequestInput } from '@amhuman/shared';

const API_BASE_URL = getApiBaseUrl();

interface ApiResponseEnvelope<T> {
    success: boolean;
    data?: T;
    error?: string;
    message?: string;
}

export interface ServerChallenge {
    id: string;
    type: string;
    instruction: string;
    timeLimitSeconds: number;
    targetPhrase?: string;
    proximityThreshold?: number;
    detectionParams?: Record<string, unknown>;
}

export interface CreateSessionResponse {
    sessionId: string;
    expiresAt: string;
    challenges: ServerChallenge[];
}

interface LivenessVerdict {
    challengesPassed: number;
    challengeThresholdMet: boolean;
    livenessScore: number;
    livenessThresholdMet: boolean;
    integrityScore: number;
    integrityPassed: boolean;
}

interface FailedChallengeStep {
    challengeId: string;
    reason: string;
    confidence?: number;
}

export interface VerifyVerdictResponse {
    sessionId: string;
    passed: boolean;
    verdict: LivenessVerdict;
    failureReason?: string;
    failedSteps?: FailedChallengeStep[];
    marginNotes?: string;
}

type BinaryPayload = Blob | File;

const VOICE_UPLOAD_MIME_TO_EXTENSION = new Map<string, string>([
    ['audio/webm', 'webm'],
    ['video/webm', 'webm'],
    ['audio/ogg', 'ogg'],
    ['application/ogg', 'ogg'],
    ['audio/wav', 'wav'],
    ['audio/x-wav', 'wav'],
    ['audio/mp4', 'mp4'],
    ['video/mp4', 'mp4'],
    ['audio/mpeg', 'mp3'],
]);

function normalizeMimeType(value: string | undefined | null): string {
    if (!value) return '';
    const base = value.split(';', 1)[0] ?? value;
    return base.trim().toLowerCase();
}

function createVoiceUploadFile(payload: BinaryPayload): File {
    const normalizedMimeType = normalizeMimeType(payload.type);
    const resolvedMimeType = VOICE_UPLOAD_MIME_TO_EXTENSION.has(normalizedMimeType)
        ? normalizedMimeType
        : 'audio/webm';
    const extension = VOICE_UPLOAD_MIME_TO_EXTENSION.get(resolvedMimeType) ?? 'webm';

    if (payload instanceof File) {
        const existingExtension = payload.name.split('.').pop()?.toLowerCase() ?? '';
        if (existingExtension === extension && normalizeMimeType(payload.type) === resolvedMimeType) {
            return payload;
        }
    }
    return new File([payload], `voice.${extension}`, { type: resolvedMimeType });
}

export interface EnrollmentParams {
    livenessSessionId: string;
    faceImages: BinaryPayload[];
    voiceAudio: BinaryPayload;
}

export interface EnrollmentResponse {
    enrolledAt: string;
    claimReady: boolean;
}

export interface ClaimStartResponse {
    token: string;
}

export interface ClaimCompleteParams {
    handle: string;
    email: string;
    password: string;
}

export interface ClaimCompleteResponse {
    user: {
        id: string;
        handle: string;
        email: string | null;
        humanSince: string;
        isVerified: boolean;
    };
    token: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isApiResponseEnvelope<T>(payload: unknown): payload is ApiResponseEnvelope<T> {
    return isRecord(payload) && typeof payload.success === 'boolean';
}

function extractErrorMessage(payload: unknown, fallback: string): string {
    if (isRecord(payload)) {
        const message = payload.message;
        const error = payload.error;
        if (typeof message === 'string' && message.trim().length > 0) {
            return message;
        }
        if (typeof error === 'string' && error.trim().length > 0) {
            return error;
        }
    }
    if (typeof payload === 'string' && payload.trim().length > 0) {
        const normalized = payload.trim().toLowerCase();
        if (normalized.startsWith('<!doctype html') || normalized.startsWith('<html') || normalized.includes('<body')) {
            return fallback;
        }
        return payload;
    }
    return fallback;
}

async function parseResponsePayload(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) {
        return null;
    }
    try {
        return JSON.parse(text) as unknown;
    } catch {
        return text;
    }
}

async function handleApiResponse<T>(response: Response): Promise<T> {
    const payload = await parseResponsePayload(response);
    if (!response.ok) {
        const message = extractErrorMessage(payload, `Request failed with status ${response.status}`);
        throw new ApiError(message, response.status, payload);
    }
    if (isApiResponseEnvelope<T>(payload)) {
        if (!payload.success) {
            const message = extractErrorMessage(payload, 'Request failed');
            throw new ApiError(message, response.status, payload);
        }
        if ('data' in payload && payload.data !== undefined) {
            return payload.data as T;
        }
        throw new ApiError('Server returned success but no data', response.status, payload);
    }
    return payload as T;
}

async function getAuthToken(): Promise<string | null> {
    if (typeof window === 'undefined') {
        return null;
    }
    const localToken = getToken();
    if (localToken) {
        return localToken;
    }
    try {
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
            return data.session.access_token;
        }
    } catch {
        // Ignore Supabase errors; fall back to stored token.
    }
    return null;
}

// Default timeout for API calls (45s — allows for Render free-tier cold starts)
const DEFAULT_TIMEOUT_MS = 45_000;

async function fetchWithAuth(path: string, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
    const token = await getAuthToken();
    const headers = new Headers(init.headers ?? {});
    if (!headers.has('Accept')) {
        headers.set('Accept', 'application/json');
    }
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    const body = init.body ?? null;
    if (body !== null && !(body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        return await fetch(`${API_BASE_URL}${path}`, {
            ...init,
            headers,
            credentials: init.credentials ?? 'include',
            signal: init.signal ?? controller.signal,
            body,
        });
    } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
            throw new ApiError('Request timed out. The server may be starting up — please try again.', 0);
        }
        throw err;
    } finally {
        clearTimeout(timeoutId);
    }
}

export async function createLivenessSession(): Promise<CreateSessionResponse> {
    const response = await fetchWithAuth('/api/biometric/challenge', {
        method: 'POST',
        body: JSON.stringify({}),
    });
    return handleApiResponse<CreateSessionResponse>(response);
}

export async function submitLivenessVerdict(
    payload: ChallengeVerifyRequestInput,
): Promise<VerifyVerdictResponse> {
    const response = await fetchWithAuth('/api/biometric/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
    return handleApiResponse<VerifyVerdictResponse>(response);
}

export async function submitEnrollment(
    params: EnrollmentParams,
): Promise<EnrollmentResponse> {
    const formData = new FormData();
    formData.append('livenessSessionId', params.livenessSessionId);
    params.faceImages.forEach((img, i) => {
        formData.append('faceImages', img, `face-${i}.jpg`);
    });
    formData.append('voiceAudio', createVoiceUploadFile(params.voiceAudio));

    const response = await fetchWithAuth('/api/biometric/process-enrollment', {
        method: 'POST',
        body: formData,
    });

    try {
        return await handleApiResponse<EnrollmentResponse>(response);
    } catch (error) {
        if (error instanceof ApiError) {
            const data = error.data;
            const duplicateIdentity =
                error.status === 409 &&
                isRecord(data) &&
                typeof data.error === 'string' &&
                data.error === 'duplicate_identity';

            if (duplicateIdentity) {
                throw new ApiError(
                    'Another AmHuman handle already matches this biometric identity. Contact support for assistance.',
                    error.status,
                    data,
                );
            }

            if (error.status === 409) {
                throw new ApiError(
                    'This enrollment session has a conflict. Restart the claim flow and try again.',
                    error.status,
                    data,
                );
            }

            if (error.status === 422) {
                throw new ApiError(
                    'Biometric submission did not meet quality requirements. Capture clearer face and voice samples.',
                    error.status,
                    data,
                );
            }

            if (error.status === 410) {
                throw new ApiError(
                    'Liveness session expired or was already used. Restart enrollment to continue.',
                    error.status,
                    data,
                );
            }

            if (error.status === 500) {
                throw new ApiError(
                    'Biometric processing failed unexpectedly. Please retry in a moment.',
                    error.status,
                    data,
                );
            }
        }
        throw error;
    }
}

export async function startClaimSession(): Promise<ClaimStartResponse> {
    const response = await fetchWithAuth('/api/auth/claim-start', {
        method: 'POST',
        body: JSON.stringify({}),
    });
    try {
        return await handleApiResponse<ClaimStartResponse>(response);
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
            throw new ApiError(
                'Claim service is updating right now. Please retry in about a minute.',
                error.status,
                error.data,
            );
        }
        throw error;
    }
}

export async function completeClaim(params: ClaimCompleteParams): Promise<ClaimCompleteResponse> {
    const supabase = createClient();
    const { error: signUpError } = await supabase.auth.signUp({
        email: params.email,
        password: params.password,
        options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
        },
    });
    if (signUpError) {
        throw new ApiError(signUpError.message, 400);
    }

    const response = await fetchWithAuth('/api/auth/claim-complete', {
        method: 'POST',
        body: JSON.stringify({
            handle: params.handle,
            email: params.email,
        }),
    });
    return handleApiResponse<ClaimCompleteResponse>(response);
}

export async function abortClaimSession(): Promise<void> {
    const response = await fetchWithAuth('/api/auth/claim-abort', {
        method: 'POST',
        body: JSON.stringify({}),
    });

    if (response.status === 204) {
        return;
    }

    await handleApiResponse<unknown>(response);
}
