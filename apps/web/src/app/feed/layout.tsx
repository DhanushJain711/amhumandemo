import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Feed | AmHuman',
    description: 'A minimal social feed for verified humans on AmHuman.',
};

export default function FeedLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen bg-[radial-gradient(circle_at_top,rgba(147,197,253,0.18),transparent_30%),linear-gradient(180deg,#f8fbff_0%,#f4f7fb_42%,#eef4fb_100%)]">
            {children}
        </div>
    );
}
