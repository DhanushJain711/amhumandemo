'use client';

import { motion, useScroll, useTransform } from 'framer-motion';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { resolveHeroActions, usePublicViewerContext } from '@/lib/public-cta';

const fadeUp = {
    hidden: { opacity: 0, y: 30 },
    visible: (index = 0) => ({
        opacity: 1,
        y: 0,
        transition: { duration: 0.6, ease: 'easeOut' as const, delay: index * 0.1 },
    }),
};

const FAMOUS_HANDLES = [
    'tomholland', 'beyonce', 'lebronjames', 'taylorswift', 'therock',
    'elonmusk', 'zendaya', 'ronaldo', 'arianagrande', 'timothéechalamet',
    'serena', 'drake', 'billgates', 'rihanna', 'messi',
    'kimk', 'kevinhart', 'ladygaga', 'stephcurry', 'oprah',
    'travisscott', 'emmastone', 'neymar', 'adele', 'jeffbezos',
    'selenagomez', 'mbappe', 'billie', 'virat', 'margotrobbie',
    'markzuck', 'harrystyles', 'shakira', 'usainbolt', 'jenniferaniston',
    'kanye', 'lewishamilton', 'dualipa', 'tombrady', 'emmawatson',
    'badbunny', 'rogerfederer', 'cardi', 'willsmith', 'charli',
    'jackdorsey', 'postmalone', 'djokovic', 'sabrinacarpenter', 'chrishemsworth',
    'khaby', 'naomi', 'brunomars', 'tigerwoods', 'milliebobbybrown',
    'mrbeasto', 'sza', 'rafanadal', 'icespice', 'ryangosling',
    'warrenb', 'weeknd', 'simone', 'miley', 'scarjo',
    'markrivers', 'dojacat', 'phelps', 'kendrick', 'florence',
    'timcook', 'lizzo', 'ohtani', 'oliviarodrigo', 'pedropascal',
    'jasonkelce', 'lana', 'mahomes', 'caitlark', 'ryandreynolds',
    'jensen', 'doja', 'giannis', 'chappell', 'sydneysweeney',
    'satyanadella', 'sza', 'connormcdavid', 'anya', 'paulrudd',
    'sundar', 'hozier', 'alexandzverev', 'jenna', 'keanureeves',
    'samaltman', 'gracie', 'patmahomes', 'zenday', 'austinbutler',
];

interface FloatingItem {
    handle: string;
    x: number;
    y: number;
    size: number;
    speed: number;
}

function seededShuffle(arr: string[], seed: number): string[] {
    const shuffled = [...arr];
    let s = seed;
    for (let i = shuffled.length - 1; i > 0; i--) {
        s = (s * 16807 + 0) % 2147483647;
        const j = s % (i + 1);
        const ai = shuffled[i];
        const aj = shuffled[j];
        if (ai !== undefined && aj !== undefined) {
            shuffled[i] = aj;
            shuffled[j] = ai;
        }
    }
    return shuffled;
}

function FloatingHandles() {
    const containerRef = useRef<HTMLDivElement>(null);
    const mousePosRef = useRef<{ x: number; y: number } | null>(null);
    const positionsRef = useRef<number[]>([]);
    const brightnessRef = useRef<number[]>([]);
    const spansRef = useRef<(HTMLSpanElement | null)[]>([]);

    const items: FloatingItem[] = useMemo(() => {
        const shuffled = seededShuffle(FAMOUS_HANDLES, 42);
        const count = 24;
        const result: FloatingItem[] = [];
        for (let i = 0; i < count; i++) {
            result.push({
                handle: shuffled[i % shuffled.length] ?? '',
                x: 5 + (i % 5) * 18 + Math.sin(i * 2.3) * 4,
                y: Math.floor(i / 5) * 20 + Math.cos(i * 1.7) * 6,
                size: 0.8 + Math.sin(i * 0.8) * 0.15,
                speed: 0.4 + (i % 4) * 0.15,
            });
        }
        positionsRef.current = result.map((item) => item.y);
        brightnessRef.current = result.map(() => 0);
        spansRef.current = new Array(count).fill(null);
        return result;
    }, []);

    useEffect(() => {
        let running = true;
        let last = performance.now();
        const wrap = 110;

        const loop = (now: number) => {
            if (!running) return;
            const dt = Math.min((now - last) / 1000, 0.05);
            last = now;
            const mouse = mousePosRef.current;
            const h = containerRef.current?.offsetHeight ?? 400;

            for (let i = 0; i < items.length; i++) {
                const item = items[i]!;
                positionsRef.current[i] = (positionsRef.current[i] ?? 0) - dt * item.speed;
                if (positionsRef.current[i]! < -10) positionsRef.current[i] = positionsRef.current[i]! + wrap;

                const yPct = positionsRef.current[i]!;
                const yPx = (yPct / 100) * h;

                let target = 0;
                if (mouse) {
                    const dx = item.x - mouse.x;
                    const dy = yPct - mouse.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    target = Math.max(0, 1 - dist / 28);
                }
                brightnessRef.current[i] = (brightnessRef.current[i] ?? 0) + (target - (brightnessRef.current[i] ?? 0)) * Math.min(dt * 5, 1);

                const el = spansRef.current[i];
                if (el) {
                    el.style.transform = `translate3d(0, ${yPx}px, 0)`;
                    const b = brightnessRef.current[i] ?? 0;
                    const lightness = 75 - b * 30;
                    el.style.color = `hsl(215, 8%, ${lightness}%)`;
                }
            }
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        return () => { running = false; };
    }, [items]);

    const handleMouseMove = useCallback((e: React.MouseEvent) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        mousePosRef.current = {
            x: ((e.clientX - rect.left) / rect.width) * 100,
            y: ((e.clientY - rect.top) / rect.height) * 100,
        };
    }, []);

    const handleMouseLeave = useCallback(() => { mousePosRef.current = null; }, []);

    return (
        <div
            ref={containerRef}
            className="absolute inset-0 overflow-hidden"
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            style={{
                maskImage: 'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 12%, black 88%, transparent 100%)',
            }}
        >
            {items.map((item, i) => (
                <span
                    key={i}
                    ref={(el) => { spansRef.current[i] = el; }}
                    className="absolute whitespace-nowrap font-mono font-semibold select-none"
                    style={{
                        left: `${item.x}%`,
                        top: 0,
                        fontSize: `${item.size}rem`,
                        color: 'hsl(215, 8%, 75%)',
                        willChange: 'transform, color',
                    }}
                >
                    @{item.handle}
                </span>
            ))}
        </div>
    );
}

