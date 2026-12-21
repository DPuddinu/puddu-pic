'use client';

import { useRef, useState, startTransition } from 'react';
import { Share2 } from 'lucide-react';
import { useTransitionRouter } from 'next-view-transitions';
import { toast } from 'sonner';
import {
  createDeliveryGalleryAction,
  regenerateGalleryShareTokenAction,
  setReviewerPasswordAction,
  updateGalleryPickLimitAction,
  updateGalleryWatermarkAction,
} from '@/features/admin/actions/galleries';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { useIsMobile } from '@/shared/hooks/use-mobile';
import { to } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/shared/ui/sheet';

export type GallerySharePanelGallery = {
  id: string;
  name: string;
  slug: string;
  mode: 'easy' | 'pro';
  status: 'proof' | 'delivery';
  downloadsEnabled: number;
  watermarkEnabled: number;
  watermarkText: string | null;
  pickLimit: number | null;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
  hasReviewerPassword: boolean;
};

type ShareTokenKind = 'easy' | 'viewer' | 'reviewer' | 'delivery';

function shareUrl(path: string) {
  return `${window.location.origin}${path}`;
}

function ShareLinkRow({
  label,
  url,
  copyDisabled,
  helper,
  onCopy,
  onRegenerate,
}: {
  readonly label: string;
  readonly url: string;
  readonly copyDisabled?: boolean;
  readonly helper?: string;
  readonly onCopy: () => void;
  readonly onRegenerate: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <Input
        ref={inputRef}
        readOnly
        value={url}
        aria-label={label}
        onFocus={(event) => event.currentTarget.select()}
      />
      {helper ? <p className="text-muted-foreground text-xs">{helper}</p> : null}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          disabled={copyDisabled}
          onClick={() => {
            if (copyDisabled) return;
            onCopy();
            inputRef.current?.select();
          }}
        >
          Copy
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={onRegenerate}>
          Regenerate
        </Button>
      </div>
    </div>
  );
}

function SharePanelLinks({
  gallery,
  onCopy,
  onRegenerate,
}: {
  readonly gallery: GallerySharePanelGallery;
  readonly onCopy: (path: string) => void;
  readonly onRegenerate: (kind: ShareTokenKind) => void;
}) {
  const isProof = gallery.status === 'proof';
  const isEasyProof = isProof && gallery.mode === 'easy';
  const isProProof = isProof && gallery.mode === 'pro';
  const isDelivery = gallery.status === 'delivery';
  const isEasyDelivery = isDelivery && gallery.mode === 'easy';

  return (
    <>
      {isEasyProof && gallery.easyToken ? (
        <ShareLinkRow
          label="Easy link"
          url={shareUrl(`/e/${gallery.easyToken}`)}
          onCopy={() => onCopy(`/e/${gallery.easyToken}`)}
          onRegenerate={() => onRegenerate('easy')}
        />
      ) : null}

      {isProProof && gallery.viewerToken ? (
        <ShareLinkRow
          label="Viewer link"
          url={shareUrl(`/v/${gallery.viewerToken}`)}
          onCopy={() => onCopy(`/v/${gallery.viewerToken}`)}
          onRegenerate={() => onRegenerate('viewer')}
        />
      ) : null}

      {isProProof && gallery.reviewerToken ? (
        <ShareLinkRow
          label="Reviewer link"
          url={shareUrl(`/r/${gallery.reviewerToken}`)}
          copyDisabled={!gallery.hasReviewerPassword}
          helper={gallery.hasReviewerPassword ? undefined : 'Set a reviewer password first.'}
          onCopy={() => onCopy(`/r/${gallery.reviewerToken}`)}
          onRegenerate={() => onRegenerate('reviewer')}
        />
      ) : null}

      {isDelivery && gallery.deliveryToken ? (
        <ShareLinkRow
          label="Delivery link"
          url={shareUrl(`/d/${gallery.deliveryToken}`)}
          helper={isEasyDelivery ? 'This link can download.' : undefined}
          onCopy={() => onCopy(`/d/${gallery.deliveryToken}`)}
          onRegenerate={() => onRegenerate('delivery')}
        />
      ) : null}
    </>
  );
}

