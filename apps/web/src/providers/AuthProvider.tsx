'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase';
import { clearToken } from '@/lib/api';
import { normalizeAppRole } from '@/lib/route-access';
import type { User, Session } from '@supabase/supabase-js';

interface AuthContextType {
    user: User | null;
    session: Session | null;
    loading: boolean;
    userRole: 'user' | 'vendor' | null;
    signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    session: null,
    loading: true,
    userRole: null,
    signOut: async () => { },
});

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

interface AuthProviderProps {
    children: React.ReactNode;
    initialUser?: User | null;
    initialSession?: Session | null;
}

export function AuthProvider({
    children,
    initialUser = null,
    initialSession = null,
}: AuthProviderProps): React.JSX.Element {
    const [user, setUser] = useState<User | null>(initialUser);
    const [session, setSession] = useState<Session | null>(initialSession);
    const [loading, setLoading] = useState(false);

    const supabase = createClient();

    useEffect(() => {
        let isMounted = true;

        // Get initial session
        supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
            if (!isMounted) return;
            setSession(initialSession);
            setUser(initialSession?.user ?? null);
            setLoading(false);
        });

        // Listen for auth state changes (login, logout, token refresh)
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, newSession) => {
            setSession(newSession);
            setUser(newSession?.user ?? null);
            if (typeof window !== 'undefined' && newSession?.user) {
                clearToken();
            }
            setLoading(false);
        });

        return () => {
            isMounted = false;
            subscription.unsubscribe();
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const userRole = normalizeAppRole(user?.user_metadata?.role);

    const signOut = async () => {
        await supabase.auth.signOut();
        clearToken();
        window.location.href = '/';
    };

    return (
        <AuthContext.Provider value={{ user, session, loading, userRole, signOut }}>
            {children}
        </AuthContext.Provider>
    );
}
