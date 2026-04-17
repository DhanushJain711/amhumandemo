import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Widget Demo — AmHuman',
    description: 'See how the AmHuman verification widget works at each level — ping, biometric, and full.',
};

export default function VerifyLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
    return <>{children}</>;
}
