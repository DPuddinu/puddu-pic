export type CropAspect = 'free' | 'original' | '1:1' | '4:5' | '3:2' | '16:9';

export interface CropSettings {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: 0 | 90 | 180 | 270;
  readonly straighten: number;
  readonly aspect: CropAspect;
  readonly constrain: boolean;
}

export interface AdjustmentSettings {
  readonly exposure: number;
  readonly contrast: number;
  readonly highlights: number;
  readonly shadows: number;
  readonly whites: number;
  readonly blacks: number;
  readonly temperature: number;
  readonly saturation: number;
  readonly vibrance: number;
  readonly clarity: number;
  readonly texture: number;
  readonly dehaze: number;
}

export interface ColorWheelSettings {
  readonly hue: number;
  readonly saturation: number;
  readonly luminance: number;
}

export interface ColorGradingSettings {
  readonly shadows: ColorWheelSettings;
  readonly midtones: ColorWheelSettings;
  readonly highlights: ColorWheelSettings;
  readonly blending: number;
  readonly balance: number;
}

export const HSL_BANDS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const;
export type HslBand = (typeof HSL_BANDS)[number];

export interface HslBandSettings {
  readonly hue: number;
  readonly saturation: number;
  readonly luminance: number;
}

export type HslSettings = { readonly [K in HslBand]: HslBandSettings };

export interface EffectSettings {
  readonly vignetteAmount: number;
  readonly ortonAmount: number;
  readonly grainAmount: number;
  readonly grainSize: number;
  readonly grainSeed: number;
}

export interface FrequencySeparationRetouch {
  readonly medianRadius: number;
  readonly width: number;
  readonly height: number;
  readonly lowFreqBase64: string;
  readonly highFreqBase64: string;
}

export interface CurvePoint {
  readonly x: number;
  readonly y: number;
}

export type CurveChannel = 'rgb' | 'r' | 'g' | 'b';

export type CurvesSettings = { readonly [K in CurveChannel]: readonly CurvePoint[] };

export interface LocalAdjustSettings {
  readonly adjustments: AdjustmentSettings;
  readonly curves: CurvesSettings;
  readonly colorGrading: ColorGradingSettings;
  readonly hsl: HslSettings;
  readonly ortonAmount: number;
}

export type MaskCombineMode = 'add' | 'subtract' | 'intersect';
export type MaskComponentKind =
  | 'brush'
  | 'linear'
  | 'radial'
  | 'colorRange'
  | 'luminanceRange'
  | 'subject'
  | 'background'
  | 'sky';
export type AiMaskKind = 'subject' | 'background' | 'sky';

export interface MaskLinearGeometry {
  readonly originX: number;
  readonly originY: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly feather: number;
}

export interface MaskRadialGeometry {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  readonly feather: number;
}

export interface MaskColorRange {
  readonly hue: number;
  readonly saturation: number;
  readonly luminance: number;
  readonly range: number;
  readonly softness: number;
}

export interface MaskLuminanceRange {
  readonly min: number;
  readonly max: number;
  readonly softness: number;
}

export interface MaskComponent {
  readonly id: string;
  readonly name: string;
  readonly kind: MaskComponentKind;
  readonly mode: MaskCombineMode;
  readonly invert: boolean;
  readonly alphaBase64?: string;
  readonly width?: number;
  readonly height?: number;
  readonly feather?: number;
  readonly linear?: MaskLinearGeometry;
  readonly radial?: MaskRadialGeometry;
  readonly colorRange?: MaskColorRange;
  readonly luminanceRange?: MaskLuminanceRange;
}

export interface EditMask {
  readonly id: string;
  readonly name: string;
  readonly invert: boolean;
  readonly amount: number;
  readonly width: number;
  readonly height: number;
  readonly alphaBase64: string;
  readonly components: readonly MaskComponent[];
  readonly settings: LocalAdjustSettings;
  /** How this mask's selection combines with prior masks (Lightroom-style layer refine). */
  readonly combineWithPrevious?: MaskCombineMode;
}

