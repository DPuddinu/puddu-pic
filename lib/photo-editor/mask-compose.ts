import { fillLinearMask, fillRadialMask } from './mask-shapes';
import { aiFeatherRadius, featherAlpha } from './segmentation/resample';
import {
  base64ToUint8,
  uint8ToBase64,
  type EditMask,
  type MaskComponent,
  type MaskCombineMode,
} from './types';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function isAiMaskKind(kind: MaskComponent['kind']): boolean {
  return kind === 'subject' || kind === 'background' || kind === 'sky';
}

export function rasterizeComponent(
  component: MaskComponent,
  width: number,
  height: number
): Uint8Array {
  let alpha = new Uint8Array(width * height);

  if (component.kind === 'linear' && component.linear) {
    fillLinearMask(
      alpha,
      width,
      height,
      component.linear.originX,
      component.linear.originY,
      component.linear.dirX,
      component.linear.dirY,
      component.linear.feather
    );
  } else if (component.kind === 'radial' && component.radial) {
    fillRadialMask(
      alpha,
      width,
      height,
      component.radial.cx,
      component.radial.cy,
      component.radial.radius,
      component.radial.feather
    );
  } else if (typeof component.alphaBase64 === 'string') {
    try {
      const decoded = base64ToUint8(component.alphaBase64);
      const sourceWidth = Math.max(1, component.width ?? width);
      const sourceHeight = Math.max(1, component.height ?? height);
      if (sourceWidth === width && sourceHeight === height && decoded.length >= width * height) {
        alpha.set(decoded.subarray(0, width * height));
      } else {
        for (let y = 0; y < height; y++) {
          const sy = Math.min(sourceHeight - 1, Math.floor((y / height) * sourceHeight));
          for (let x = 0; x < width; x++) {
            const sx = Math.min(sourceWidth - 1, Math.floor((x / width) * sourceWidth));
            alpha[y * width + x] = decoded[sy * sourceWidth + sx] ?? 0;
          }
        }
      }
    } catch {
      // leave empty
    }

    if (isAiMaskKind(component.kind)) {
      const feather = typeof component.feather === 'number' ? component.feather : 0;
      const radius = aiFeatherRadius(feather, width, height);
      if (radius > 0) {
        alpha = new Uint8Array(featherAlpha(alpha, width, height, radius));
      }
    }
  }

  if (component.invert) {
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = 255 - (alpha[i] ?? 0);
    }
  }

  return alpha;
}

function combineCoverage(out: number, src: number, mode: MaskCombineMode): number {
  if (mode === 'add') return Math.max(out, src);
  if (mode === 'subtract') return out * (1 - src);
  return out * src;
}

export function composeMaskAlpha(
  components: readonly MaskComponent[],
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(Math.max(1, width) * Math.max(1, height));
  if (components.length === 0) return out;

  for (let i = 0; i < components.length; i++) {
    const component = components[i]!;
    const src = rasterizeComponent(component, width, height);
    const mode: MaskCombineMode = i === 0 ? 'add' : component.mode;
    for (let p = 0; p < out.length; p++) {
      const next = combineCoverage(clamp01((out[p] ?? 0) / 255), clamp01((src[p] ?? 0) / 255), mode);
      out[p] = Math.round(255 * next);
    }
  }

  return out;
}

export type BrushComposeLayer = {
  readonly alpha: Uint8Array;
  readonly mode: MaskCombineMode;
};

export function rebuildComposedBrushRegion(
  out: Uint8Array,
  before: Uint8Array,
  brush: Uint8Array,
  brushMode: MaskCombineMode,
  brushInvert: boolean,
  afterLayers: readonly BrushComposeLayer[],
  width: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
) {
  for (let y = minY; y <= maxY; y++) {
    const row = y * width;
    for (let x = minX; x <= maxX; x++) {
      const p = row + x;
      let value = clamp01((before[p] ?? 0) / 255);
      let brushValue = clamp01((brush[p] ?? 0) / 255);
      if (brushInvert) brushValue = 1 - brushValue;
      value = combineCoverage(value, brushValue, brushMode);
      for (let i = 0; i < afterLayers.length; i++) {
        const layer = afterLayers[i]!;
        value = combineCoverage(value, clamp01((layer.alpha[p] ?? 0) / 255), layer.mode);
      }
      out[p] = Math.round(255 * value);
    }
  }
}

export function withRecomposedAlpha(mask: EditMask): EditMask {
  const alpha = composeMaskAlpha(mask.components, mask.width, mask.height);
  return {
    ...mask,
    alphaBase64: uint8ToBase64(alpha),
  };
}

export function replaceMaskComponent(
  mask: EditMask,
  componentId: string,
  updater: (component: MaskComponent) => MaskComponent
): EditMask {
  const components = mask.components.map((component) =>
    component.id === componentId ? updater(component) : component
  );
  return withRecomposedAlpha({ ...mask, components });
}

export function upsertMaskComponent(mask: EditMask, component: MaskComponent): EditMask {
  const index = mask.components.findIndex((item) => item.id === component.id);
  const components =
    index === -1
      ? [...mask.components, component]
      : mask.components.map((item, i) => (i === index ? component : item));
  const normalized =
    components.length > 0 && components[0]!.mode !== 'add'
      ? components.map((item, i) => (i === 0 ? { ...item, mode: 'add' as const } : item))
      : components;
  return withRecomposedAlpha({ ...mask, components: normalized });
}

export function removeMaskComponent(mask: EditMask, componentId: string): EditMask {
  const components = mask.components.filter((component) => component.id !== componentId);
  const normalized =
    components.length > 0 && components[0]!.mode !== 'add'
      ? components.map((item, i) => (i === 0 ? { ...item, mode: 'add' as const } : item))
      : components;
  return withRecomposedAlpha({ ...mask, components: normalized });
}

export function nextComponentName(components: readonly MaskComponent[], kind: MaskComponent['kind']): string {
  const label =
    kind === 'brush'
      ? 'Brush'
      : kind === 'linear'
        ? 'Linear'
        : kind === 'radial'
          ? 'Radial'
          : kind === 'subject'
            ? 'Subject'
            : kind === 'background'
              ? 'Background'
              : 'Sky';
  const count = components.filter((component) => component.kind === kind).length;
  return `${label} ${count + 1}`;
}
