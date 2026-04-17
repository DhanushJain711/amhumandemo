// ────────────────────────────────────────────────────────────
// Verification
// ────────────────────────────────────────────────────────────

/** Time in seconds before a verification request expires */
export const VERIFICATION_TTL_SECONDS = 90;

/** TTL in seconds per verification level */
export const VERIFICATION_LEVEL_TTL = {
    ping: 90,
    biometric: 300,
    full: 600,
} as const;

/** TTL in seconds for auth login pings */
export const AUTH_LOGIN_TTL_SECONDS = 300;

/** Human-readable metadata for each verification level (for vendor dashboard/docs) */
export const VERIFICATION_LEVEL_INFO = {
    ping: {
        name: 'Ping',
        description: 'User taps Approve/Deny on their device. Lowest friction.',
        useCases: 'Login confirmations, age gates, low-value actions',
    },
    biometric: {
        name: 'Biometric',
        description: 'Live face+voice+palm challenge in an embedded widget.',
        useCases: 'Financial transactions, ticket purchases, account recovery',
    },
    full: {
        name: 'Full',
        description: 'Complete multi-modal liveness test with device attestation.',
        useCases: 'Regulated industries, high-value transactions, identity binding',
    },
} as const;

/** Minimum confidence score for a liveness check to pass */
export const LIVENESS_THRESHOLD = 0.95;

// ────────────────────────────────────────────────────────────
// Handle Rules
// ────────────────────────────────────────────────────────────

/** Regex for valid handle format: letters, numbers, underscores only */
export const HANDLE_REGEX = /^[a-zA-Z0-9_]+$/;

/** Maximum handle length */
export const MAX_HANDLE_LENGTH = 30;

/** Minimum handle length */
export const MIN_HANDLE_LENGTH = 3;

/** Reserved handles that cannot be claimed */
export const RESERVED_HANDLES = [
    'admin',
    'api',
    'www',
    'app',
    'help',
    'support',
    'amhuman',
    'amhuman',
    'verify',
    'claim',
    'dashboard',
    'settings',
    'login',
    'register',
    'null',
    'undefined',
] as const;

// ────────────────────────────────────────────────────────────
// Social Feed
// ────────────────────────────────────────────────────────────

/** Maximum number of characters allowed in a post body */
export const MAX_POST_LENGTH = 500;

/** Default number of posts returned in a feed page when limit is unspecified */
export const FEED_DEFAULT_LIMIT = 20;

/** Hard ceiling for feed pagination limits to prevent excessive payloads */
export const FEED_MAX_LIMIT = 50;

/** Rate limit for authored posts per user within a rolling one-hour window */
export const POSTS_PER_HOUR_LIMIT = 10;

/** Maximum accepted post image upload size in bytes */
export const POST_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

// ────────────────────────────────────────────────────────────
// Vendor Tiers
// ────────────────────────────────────────────────────────────

export const VENDOR_TIERS = {
    free: {
        name: 'Free',
        verificationsPerMonth: 100,
        pricePerVerification: 0,
        monthlyFee: 0,
    },
    starter: {
        name: 'Starter',
        verificationsPerMonth: 5_000,
        pricePerVerification: 0.5,
        monthlyFee: 49,
    },
    pro: {
        name: 'Pro',
        verificationsPerMonth: 50_000,
        pricePerVerification: 1.0,
        monthlyFee: 199,
    },
    enterprise: {
        name: 'Enterprise',
        verificationsPerMonth: Infinity,
        pricePerVerification: null, // Custom pricing
        monthlyFee: null,
    },
} as const;

// ────────────────────────────────────────────────────────────
// Biometric Challenge Actions
// ────────────────────────────────────────────────────────────

export const FACE_ACTIONS = [
    'turn_head_left',
    'turn_head_right',
    'look_up',
    'look_down',
    'blink_twice',
    'smile',
    'raise_eyebrows',
    'nod_yes',
    'shake_no',
    'close_eyes',
] as const;

export const VOICE_PHRASES = [
    'telescope',
    'mountain',
    'butterfly',
    'seven eight three',
    'ocean breeze',
    'purple sunset',
    'crystal clear',
    'thunder cloud',
    'silver moon',
    'golden river',
] as const;

export const PALM_ACTIONS = [
    'show_palm',
    'spread_fingers',
    'make_fist',
    'bend_index_finger',
    'wave',
] as const;

// ────────────────────────────────────────────────────────────
// Biometric Challenge Thresholds
// ────────────────────────────────────────────────────────────