export interface PhotoEditSettings {
  readonly version: 3;
  readonly crop: CropSettings;
  readonly adjustments: AdjustmentSettings;
  readonly curves: CurvesSettings;
  readonly colorGrading: ColorGradingSettings;
  readonly hsl: HslSettings;
  readonly effects: EffectSettings;
  readonly masks: readonly EditMask[];
  readonly retouch: FrequencySeparationRetouch | null;
}

export type AdjustmentKey = keyof AdjustmentSettings;
export type EffectSliderKey = 'vignetteAmount' | 'ortonAmount' | 'grainAmount' | 'grainSize';
export type ColorWheelRegion = 'shadows' | 'midtones' | 'highlights';
export type ColorWheelKey = keyof ColorWheelSettings;
export type ColorGradingGlobalKey = 'blending' | 'balance';
export type HslChannel = keyof HslBandSettings;

export const ADJUSTMENT_RANGES: Record<AdjustmentKey, readonly [number, number]> = {
  exposure: [-3, 3],
  contrast: [-100, 100],
  highlights: [-100, 100],
  shadows: [-100, 100],
  whites: [-100, 100],
  blacks: [-100, 100],
  temperature: [-100, 100],
  saturation: [-100, 100],
  vibrance: [-100, 100],
  clarity: [-100, 100],
  texture: [-100, 100],
  dehaze: [-100, 100],
};

export const EFFECT_RANGES: Record<EffectSliderKey, readonly [number, number]> = {
  vignetteAmount: [-100, 100],
  ortonAmount: [0, 100],
  grainAmount: [0, 100],
  grainSize: [0, 100],
};

export const COLOR_WHEEL_RANGES: Record<ColorWheelKey, readonly [number, number]> = {
  hue: [0, 360],
  saturation: [0, 100],
  luminance: [-100, 100],
};

export const COLOR_GRADING_GLOBAL_RANGES: Record<ColorGradingGlobalKey, readonly [number, number]> = {
  blending: [0, 100],
  balance: [-100, 100],
};

export const HSL_CHANNEL_RANGES: Record<HslChannel, readonly [number, number]> = {
  hue: [-100, 100],
  saturation: [-100, 100],
  luminance: [-100, 100],
};

export const HSL_BAND_HUES: Record<HslBand, number> = {
  red: 0,
  orange: 30,
  yellow: 60,
  green: 120,
  aqua: 180,
  blue: 240,
  purple: 275,
  magenta: 315,
};

export const HSL_BAND_LABELS: Record<HslBand, string> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  aqua: 'Aqua',
  blue: 'Blue',
  purple: 'Purple',
  magenta: 'Magenta',
};

function defaultCropSettings(): CropSettings {
  return {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    rotation: 0,
    straighten: 0,
    aspect: 'free',
    constrain: true,
  };
}

function defaultAdjustmentSettings(): AdjustmentSettings {
  return {
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    temperature: 0,
    saturation: 0,
    vibrance: 0,
    clarity: 0,
    texture: 0,
    dehaze: 0,
  };
}

function defaultColorWheelSettings(): ColorWheelSettings {
  return {
    hue: 0,
    saturation: 0,
    luminance: 0,
  };
}

export function defaultColorGradingSettings(): ColorGradingSettings {
  return {
    shadows: defaultColorWheelSettings(),
    midtones: defaultColorWheelSettings(),
    highlights: defaultColorWheelSettings(),
    blending: 50,
    balance: 0,
  };
}

function defaultHslBandSettings(): HslBandSettings {
  return {
    hue: 0,
    saturation: 0,
    luminance: 0,
  };
}

