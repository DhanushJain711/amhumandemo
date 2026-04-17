'use client';

import {
    CONTACT_EMAIL_ADDRESS,
    CONTACT_EMAIL_HREF,
    CONTACT_PHONE_DISPLAY,
    CONTACT_PHONE_HREF,
} from '@amhuman/ui';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, LockKeyhole, Mail, Phone, ShieldCheck, UserRoundCheck, Waves } from 'lucide-react';
import { PublicFooter } from '@/components/public/PublicFooter';
import { Navbar } from '@/components/landing/navbar';
import { resolveHowItWorksPrimaryAction, usePublicViewerContext } from '@/lib/public-cta';

const privacyPromises = [
    'Raw biometric media is used for the live check and is not stored as your long-term identity record.',
    'What we keep is designed to confirm uniqueness without exposing your face or voice as reusable assets.',
    'Vendors get a verification result from AmHuman, not your biometric data.',
];

const testSignals = [
    {
        icon: UserRoundCheck,
        title: 'Face presence',
        description: 'The camera confirms a live person is present and following the challenge in real time.',
    },
    {
        icon: Waves,
        title: 'Voice response',
        description: 'The mic captures a short spoken prompt so the challenge is tied to a real, current response.',
    },
];

const handleBenefits = [
    'One verified handle you can reuse anywhere AmHuman is integrated.',
    'Fast follow-up approvals for vendors without repeating the full enrollment every time.',
    'A public proof-of-humanity page you can share without exposing private information.',
];

