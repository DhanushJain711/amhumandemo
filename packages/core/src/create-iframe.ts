import { AMHUMAN_EVENTS, DEFAULT_WIDGET_ORIGIN } from './constants';
import type { VerifyOptions, VerifyHandle, VerifyEvent } from './types';

/**
 * Creates an AmHuman verification iframe inside the given container element.
 *
 * Supports two modes:
 * - V2 (client-initiated): pass `clientKey` (+ optional `handle`, `purpose`)
 *   If handle is omitted, the widget shows its own handle input form.
 * - V1 (server-initiated): pass `requestId`
 *
 * Returns a handle to destroy the iframe and query its state.
 */
export function createVerifyIframe(
    container: HTMLElement,
    options: VerifyOptions,
): VerifyHandle {
    const widgetOrigin = options.widgetOrigin || DEFAULT_WIDGET_ORIGIN;

    // Determine mode: V2 (clientKey) or V1 (requestId)
    const isV2 = !options.requestId && !!options.clientKey;

    if (!isV2 && !options.requestId) {
        throw new Error('AmHuman: either requestId (V1) or clientKey (V2) is required');
    }

    // Build iframe URL
    let iframeSrc: string;
    if (isV2) {
        iframeSrc =
            widgetOrigin +
            '/widget/verify?clientKey=' +
            encodeURIComponent(options.clientKey!);
        if (options.handle) {
            iframeSrc += '&handle=' + encodeURIComponent(options.handle);
        }
        if (options.purpose) {
            iframeSrc += '&purpose=' + encodeURIComponent(options.purpose);
        }
    } else {
        iframeSrc = widgetOrigin + '/widget/verify/' + encodeURIComponent(options.requestId!);
    }

    // Create iframe element
    const iframe = document.createElement('iframe');
    iframe.src = iframeSrc;
    iframe.style.width = '100%';
    iframe.style.minHeight = '400px';
    iframe.style.border = 'none';
    iframe.style.borderRadius = '12px';
    iframe.style.colorScheme = 'light';
    iframe.setAttribute('allow', 'camera; microphone');
    iframe.setAttribute(
        'sandbox',
        'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox',
    );
    iframe.setAttribute('title', 'AmHuman Verification');

    // Clear container and insert
    container.innerHTML = '';
    container.appendChild(iframe);

    // Track requestId — in V2 mode, we learn it from the initiated event
    let activeRequestId: string | null = options.requestId || null;

    // Listen for postMessage events from the widget
    function handleMessage(event: MessageEvent) {
        // Validate origin
        if (event.origin !== widgetOrigin) return;

        const data = event.data as VerifyEvent | null;
        if (!data || typeof data.type !== 'string') return;
        if (!data.type.startsWith('amhuman:')) return;

        // V2: capture requestId from initiated event
        if (data.type === AMHUMAN_EVENTS.INITIATED) {
            activeRequestId = data.requestId || null;
            if (options.onInitiated) options.onInitiated(data);
            return;
        }

        // For all other events, filter by known requestId (if we have one)
        if (activeRequestId && data.requestId !== activeRequestId) return;

        switch (data.type) {
            case AMHUMAN_EVENTS.VERIFIED:
                if (options.onVerified) options.onVerified(data);
                break;
            case AMHUMAN_EVENTS.DENIED:
                if (options.onDenied) options.onDenied(data);
                break;
            case AMHUMAN_EVENTS.EXPIRED:
                if (options.onExpired) options.onExpired(data);
                break;
            case AMHUMAN_EVENTS.ERROR:
                if (options.onError) options.onError(data);
                break;
            case AMHUMAN_EVENTS.READY:
                if (options.onReady) options.onReady(data);
                break;
            case AMHUMAN_EVENTS.RESIZE:
                if (typeof data.height === 'number' && data.height > 0) {
                    iframe.style.height = data.height + 'px';
                    iframe.style.minHeight = '0';
                    if (options.onResize) options.onResize(data.height);
                }
                break;
        }
    }

    window.addEventListener('message', handleMessage);

    // Return control handle
    return {
        destroy() {
            window.removeEventListener('message', handleMessage);
            container.innerHTML = '';
        },
        getIframe() {
            return iframe;
        },
        getRequestId() {
            return activeRequestId;
        },
    };
}