export function defaultHslSettings(): HslSettings {
  return {
    red: defaultHslBandSettings(),
    orange: defaultHslBandSettings(),
    yellow: defaultHslBandSettings(),
    green: defaultHslBandSettings(),
    aqua: defaultHslBandSettings(),
    blue: defaultHslBandSettings(),
    purple: defaultHslBandSettings(),
    magenta: defaultHslBandSettings(),
  };
}

function defaultEffectSettings(seed: number): EffectSettings {
  return {
    vignetteAmount: 0,
    ortonAmount: 0,
    grainAmount: 0,
    grainSize: 50,
    grainSeed: seed,
  };
}

function defaultCurvePoints(): readonly CurvePoint[] {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];
}

export function defaultCurvesSettings(): CurvesSettings {
  return {
    rgb: defaultCurvePoints(),
    r: defaultCurvePoints(),
    g: defaultCurvePoints(),
    b: defaultCurvePoints(),
  };
}

export function defaultLocalAdjustSettings(): LocalAdjustSettings {
  return {
    adjustments: defaultAdjustmentSettings(),
    curves: defaultCurvesSettings(),
    colorGrading: defaultColorGradingSettings(),
    hsl: defaultHslSettings(),
    ortonAmount: 0,
  };
}

export function createEmptyMask(id: string, name: string, width: number, height: number): EditMask {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const alpha = new Uint8Array(w * h);
  return {
    id,
    name,
    invert: false,
    amount: 100,
    width: w,
    height: h,
    alphaBase64: uint8ToBase64(alpha),
    components: [],
    settings: defaultLocalAdjustSettings(),
  };
}

export function createBrushComponent(
  id: string,
  name: string,
  mode: MaskCombineMode,
  width: number,
  height: number,
  alphaBase64?: string
): MaskComponent {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return {
    id,
    name,
    kind: 'brush',
    mode,
    invert: false,
    width: w,
    height: h,
    alphaBase64: alphaBase64 ?? uint8ToBase64(new Uint8Array(w * h)),
  };
}

export function createLinearComponent(
  id: string,
  name: string,
  mode: MaskCombineMode,
  linear: MaskLinearGeometry
): MaskComponent {
  return {
    id,
    name,
    kind: 'linear',
    mode,
    invert: false,
    linear,
  };
}

export function createRadialComponent(
  id: string,
  name: string,
  mode: MaskCombineMode,
  radial: MaskRadialGeometry
): MaskComponent {
  return {
    id,
    name,
    kind: 'radial',
    mode,
    invert: false,
    radial,
  };
}

export function createColorRangeComponent(
  id: string,
  name: string,
  mode: MaskCombineMode,
  width: number,
  height: number,
  colorRange: MaskColorRange,
  alphaBase64: string
): MaskComponent {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return {
    id,
    name,
    kind: 'colorRange',
    mode,
    invert: false,
    width: w,
    height: h,
    colorRange,
    alphaBase64,
  };
}

export function createLuminanceRangeComponent(
  id: string,
  name: string,
  mode: MaskCombineMode,
  width: number,
  height: number,
  luminanceRange: MaskLuminanceRange,
  alphaBase64: string
): MaskComponent {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return {
    id,
    name,
    kind: 'luminanceRange',
    mode,
    invert: false,
    width: w,
    height: h,
    luminanceRange,
    alphaBase64,
  };
}

export function createAiMaskComponent(
  id: string,
  name: string,
  kind: AiMaskKind,
  mode: MaskCombineMode,
  width: number,
  height: number,
  alphaBase64: string,
  feather = 0
): MaskComponent {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return {
    id,
    name,
    kind,
    mode,
    invert: false,
    width: w,
    height: h,
    alphaBase64,
    feather: clamp(feather, [0, 100]),
  };
}

export function uint8ToBase64(data: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function createDefaultSettings(seed: number = Math.random() * 1000): PhotoEditSettings {
  return {
    version: 3,
    crop: defaultCropSettings(),
    adjustments: defaultAdjustmentSettings(),
    curves: defaultCurvesSettings(),
    colorGrading: defaultColorGradingSettings(),
    hsl: defaultHslSettings(),
    effects: defaultEffectSettings(seed),
    masks: [],
    retouch: null,
  };
}

function clamp(value: number, range: readonly [number, number]): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(range[1], Math.max(range[0], value));
}