export default function HowItWorksPage(): React.JSX.Element {
    const viewerContext = usePublicViewerContext();
    const primaryAction = resolveHowItWorksPrimaryAction(viewerContext);

    return (
        <main className="marketing-page marketing-shell">
            <Navbar />

            <section className="marketing-hero px-6">
                <div className="mx-auto max-w-3xl text-center">
                    <p className="app-pill mx-auto mb-6 w-fit">For Individuals</p>
                    <h1 className="mb-6 font-heading text-4xl font-semibold leading-tight tracking-tight text-ink md:text-6xl">
                        How AmHuman works
                    </h1>
                    <p className="text-lg leading-relaxed text-ink-secondary md:text-xl">
                        AmHuman turns one successful humanity check into a portable handle you can use across the internet.
                    </p>
                </div>
            </section>

            <section className="marketing-section px-6">
                <div className="mx-auto max-w-6xl">
                    <div className="mb-12 text-center">
                        <h2 className="font-heading text-3xl font-semibold tracking-tight text-ink">
                            Your privacy comes first
                        </h2>
                        <p className="mx-auto mt-4 max-w-3xl text-ink-secondary">
                            The system is designed to prove you are a real, unique human without turning your biometrics into vendor-visible profile data.
                        </p>
                    </div>

                    <div className="grid gap-8 lg:grid-cols-[1.3fr_0.9fr]">
                        <div className="marketing-panel p-8">
                            <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/[0.08] text-brand">
                                <LockKeyhole className="h-6 w-6" strokeWidth={1.7} />
                            </div>
                            <p className="text-base leading-relaxed text-ink-secondary">
                                During enrollment, AmHuman checks that a live person is present, that the challenge was completed correctly,
                                and that the resulting identity signal is unique enough to support a one-person, one-handle system.
                                That lets us stop duplicate handles while keeping the long-term experience centered on verification outcomes
                                instead of exposing raw biometric material to every platform you use.
                            </p>
                        </div>

                        <div className="marketing-panel p-8">
                            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">What this means for you</p>
                            <div className="mt-5 space-y-4">
                                {privacyPromises.map((item) => (
                                    <div key={item} className="flex gap-3">
                                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand" strokeWidth={1.8} />
                                        <p className="text-sm leading-relaxed text-ink-secondary">{item}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="marketing-section px-6">
                <div className="mx-auto max-w-6xl">
                    <div className="mb-12 text-center">
                        <h2 className="font-heading text-3xl font-semibold tracking-tight text-ink">
                            The humanity test
                        </h2>
                        <p className="mx-auto mt-4 max-w-3xl text-ink-secondary">
                            The enrollment flow blends several live signals together so the challenge feels quick for a real person and much harder to fake with replayed media or automation.
                        </p>
                    </div>

                    <div className="grid gap-6 md:grid-cols-2">
                        {testSignals.map((signal) => (
                            <div key={signal.title} className="marketing-panel p-8 text-left">
                                <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/[0.08] text-brand">
                                    <signal.icon className="h-6 w-6" strokeWidth={1.6} />
                                </div>
                                <h3 className="font-heading text-xl font-semibold tracking-tight text-ink">{signal.title}</h3>
                                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{signal.description}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="marketing-section px-6">
                <div className="mx-auto max-w-4xl">
                    <div className="marketing-panel p-8 md:p-10">
                        <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/[0.08] text-brand">
                            <ShieldCheck className="h-6 w-6" strokeWidth={1.7} />
                        </div>
                        <h2 className="font-heading text-3xl font-semibold tracking-tight text-ink">
                            Your handle, everywhere
                        </h2>
                        <p className="mt-4 text-base leading-relaxed text-ink-secondary">
                            Once the enrollment is complete, you choose a unique AmHuman handle. That handle becomes your reusable proof-of-humanity layer for approvals, checkout verification, and other high-trust actions on supported platforms.
                        </p>
                        <div className="mt-8 grid gap-4 md:grid-cols-3">
                            {handleBenefits.map((item) => (
                                <div key={item} className="rounded-[1.5rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.7)] p-5">
                                    <p className="text-sm leading-relaxed text-ink-secondary">{item}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            <section className="px-6 pb-6">
                <div className="mx-auto max-w-4xl">
                    <div className="rounded-[1.75rem] border border-[#E5E5E5] bg-white/85 p-6 shadow-[0_16px_40px_rgba(15,23,42,0.04)] md:p-8">
                        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-muted">Need Help?</p>
                        <div className="mt-3 flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
                            <div className="max-w-xl">
                                <h3 className="font-heading text-2xl font-semibold tracking-tight text-ink">Questions about the humanity test?</h3>
                                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                                    If you are unsure about the claim flow, recovery, or what AmHuman stores, reach out and we&apos;ll help you through it.
                                </p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 md:min-w-[320px]">
                                <a
                                    href={CONTACT_EMAIL_HREF}
                                    className="inline-flex items-center gap-3 rounded-[1.25rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.75)] px-4 py-3 text-sm text-ink-secondary transition-colors hover:border-ink/20 hover:text-ink"
                                >
                                    <Mail className="h-4 w-4 text-brand" strokeWidth={1.8} />
                                    <span>{CONTACT_EMAIL_ADDRESS}</span>
                                </a>
                                <a
                                    href={CONTACT_PHONE_HREF}
                                    className="inline-flex items-center gap-3 rounded-[1.25rem] border border-[#E5E5E5] bg-[rgba(248,247,244,0.75)] px-4 py-3 text-sm text-ink-secondary transition-colors hover:border-ink/20 hover:text-ink"
                                >
                                    <Phone className="h-4 w-4 text-brand" strokeWidth={1.8} />
                                    <span>{CONTACT_PHONE_DISPLAY}</span>
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="px-6 py-20">
                <div className="mx-auto max-w-3xl text-center">
                    <div className="marketing-panel px-8 py-12">
                        <h2 className="mb-4 font-heading text-3xl font-semibold tracking-tight text-ink md:text-4xl">
                            Ready to claim your handle?
                        </h2>
                        <p className="mx-auto mb-8 max-w-2xl text-ink-secondary">
                            The full account flow happens inside the claim experience, including the live humanity check and final handle selection.
                        </p>
                        <Link href={primaryAction.href} className="btn-primary inline-flex items-center gap-2 px-8 py-3.5 text-lg">
                            {primaryAction.label}
                            <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                        </Link>
                    </div>
                </div>
            </section>

            <PublicFooter variant="consumer" />
        </main>
    );
}
