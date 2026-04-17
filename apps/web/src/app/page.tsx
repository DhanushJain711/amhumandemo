'use client';

import { Navbar } from '@/components/landing/navbar';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { UseCases } from '@/components/landing/use-cases';
import { Privacy } from '@/components/landing/privacy';
import { VendorCTA } from '@/components/landing/vendor-cta';
import { Footer } from '@/components/landing/footer';

export default function HomePage() {
    return (
        <div className="app-page">
            <div className="grain-overlay" />
            <Navbar />
            <Hero />
            <HowItWorks />
            <UseCases />
            <Privacy />
            <VendorCTA />
            <Footer />
        </div>
    );
}