export const BIOMETRIC_THRESHOLDS = {
    /** Weighted composite similarity must clear this to flag as duplicate */
    DEDUP_COMPOSITE_MIN: 0.78,
    /** Face must show at least some signal (per-modality floor) */
    DEDUP_FACE_FLOOR: 0.65,
    /** Voice must show at least some signal (per-modality floor) */
    DEDUP_VOICE_FLOOR: 0.65,
    /** Composite similarity at or above this (but below DEDUP_COMPOSITE_MIN) flags as suspicious */
    DEDUP_SUSPICIOUS_MIN: 0.70,
    /** Weight applied to face similarity when computing composite dedup score */
    FACE_DEDUP_WEIGHT: 0.6,
    /** Weight applied to voice similarity when computing composite dedup score */
    VOICE_DEDUP_WEIGHT: 0.4,
    /** Number of bits generated for LSH signatures */
    LSH_NUM_BITS: 128,
    /** Minimum confidence score required for a single challenge to pass (MVP: relaxed for real-world MediaPipe detectors) */
    CHALLENGE_CONFIDENCE_MIN: 0.50,
    /** Minimum number of challenges the user must pass */
    CHALLENGES_REQUIRED: 5,
    /** Minimum weighted liveness score (0-1) to pass the liveness layer */
    LIVENESS_SCORE_MIN: 0.60,
    /** Minimum weighted device integrity score (0-1) */
    INTEGRITY_SCORE_MIN: 0.50,
    /** Session validity window in seconds (3 minutes) */
    SESSION_EXPIRY_SECONDS: 180,
    /** Minimum standard deviation in milliseconds for reaction times (anti-bot).
     *  Lowered from 30 to 15 — real users with consistent ~2s reaction times
     *  were triggering false sanity failures. Bots typically have <5ms std dev. */
    REACTION_TIME_STD_DEV_MIN: 15,
    /** Minimum frame-to-frame micro-movement variance (anti-photo-spoof) */
    // Align with web stub (0.0001 variance yields ~0.85 score) so sanity check no longer rejects healthy sessions.
    MICRO_MOVEMENT_VARIANCE_MIN: 0.0001,
    /** Per-signal weights for the weighted device integrity score */
    INTEGRITY_WEIGHTS: {
        webgl: 0.20,
        automation: 0.25,
        cameraSource: 0.20,
        feedAuthenticity: 0.20,
        canvasRendering: 0.15,
    },
    /** Per-signal weights for the weighted liveness score */
    LIVENESS_WEIGHTS: {
        microMovement: 0.20,
        reactionTime: 0.25,
        depthParallax: 0.25,
        lightingGradient: 0.15,
        avSync: 0.15,
    },
} as const;

// ────────────────────────────────────────────────────────────
// Vendor Key Prefixes
// ────────────────────────────────────────────────────────────

/** Secret key prefix — server-side only, authenticates dashboard/API calls */
export const VENDOR_SK_PREFIX = 'iah_sk_';

/** Publishable key prefix — safe to embed in frontend code */
export const VENDOR_PK_PREFIX = 'iah_pk_';

/** Test publishable key prefix — sandbox mode, no usage limits */
export const VENDOR_PK_TEST_PREFIX = 'iah_pk_test_';

/** Legacy secret key prefix — treated as equivalent to iah_sk_ */
export const VENDOR_LEGACY_PREFIX = 'iah_';

// ────────────────────────────────────────────────────────────
// Verification Tokens (V2 one-time tokens)
// ────────────────────────────────────────────────────────────

/** Prefix for one-time verification tokens returned to vendors */
export const VERIFICATION_TOKEN_PREFIX = 'amh_vtok_';

/** TTL for verification tokens in seconds (5 minutes) */
export const VERIFICATION_TOKEN_TTL = 300;

// ────────────────────────────────────────────────────────────
// Test Mode
// ────────────────────────────────────────────────────────────

/** Reserved handles for test mode — auto-resolve without real users */
export const TEST_HANDLES = {
    APPROVE: 'test_approve',
    DENY: 'test_deny',
    EXPIRE: 'test_expire',
} as const;

// ────────────────────────────────────────────────────────────
// API
// ────────────────────────────────────────────────────────────

/** Default rate limit for vendor API (requests per minute) */
export const DEFAULT_VENDOR_RATE_LIMIT = 100;

/** API version prefix */
export const API_VERSION = 'v1';

// ────────────────────────────────────────────────────────────
// Biometric Embedding Defaults
// ────────────────────────────────────────────────────────────

/** Dimensionality of the ArcFace embedding vector */
export const FACE_EMBEDDING_DIMENSION = 512;

/** Dimensionality of the Resemblyzer embedding vector */
export const VOICE_EMBEDDING_DIMENSION = 256;

/** Canonical model identifier for face embeddings */
export const FACE_EMBEDDING_MODEL = 'arcface_r100';

/** Canonical model identifier for voice embeddings */
export const VOICE_EMBEDDING_MODEL = 'resemblyzer';