export function clampAdjustment(key: AdjustmentKey, value: number): number {
  return clamp(value, ADJUSTMENT_RANGES[key]);
}

export function clampEffect(key: EffectSliderKey, value: number): number {
  return clamp(value, EFFECT_RANGES[key]);
}

export function clampColorWheel(key: ColorWheelKey, value: number): number {
  return clamp(value, COLOR_WHEEL_RANGES[key]);
}

export function clampColorGradingGlobal(key: ColorGradingGlobalKey, value: number): number {
  return clamp(value, COLOR_GRADING_GLOBAL_RANGES[key]);
}

export function clampHslChannel(key: HslChannel, value: number): number {
  return clamp(value, HSL_CHANNEL_RANGES[key]);
}

function clampCrop(crop: CropSettings): CropSettings {
  const width = clamp(crop.width, [0.02, 1]);
  const height = clamp(crop.height, [0.02, 1]);
  const x = clamp(crop.x, [0, 1 - width]);
  const y = clamp(crop.y, [0, 1 - height]);
  const rotation = ((Math.round(crop.rotation / 90) * 90) % 360 + 360) % 360;
  return {
    x,
    y,
    width,
    height,
    rotation: rotation as CropSettings['rotation'],
    straighten: clamp(crop.straighten, [-45, 45]),
    aspect: crop.aspect,
    constrain: Boolean(crop.constrain),
  };
}

function clampColorWheelSettings(wheel: ColorWheelSettings): ColorWheelSettings {
  return {
    hue: clampColorWheel('hue', wheel.hue),
    saturation: clampColorWheel('saturation', wheel.saturation),
    luminance: clampColorWheel('luminance', wheel.luminance),
  };
}

function clampColorGrading(grading: ColorGradingSettings): ColorGradingSettings {
  return {
    shadows: clampColorWheelSettings(grading.shadows),
    midtones: clampColorWheelSettings(grading.midtones),
    highlights: clampColorWheelSettings(grading.highlights),
    blending: clampColorGradingGlobal('blending', grading.blending),
    balance: clampColorGradingGlobal('balance', grading.balance),
  };
}

function clampHslBand(band: HslBandSettings): HslBandSettings {
  return {
    hue: clampHslChannel('hue', band.hue),
    saturation: clampHslChannel('saturation', band.saturation),
    luminance: clampHslChannel('luminance', band.luminance),
  };
}

function clampHsl(hsl: HslSettings): HslSettings {
  return {
    red: clampHslBand(hsl.red),
    orange: clampHslBand(hsl.orange),
    yellow: clampHslBand(hsl.yellow),
    green: clampHslBand(hsl.green),
    aqua: clampHslBand(hsl.aqua),
    blue: clampHslBand(hsl.blue),
    purple: clampHslBand(hsl.purple),
    magenta: clampHslBand(hsl.magenta),
  };
}

export function clampCurvePoints(points: readonly CurvePoint[]): readonly CurvePoint[] {
  const cleaned = points
    .map((point) => ({ x: clamp(point.x, [0, 1]), y: clamp(point.y, [0, 1]) }))
    .sort((a, b) => a.x - b.x);

  if (cleaned.length === 0) return defaultCurvePoints();

  const deduped: CurvePoint[] = [];
  for (const point of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.x - point.x) < 1e-4) {
      deduped[deduped.length - 1] = { x: prev.x, y: point.y };
      continue;
    }
    deduped.push(point);
  }

  if (deduped.length < 2) return defaultCurvePoints();
  return deduped;
}

