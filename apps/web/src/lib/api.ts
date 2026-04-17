/**
 * API Client for communicating with the AmHuman Express API.
 * Reads base URL from NEXT_PUBLIC_API_URL env var.
 *
 * Token priority:
 * 1. Supabase session access_token (set after login via AuthProvider)
 * 2. Custom JWT from claim flow (amhuman_jwt in localStorage)
 */

import { createClient } from '@/lib/supabase';
import { getApiBaseUrl } from '@/lib/api-base-url';

const BASE_URL = getApiBaseUrl();

export class ApiError extends Error {
    status: number;
    data: unknown;

    constructor(message: string, status: number, data?: unknown) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.data = data;
    }
}

/**
 * Get the best available auth token.
 * Prefers the Supabase session token (always fresh), falls back to custom JWT.
 */
async function getActiveToken(): Promise<string | null> {
    if (typeof window === 'undefined') return null;

    // Try Supabase session first (most reliable — auto-refreshes)
    try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
            return session.access_token;
        }
    } catch {
        // Supabase not available, fall through
    }

    // Fall back to custom JWT (from claim flow registration)
    return localStorage.getItem('amhuman_jwt');
}

async function getAuthHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};
    const token = await getActiveToken();
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
}

async function handleResponse<T>(response: Response): Promise<T> {
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const message =
            (data as { error?: string }).error ||
            (data as { message?: string }).message ||
            `Request failed with status ${response.status}`;
        throw new ApiError(message, response.status, data);
    }

    return data as T;
}

async function buildRequestInit(method: string, body?: unknown): Promise<RequestInit> {
    const headers = await getAuthHeaders();
    let payload: BodyInit | undefined;

    if (body instanceof FormData) {
        payload = body;
    } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
    }

    return {
        method,
        headers,
        body: payload,
    };
}

export const apiClient = {
    async get<T = unknown>(path: string): Promise<T> {
        const response = await fetch(`${BASE_URL}${path}`, {
            method: 'GET',
            headers: await getAuthHeaders(),
        });
        return handleResponse<T>(response);
    },

    async post<T = unknown>(path: string, body?: unknown): Promise<T> {
        const response = await fetch(`${BASE_URL}${path}`, await buildRequestInit('POST', body));
        return handleResponse<T>(response);
    },

    async put<T = unknown>(path: string, body?: unknown): Promise<T> {
        const response = await fetch(`${BASE_URL}${path}`, await buildRequestInit('PUT', body));
        return handleResponse<T>(response);
    },

    async delete<T = unknown>(path: string): Promise<T> {
        const response = await fetch(`${BASE_URL}${path}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
        });
        return handleResponse<T>(response);
    },
};

/** Store JWT in localStorage (used by claim flow) */
export function storeToken(token: string): void {
    if (typeof window !== 'undefined') {
        localStorage.setItem('amhuman_jwt', token);
    }
}

/** Retrieve JWT from localStorage */
export function getToken(): string | null {
    if (typeof window !== 'undefined') {
        return localStorage.getItem('amhuman_jwt');
    }
    return null;
}

/** Clear JWT from localStorage */
export function clearToken(): void {
    if (typeof window !== 'undefined') {
        localStorage.removeItem('amhuman_jwt');
    }
}
