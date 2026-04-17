import { Logo } from '@amhuman/ui';

/**
 * Minimal layout for the embeddable widget.
 * No navbar, no footer — just a centered container with AmHuman branding.
 * Designed to look clean inside any vendor's iframe.
 */
export default function WidgetLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="widget-page flex min-h-screen flex-col items-center px-4 py-6">
            <div className="mb-5">
                <Logo size="sm" />
            </div>
            <div className="w-full max-w-md">
                {children}
            </div>
            <p className="mt-4 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-ink-muted">
                Secured by AmHuman
            </p>
        </div>
    );
}
