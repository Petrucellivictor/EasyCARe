import { CtaSection } from './landing/CtaSection';
import { Footer } from './landing/Footer';
import { ForWorkshops } from './landing/ForWorkshops';
import { Header } from './landing/Header';
import { Hero } from './landing/Hero';
import { HighlightsCarousel } from './landing/HighlightsCarousel';
import { HowItWorks } from './landing/HowItWorks';
import { SecurityBanner } from './landing/SecurityBanner';
import { ValueProps } from './landing/ValueProps';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-surface">
      <Header />
      <main>
        <Hero />
        <ValueProps />
        <HowItWorks />
        <ForWorkshops />
        <HighlightsCarousel />
        <SecurityBanner />
        <CtaSection />
      </main>
      <Footer />
    </div>
  );
}
