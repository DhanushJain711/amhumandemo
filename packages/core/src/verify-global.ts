/**
 * IIFE entry point for the AmHuman Verification SDK.
 * Built by tsup into a self-contained script that exposes window.AmHuman.
 * This replaces the hand-written apps/web/public/verify.js.
 */
import { createVerifyIframe } from './create-iframe';
import type { VerifyOptions, VerifyHandle } from './types';

let widgetOrigin = '';

/** Scan <script> tags to auto-detect the origin where verify.js was loaded from */
function detectOrigin(): void {
    const scripts = document.getElementsByTagName('script');
    for (let i = scripts.length - 1; i >= 0; i--) {
        const src = scripts[i]?.src || '';
        if (src.indexOf('verify.js') !== -1) {
            try {
                const url = new URL(src);
                widgetOrigin = url.origin;
                return;
            } catch {
                // URL constructor not supported or invalid src
            }
        }
    }
    // Fallback: assume same origin
    widgetOrigin = window.location.origin;
}

interface GlobalVerifyOptions extends VerifyOptions {
    container: string | HTMLElement;
}

/**
 * Main entry point for script-tag usage:
 *   AmHuman.verify({ clientKey, handle, container: '#box', onVerified: ... })
 */
function verify(options: GlobalVerifyOptions): VerifyHandle {
    if (!options) throw new Error('AmHuman: options object is required');
    if (!options.container) throw new Error('AmHuman: container is required');

    // Resolve container from selector or element
    let container: HTMLElement | null;
    if (typeof options.container === 'string') {
        container = document.querySelector(options.container);
    } else {
        container = options.container;
    }

    if (!container) {
        throw new Error('AmHuman: container element not found: ' + options.container);
    }

    // Pass the auto-detected origin (can be overridden via options.widgetOrigin)
    return createVerifyIframe(container, {
        ...options,
        widgetOrigin: options.widgetOrigin || widgetOrigin,
    });
}

// Auto-detect origin on script load
detectOrigin();

// Exported for tsup IIFE — footer assigns window.AmHuman = AmHumanSDK
export { verify, verify as default };
export const version = '2.0.0';
