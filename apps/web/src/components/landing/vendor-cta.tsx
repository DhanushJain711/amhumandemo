'use client';

import { useRef, useState, useCallback } from 'react';
import { motion, useInView, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { ArrowRight, Code2, CheckCircle, Loader2 } from 'lucide-react';
import { resolveVendorSectionActions, usePublicViewerContext, type PublicViewerContext } from '@/lib/public-cta';

function DemoWidget({ viewerContext }: { viewerContext: PublicViewerContext }) {
    const [state, setState] = useState<'handle' | 'verifying' | 'verified'>('handle');
    const [inputValue, setInputValue] = useState('');

    const reset = useCallback(() => {
        setTimeout(() => {
            setState('handle');
            setInputValue('');
        }, 2500);
    }, []);

    const handleSubmit = useCallback((e: React.FormEvent) => {
        e.preventDefault();
        if (!inputValue.trim()) return;
        setState('verifying');
        setTimeout(() => {
            setState('verified');
            reset();
        }, 1800);
    }, [inputValue, reset]);

    let helperContent: React.JSX.Element;
    if (viewerContext.role === 'user') {
        helperContent = (
            <p className="mt-4 text-center">
                <Link href={viewerContext.dashboard.href} className="text-xs text-brand transition-colors hover:text-brand-dark">
                    Already verified? Open your dashboard &rarr;
                </Link>
            </p>
        );
    } else if (viewerContext.role === 'vendor') {
        helperContent = (
            <p className="mt-4 text-center">
                <Link href={viewerContext.dashboard.href} className="text-xs text-brand transition-colors hover:text-brand-dark">
                    Need a live request? Use your vendor dashboard &rarr;
                </Link>
            </p>
        );
    } else {
        helperContent = (
            <p className="mt-4 text-center text-xs text-brand">
                Don&apos;t have one? Create yours &rarr;
            </p>
        );
    }

    return (
        <div className="rounded-[2rem] border border-black/5 bg-white/90 p-8 shadow-[0_20px_50px_rgba(15,23,42,0.08)]">
            <AnimatePresence mode="wait">
                {state === 'handle' && (
                    <motion.div
                        key="handle"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.25 }}
                    >
                        <h3 className="text-center font-heading text-2xl font-semibold tracking-tight text-ink">
                            Verify you&apos;re human
                        </h3>
                        <p className="mb-6 mt-2 text-center text-sm text-ink-secondary">
                            Enter your AmHuman handle to continue
                        </p>
                        <form onSubmit={handleSubmit}>
                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 select-none text-sm font-medium text-ink-muted">
                                        @
                                    </span>
                                    <input
                                        type="text"
                                        value={inputValue}
                                        onChange={(e) => setInputValue(e.target.value)}
                                        placeholder="your_handle"
                                        className="app-input w-full pl-8 pr-3"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    className="btn-primary whitespace-nowrap px-5 py-3"
                                >
                                    Verify
                                </button>
                            </div>
                        </form>
                        {helperContent}
                    </motion.div>
                )}

                {state === 'verifying' && (
                    <motion.div
                        key="verifying"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.25 }}
                        className="py-4 text-center"
                    >
                        <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-brand" />
                        <p className="font-heading text-lg font-semibold text-ink">
                            Verifying <span className="text-brand">@{inputValue.trim()}</span>
                        </p>
                        <p className="mt-1 text-sm text-ink-secondary">Sending verification to your device...</p>
                    </motion.div>
                )}

                {state === 'verified' && (
                    <motion.div
                        key="verified"
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.3 }}
                        className="py-4 text-center"
                    >
                        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
                            <CheckCircle className="h-8 w-8 text-green-500" strokeWidth={1.5} />
                        </div>
                        <p className="font-heading text-xl font-semibold text-ink">Verified!</p>
                        <p className="mt-1 text-sm text-ink-secondary">
                            <span className="font-medium text-brand">@{inputValue.trim()}</span> is confirmed human.
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>

            <p className="mt-5 text-center text-[10px] text-ink-muted">Secured by AmHuman</p>
        </div>
    );
}

export function VendorCTA() {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: '-80px' });
    const viewerContext = usePublicViewerContext();
    const actions = resolveVendorSectionActions(viewerContext);

    return (
        <section data-testid="vendor-cta-section" className="relative py-24 md:py-32">
            <div className="mx-auto max-w-7xl px-6 md:px-12">
                <motion.div
                    ref={ref}
                    initial={{ opacity: 0, y: 30 }}
                    animate={isInView ? { opacity: 1, y: 0 } : {}}
                    transition={{ duration: 0.6 }}
                    className="relative overflow-hidden rounded-3xl border border-[#E5E5E5] bg-white p-10 md:p-16"
                >
                    <div className="absolute right-0 top-0 h-80 w-80 rounded-full bg-brand/[0.03] blur-3xl" />
                    <div className="absolute bottom-0 left-0 h-60 w-60 rounded-full bg-brand-light/[0.05] blur-3xl" />

                    <div className="relative grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
                        <div>
                            <span className="font-mono text-xs uppercase tracking-widest text-brand">For platforms &amp; vendors</span>
                            <h2 className="mt-4 font-heading text-3xl font-semibold leading-tight tracking-tight text-ink md:text-4xl lg:text-5xl">
                                One line of code.
                                <br />
                                <span className="text-ink-muted">Zero bots.</span>
                            </h2>
                            <p className="mt-6 max-w-md text-base leading-relaxed text-ink-secondary">
                                Add human verification to checkout, signup, and any high-trust flow. The SDK and widget handle the rest.
                            </p>
                            <div className="mt-8 flex flex-col gap-4 sm:flex-row">
                                <Link
                                    href={actions.primary.href}
                                    className="group inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3 font-heading text-sm font-semibold text-white transition-colors hover:bg-ink-secondary"
                                    data-testid="vendor-cta-api-key-btn"
                                >
                                    {actions.primary.label}
                                    <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                                </Link>
                                <Link
                                    href={actions.secondary.href}
                                    className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] px-6 py-3 text-sm font-medium text-ink-secondary transition-colors hover:border-ink/30"
                                    data-testid="vendor-cta-docs-btn"
                                >
                                    <Code2 size={14} />
                                    {actions.secondary.label}
                                </Link>
                            </div>
                        </div>

                        <div className="flex justify-center">
                            <div className="w-full max-w-sm">
                                <DemoWidget viewerContext={viewerContext} />
                            </div>
                        </div>
                    </div>
                </motion.div>
            </div>
        </section>
    );
}
