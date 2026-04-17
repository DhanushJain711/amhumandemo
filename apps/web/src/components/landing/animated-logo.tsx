'use client';

import { useAnimate } from 'framer-motion';
import { useCallback, useId, useRef } from 'react';

/**
 * Animated AmHuman logo — hover to play once.
 *
 * Resting state: the real logo (heart with checkmark carved out).
 * On hover: snaps to full heart → pulse + carve checkmark back in → stays as logo.
 */
export function AnimatedLogo({ size = 28, className = '' }: { size?: number; className?: string }) {
    const uid = useId().replace(/:/g, '');

    const heartPath = 'M 50 90 L 20 60 A 21.213 21.213 0 0 1 50 30 A 21.213 21.213 0 0 1 80 60 Z';

    const cutoutPath = `M 78.97 29.03
        A 21.213 21.213 0 0 1 84.75 37.25
        L 50 72
        L 26.5 48.5
        L 33.5 41.5
        L 50 58
        Z`;

    const clipRectRef = useRef<SVGRectElement>(null);
    const [svgScope, animateSvg] = useAnimate<SVGSVGElement>();
    const isAnimating = useRef(false);

    const animateValue = useCallback((duration: number, onUpdate: (eased: number) => void) => {
        return new Promise<void>((resolve) => {
            const start = performance.now();
            function tick(now: number) {
                const p = Math.min((now - start) / duration, 1);
                const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
                onUpdate(eased);
                if (p < 1) requestAnimationFrame(tick); else resolve();
            }
            requestAnimationFrame(tick);
        });
    }, []);

    const handleMouseEnter = useCallback(async () => {
        if (isAnimating.current) return;
        isAnimating.current = true;

        const clipRect = clipRectRef.current;
        if (!clipRect) { isAnimating.current = false; return; }

        // Snap to full heart (hide cutout)
        clipRect.setAttribute('width', '0');

        // Brief pause so user sees the full heart
        await new Promise((r) => setTimeout(r, 150));

        // Pulse + carve simultaneously
        await Promise.all([
            animateSvg(
                svgScope.current,
                { scale: [1, 1.15, 1] },
                { duration: 0.5, ease: 'easeInOut' },
            ),
            animateValue(600, (e) => {
                clipRect.setAttribute('width', `${e * 100}`);
            }),
        ]);

        isAnimating.current = false;
    }, [animateSvg, animateValue, svgScope]);

    const maskId = `carve-mask-${uid}`;
    const clipId = `carve-clip-${uid}`;

    return (
        <svg
            ref={svgScope as React.RefObject<SVGSVGElement>}
            width={size}
            height={size}
            viewBox="0 0 100 100"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={`text-brand ${className}`}
            onMouseEnter={handleMouseEnter}
            data-testid="amhuman-logo"
        >
            <defs>
                <clipPath id={clipId}>
                    {/* Starts at full width = cutout visible = real logo */}
                    <rect ref={clipRectRef} x="0" y="0" width="100" height="100" />
                </clipPath>
                <mask id={maskId}>
                    <rect width="100" height="100" fill="white" />
                    <path d={cutoutPath} fill="black" clipPath={`url(#${clipId})`} />
                </mask>
            </defs>

            <path d={heartPath} fill="currentColor" mask={`url(#${maskId})`} />
        </svg>
    );
}
