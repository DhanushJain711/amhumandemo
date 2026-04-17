import { useEffect, useRef } from 'react';
import {
    createVerifyIframe,
    DEFAULT_WIDGET_ORIGIN,
} from '@amhumanorg/core';
import type { VerifyEvent, VerifyHandle } from '@amhumanorg/core';

export interface AmHumanVerifyProps {
    /** Publishable key for V2 (client-initiated) mode */
    clientKey?: string;
    /** User handle to verify (required for V2) */
    handle?: string;
    /** Purpose shown to the user during approval */
    purpose?: string;
    /** Pre-created request ID for V1 (server-initiated) mode */
    requestId?: string;
    /** Widget origin URL. Defaults to https://amhuman.org */
    widgetOrigin?: string;
    /** Fired when the widget creates a verification request (V2 only) */
    onInitiated?: (data: VerifyEvent) => void;
    /** Fired when the widget is ready for user interaction */
    onReady?: (data: VerifyEvent) => void;
    /** Fired when the user approves verification */
    onVerified?: (data: VerifyEvent) => void;
    /** Fired when the user denies verification */
    onDenied?: (data: VerifyEvent) => void;
    /** Fired when the verification request expires */
    onExpired?: (data: VerifyEvent) => void;
    /** Fired on error */
    onError?: (data: VerifyEvent) => void;
    /** Fired when the widget resizes */
    onResize?: (height: number) => void;
    /** CSS class for the container div */
    className?: string;
    /** Inline styles for the container div */
    style?: React.CSSProperties;
}

export function AmHumanVerify({
    clientKey,
    handle,
    purpose,
    requestId,
    widgetOrigin,
    onInitiated,
    onReady,
    onVerified,
    onDenied,
    onExpired,
    onError,
    onResize,
    className,
    style,
}: AmHumanVerifyProps) {
    const containerRef = useRef<HTMLDivElement>(null);

    // Store callbacks in a ref so changing them doesn't re-create the iframe
    const callbacksRef = useRef({
        onInitiated,
        onReady,
        onVerified,
        onDenied,
        onExpired,
        onError,
        onResize,
    });
    callbacksRef.current = {
        onInitiated,
        onReady,
        onVerified,
        onDenied,
        onExpired,
        onError,
        onResize,
    };

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        let verifyHandle: VerifyHandle | null = null;

        verifyHandle = createVerifyIframe(container, {
            clientKey,
            handle,
            purpose,
            requestId,
            widgetOrigin: widgetOrigin || DEFAULT_WIDGET_ORIGIN,
            onInitiated: (data) => callbacksRef.current.onInitiated?.(data),
            onReady: (data) => callbacksRef.current.onReady?.(data),
            onVerified: (data) => callbacksRef.current.onVerified?.(data),
            onDenied: (data) => callbacksRef.current.onDenied?.(data),
            onExpired: (data) => callbacksRef.current.onExpired?.(data),
            onError: (data) => callbacksRef.current.onError?.(data),
            onResize: (height) => callbacksRef.current.onResize?.(height),
        });

        return () => {
            verifyHandle?.destroy();
        };
    }, [clientKey, handle, purpose, requestId, widgetOrigin]);

    return <div ref={containerRef} className={className} style={style} />;
}