export function clampCurvesSettings(curves: CurvesSettings): CurvesSettings {
  return {
    rgb: clampCurvePoints(curves.rgb),
    r: clampCurvePoints(curves.r),
    g: clampCurvePoints(curves.g),
    b: clampCurvePoints(curves.b),
  };
}

export function clampLocalAdjustSettings(local: LocalAdjustSettings): LocalAdjustSettings {
  const sourceAdjustments = local.adjustments ?? defaultAdjustmentSettings();
  const adjustments = { ...defaultAdjustmentSettings() };
  for (const key of Object.keys(ADJUSTMENT_RANGES) as AdjustmentKey[]) {
    adjustments[key] = clampAdjustment(key, sourceAdjustments[key] ?? 0);
  }
  return {
    adjustments,
    curves: clampCurvesSettings(local.curves ?? defaultCurvesSettings()),
    colorGrading: clampColorGrading(local.colorGrading ?? defaultColorGradingSettings()),
    hsl: clampHsl(local.hsl ?? defaultHslSettings()),
    ortonAmount: clampEffect('ortonAmount', local.ortonAmount ?? 0),
  };
}

function clampLinearGeometry(linear: MaskLinearGeometry): MaskLinearGeometry {
  return {
    originX: Number.isFinite(linear.originX) ? linear.originX : 0,
    originY: Number.isFinite(linear.originY) ? linear.originY : 0,
    dirX: Number.isFinite(linear.dirX) ? linear.dirX : 0,
    dirY: Number.isFinite(linear.dirY) ? linear.dirY : 1,
    feather: clamp(linear.feather, [0, 500]),
  };
}

function clampRadialGeometry(radial: MaskRadialGeometry): MaskRadialGeometry {
  return {
    cx: Number.isFinite(radial.cx) ? radial.cx : 0,
    cy: Number.isFinite(radial.cy) ? radial.cy : 0,
    radius: Math.max(0.5, Number.isFinite(radial.radius) ? radial.radius : 0.5),
    feather: clamp(radial.feather, [0, 100]),
  };
}

function clampColorRange(colorRange: MaskColorRange): MaskColorRange {
  return {
    hue: clamp(colorRange.hue, [0, 360]),
    saturation: clamp(colorRange.saturation, [0, 100]),
    luminance: clamp(colorRange.luminance, [0, 100]),
    range: clamp(colorRange.range, [0, 100]),
    softness: clamp(colorRange.softness, [0, 100]),
  };
}

function clampLuminanceRange(luminanceRange: MaskLuminanceRange): MaskLuminanceRange {
  const min = clamp(luminanceRange.min, [0, 100]);
  const max = clamp(luminanceRange.max, [0, 100]);
  return {
    min: Math.min(min, max),
    max: Math.max(min, max),
    softness: clamp(luminanceRange.softness, [0, 100]),
  };
}

