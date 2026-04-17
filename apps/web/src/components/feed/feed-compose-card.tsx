'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_POST_LENGTH } from '@amhuman/shared';
import { Button, Card } from '@amhuman/ui';
import { Camera, Reply, Trash2, X } from 'lucide-react';
import type { CreateFeedPostInput, FeedPost } from '@/lib/feed-api';

interface FeedComposeCardProps {
    disabled?: boolean;
    pending?: boolean;
    replyTarget?: FeedPost | null;
    onCancelReply?: () => void;
    onSubmit: (input: CreateFeedPostInput) => Promise<void>;
}

export function FeedComposeCard({
    disabled = false,
    onCancelReply,
    onSubmit,
    pending = false,
    replyTarget,
}: FeedComposeCardProps) {
    const [content, setContent] = useState('');
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [cameraOpen, setCameraOpen] = useState(false);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [pasteBlocked, setPasteBlocked] = useState(false);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);

    const remainingCharacters = useMemo(() => MAX_POST_LENGTH - content.length, [content.length]);

    useEffect(() => {
        return () => {
            stopCamera();
        };
    }, []);

    function stopCamera() {
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setCameraOpen(false);
    }

    async function openCamera() {
        setCameraError(null);

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                },
                audio: false,
            });

            streamRef.current = stream;
            setCameraOpen(true);

            if (videoRef.current) {
                videoRef.current.srcObject = stream;
                await videoRef.current.play().catch(() => undefined);
            }
        } catch (error) {
            setCameraError(error instanceof Error ? error.message : 'Camera access was blocked.');
            stopCamera();
        }
    }

    function capturePreview() {
        if (!videoRef.current) return;

        const video = videoRef.current;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 720;
        canvas.height = video.videoHeight || 960;
        const context = canvas.getContext('2d');

        if (!context) {
            setCameraError('Unable to capture a camera frame.');
            return;
        }

        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        setImagePreview(canvas.toDataURL('image/jpeg', 0.9));
        stopCamera();
    }

    async function handleSubmit() {
        const trimmed = content.trim();
        if (!trimmed || disabled || pending) return;

        await onSubmit({
            content: trimmed,
            parentId: replyTarget?.id,
            ...(imagePreview ? { imageBase64: imagePreview } : {}),
        });

        setContent('');
        setImagePreview(null);
        setPasteBlocked(false);
    }

    return (
        <Card padding="md" className="sticky top-[4.75rem] z-20 rounded-[1.75rem] border-sky-100 bg-white/95 shadow-[0_18px_40px_rgba(37,99,235,0.08)] backdrop-blur">
            <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <p className="font-heading text-xl font-semibold text-sky-950">Compose</p>
                        <p className="mt-1 text-sm text-ink-secondary">Text-first posts, camera capture only, no uploads from disk.</p>
                    </div>
                    <span className="rounded-full bg-sky-50 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700">
                        {remainingCharacters} left
                    </span>
                </div>

                {replyTarget && (
                    <div className="flex items-center justify-between rounded-[1.25rem] border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-900">
                        <div className="flex items-center gap-2">
                            <Reply className="h-4 w-4" />
                            <span>Replying to @{replyTarget.authorHandle}</span>
                        </div>
                        <button
                            type="button"
                            onClick={onCancelReply}
                            className="rounded-full p-1 text-sky-700 transition hover:bg-white hover:text-sky-900"
                            aria-label="Cancel reply"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                )}

                <textarea
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    onPaste={(event) => {
                        event.preventDefault();
                        setPasteBlocked(true);
                    }}
                    placeholder={replyTarget ? `Reply to @${replyTarget.authorHandle}` : "What's on your mind, human?"}
                    className="min-h-[132px] w-full rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-ink outline-none transition focus:border-sky-300 focus:bg-white"
                    maxLength={MAX_POST_LENGTH}
                    disabled={disabled}
                />

                {pasteBlocked && (
                    <p className="text-xs text-amber-700">Paste is disabled here. Type directly into the composer.</p>
                )}

                {imagePreview && (
                    <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-slate-50">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imagePreview} alt="Captured preview" className="h-auto w-full object-cover" />
                        <div className="flex justify-end border-t border-slate-200 bg-white px-3 py-3">
                            <Button type="button" variant="secondary" size="sm" onClick={() => setImagePreview(null)}>
                                <Trash2 className="mr-2 h-4 w-4" />
                                Remove photo
                            </Button>
                        </div>
                    </div>
                )}

                {cameraOpen && (
                    <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-slate-950">
                        <video ref={videoRef} muted playsInline className="aspect-[4/5] w-full object-cover" />
                        <div className="flex flex-wrap gap-3 border-t border-white/10 bg-slate-950/90 px-4 py-4">
                            <Button type="button" variant="primary" size="sm" onClick={capturePreview}>
                                Snap preview
                            </Button>
                            <Button type="button" variant="secondary" size="sm" onClick={stopCamera}>
                                Cancel
                            </Button>
                        </div>
                    </div>
                )}

                {cameraError && (
                    <div className="rounded-[1.25rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {cameraError}
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            void openCamera();
                        }}
                        disabled={disabled || cameraOpen}
                    >
                        <Camera className="mr-2 h-4 w-4" />
                        {imagePreview ? 'Retake photo' : 'Camera'}
                    </Button>

                    <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={() => {
                            void handleSubmit();
                        }}
                        disabled={disabled || pending || content.trim().length === 0}
                    >
                        {pending ? 'Posting...' : replyTarget ? 'Reply' : 'Post'}
                    </Button>
                </div>
            </div>
        </Card>
    );
}
