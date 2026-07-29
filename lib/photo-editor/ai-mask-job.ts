import type { AiMaskKind, MaskCombineMode, PhotoEditSettings } from '@/lib/photo-editor/types';
import { buildAiMaskSettings } from '@/lib/photo-editor/ai-mask';
import { getErrorMessage } from '@/lib/utils';

export async function runAiMaskJob(args: {
  readonly getSettings: () => PhotoEditSettings;
  readonly maskId: string;
  readonly kind: AiMaskKind;
  readonly combineMode: MaskCombineMode | null;
  readonly feather: number;
  readonly bitmap: ImageBitmap;
}): Promise<{ settings: PhotoEditSettings; componentId: string } | { error: string }> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });

  const settings = args.getSettings();
  const mask = settings.masks.find((item) => item.id === args.maskId);
  if (!mask) {
    return { error: 'Mask not found' };
  }

  try {
    return await buildAiMaskSettings({
      settings,
      mask,
      kind: args.kind,
      combineMode: args.combineMode,
      feather: args.feather,
      bitmap: args.bitmap,
    });
  } catch (error: unknown) {
    return { error: getErrorMessage(error, 'AI mask failed') };
  }
}
