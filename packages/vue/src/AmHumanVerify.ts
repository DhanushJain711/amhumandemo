import {
    defineComponent,
    ref,
    h,
    onMounted,
    onBeforeUnmount,
    watch,
    type PropType,
} from 'vue';
import {
    createVerifyIframe,
    DEFAULT_WIDGET_ORIGIN,
} from '@amhumanorg/core';
import type { VerifyHandle } from '@amhumanorg/core';

export const AmHumanVerify = defineComponent({
    name: 'AmHumanVerify',

    props: {
        /** Publishable key for V2 (client-initiated) mode */
        clientKey: { type: String as PropType<string>, default: undefined },
        /** User handle to verify (required for V2) */
        handle: { type: String as PropType<string>, default: undefined },
        /** Purpose shown to the user during approval */
        purpose: { type: String as PropType<string>, default: undefined },
        /** Pre-created request ID for V1 (server-initiated) mode */
        requestId: { type: String as PropType<string>, default: undefined },
        /** Widget origin URL. Defaults to https://amhuman.org */
        widgetOrigin: { type: String as PropType<string>, default: undefined },
    },

    emits: ['initiated', 'ready', 'verified', 'denied', 'expired', 'error', 'resize'],

    setup(props, { emit }) {
        const containerRef = ref<HTMLElement | null>(null);
        let verifyHandle: VerifyHandle | null = null;

        function createWidget() {
            destroyWidget();
            const container = containerRef.value;
            if (!container) return;

            verifyHandle = createVerifyIframe(container, {
                clientKey: props.clientKey,
                handle: props.handle,
                purpose: props.purpose,
                requestId: props.requestId,
                widgetOrigin: props.widgetOrigin || DEFAULT_WIDGET_ORIGIN,
                onInitiated: (data) => emit('initiated', data),
                onReady: (data) => emit('ready', data),
                onVerified: (data) => emit('verified', data),
                onDenied: (data) => emit('denied', data),
                onExpired: (data) => emit('expired', data),
                onError: (data) => emit('error', data),
                onResize: (height) => emit('resize', height),
            });
        }

        function destroyWidget() {
            if (verifyHandle) {
                verifyHandle.destroy();
                verifyHandle = null;
            }
        }

        onMounted(() => {
            createWidget();
        });

        onBeforeUnmount(() => {
            destroyWidget();
        });

        // Re-create iframe when relevant props change
        watch(
            () => [props.clientKey, props.handle, props.purpose, props.requestId, props.widgetOrigin],
            () => {
                createWidget();
            },
        );

        return () => h('div', { ref: containerRef });
    },
});
