import { Link } from 'next-view-transitions';
import { GalleryLinkForm } from '@/features/home/components/gallery-link-form';

export function HomeFooter() {
  return (
    <footer className="bg-muted/50">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 pt-24 pb-10 sm:px-6 md:pt-32 lg:grid-cols-12 lg:gap-10">
        <h2 className="font-display text-[clamp(2.5rem,6vw,5.5rem)] leading-[0.95] font-extrabold tracking-[-0.03em] text-balance font-stretch-expanded lg:col-span-7">
          Your roll is waiting.
        </h2>
        <div className="lg:col-span-5 lg:pt-4">
          <GalleryLinkForm label="Paste the link you were sent" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-foreground/10 pt-6 text-sm text-muted-foreground lg:col-span-12">
          <p>PudduPics · Sample photos from Unsplash</p>
          <Link
            href="/admin"
            className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            Photographer sign in
          </Link>
        </div>
      </div>
    </footer>
  );
}
