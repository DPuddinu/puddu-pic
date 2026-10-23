import { ContactSheet } from '@/features/home/components/contact-sheet';
import { GalleryLinkForm } from '@/features/home/components/gallery-link-form';

export function HomeHero() {
  return (
    <section className="mx-auto grid max-w-7xl gap-10 px-4 pt-10 pb-20 sm:px-6 md:pt-16 lg:grid-cols-12 lg:gap-x-10 lg:gap-y-10 lg:pb-28">
      <div className="lg:col-span-5 lg:self-end">
        <h1 className="font-display text-[clamp(2.75rem,5.2vw,4.75rem)] leading-[0.95] font-extrabold tracking-[-0.03em] text-balance font-stretch-expanded">
          Every frame, yours to pick.
        </h1>
        <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-muted-foreground text-pretty">
          Your photos arrive as one private link. Look through the whole roll, mark the frames you
          love, and take them home at full resolution.
        </p>
      </div>
      <ContactSheet className="lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 lg:self-center" />
      <GalleryLinkForm
        label="Got a link from your photographer?"
        className="lg:col-span-5 lg:self-start"
      />
    </section>
  );
}
