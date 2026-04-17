'use client';

import React, { useState } from 'react';
import { Copy, Check, Share2 } from 'lucide-react';
import { Badge } from './Badge';

export interface HandleDisplayProps {
    handle: string;
    verified?: boolean;
    humanSince?: string;
    size?: 'sm' | 'md' | 'lg';
    showCopy?: boolean;
    showQR?: boolean;
    showShare?: boolean;
    className?: string;
}

export function HandleDisplay({
    handle,
    verified = true,
    humanSince,
    size = 'md',
    showCopy = true,
    showShare = false,
    className = '',
}: HandleDisplayProps) {
    const [copied, setCopied] = useState(false);

    const sizes: Record<NonNullable<HandleDisplayProps['size']>, string> = {
        sm: 'text-xl',
        md: 'text-3xl',
        lg: 'text-4xl md:text-5xl',
    };

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(`https://amhuman.org/@${handle}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // no-op
        }
    };

    const handleShare = async () => {
        if (navigator.share) {
            await navigator.share({
                title: `@${handle} on AmHuman`,
                url: `https://amhuman.org/@${handle}`,
            });
        }
    };

    return (
        <div className={className}>
            <div className="flex flex-wrap items-center gap-3">
                <span className={`font-heading font-semibold tracking-tight text-ink ${sizes[size]}`}>
                    <span className="text-brand">@</span>{handle}
                </span>
                {verified && <Badge variant="verified">Verified Human</Badge>}
            </div>

            {humanSince && (
                <p className="mt-2 text-sm text-ink-secondary">Human since {humanSince}</p>
            )}

            {(showCopy || showShare) && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    {showCopy && (
                        <button
                            onClick={handleCopy}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-brand/25 hover:text-brand"
                        >
                            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                            {copied ? 'Copied' : 'Copy Link'}
                        </button>
                    )}
                    {showShare && (
                        <button
                            onClick={handleShare}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-brand/25 hover:text-brand"
                        >
                            <Share2 className="h-3.5 w-3.5" />
                            Share
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
