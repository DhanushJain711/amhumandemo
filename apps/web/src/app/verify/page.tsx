'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Card, CodeBlock } from '@amhuman/ui';
import { Loader2, RefreshCw } from 'lucide-react';

type VerificationLevel = 'ping' | 'biometric' | 'full';
type WidgetState = 'idle' | 'loading' | 'ready' | 'verified' | 'denied' | 'expired' | 'error';

interface WidgetEventData {
    requestId?: string;
    status?: string;
    error?: string;
}

interface WidgetController {
    destroy: () => void;
}

interface AmHumanWidgetOptions {
    requestId: string;
    container: HTMLElement | string;
    onVerified?: (data: WidgetEventData) => void;
    onDenied?: (data: WidgetEventData) => void;
    onExpired?: (data: WidgetEventData) => void;
    onError?: (data: WidgetEventData) => void;
    onReady?: (data: WidgetEventData) => void;
    onResize?: (height: number) => void;
}

interface AmHumanSdk {
    verify: (options: AmHumanWidgetOptions) => WidgetController;
}

declare global {
    interface Window {
        AmHuman?: AmHumanSdk;
    }
}

const LEVELS: Record<VerificationLevel, { name: string; description: string; ttl: string; useCases: string }> = {
    ping: {
        name: 'Ping',
        description: 'User taps Approve/Deny on their device. Lowest friction.',
        ttl: '90 seconds',
        useCases: 'Login confirmations, age gates, low-value actions',
    },
    biometric: {
        name: 'Biometric',
        description: 'Live face+voice+palm challenge in an embedded widget.',
        ttl: '300 seconds',
        useCases: 'Financial transactions, ticket purchases, account recovery',
    },
    full: {
        name: 'Full',
        description: 'Complete multi-modal liveness test with device attestation.',
        ttl: '600 seconds',
        useCases: 'Regulated industries, high-value transactions, identity binding',
    },
};

function getRequestSnippet(level: VerificationLevel): string {
    return `curl -X POST https://api.amhuman.org/api/verify/request \\
  -H "X-API-Key: iah_your_api_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "handle": "human_user",
    "purpose": "Checkout verification",
    "verificationLevel": "${level}"
  }'

# Response includes:
# { "data": { "requestId": "...", "verificationLevel": "${level}" } }`;
}

function getWidgetSnippet(requestId: string): string {
    return `<script src="https://amhuman.org/verify.js"></script>
<div id="amhuman-widget"></div>
<script>
  AmHuman.verify({
    requestId: "${requestId || 'req_your_request_id'}",
    container: "#amhuman-widget",
    onVerified: (result) => console.log("Verified", result),
    onDenied: (result) => console.log("Denied", result),
    onExpired: (result) => console.log("Expired", result)
  });
</script>`;
}

