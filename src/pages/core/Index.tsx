import HeroSection from '@/components/landing/HeroSection';
import { RamadanCard } from '@/components/ramadan/RamadanCard';
import ProductDemo from '@/components/landing/ProductDemo';
import CouncilDiagram from '@/components/landing/CouncilDiagram';
import EcosystemGrid from '@/components/landing/EcosystemGrid';
import FeatureGrid from '@/components/landing/FeatureGrid';
import WhyDifferent from '@/components/landing/WhyDifferent';
import DailyGuidance from '@/components/landing/DailyGuidance';
import FinalCTA from '@/components/landing/FinalCTA';

const Index = () => {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F0] text-stone-900">
      <main className="flex-grow">
        <HeroSection />
        <div className="mx-auto w-full max-w-6xl px-4 py-6"><RamadanCard /></div>
        <ProductDemo />
        <CouncilDiagram />
        <EcosystemGrid />
        <FeatureGrid />
        <WhyDifferent />
        <DailyGuidance />
        <FinalCTA />
      </main>
    </div>
  );
};

export default Index;