function clampMaskComponent(component: MaskComponent, maskWidth: number, maskHeight: number): MaskComponent {
  const kind: MaskComponentKind =
    component.kind === 'linear' ||
    component.kind === 'radial' ||
    component.kind === 'brush' ||
    component.kind === 'colorRange' ||
    component.kind === 'luminanceRange' ||
    component.kind === 'subject' ||
    component.kind === 'background' ||
    component.kind === 'sky'
      ? component.kind
      : 'brush';
  const mode: MaskCombineMode =
    component.mode === 'subtract' || component.mode === 'intersect' || component.mode === 'add'
      ? component.mode
      : 'add';
  const base: MaskComponent = {
    id: typeof component.id === 'string' && component.id ? component.id : `comp_${Math.random().toString(36).slice(2, 8)}`,
    name: (typeof component.name === 'string' ? component.name : '').trim() || 'Component',
    kind,
    mode,
    invert: Boolean(component.invert),
  };

  if (kind === 'linear') {
    const linear = component.linear ?? {
      originX: maskWidth * 0.5,
      originY: maskHeight * 0.5,
      dirX: 0,
      dirY: maskHeight * 0.25,
      feather: 50,
    };
    return { ...base, linear: clampLinearGeometry(linear) };
  }

  if (kind === 'radial') {
    const radial = component.radial ?? {
      cx: maskWidth * 0.5,
      cy: maskHeight * 0.5,
      radius: Math.min(maskWidth, maskHeight) * 0.25,
      feather: 50,
    };
    return { ...base, radial: clampRadialGeometry(radial) };
  }

  const width = Math.max(1, Math.round(component.width ?? maskWidth));
  const height = Math.max(1, Math.round(component.height ?? maskHeight));
  const isAi = kind === 'subject' || kind === 'background' || kind === 'sky';
  const alphaBase64 =
    typeof component.alphaBase64 === 'string'
      ? component.alphaBase64
      : uint8ToBase64(new Uint8Array(width * height));

  if (kind === 'colorRange') {
    const colorRange = component.colorRange ?? {
      hue: 0,
      saturation: 50,
      luminance: 50,
      range: 40,
      softness: 40,
    };
    return {
      ...base,
      width,
      height,
      colorRange: clampColorRange(colorRange),
      alphaBase64,
    };
  }

  if (kind === 'luminanceRange') {
    const luminanceRange = component.luminanceRange ?? {
      min: 0,
      max: 50,
      softness: 20,
    };
    return {
      ...base,
      width,
      height,
      luminanceRange: clampLuminanceRange(luminanceRange),
      alphaBase64,
    };
  }

  return {
    ...base,
    width,
    height,
    alphaBase64,
    ...(isAi ? { feather: clamp(typeof component.feather === 'number' ? component.feather : 0, [0, 100]) } : {}),
  };
}

function migrateMaskComponents(
  mask: EditMask | (Omit<EditMask, 'components'> & { components?: readonly MaskComponent[] }),
  width: number,
  height: number
): readonly MaskComponent[] {
  if (Array.isArray(mask.components)) {
    return mask.components.map((component, index) => {
      const clamped = clampMaskComponent(component, width, height);
      if (index === 0 && clamped.mode !== 'add') {
        return { ...clamped, mode: 'add' as const };
      }
      return clamped;
    });
  }

  const alphaBase64 =
    typeof mask.alphaBase64 === 'string' ? mask.alphaBase64 : uint8ToBase64(new Uint8Array(width * height));
  const alpha = (() => {
    try {
      return base64ToUint8(alphaBase64);
    } catch {
      return new Uint8Array(width * height);
    }
  })();
  const hasPaint = alpha.some((value) => value > 0);
  if (!hasPaint) return [];

  return [
    createBrushComponent(
      `${mask.id}_brush`,
      'Brush 1',
      'add',
      width,
      height,
      alphaBase64
    ),
  ];
}

function clampMask(mask: EditMask): EditMask {
  const width = Math.max(1, Math.round(mask.width));
  const height = Math.max(1, Math.round(mask.height));
  const components = migrateMaskComponents(mask, width, height);
  const combineWithPrevious: MaskCombineMode | undefined =
    mask.combineWithPrevious === 'subtract' || mask.combineWithPrevious === 'intersect'
      ? mask.combineWithPrevious
      : mask.combineWithPrevious === 'add'
        ? 'add'
        : undefined;

  return {
    id: mask.id,
    name: mask.name.trim() || 'Mask',
    invert: Boolean(mask.invert),
    amount: clamp(mask.amount, [0, 100]),
    width,
    height,
    alphaBase64: typeof mask.alphaBase64 === 'string' ? mask.alphaBase64 : uint8ToBase64(new Uint8Array(width * height)),
    components,
    settings: clampLocalAdjustSettings(mask.settings ?? defaultLocalAdjustSettings()),
    ...(combineWithPrevious !== undefined ? { combineWithPrevious } : {}),
  };
}