function ReviewerPasswordShareForm({
  gallery,
  pending,
  password,
  onPasswordChange,
  onPendingChange,
  onSaved,
}: {
  readonly gallery: GallerySharePanelGallery;
  readonly pending: boolean;
  readonly password: string;
  readonly onPasswordChange: (password: string) => void;
  readonly onPendingChange: (pending: boolean) => void;
  readonly onSaved: (gallery: GallerySharePanelGallery) => void;
}) {
  return (
    <form
      className="space-y-2"
      action={() => {
        if (pending) return;
        onPendingChange(true);
        startTransition(async () => {
          const { data } = await to(setReviewerPasswordAction(gallery.id, password));
          if (data) {
            onSaved(data);
            onPasswordChange('');
          }
          onPendingChange(false);
        });
      }}
    >
      <label htmlFor="reviewer-password" className="text-sm font-medium">
        {gallery.hasReviewerPassword ? 'Change password' : 'Set password'}
      </label>
      <Input
        id="reviewer-password"
        name="password"
        type="password"
        value={password}
        minLength={6}
        maxLength={128}
        required
        autoComplete="new-password"
        onChange={(event) => onPasswordChange(event.target.value)}
      />
      <Button type="submit" size="sm" className="h-9" disabled={pending}>
        {gallery.hasReviewerPassword ? 'Change password' : 'Set password'}
      </Button>
    </form>
  );
}

function PickLimitShareForm({
  gallery,
  pending,
  pickLimitInput,
  onPickLimitInputChange,
  onPendingChange,
  onSaved,
}: {
  readonly gallery: GallerySharePanelGallery;
  readonly pending: boolean;
  readonly pickLimitInput: string;
  readonly onPickLimitInputChange: (value: string) => void;
  readonly onPendingChange: (pending: boolean) => void;
  readonly onSaved: (gallery: GallerySharePanelGallery) => void;
}) {
  return (
    <form
      className="space-y-2"
      action={() => {
        if (pending) return;
        const trimmed = pickLimitInput.trim();
        const nextLimit = trimmed === '' ? null : Number(trimmed);
        onPendingChange(true);
        startTransition(async () => {
          const { data } = await to(updateGalleryPickLimitAction(gallery.id, nextLimit));
          if (data) onSaved(data);
          onPendingChange(false);
        });
      }}
    >
      <label htmlFor="pick-limit" className="text-sm font-medium">
        Pick limit
      </label>
      <Input
        id="pick-limit"
        name="pickLimit"
        inputMode="numeric"
        value={pickLimitInput}
        placeholder="No maximum"
        onChange={(event) => onPickLimitInputChange(event.target.value)}
      />
      <Button type="submit" size="sm" className="h-9" disabled={pending}>
        Save pick limit
      </Button>
    </form>
  );
}

function WatermarkShareForm({
  gallery,
  pending,
  watermarkEnabled,
  watermarkText,
  onWatermarkEnabledChange,
  onWatermarkTextChange,
  onPendingChange,
  onSaved,
}: {
  readonly gallery: GallerySharePanelGallery;
  readonly pending: boolean;
  readonly watermarkEnabled: boolean;
  readonly watermarkText: string;
  readonly onWatermarkEnabledChange: (enabled: boolean) => void;
  readonly onWatermarkTextChange: (text: string) => void;
  readonly onPendingChange: (pending: boolean) => void;
  readonly onSaved: (gallery: GallerySharePanelGallery) => void;
}) {
  return (
    <form
      className="space-y-2"
      action={() => {
        if (pending) return;
        onPendingChange(true);
        startTransition(async () => {
          const { data } = await to(
            updateGalleryWatermarkAction(gallery.id, watermarkEnabled, watermarkText),
          );
          if (data) onSaved(data);
          onPendingChange(false);
        });
      }}
    >
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          name="watermarkEnabled"
          checked={watermarkEnabled}
          onChange={(event) => onWatermarkEnabledChange(event.target.checked)}
        />
        Watermark
      </label>
      <Input
        aria-label="Watermark text"
        name="watermarkText"
        value={watermarkText}
        onChange={(event) => onWatermarkTextChange(event.target.value)}
      />
      <Button type="submit" size="sm" className="h-9" disabled={pending}>
        Save watermark
      </Button>
    </form>
  );
}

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
