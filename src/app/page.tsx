import type { Metadata } from 'next';
import { HomeHero } from '@/features/home/components/home-hero';
import { FeatureShare } from '@/features/home/components/feature-share';
import { FeatureRate } from '@/features/home/components/feature-rate';
import { FeatureFilter } from '@/features/home/components/feature-filter';
import { FeatureDownload } from '@/features/home/components/feature-download';
import { HomeFooter } from '@/features/home/components/home-footer';

export const metadata: Metadata = {
  title: { absolute: 'PudduPics · Every frame, yours to pick' },
  description:
    'Your photos in one private link. Rate and tag your favourites, filter down to the keepers, and download them at full resolution.',
};

export default function Home() {
  return (
    <>
      <main className="flex-1 selection:bg-red-500 selection:text-white">
        <HomeHero />
        <FeatureShare />
        <FeatureRate />
        <FeatureFilter />
        <FeatureDownload />
      </main>
      <HomeFooter />
    </>
  );
}
