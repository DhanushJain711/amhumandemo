'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, clearToken, getToken, storeToken } from '@/lib/api';
import { fetchCurrentFeedUser, type FeedUser } from '@/lib/feed-api';
import { getHandleFromToken, getJwtExpiryTimestamp, isJwtExpired } from '@/lib/feed-helpers';

export type FeedSessionStatus = 'checking' | 'authenticated' | 'anonymous' | 'expired';

export function useFeedSession() {
    const [status, setStatus] = useState<FeedSessionStatus>('checking');
    const [profile, setProfile] = useState<FeedUser | null>(null);
    const [lastKnownHandle, setLastKnownHandle] = useState<string>('');
    const [ready, setReady] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);
    const expiryTimerRef = useRef<number | null>(null);

    const clearExpiryTimer = useCallback(() => {
        if (expiryTimerRef.current !== null) {
            window.clearTimeout(expiryTimerRef.current);
            expiryTimerRef.current = null;
        }
    }, []);

    const markExpired = useCallback((token: string | null) => {
        clearExpiryTimer();
        clearToken();
        setLastKnownHandle((currentValue) => getHandleFromToken(token) ?? currentValue);
        setStatus('expired');
    }, [clearExpiryTimer]);

    const loadSession = useCallback(async () => {
        const token = getToken();
        const tokenHandle = getHandleFromToken(token);

        if (tokenHandle) {
            setLastKnownHandle(tokenHandle);
        }

        if (!token) {
            clearExpiryTimer();
            setProfile(null);
            setStatus('anonymous');
            setReady(true);
            return;
        }

        if (isJwtExpired(token)) {
            clearExpiryTimer();
            clearToken();
            setProfile(null);
            setStatus('expired');
            setReady(true);
            return;
        }

        setStatus('checking');

        try {
            const currentUser = await fetchCurrentFeedUser();
            setProfile(currentUser);
            setLastKnownHandle(currentUser.handle);
            setStatus('authenticated');
        } catch (sessionError) {
            setProfile(null);

            if (sessionError instanceof ApiError && sessionError.status === 401) {
                clearToken();
                setStatus('expired');
            } else {
                setStatus('anonymous');
            }
        } finally {
            setReady(true);
        }
    }, [clearExpiryTimer]);

    useEffect(() => {
        void loadSession();

        return () => {
            clearExpiryTimer();
        };
    }, [clearExpiryTimer, loadSession, reloadKey]);

    useEffect(() => {
        clearExpiryTimer();

        if (status !== 'authenticated') {
            return;
        }

        const token = getToken();
        const expiryTimestamp = getJwtExpiryTimestamp(token);

        if (!expiryTimestamp) {
            markExpired(token);
            return;
        }

        const timeoutMs = expiryTimestamp - Date.now();
        if (timeoutMs <= 0) {
            markExpired(token);
            return;
        }

        expiryTimerRef.current = window.setTimeout(() => {
            markExpired(token);
        }, timeoutMs);

        return () => {
            clearExpiryTimer();
        };
    }, [clearExpiryTimer, markExpired, status]);

    const refreshSession = useCallback(() => {
        setReady(false);
        setReloadKey((value) => value + 1);
    }, []);

    const acceptLogin = useCallback((payload: { token: string; user: FeedUser }) => {
        storeToken(payload.token);
        setProfile(payload.user);
        setLastKnownHandle(payload.user.handle);
        setStatus('authenticated');
        setReady(true);
        setReloadKey((value) => value + 1);
    }, []);

    const expireSession = useCallback(() => {
        markExpired(getToken());
    }, [markExpired]);

    const logout = useCallback(() => {
        clearExpiryTimer();
        clearToken();
        setProfile(null);
        setStatus('anonymous');
        setReady(true);
    }, [clearExpiryTimer]);

    return {
        acceptLogin,
        expireSession,
        isAuthenticated: status === 'authenticated',
        isExpired: status === 'expired',
        lastKnownHandle: profile?.handle ?? lastKnownHandle,
        logout,
        profile,
        ready,
        refreshSession,
        status,
    };
}
