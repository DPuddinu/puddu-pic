'use client';

import { startTransition, useState } from 'react';
import { Share2 } from 'lucide-react';
import { useTransitionRouter } from 'next-view-transitions';
import { toast } from 'sonner';
import {
  createDeliveryGalleryAction,
  regenerateGalleryShareTokenAction,
} from '@/features/admin/actions/galleries';
import {
  PickLimitShareForm,
  ReviewerPasswordShareForm,
  SharePanelLinks,
  WatermarkShareForm,
  shareUrl,
  type GallerySharePanelGallery,
  type ShareTokenKind,
} from '@/features/admin/components/gallery-share-forms';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { useIsMobile } from '@/shared/hooks/use-mobile';
import { to } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/shared/ui/sheet';

export type { GallerySharePanelGallery };

function SharePanelBody({
  gallery,
  onGalleryChange,
}: {
  readonly gallery: GallerySharePanelGallery;
  readonly onGalleryChange: (gallery: GallerySharePanelGallery) => void;
}) {
  const router = useTransitionRouter();
  const [password, setPassword] = useState('');
  const [pickLimitInput, setPickLimitInput] = useState(
    gallery.pickLimit === null ? '' : String(gallery.pickLimit),
  );
  const [watermarkEnabled, setWatermarkEnabled] = useState(gallery.watermarkEnabled === 1);
  const [watermarkText, setWatermarkText] = useState(gallery.watermarkText ?? gallery.name);
  const [clipboardFailed, setClipboardFailed] = useState(false);
  const [regenerateKind, setRegenerateKind] = useState<ShareTokenKind | null>(null);
  const [confirmDelivery, setConfirmDelivery] = useState(false);
  const [pending, setPending] = useState(false);

  const isProof = gallery.status === 'proof';
  const isProProof = isProof && gallery.mode === 'pro';

  async function copyLink(path: string) {
    const url = shareUrl(path);
    try {
      await navigator.clipboard.writeText(url);
      setClipboardFailed(false);
      toast.success('Link copied.');
    } catch {
      setClipboardFailed(true);
    }
  }

  function applyGallery(next: GallerySharePanelGallery) {
    onGalleryChange(next);
    setPickLimitInput(next.pickLimit === null ? '' : String(next.pickLimit));
    setWatermarkEnabled(next.watermarkEnabled === 1);
    setWatermarkText(next.watermarkText ?? next.name);
  }

  return (
    <div className="flex flex-col gap-4">
      <SharePanelLinks
        gallery={gallery}
        onCopy={(path) => {
          void copyLink(path);
        }}
        onRegenerate={setRegenerateKind}
      />

      {clipboardFailed ? (
        <p className="text-muted-foreground text-xs">Select the link and copy it yourself.</p>
      ) : null}

      {isProProof ? (
        <ReviewerPasswordShareForm
          gallery={gallery}
          pending={pending}
          password={password}
          onPasswordChange={setPassword}
          onPendingChange={setPending}
          onSaved={applyGallery}
        />
      ) : null}

      {isProProof ? (
        <PickLimitShareForm
          gallery={gallery}
          pending={pending}
          pickLimitInput={pickLimitInput}
          onPickLimitInputChange={setPickLimitInput}
          onPendingChange={setPending}
          onSaved={applyGallery}
        />
      ) : null}

      {isProof ? (
        <WatermarkShareForm
          gallery={gallery}
          pending={pending}
          watermarkEnabled={watermarkEnabled}
          watermarkText={watermarkText}
          onWatermarkEnabledChange={setWatermarkEnabled}
          onWatermarkTextChange={setWatermarkText}
          onPendingChange={setPending}
          onSaved={applyGallery}
        />
      ) : null}

      {isProof ? (
        <Button
          type="button"
          variant="outline"
          className="h-9"
          disabled={pending}
          onClick={() => setConfirmDelivery(true)}
        >
          Create delivery gallery
        </Button>
      ) : null}

      <ConfirmDialog
        open={regenerateKind !== null}
        onOpenChange={(open) => {
          if (!open) setRegenerateKind(null);
        }}
        title="Regenerate link?"
        description="The old link will stop working."
        confirmLabel="Regenerate"
        onConfirm={() => {
          if (!regenerateKind) return;
          const kind = regenerateKind;
          setRegenerateKind(null);
          setPending(true);
          startTransition(async () => {
            const { data } = await to(regenerateGalleryShareTokenAction(gallery.id, kind));
            if (data) applyGallery(data);
            setPending(false);
          });
        }}
      />

      <ConfirmDialog
        open={confirmDelivery}
        onOpenChange={setConfirmDelivery}
        title="Create delivery gallery?"
        description="Create a delivery gallery? Proof links stay as they are."
        confirmLabel="Create delivery"
        onConfirm={() => {
          setConfirmDelivery(false);
          setPending(true);
          startTransition(async () => {
            const { data } = await to(createDeliveryGalleryAction(gallery.id));
            setPending(false);
            if (data) {
              router.push(`/gallery/${data.slug}`);
            }
          });
        }}
      />
    </div>
  );
}

export function GallerySharePanel({ gallery }: { readonly gallery: GallerySharePanelGallery }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [savedGallery, setSavedGallery] = useState<GallerySharePanelGallery | null>(null);
  const shareGallery = savedGallery?.id === gallery.id ? savedGallery : gallery;

  const trigger = (
    <Button type="button" variant="outline" size="sm" className="h-9 gap-2 px-3">
      <Share2 className="size-4" />
      <span>Share</span>
    </Button>
  );

  const body = <SharePanelBody gallery={shareGallery} onGalleryChange={setSavedGallery} />;

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={trigger} />
        <SheetContent side="bottom" className="max-h-[90vh] w-full overflow-y-auto p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Share</SheetTitle>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent align="end" className="w-80 p-4">
        {body}
      </PopoverContent>
    </Popover>
  );
}
