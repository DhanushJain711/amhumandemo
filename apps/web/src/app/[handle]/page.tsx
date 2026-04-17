import { Logo, Badge } from '@amhuman/ui';
import { QRCodeSVG } from 'qrcode.react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getApiBaseUrl } from '@/lib/api-base-url';

const API_URL = getApiBaseUrl();

interface HandleData {
    handle: string;
    verified: boolean;
    humanSince: string;
}

interface HandleApiResponse {
    success: boolean;
    data: HandleData;
}

async function fetchHandle(handle: string): Promise<HandleData | null> {
    try {
        const res = await fetch(`${API_URL}/api/handles/${handle}`, {
            next: { revalidate: 60 }, // ISR: revalidate every 60 seconds
        });
        if (!res.ok) return null;
        const json: HandleApiResponse = await res.json();
        if (!json.success) return null;
        return json.data;
    } catch {
        return null;
    }
}

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
    const { handle: rawHandle } = await params;
    const handle = rawHandle.replace(/^@/, '').toLowerCase();

    // Skip non-profile routes
    if (handle === 'playground') return {};

    const data = await fetchHandle(handle);

    if (!data) {
        return {
            title: `@${handle} — Not Found | AmHuman`,
            description: `The handle @${handle} hasn't been claimed yet. Claim your human identity on AmHuman.`,
        };
    }

    const since = new Date(data.humanSince).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    return {
        title: `@${data.handle} | AmHuman — Verified Human`,
        description: `@${data.handle} is a verified human on AmHuman since ${since}. Verify their identity via the AmHuman API.`,
        openGraph: {
            title: `@${data.handle} | AmHuman`,
            description: `Verified human since ${since}`,
            type: 'profile',
            url: `https://amhuman.org/@${data.handle}`,
        },
    };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ handle: string }> }): Promise<React.JSX.Element> {
    const { handle: rawHandle } = await params;
    // Skip playground routes
    if (rawHandle === 'playground') return <></>;

    const handle = rawHandle.replace(/^@/, '').toLowerCase();
    const data = await fetchHandle(handle);

    // ── Not Found ──
    if (!data) {
        return (
            <div className="app-page flex min-h-screen flex-col">
                <main className="flex flex-1 items-center justify-center px-6 py-20">
                    <div className="state-card w-full max-w-sm">
                        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
                            <span className="text-3xl">🔍</span>
                        </div>
                        <h1 className="font-heading text-3xl font-semibold tracking-tight text-ink">
                            <span className="text-brand">@</span>{handle}
                        </h1>
                        <p className="mt-3 text-sm text-ink-secondary">This handle hasn&apos;t been claimed yet.</p>
                        <Link
                            href="/claim"
                            className="btn-primary mt-6"
                        >
                            Claim Your Handle
                        </Link>
                    </div>
                </main>
                <div className="text-center pb-8">
                    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Powered by <Link href="/" className="font-semibold text-brand transition-colors hover:text-brand-dark">AmHuman</Link></p>
                </div>
            </div>
        );
    }

    // ── Verified Profile ──
    const humanSince = new Date(data.humanSince).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });

    return (
        <div className="app-page flex min-h-screen flex-col">
            <main className="flex flex-1 items-center justify-center px-6 py-20">
                <div className="state-card w-full max-w-sm">
                    {/* Handle */}
                    <h1 className="font-heading text-4xl font-semibold tracking-tight text-ink">
                        <span className="text-brand">@</span>{data.handle}
                    </h1>
                    <div className="mb-1 mt-2"><Logo size="sm" className="justify-center" /></div>

                    {data.verified ? (
                        <Badge variant="verified" className="mt-3 mb-3">✓ Verified Human</Badge>
                    ) : (
                        <Badge variant="pending" className="mt-3 mb-3">Unverified</Badge>
                    )}
                    <p className="mb-6 text-sm text-ink-secondary">Human Since: {humanSince}</p>

                    {/* QR */}
                    <div className="flex justify-center mb-6">
                        <div className="bg-white rounded-xl p-3 border border-slate-100 inline-block">
                            <QRCodeSVG value={`https://amhuman.org/@${data.handle}`} size={140} bgColor="white" fgColor="#0C4A6E" />
                        </div>
                    </div>

                    {/* Verify section */}
                    <div className="border-t border-black/5 pt-6">
                        <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Verify this human</p>
                        <p className="text-sm leading-relaxed text-ink-secondary">
                            Create a verification request from your backend or test the embeddable widget flow from the docs.
                        </p>
                        <div className="mt-4 flex flex-wrap gap-3">
                            <Link href="/vendors" className="btn-primary">
                                For Businesses
                            </Link>
                            <Link href="/verify" className="btn-secondary">
                                Preview Widget
                            </Link>
                        </div>
                    </div>
                </div>
            </main>

            <div className="text-center pb-8">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Powered by <Link href="/" className="font-semibold text-brand transition-colors hover:text-brand-dark">AmHuman</Link></p>
            </div>
        </div>
    );
}
