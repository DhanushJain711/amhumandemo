'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { motion, useInView } from 'framer-motion';
import { ArrowRight, ScanFace, AtSign, ShieldCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface Step {
    num: string;
    icon: LucideIcon;
    title: string;
    desc: string;
}

const steps: Step[] = [
    {
        num: '01',
        icon: ScanFace,
        title: 'Quick liveness check',
        desc: 'A short face, voice, and palm scan confirms you are a real, unique human.',
    },
    {
        num: '02',
        icon: AtSign,
        title: 'Get your handle',
        desc: 'Claim a unique human handle that is cryptographically yours. One person, one handle.',
    },
    {
        num: '03',
        icon: ShieldCheck,
        title: 'Verify anywhere',
        desc: 'One tap on your phone proves you are human anywhere AmHuman is integrated.',
    },
];

function StepCard({ step, index }: { step: Step; index: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: '-80px' });

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: 40 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6, delay: index * 0.15, ease: 'easeOut' }}
            className="relative flex-1 lg:min-w-0"
            data-testid={`step-${index + 1}`}
        >
            {index < steps.length - 1 && (
                <div className="pointer-events-none absolute left-16 right-[-4rem] top-[3.75rem] hidden h-px lg:block">
                    <motion.div
                        initial={{ scaleX: 0 }}
                        animate={isInView ? { scaleX: 1 } : {}}
                        transition={{ duration: 0.8, delay: index * 0.15 + 0.3, ease: 'easeOut' }}
                        className="h-full w-full origin-left"
                        style={{ background: 'linear-gradient(90deg, #2563EB, #93C5FD)' }}
                    />
                </div>
            )}

            <div className="group relative z-10">
                <span className="font-mono text-xs tracking-widest text-ink-muted">{step.num}</span>
                <div className="mt-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#E5E5E5] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] transition-colors group-hover:border-brand/20">
                    <step.icon size={24} className="text-brand" strokeWidth={1.5} />
                </div>
                <h3 className="mt-6 font-heading text-xl font-semibold tracking-tight text-ink">{step.title}</h3>
                <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-ink-secondary">{step.desc}</p>
            </div>
        </motion.div>
    );
}

export function HowItWorks() {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: '-100px' });

    return (
        <section id="how-it-works" data-testid="how-it-works-section" className="section-glow relative py-16 md:py-24">
            <div className="mx-auto max-w-7xl px-6 md:px-12">
                <motion.div
                    ref={ref}
                    initial={{ opacity: 0, y: 20 }}
                    animate={isInView ? { opacity: 1, y: 0 } : {}}
                    transition={{ duration: 0.5 }}
                    className="mb-20"
                >
                    <span className="font-mono text-xs uppercase tracking-widest text-brand">How it works</span>
                    <h2 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-ink md:text-5xl lg:text-6xl">
                        Three steps.
                        <br />
                        <span className="text-ink-muted">Zero friction.</span>
                    </h2>
                </motion.div>

                <div className="flex flex-col gap-12 lg:flex-row lg:gap-16">
                    {steps.map((step, index) => (
                        <StepCard key={step.num} step={step} index={index} />
                    ))}
                </div>

                <div className="mt-12">
                    <Link
                        href="/how-it-works"
                        className="inline-flex items-center gap-2 text-sm font-semibold text-brand transition-colors hover:text-brand-dark"
                    >
                        Learn more
                        <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                    </Link>
                </div>
            </div>
        </section>
    );
}
