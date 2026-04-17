'use client';

import React, { useEffect, useState } from 'react';

export interface CountdownRingProps {
    /** Total seconds for the countdown */
    seconds: number;
    /** Whether the countdown is active */
    active?: boolean;
    /** Called when countdown reaches 0 */
    onExpire?: () => void;
    /** Size in pixels */
    size?: number;
    className?: string;
}

export function CountdownRing({
    seconds,
    active = true,
    onExpire,
    size = 120,
    className = '',
}: CountdownRingProps) {
    const [remaining, setRemaining] = useState(seconds);

    useEffect(() => {
        setRemaining(seconds);
    }, [seconds]);

    useEffect(() => {
        if (!active || remaining <= 0) return;
        const timer = setInterval(() => {
            setRemaining((r) => {
                if (r <= 1) {
                    clearInterval(timer);
                    onExpire?.();
                    return 0;
                }
                return r - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [active, remaining, onExpire]);

    const radius = (size - 8) / 2;
    const circumference = 2 * Math.PI * radius;
    const progress = remaining / seconds;
    const offset = circumference * (1 - progress);

    // Color transitions: sky → amber → red
    const color = remaining <= 10 ? '#EF4444' : remaining <= 30 ? '#F59E0B' : '#0EA5E9';

    return (
        <div className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
            <svg width={size} height={size} className="-rotate-90">
                {/* Background ring */}
                <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#E2E8F0" strokeWidth="4" />
                {/* Progress ring */}
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    className="transition-all duration-1000 ease-linear"
                />
            </svg>
            <span
                className="absolute font-bold font-mono"
                style={{ fontSize: size * 0.28, color }}
            >
                {remaining}
            </span>
        </div>
    );
}
