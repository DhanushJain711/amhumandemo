'use client';

import {
    CONTACT_EMAIL_ADDRESS,
    CONTACT_EMAIL_HREF,
    CONTACT_PHONE_DISPLAY,
    CONTACT_PHONE_HREF,
} from '@amhuman/ui';
import Link from 'next/link';
import { CodeBlock } from '@amhuman/ui';
import { PublicFooter } from '@/components/public/PublicFooter';
import { Navbar } from '@/components/landing/navbar';
import { resolveVendorsPrimaryAction, usePublicViewerContext } from '@/lib/public-cta';

/* ─────────────────────── Verification Flow Diagram ─────────────────────── */

function VerificationFlowDiagram() {
    const steps = [
        {
            label: 'User enters handle at checkout',
            icon: (
                <svg className="w-8 h-8 text-sky-500" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="4" y="8" width="24" height="16" rx="2" />
                    <line x1="8" y1="16" x2="8" y2="16.01" strokeWidth="2" strokeLinecap="round" />
                </svg>
            ),
        },
        {
            label: 'AmHuman sends push notification',
            icon: (
                <svg className="w-8 h-8 text-sky-500" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M12 26a4 4 0 008 0M8 20h16l-2-6V10a6 6 0 00-12 0v4l-2 6z" />
                </svg>
            ),
        },
        {
            label: 'User confirms on their phone',
            icon: (
                <svg className="w-8 h-8 text-sky-500" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="9" y="4" width="14" height="24" rx="3" />
                    <path d="M14 20l2 2 4-4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            ),
        },
        {
            label: 'Your platform receives verified result',
            icon: (
                <svg className="w-8 h-8 text-sky-500" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M16 4l10 4v8c0 6-4 10-10 14C10 26 6 22 6 16V8l10-4z" />
                    <path d="M12 16l3 3 5-5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            ),
        },
    ];

    return (
        <div className="flex flex-col md:flex-row items-center justify-center gap-4 md:gap-2">
            {steps.map((step, i) => (
                <div key={step.label} className="flex flex-col md:flex-row items-center gap-4 md:gap-2">
                    <div className="flex flex-col items-center text-center max-w-[160px]">
                        <div className="w-16 h-16 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center mb-2">
                            {step.icon}
                        </div>
                        <p className="text-xs text-slate-600 leading-snug">{step.label}</p>
                    </div>
                    {i < steps.length - 1 && (
                        <div className="text-sky-300 text-xl hidden md:block mx-2">→</div>
                    )}
                    {i < steps.length - 1 && (
                        <div className="text-sky-300 text-xl md:hidden rotate-90">→</div>
                    )}
                </div>
            ))}
        </div>
    );
}

/* ─────────────────────── Vendor Code Snippet ─────────────────────── */

const integrationCode = `<!-- Add to your checkout page -->
<script
  src="https://amhuman.org/verify.js"
  data-vendor-key="YOUR_API_KEY"
  data-callback="onVerified">
</script>

<script>
  function onVerified(result) {
    if (result.verified) {
      // User is a confirmed human
      proceedWithCheckout();
    }
  }
</script>`;

/* ─────────────────────── Pricing Cards ─────────────────────── */

const pricingTiers = [
    {
        name: 'Basic',
        price: '$0.02',
        unit: '/ verification',
        description: 'Biometric liveness check confirms a real human is present at transaction time.',
        bestFor: 'social platforms, forums, low-stakes transactions',
        highlighted: false,
    },
    {
        name: 'Standard',
        price: '$0.05',
        unit: '/ verification',
        description: 'Biometric liveness + uniqueness check confirms a real, unique human with no duplicate handles.',
        bestFor: 'ticketing, product drops, marketplaces',
        highlighted: true,
        badge: 'Most Popular',
    },
    {
        name: 'Enhanced',
        price: '$0.10',
        unit: '/ verification',
        description: 'Full biometric verification + identity document matching + ongoing re-verification spot checks.',
        bestFor: 'financial services, high-value transactions, regulated industries',
        highlighted: false,
    },
];

/* ─────────────────────── Page ─────────────────────── */

export default function VendorsPage(): React.JSX.Element {
    const viewerContext = usePublicViewerContext();
    const primaryAction = resolveVendorsPrimaryAction(viewerContext);

    return (
        <main className="marketing-page marketing-shell">
            <Navbar />

            {/* ── Section 1: Page Header ── */}
            <section className="marketing-hero px-6">
                <div className="max-w-3xl mx-auto text-center">
                    <p className="app-pill mx-auto mb-6 w-fit">For Businesses</p>
                    <h1 className="mb-6 font-heading text-4xl font-semibold leading-tight tracking-tight text-ink md:text-6xl">
                        Integrate human verification in minutes
                    </h1>
                    <p className="text-lg leading-relaxed text-ink-secondary md:text-xl">
                        A single API call tells you whether a transaction is backed by a real, verified human. No CAPTCHAs. No friction. No bots.
                    </p>
                </div>
            </section>

            {/* ── Section 2: Integration ── */}
            <section className="marketing-section px-6">
                <div className="max-w-6xl mx-auto">
                    <h2 className="mb-12 text-center font-heading text-3xl font-semibold tracking-tight text-ink">
                        Simple integration
                    </h2>
                    <div className="grid md:grid-cols-2 gap-12 items-start">
                        {/* Text */}
                        <div>
                            <p className="mb-4 leading-relaxed text-ink-secondary">
                                Add AmHuman verification to your checkout, sign-up flow, or any transaction point with a single JavaScript widget. Drop in one script tag, configure your API key, and AmHuman handles the entire verification flow — from prompting the user for their handle to sending the confirmation ping and returning the result to your platform.
                            </p>
                            <p className="leading-relaxed text-ink-secondary">
                                No biometric data ever touches your servers. You receive a simple verified/not-verified response.
                            </p>
                        </div>

                        {/* Code block */}
                        <CodeBlock language="html">{integrationCode}</CodeBlock>
                    </div>
                </div>
            </section>

            {/* ── Section 3: How Verification Works ── */}
            <section className="marketing-section px-6">
                <div className="max-w-5xl mx-auto">
                    <h2 className="mb-12 text-center font-heading text-3xl font-semibold tracking-tight text-ink">
                        What happens during verification
                    </h2>
                    <VerificationFlowDiagram />
                    <p className="mx-auto mt-8 max-w-xl text-center text-ink-secondary">
                        Average verification time: under 5 seconds. Users confirm with a single tap — no CAPTCHAs, no re-scanning, no friction.
                    </p>
                </div>
            </section>

            {/* ── Section 4: Pricing ── */}
            <section className="marketing-section px-6">
                <div className="max-w-5xl mx-auto">
                    <h2 className="mb-4 text-center font-heading text-3xl font-semibold tracking-tight text-ink">
                        Pricing
                    </h2>
                    <p className="mx-auto mb-12 max-w-xl text-center text-ink-secondary">
                        Pay per verification. No monthly minimums. Pricing scales with the level of assurance your platform requires.
                    </p>

                    <div className="grid md:grid-cols-3 gap-6">
                        {pricingTiers.map((tier) => (
                            <div
                                key={tier.name}
                                className={`rounded-[2rem] p-6 border-2 ${
                                    tier.highlighted
                                        ? 'relative border-brand bg-brand/[0.06] shadow-lg'
                                        : 'border-black/8 bg-white'
                                }`}
                            >
                                {tier.badge && (
                                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand px-3 py-1 text-xs font-semibold text-white">
                                        {tier.badge}
                                    </span>
                                )}
                                <h3 className="mb-2 font-heading text-lg font-semibold text-ink">{tier.name}</h3>
                                <div className="mb-4">
                                    <span className="text-3xl font-bold text-ink">{tier.price}</span>
                                    <span className="ml-1 text-sm text-ink-secondary">{tier.unit}</span>
                                </div>
                                <p className="mb-4 text-sm text-ink-secondary">{tier.description}</p>
                                <p className="text-xs text-ink-muted">
                                    <span className="font-semibold">Best for:</span> {tier.bestFor}
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="mt-8 text-center text-sm text-ink-muted">
                        <p>Need enterprise pricing or rollout help?</p>
                        <div className="mt-3 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-5">
                            <a href={CONTACT_EMAIL_HREF} className="font-semibold text-brand transition-colors hover:text-brand-dark">
                                {CONTACT_EMAIL_ADDRESS}
                            </a>
                            <span className="hidden text-ink-muted sm:inline">•</span>
                            <a href={CONTACT_PHONE_HREF} className="font-semibold text-brand transition-colors hover:text-brand-dark">
                                {CONTACT_PHONE_DISPLAY}
                            </a>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── Section 5: CTA ── */}
            <section className="px-6 py-20">
                <div className="max-w-3xl mx-auto text-center">
                    <div className="marketing-panel px-8 py-12">
                    <h2 className="mb-8 font-heading text-3xl font-semibold tracking-tight text-ink md:text-4xl">
                        Ready to stop bots?
                    </h2>
                    <Link
                        href={primaryAction.href}
                        className="btn-primary px-8 py-3.5 text-lg"
                    >
                        {primaryAction.label} →
                    </Link>
                    </div>
                </div>
            </section>

            {/* ── Footer ── */}
            <PublicFooter variant="business" />
        </main>
    );
}
