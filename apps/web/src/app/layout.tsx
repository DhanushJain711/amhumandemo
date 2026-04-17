import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/providers/AuthProvider';
import { createClient } from '@/lib/supabase-server';

// Force all pages to render dynamically on each request.
// Prevents Netlify CDN from serving stale cached HTML from old deploys.
export const dynamic = 'force-dynamic';

const plusJakarta = Plus_Jakarta_Sans({
    subsets: ['latin'],
    variable: '--font-heading',
    display: 'swap',
    weight: ['300', '400', '500', '600', '700', '800'],
});

const inter = Inter({
    subsets: ['latin'],
    variable: '--font-body',
    display: 'swap',
    weight: ['300', '400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
    subsets: ['latin'],
    variable: '--font-mono',
    display: 'swap',
    weight: ['400', '500'],
});

export const metadata: Metadata = {
    title: 'AmHuman',
    description:
        'Claim your unique human handle and verify your humanity with multi-modal biometric liveness detection. Software-only proof-of-humanity for the AI agent era.',
    keywords: ['proof of humanity', 'biometric verification', 'human verification', 'anti-bot', 'liveness detection'],
    icons: {
        icon: '/icon.svg',
        shortcut: '/icon.svg',
        apple: '/icon.svg',
    },
    openGraph: {
        title: 'AmHuman',
        description: 'Software-only proof-of-humanity for the AI agent era.',
        url: 'https://amhuman.org',
        siteName: 'AmHuman',
        type: 'website',
    },
};

export default async function RootLayout({ children }: { children: React.ReactNode }): Promise<React.JSX.Element> {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    return (
        <html lang="en">
            <body
                className={`min-h-screen antialiased ${plusJakarta.variable} ${inter.variable} ${jetbrainsMono.variable}`}
            >
                <AuthProvider initialUser={user}>
                    {children}
                </AuthProvider>
            </body>
        </html>
    );
}