function clampFrequencySeparationRetouch(
  retouch: FrequencySeparationRetouch | null | undefined
): FrequencySeparationRetouch | null {
  if (!retouch) return null;
  if (typeof retouch.lowFreqBase64 !== 'string' || typeof retouch.highFreqBase64 !== 'string') {
    return null;
  }
  const width = Math.max(1, Math.round(retouch.width));
  const height = Math.max(1, Math.round(retouch.height));
  const medianRadius = Math.min(12, Math.max(1, Math.round(retouch.medianRadius)));
  return {
    medianRadius,
    width,
    height,
    lowFreqBase64: retouch.lowFreqBase64,
    highFreqBase64: retouch.highFreqBase64,
  };
}

export function clampSettings(settings: PhotoEditSettings): PhotoEditSettings {
  const sourceAdjustments = settings.adjustments ?? defaultAdjustmentSettings();
  const adjustments = { ...defaultAdjustmentSettings() };
  for (const key of Object.keys(ADJUSTMENT_RANGES) as AdjustmentKey[]) {
    adjustments[key] = clampAdjustment(key, sourceAdjustments[key] ?? 0);
  }

  const sourceEffects = settings.effects ?? defaultEffectSettings(0);
  const effects = { ...defaultEffectSettings(sourceEffects.grainSeed) };
  for (const key of Object.keys(EFFECT_RANGES) as EffectSliderKey[]) {
    effects[key] = clampEffect(key, sourceEffects[key] ?? 0);
  }
  effects.grainSeed = Number.isFinite(sourceEffects.grainSeed) ? sourceEffects.grainSeed : 0;

  return {
    version: 3,
    crop: clampCrop(settings.crop),
    adjustments,
    curves: clampCurvesSettings(settings.curves ?? defaultCurvesSettings()),
    colorGrading: clampColorGrading(settings.colorGrading),
    hsl: clampHsl(settings.hsl),
    effects,
    masks: (settings.masks ?? []).map(clampMask),
    retouch: clampFrequencySeparationRetouch(settings.retouch),
  };
}

function isColorWheelSettings(value: unknown): value is ColorWheelSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.hue === 'number' && typeof record.saturation === 'number' && typeof record.luminance === 'number';
}

function isColorGradingSettings(value: unknown): value is ColorGradingSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    isColorWheelSettings(record.shadows) &&
    isColorWheelSettings(record.midtones) &&
    isColorWheelSettings(record.highlights) &&
    typeof record.blending === 'number' &&
    typeof record.balance === 'number'
  );
}

function isHslSettings(value: unknown): value is HslSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return HSL_BANDS.every((band) => {
    const bandValue = record[band];
    if (typeof bandValue !== 'object' || bandValue === null) return false;
    const bandRecord = bandValue as Record<string, unknown>;
    return typeof bandRecord.hue === 'number' && typeof bandRecord.saturation === 'number' && typeof bandRecord.luminance === 'number';
  });
}

export type PresetSettings = Readonly<Pick<AdjustmentSettings, AdjustmentKey>> &
  Readonly<Pick<EffectSettings, 'vignetteAmount' | 'ortonAmount' | 'grainAmount' | 'grainSize'>> & {
    readonly colorGrading: ColorGradingSettings;
    readonly hsl: HslSettings;
    readonly curves: CurvesSettings;
  };

export function extractPresetSettings(settings: PhotoEditSettings): PresetSettings {
  const { grainSeed, ...effectSliders } = settings.effects;
  void grainSeed;
  return {
    ...settings.adjustments,
    ...effectSliders,
    colorGrading: settings.colorGrading,
    hsl: settings.hsl,
    curves: settings.curves,
  };
}