function TypingHandle() {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [displayText, setDisplayText] = useState('');
    const [phase, setPhase] = useState<'typing' | 'pausing' | 'deleting'>('typing');

    const handle = FAMOUS_HANDLES[currentIndex] ?? '';

    const tick = useCallback(() => {
        if (phase === 'typing') {
            if (displayText.length < handle.length) {
                setDisplayText(handle.slice(0, displayText.length + 1));
            } else {
                setPhase('pausing');
            }
        } else if (phase === 'pausing') {
            setPhase('deleting');
        } else if (phase === 'deleting') {
            if (displayText.length > 0) {
                setDisplayText(displayText.slice(0, -1));
            } else {
                setCurrentIndex((i) => (i + 1) % FAMOUS_HANDLES.length);
                setPhase('typing');
            }
        }
    }, [phase, displayText, handle]);

    useEffect(() => {
        const speed = phase === 'typing' ? 70 : phase === 'pausing' ? 1800 : 35;
        const timer = setTimeout(tick, speed);
        return () => clearTimeout(timer);
    }, [tick, phase]);

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5, duration: 0.6 }}
            className="relative z-10 flex flex-col items-center gap-6"
        >
            <span className="whitespace-nowrap font-mono text-4xl font-bold text-brand sm:text-5xl md:text-6xl lg:text-7xl">
                @{displayText}
                <motion.span
                    animate={{ opacity: [1, 0] }}
                    transition={{ duration: 0.6, repeat: Infinity, repeatType: 'reverse' }}
                    className="ml-0.5 inline-block w-[3px] bg-brand align-middle"
                    style={{ height: '0.75em' }}
                />
            </span>
            <p className="text-center font-heading text-base font-bold tracking-tight text-ink sm:text-lg md:text-xl">
                All you need to prove you&apos;re human is one handle.
            </p>
        </motion.div>
    );
}

export function Hero() {
    const { scrollYProgress } = useScroll();
    const orbY = useTransform(scrollYProgress, [0, 0.3], [0, -80]);
    const viewerContext = usePublicViewerContext();
    const actions = resolveHeroActions(viewerContext);

    return (
        <section
            data-testid="hero-section"
            className="hero-mesh relative flex min-h-screen items-center overflow-hidden"
        >
            <motion.div style={{ y: orbY }} className="orb orb-blue -left-20 -top-20 h-[400px] w-[400px]" />
            <motion.div style={{ y: orbY }} className="orb orb-tan right-0 top-1/3 h-[300px] w-[300px]" />

            <div className="mx-auto w-full max-w-7xl px-6 pb-24 pt-32 md:px-12 md:pb-32 md:pt-40">
                <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-8">
                    <div className="relative z-10 lg:col-span-6">
                        <motion.h1
                            variants={fadeUp}
                            initial="hidden"
                            animate="visible"
                            custom={1}
                            className="font-heading text-5xl font-bold leading-[0.9] tracking-tighter text-ink sm:text-6xl lg:text-7xl xl:text-8xl"
                        >
                            The internet
                            <br />
                            has a{' '}
                            <span className="relative inline-block">
                                bot
                                <svg className="absolute -bottom-1 left-0 w-full" viewBox="0 0 200 12" fill="none">
                                    <path d="M2 8C50 2 150 2 198 8" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" />
                                </svg>
                            </span>{' '}
                            problem.
                        </motion.h1>

                        <motion.p
                            variants={fadeUp}
                            initial="hidden"
                            animate="visible"
                            custom={2}
                            className="mt-8 max-w-lg text-lg leading-relaxed text-ink-secondary md:text-xl"
                        >
                            Scalpers buying every ticket. Deepfakes flooding your feed. AmHuman gives real people a
                            cryptographic proof of humanity, with no passwords, no friction, just you.
                        </motion.p>

                        <motion.div
                            variants={fadeUp}
                            initial="hidden"
                            animate="visible"
                            custom={3}
                            className="mt-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center"
                        >
                            <Link
                                href={actions.primary.href}
                                className="group inline-flex items-center gap-2.5 rounded-full bg-brand px-7 py-3.5 font-heading text-base font-semibold text-white transition-all hover:bg-brand-dark hover:shadow-[0_8px_30px_rgba(37,99,235,0.25)]"
                                data-testid="hero-claim-handle-btn"
                            >
                                {actions.primary.label}
                                <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
                            </Link>
                            <Link
                                href={actions.secondary.href}
                                className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] px-6 py-3.5 font-heading text-sm font-medium text-ink-secondary transition-colors hover:border-ink/30"
                                data-testid="hero-vendor-btn"
                            >
                                {actions.secondary.label}
                            </Link>
                        </motion.div>
                    </div>

                    <div className="relative flex min-h-[300px] items-center justify-center lg:col-span-6 lg:min-h-[400px]">
                        <FloatingHandles />
                        <TypingHandle />
                    </div>
                </div>
            </div>
        </section>
    );
}
