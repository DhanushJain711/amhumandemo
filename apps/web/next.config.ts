import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
    transpilePackages: ['@amhuman/ui', '@amhuman/shared'],
    experimental: {
        optimizePackageImports: ['@amhuman/ui'],
    },
    eslint: {
        ignoreDuringBuilds: true,
    },
    async headers() {
        return [
            // Allow verify.js to be loaded from any vendor domain
            {
                source: '/verify.js',
                headers: [
                    { key: 'Access-Control-Allow-Origin', value: '*' },
                    { key: 'Cache-Control', value: 'public, max-age=3600' },
                ],
            },
            // Widget pages: allow iframe embedding from any vendor site
            {
                source: '/widget/:path*',
                headers: [
                    { key: 'Content-Security-Policy', value: 'frame-ancestors *;' },
                    { key: 'X-Frame-Options', value: 'ALLOWALL' },
                ],
            },
            // All other routes: prevent iframe embedding (clickjacking protection)
            {
                source: '/((?!widget|verify\\.js).*)',
                headers: [
                    { key: 'X-Frame-Options', value: 'DENY' },
                ],
            },
        ];
    },
};

export default nextConfig;
