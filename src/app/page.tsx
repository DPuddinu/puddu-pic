import type { Metadata } from 'next';
import { HomeHero } from '@/features/home/components/home-hero';
import { FeatureShare } from '@/features/home/components/feature-share';
import { FeatureRate } from '@/features/home/components/feature-rate';
import { FeatureFilter } from '@/features/home/components/feature-filter';
import { FeatureDownload } from '@/features/home/components/feature-download';

export const metadata: Metadata = {
  title: { absolute: 'PudduPics · Private proof galleries' },
  description:
    'Share an Easy gallery with one link, or a Pro gallery with a viewer link and a reviewer link.',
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
    </>
  );
}
