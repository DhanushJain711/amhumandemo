export type VerifyEventType =
    | 'amhuman:initiated'
    | 'amhuman:ready'
    | 'amhuman:verified'
    | 'amhuman:denied'
    | 'amhuman:expired'
    | 'amhuman:error'
    | 'amhuman:resize';

export interface VerifyEvent {
    type: VerifyEventType;
    requestId?: string;
    status?: string;
    token?: string;
    error?: string;
    height?: number;
    [key: string]: unknown;
}

export interface VerifyCallbacks {
    onInitiated?: (data: VerifyEvent) => void;
    onReady?: (data: VerifyEvent) => void;
    onVerified?: (data: VerifyEvent) => void;
    onDenied?: (data: VerifyEvent) => void;
    onExpired?: (data: VerifyEvent) => void;
    onError?: (data: VerifyEvent) => void;
    onResize?: (height: number) => void;
}

export interface VerifyOptions extends VerifyCallbacks {
    /** Publishable key for V2 (client-initiated) mode */
    clientKey?: string;
    /** User handle to verify (required for V2) */
    handle?: string;
    /** Purpose shown to the user during approval */
    purpose?: string;
    /** Pre-created request ID for V1 (server-initiated) mode */
    requestId?: string;
    /** Widget origin URL. Defaults to DEFAULT_WIDGET_ORIGIN. */
    widgetOrigin?: string;
}

export interface VerifyHandle {
    /** Remove the iframe and clean up event listeners */
    destroy: () => void;
    /** Get the underlying iframe element */
    getIframe: () => HTMLIFrameElement;
    /** Get the active request ID (learned from initiated event in V2 mode) */
    getRequestId: () => string | null;
}
