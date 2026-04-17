'use client';

import { Footer } from '@amhuman/ui';
import { resolveSharedFooterContent, usePublicViewerContext } from '@/lib/public-cta';

export function PublicFooter({ variant = 'consumer' }: { variant?: 'consumer' | 'business' }): React.JSX.Element {
    const context = usePublicViewerContext();
    const content = resolveSharedFooterContent(context, variant);

    return (
        <Footer
            variant={variant}
            productLinks={content.productLinks}
            secondaryTitle={content.secondaryTitle}
            secondaryLinks={content.secondaryLinks}
            supportLinks={content.supportLinks}
            ctaTitle={content.ctaTitle}
            ctaBody={content.ctaBody}
            ctaLink={content.ctaLink}
        />
    );
}
