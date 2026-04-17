'use client';

import { useRef } from 'react';
import { motion, useInView } from 'framer-motion';
import { Ticket, ShoppingBag, Briefcase, MessageCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface UseCase {
    icon: LucideIcon;
    label: string;
    headline: string;
    desc: string;
    size: 'large' | 'small';
    accent: string;
}

const cases: UseCase[] = [
    {
        icon: Ticket,
        label: 'Concert Tickets',
        headline: 'Every ticket to a real fan.',
        desc: 'Scalper bots buy thousands of tickets in seconds. AmHuman ensures one human, one purchase.',
        size: 'large',
        accent: 'from-brand/[0.06] to-brand-light/[0.04]',
    },
    {
        icon: ShoppingBag,
        label: 'Sneaker Drops',
        headline: 'Fair drops. Real humans only.',
        desc: 'Bot armies destroy every release. One tap verification levels the playing field.',
        size: 'small',
        accent: 'from-[#F0F4F8] to-white',
    },
    {
        icon: Briefcase,
        label: 'Job Boards',
        headline: 'Real applicants. Real talent.',
        desc: 'AI-generated applications flooding your inbox? Verify humanity at submission.',
        size: 'small',
        accent: 'from-[#F0F4F8] to-white',
    },
    {
        icon: MessageCircle,
        label: 'Social Platforms',
        headline: 'Kill the bot accounts.',
        desc: 'Guarantee every user is a unique, verified human. No more bot farms or fake engagement.',
        size: 'large',
        accent: 'from-brand/[0.06] to-brand-light/[0.04]',
    },
];

function CaseCard({ item, index }: { item: UseCase; index: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: '-60px' });

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: 30 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.5, delay: index * 0.1 }}
            className={`bento-card relative overflow-hidden rounded-2xl border border-[#E5E5E5] bg-gradient-to-br ${item.accent} p-8 md:p-10 ${
                item.size === 'large' ? 'md:col-span-7' : 'md:col-span-5'
            }`}
            data-testid={`use-case-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
        >
            <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5E5E5] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                    <item.icon size={20} className="text-brand" strokeWidth={1.5} />
                </div>
            </div>

            <span className="mt-6 inline-block font-mono text-[11px] uppercase tracking-widest text-ink-muted">
                {item.label}
            </span>
            <h3 className="mt-3 font-heading text-2xl font-semibold leading-tight tracking-tight text-ink md:text-3xl">
                {item.headline}
            </h3>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-secondary">{item.desc}</p>
        </motion.div>
    );
}

export function UseCases() {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: '-100px' });

    return (
        <section id="use-cases" data-testid="use-cases-section" className="relative py-32 md:py-40">
            <div className="mx-auto max-w-7xl px-6 md:px-12">
                <motion.div
                    ref={ref}
                    initial={{ opacity: 0, y: 20 }}
                    animate={isInView ? { opacity: 1, y: 0 } : {}}
                    transition={{ duration: 0.5 }}
                    className="mb-16 md:mb-20"
                >
                    <span className="font-mono text-xs uppercase tracking-widest text-brand">Use cases</span>
                    <h2 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-ink md:text-5xl lg:text-6xl">
                        Bots are everywhere.
                        <br />
                        <span className="text-ink-muted">We stop them.</span>
                    </h2>
                </motion.div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                    {cases.map((item, index) => (
                        <CaseCard key={item.label} item={item} index={index} />
                    ))}
                </div>
            </div>
        </section>
    );
}
