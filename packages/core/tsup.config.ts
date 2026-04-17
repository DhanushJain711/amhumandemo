import { defineConfig } from 'tsup';

export default defineConfig([
    // Module build (for framework SDKs and bundler projects)
    {
        entry: ['src/index.ts'],
        format: ['cjs', 'esm'],
        dts: true,
        splitting: false,
        sourcemap: true,
        clean: true,
    },
    // IIFE build (replaces apps/web/public/verify.js)
    {
        entry: { verify: 'src/verify-global.ts' },
        format: ['iife'],
        globalName: 'AmHumanSDK',
        splitting: false,
        sourcemap: false,
        minify: false,
        outDir: 'dist',
        footer: {
            js: 'if(typeof window!=="undefined"){window.AmHuman=AmHumanSDK;}',
        },
    },
]);
