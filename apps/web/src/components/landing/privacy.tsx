'use client';

import { useRef } from 'react';
import { motion, useInView } from 'framer-motion';
import { Lock, Eye, Database, Hash } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface Feature {
    icon: LucideIcon;
    title: string;
    desc: string;
}

const features: Feature[] = [
    {
        icon: Hash,
        title: 'Cryptographic hashing',
        desc: 'Biometric properties are transformed into irreversible hashes. Raw data is never stored.',
    },
    {
        icon: Eye,
        title: 'Zero-knowledge future',
        desc: 'We are building toward verifying humanity without forcing identity disclosure to every vendor.',
    },
    {
        icon: Database,
        title: 'No raw biometric storage',
        desc: 'Face scans, voice prints, and motion data are processed and then discarded.',
    },
    {
        icon: Lock,
        title: 'Device-first processing',
        desc: 'Sensitive capture stays as close to the device as possible throughout the flow.',
    },
];

export function Privacy() {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: '-100px' });
    const gridRef = useRef<HTMLDivElement>(null);
    const gridInView = useInView(gridRef, { once: true, margin: '-60px' });

    return (
        <section id="privacy" data-testid="privacy-section" className="section-glow-right relative py-32 md:py-40">
            <div className="mx-auto max-w-7xl px-6 md:px-12">
                <div className="grid grid-cols-1 gap-16 lg:grid-cols-12 lg:gap-20">
                    <motion.div
                        ref={ref}
                        initial={{ opacity: 0, y: 30 }}
                        animate={isInView ? { opacity: 1, y: 0 } : {}}
                        transition={{ duration: 0.6 }}
                        className="lg:col-span-5 lg:sticky lg:top-32 lg:self-start"
                    >
                        <span className="font-mono text-xs uppercase tracking-widest text-brand">Privacy</span>
                        <h2 className="mt-4 font-heading text-4xl font-semibold leading-[1.05] tracking-tight text-ink md:text-5xl lg:text-6xl">
                            Your face is
                            <br />
                            not our
                            <br />
                            <span className="text-brand">business.</span>
                        </h2>
                        <p className="mt-8 max-w-sm text-base leading-relaxed text-ink-secondary md:text-lg">
                            We built privacy into the math, not just into a policy doc. Your biometrics are hashed and discarded.
                        </p>
                    </motion.div>

                    <div ref={gridRef} className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-7">
                        {features.map((feature, index) => (
                            <motion.div
                                key={feature.title}
                                initial={{ opacity: 0, y: 30 }}
                                animate={gridInView ? { opacity: 1, y: 0 } : {}}
                                transition={{ duration: 0.5, delay: index * 0.1 }}
                                className="group relative rounded-2xl border border-[#E5E5E5] bg-white/60 p-7 transition-all hover:bg-white hover:shadow-[0_8px_30px_rgba(0,0,0,0.04)]"
                                data-testid={`privacy-feature-${index}`}
                            >
                                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-bone transition-colors group-hover:bg-brand/[0.06]">
                                    <feature.icon size={18} className="text-ink-secondary transition-colors group-hover:text-brand" strokeWidth={1.5} />
                                </div>
                                <h4 className="mt-5 font-heading text-base font-semibold tracking-tight text-ink">{feature.title}</h4>
                                <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">{feature.desc}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