export default function VerifyPage(): React.JSX.Element {
    const [selectedLevel, setSelectedLevel] = useState<VerificationLevel>('ping');
    const [requestId, setRequestId] = useState('');
    const [sdkReady, setSdkReady] = useState(false);
    const [loadingSdk, setLoadingSdk] = useState(true);
    const [widgetState, setWidgetState] = useState<WidgetState>('idle');
    const [widgetMessage, setWidgetMessage] = useState('Enter a request ID to render the widget.');

    const widgetContainerRef = useRef<HTMLDivElement | null>(null);
    const widgetControllerRef = useRef<WidgetController | null>(null);

    const requestSnippet = useMemo(() => getRequestSnippet(selectedLevel), [selectedLevel]);
    const widgetSnippet = useMemo(() => getWidgetSnippet(requestId.trim()), [requestId]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        if (window.AmHuman?.verify) {
            setSdkReady(true);
            setLoadingSdk(false);
            return;
        }

        const existing = document.querySelector('script[data-amhuman-sdk="true"]') as HTMLScriptElement | null;
        if (existing) {
            existing.addEventListener('load', () => {
                setSdkReady(Boolean(window.AmHuman?.verify));
                setLoadingSdk(false);
            });
            existing.addEventListener('error', () => {
                setSdkReady(false);
                setLoadingSdk(false);
            });
            return;
        }

        const script = document.createElement('script');
        script.src = '/verify.js';
        script.async = true;
        script.dataset.amhumanSdk = 'true';
        script.onload = () => {
            setSdkReady(Boolean(window.AmHuman?.verify));
            setLoadingSdk(false);
        };
        script.onerror = () => {
            setSdkReady(false);
            setLoadingSdk(false);
            setWidgetState('error');
            setWidgetMessage('Unable to load verify.js');
        };
        document.body.appendChild(script);
    }, []);

    useEffect(() => {
        return () => {
            widgetControllerRef.current?.destroy();
            widgetControllerRef.current = null;
        };
    }, []);

    const renderWidget = useCallback(() => {
        if (!sdkReady || !window.AmHuman?.verify) {
            setWidgetState('error');
            setWidgetMessage('AmHuman SDK is not loaded.');
            return;
        }

        const id = requestId.trim();
        if (!id) {
            setWidgetState('error');
            setWidgetMessage('Request ID is required.');
            return;
        }

        if (!widgetContainerRef.current) {
            setWidgetState('error');
            setWidgetMessage('Widget container not found.');
            return;
        }

        widgetControllerRef.current?.destroy();
        setWidgetState('loading');
        setWidgetMessage(`Loading widget for ${id}...`);

        try {
            widgetControllerRef.current = window.AmHuman.verify({
                requestId: id,
                container: widgetContainerRef.current,
                onReady: () => {
                    setWidgetState('ready');
                    setWidgetMessage('Widget loaded. Waiting for user action.');
                },
                onVerified: () => {
                    setWidgetState('verified');
                    setWidgetMessage('Verification completed: confirmed.');
                },
                onDenied: () => {
                    setWidgetState('denied');
                    setWidgetMessage('Verification completed: denied.');
                },
                onExpired: () => {
                    setWidgetState('expired');
                    setWidgetMessage('Verification expired.');
                },
                onError: (data) => {
                    setWidgetState('error');
                    setWidgetMessage(data.error ?? 'Widget error.');
                },
            });
        } catch (error) {
            setWidgetState('error');
            setWidgetMessage(error instanceof Error ? error.message : 'Widget initialization failed.');
        }
    }, [requestId, sdkReady]);

    const resetWidget = useCallback(() => {
        widgetControllerRef.current?.destroy();
        widgetControllerRef.current = null;
        setWidgetState('idle');
        setWidgetMessage('Enter a request ID to render the widget.');
    }, []);

    return (
        <div className="marketing-page">
            <nav className="glass sticky top-0 z-50 border-b border-black/5">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
                    <span className="app-pill">Widget Demo</span>
                    <Link href="/vendor/docs" className="text-sm font-medium text-brand transition-colors hover:text-brand-dark">Full Docs →</Link>
                </div>
            </nav>

            <main className="mx-auto max-w-6xl px-6 py-12">
                <div className="marketing-panel mb-8 px-8 py-10">
                    <h1 className="font-heading text-5xl font-semibold tracking-tight text-ink">Embeddable Widget Demo</h1>
                    <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-secondary">
                        Select a verification level, generate a request with that level, and paste the returned request ID to render the live widget.
                    </p>
                </div>

                <Card padding="md" className="mb-8">
                    <h2 className="mb-4 font-heading text-2xl font-semibold tracking-tight text-ink">1) Choose Verification Level</h2>
                    <div className="grid sm:grid-cols-3 gap-3">
                        {(Object.keys(LEVELS) as VerificationLevel[]).map((level) => {
                            const info = LEVELS[level];
                            const isActive = selectedLevel === level;
                            return (
                                <button
                                    key={level}
                                    type="button"
                                    onClick={() => setSelectedLevel(level)}
                                    className={`text-left p-4 rounded-xl border-2 transition-all ${
                                        isActive
                                            ? 'border-brand bg-brand/[0.06] ring-2 ring-brand/15'
                                            : 'border-black/8 bg-white hover:border-brand/30'
                                    }`}
                                >
                                    <div className="flex items-center gap-2 mb-1">
                                        <Badge variant={isActive ? 'verified' : 'info'}>{info.name}</Badge>
                                        <span className="text-xs text-ink-muted">{info.ttl}</span>
                                    </div>
                                    <p className="mb-2 text-xs text-ink-secondary">{info.description}</p>
                                    <p className="text-xs text-ink-muted">Use cases: {info.useCases}</p>
                                </button>
                            );
                        })}
                    </div>
                </Card>

                <div className="grid lg:grid-cols-2 gap-8 mb-8">
                    <Card padding="md">
                        <h2 className="mb-3 font-heading text-2xl font-semibold tracking-tight text-ink">2) Create Request</h2>
                        <p className="mb-4 text-sm text-ink-secondary">
                            Create a verification request with level <code className="rounded bg-brand/[0.08] px-1 py-0.5 text-xs text-brand">{selectedLevel}</code>.
                        </p>
                        <CodeBlock language="bash">{requestSnippet}</CodeBlock>
                    </Card>

                    <Card padding="md">
                        <h2 className="mb-3 font-heading text-2xl font-semibold tracking-tight text-ink">3) Render Widget</h2>
                        <p className="mb-4 text-sm text-ink-secondary">
                            Paste the <code className="rounded bg-brand/[0.08] px-1 py-0.5 text-xs text-brand">requestId</code> from step 2 and load the widget.
                        </p>
                        <div className="flex flex-col gap-3">
                            <input
                                type="text"
                                value={requestId}
                                onChange={(event) => setRequestId(event.target.value)}
                                placeholder="req_..."
                                autoComplete="off"
                                className="app-input w-full font-mono"
                            />
                            <div className="flex flex-wrap gap-2">
                                <Button variant="primary" size="sm" onClick={renderWidget} disabled={loadingSdk || !sdkReady}>
                                    {loadingSdk ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}
                                    Load Widget
                                </Button>
                                <Button variant="secondary" size="sm" onClick={resetWidget}>
                                    <RefreshCw className="w-4 h-4 mr-1" strokeWidth={1.5} />
                                    Reset
                                </Button>
                            </div>
                            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
                                SDK status: {loadingSdk ? 'loading...' : sdkReady ? 'ready' : 'failed'}
                            </p>
                        </div>
                    </Card>
                </div>

                <Card padding="md" className="mb-8">
                    <h2 className="mb-3 font-heading text-2xl font-semibold tracking-tight text-ink">Live Widget</h2>
                    <p className="mb-4 text-sm text-ink-secondary">{widgetMessage}</p>
                    <div className="min-h-[220px] rounded-[1.5rem] border border-black/5 bg-[#fbfaf6] p-4">
                        <div ref={widgetContainerRef} />
                        {widgetState === 'idle' && (
                            <div className="flex h-[180px] items-center justify-center text-sm text-ink-muted">
                                Widget will render here.
                            </div>
                        )}
                    </div>
                </Card>

                <Card padding="md">
                    <h2 className="mb-3 font-heading text-2xl font-semibold tracking-tight text-ink">Integration Snippet</h2>
                    <CodeBlock language="html">{widgetSnippet}</CodeBlock>
                </Card>
            </main>
        </div>
    );
}
