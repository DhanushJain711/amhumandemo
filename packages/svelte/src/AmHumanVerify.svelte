<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { createVerifyIframe, DEFAULT_WIDGET_ORIGIN } from '@amhumanorg/core';
    import type { VerifyHandle, VerifyEvent } from '@amhumanorg/core';

    /** Publishable key for V2 (client-initiated) mode */
    export let clientKey: string | undefined = undefined;
    /** User handle to verify (required for V2) */
    export let handle: string | undefined = undefined;
    /** Purpose shown to the user during approval */
    export let purpose: string | undefined = undefined;
    /** Pre-created request ID for V1 (server-initiated) mode */
    export let requestId: string | undefined = undefined;
    /** Widget origin URL. Defaults to https://amhuman.org */
    export let widgetOrigin: string | undefined = undefined;
    /** Fired when the widget creates a verification request (V2 only) */
    export let onInitiated: ((data: VerifyEvent) => void) | undefined = undefined;
    /** Fired when the widget is ready for user interaction */
    export let onReady: ((data: VerifyEvent) => void) | undefined = undefined;
    /** Fired when the user approves verification */
    export let onVerified: ((data: VerifyEvent) => void) | undefined = undefined;
    /** Fired when the user denies verification */
    export let onDenied: ((data: VerifyEvent) => void) | undefined = undefined;
    /** Fired when the verification request expires */
    export let onExpired: ((data: VerifyEvent) => void) | undefined = undefined;
    /** Fired on error */
    export let onError: ((data: VerifyEvent) => void) | undefined = undefined;
    /** Fired when the widget resizes */
    export let onResize: ((height: number) => void) | undefined = undefined;

    let container: HTMLDivElement;
    let verifyHandle: VerifyHandle | null = null;

    onMount(() => {
        verifyHandle = createVerifyIframe(container, {
            clientKey,
            handle,
            purpose,
            requestId,
            widgetOrigin: widgetOrigin || DEFAULT_WIDGET_ORIGIN,
            onInitiated,
            onReady,
            onVerified,
            onDenied,
            onExpired,
            onError,
            onResize,
        });
    });

    onDestroy(() => {
        verifyHandle?.destroy();
    });
</script>

<div bind:this={container}></div>
