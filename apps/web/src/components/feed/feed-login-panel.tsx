'use client';

import { Button, Card, Logo } from '@amhuman/ui';
import { Loader2, Smartphone } from 'lucide-react';
import type { FeedUser } from '@/lib/feed-api';
import { useLoginPing } from '@/lib/use-login-ping';

interface FeedLoginPanelProps {
    defaultHandle?: string;
    title: string;
    subtitle: string;
    submitLabel?: string;
    onSuccess?: (payload: { token: string; user: FeedUser }) => void | Promise<void>;
    inline?: boolean;
}

export function FeedLoginPanel({
    defaultHandle,
    inline = false,
    onSuccess,
    submitLabel = 'Sign in',
    subtitle,
    title,
}: FeedLoginPanelProps) {
    const {
        error,
        handle,
        isBusy,
        phase,
        reset,
        setHandle,
        submitLogin,
        waitingMessage,
    } = useLoginPing({
        defaultHandle,
        onSuccess,
    });

    const isWaiting = phase === 'waiting' || phase === 'finalizing';

    return (
        <Card padding={inline ? 'md' : 'lg'} className={inline ? 'rounded-[1.75rem]' : 'rounded-[2rem]'}>
            {!inline && (
                <div className="mb-6">
                    <Logo size="md" />
                </div>
            )}

            <span className="app-pill">{inline ? 'Session Check' : 'Social Feed Login'}</span>
            <h1 className="mt-5 font-heading text-3xl font-semibold tracking-tight text-ink">{title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{subtitle}</p>

            <div className="mt-8 space-y-4">
                <div>
                    <label className="mb-2 block font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
                        Handle
                    </label>
                    <input
                        value={handle}
                        onChange={(event) => setHandle(event.target.value)}
                        placeholder="your_handle"
                        autoCapitalize="none"
                        autoComplete="username"
                        className="app-input w-full font-mono"
                        disabled={isWaiting}
                    />
                </div>

                {isWaiting && (
                    <div className="rounded-[1.25rem] border border-sky-200 bg-sky-50 px-4 py-4 text-sm text-sky-900">
                        <div className="flex items-center gap-3">
                            {phase === 'finalizing' ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Smartphone className="h-4 w-4" />
                            )}
                            <span>{waitingMessage}</span>
                        </div>
                    </div>
                )}

                {error && (
                    <div className="rounded-[1.25rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {error}
                    </div>
                )}

                <div className="flex gap-3">
                    <Button
                        type="button"
                        variant="primary"
                        size="lg"
                        className="flex-1"
                        onClick={() => {
                            void submitLogin();
                        }}
                        disabled={isBusy}
                    >
                        {phase === 'submitting' ? 'Starting ping...' : phase === 'finalizing' ? 'Finalizing...' : submitLabel}
                    </Button>

                    {(phase === 'error' || phase === 'success') && (
                        <Button type="button" variant="secondary" size="lg" onClick={reset}>
                            Reset
                        </Button>
                    )}
                </div>
            </div>
        </Card>
    );
}