export function applyPresetSettings(base: PhotoEditSettings, preset: PresetSettings): PhotoEditSettings {
  return clampSettings({
    version: 3,
    crop: base.crop,
    adjustments: {
      exposure: preset.exposure,
      contrast: preset.contrast,
      highlights: preset.highlights,
      shadows: preset.shadows,
      whites: preset.whites,
      blacks: preset.blacks,
      temperature: preset.temperature,
      saturation: preset.saturation,
      vibrance: preset.vibrance,
      clarity: preset.clarity,
      texture: preset.texture,
      dehaze: preset.dehaze,
    },
    curves: preset.curves,
    colorGrading: preset.colorGrading,
    hsl: preset.hsl,
    effects: {
      vignetteAmount: preset.vignetteAmount,
      ortonAmount: preset.ortonAmount,
      grainAmount: preset.grainAmount,
      grainSize: preset.grainSize,
      grainSeed: base.effects.grainSeed,
    },
    masks: base.masks,
    retouch: base.retouch,
  });
}

function isCurvePoint(value: unknown): value is CurvePoint {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.x === 'number' && typeof record.y === 'number';
}

function isCurvesSettings(value: unknown): value is CurvesSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (['rgb', 'r', 'g', 'b'] as const).every((channel) => {
    const points = record[channel];
    return Array.isArray(points) && points.length >= 2 && points.every(isCurvePoint);
  });
}

export function isPresetSettings(value: unknown): value is PresetSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  if ('version' in record && record.version !== 1) return false;
  const keys: (AdjustmentKey | EffectSliderKey)[] = [
    ...(Object.keys(ADJUSTMENT_RANGES) as AdjustmentKey[]),
    'vignetteAmount',
    'ortonAmount',
    'grainAmount',
    'grainSize',
  ];
  if (!keys.every((key) => typeof record[key] === 'number')) return false;
  if (!isColorGradingSettings(record.colorGrading)) return false;
  if (!isHslSettings(record.hsl)) return false;
  if (!isCurvesSettings(record.curves)) return false;
  return true;
}

export function isPhotoEditSettings(value: unknown): value is PhotoEditSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.adjustments === 'object' &&
    record.adjustments !== null &&
    typeof record.effects === 'object' &&
    record.effects !== null &&
    typeof record.crop === 'object' &&
    record.crop !== null
  );
}

export function serializePhotoEditSettings(settings: PhotoEditSettings): string {
  return JSON.stringify(clampSettings(settings));
}

export function parsePhotoEditSettings(json: string): PhotoEditSettings | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isPhotoEditSettings(parsed)) return null;
    return clampSettings(parsed);
  } catch {
    return null;
  }
}

export function serializePresetSettings(settings: PresetSettings): string {
  return JSON.stringify({ version: 1 as const, ...settings });
}

export function parsePresetSettings(json: string): PresetSettings | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record: Record<string, unknown> = { ...parsed };
    delete record.version;

    if (typeof record.colorGrading !== 'object' || record.colorGrading === null) {
      record.colorGrading = defaultColorGradingSettings();
    }
    if (typeof record.hsl !== 'object' || record.hsl === null) {
      record.hsl = defaultHslSettings();
    }
    if (typeof record.curves !== 'object' || record.curves === null) {
      record.curves = defaultCurvesSettings();
    }
    if (typeof record.contrast !== 'number') {
      record.contrast = 0;
    }
    if (typeof record.dehaze !== 'number') {
      record.dehaze = 0;
    }

    if (!isPresetSettings(record)) return null;
    return {
      exposure: record.exposure,
      contrast: record.contrast,
      highlights: record.highlights,
      shadows: record.shadows,
      whites: record.whites,
      blacks: record.blacks,
      temperature: record.temperature,
      saturation: record.saturation,
      vibrance: record.vibrance,
      clarity: record.clarity,
      texture: record.texture,
      dehaze: record.dehaze,
      vignetteAmount: record.vignetteAmount,
      ortonAmount: record.ortonAmount,
      grainAmount: record.grainAmount,
      grainSize: record.grainSize,
      colorGrading: clampColorGrading(record.colorGrading),
      hsl: clampHsl(record.hsl),
      curves: clampCurvesSettings(record.curves),
    };
  } catch {
    return null;
  }
}
