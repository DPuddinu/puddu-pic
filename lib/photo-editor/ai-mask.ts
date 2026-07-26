import { createPrefixedId } from '@/lib/math';
import { blobFromTexImageSource, segmentMask } from '@/lib/photo-editor/segmentation';
import { nextComponentName, upsertMaskComponent } from '@/lib/photo-editor/mask-compose';
import {
  createAiMaskComponent,
  uint8ToBase64,
  type AiMaskKind,
  type EditMask,
  type MaskCombineMode,
  type PhotoEditSettings,
} from '@/lib/photo-editor/types';

export async function buildAiMaskSettings(args: {
  readonly settings: PhotoEditSettings;
  readonly mask: EditMask;
  readonly kind: AiMaskKind;
  readonly combineMode: MaskCombineMode | null;
  readonly feather: number;
  readonly bitmap: ImageBitmap;
}): Promise<{ settings: PhotoEditSettings; componentId: string }> {
  const { settings, mask, kind, combineMode, feather, bitmap } = args;
  const imageBlob = await blobFromTexImageSource(bitmap);
  const alpha = await segmentMask({
    kind,
    image: bitmap,
    imageBlob,
    width: mask.width,
    height: mask.height,
  });

  const mode: MaskCombineMode = combineMode ?? 'add';
  const componentId = createPrefixedId('comp');
  const component = createAiMaskComponent(
    componentId,
    nextComponentName(mask.components, kind),
    kind,
    mode,
    mask.width,
    mask.height,
    uint8ToBase64(alpha),
    feather
  );
  const nextMask = upsertMaskComponent(mask, component);
  return {
    componentId,
    settings: {
      ...settings,
      masks: settings.masks.map((item) => (item.id === mask.id ? nextMask : item)),
    },
  };
}
