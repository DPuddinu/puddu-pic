'use client';

import { LightPanel } from './light-panel';
import { CurvesPanel } from './curves-panel';
import { ColorPanel } from './color-panel';
import { ColorGradingPanel } from './color-grading-panel';
import { HslPanel } from './hsl-panel';
import { EditorCategoryDrawer, type EditorCategory } from './editor-category-drawer';
import type {
  AdjustmentKey,
  AdjustmentSettings,
  ColorGradingGlobalKey,
  ColorGradingSettings,
  ColorWheelRegion,
  CurveChannel,
  CurvePoint,
  CurvesSettings,
  HslBand,
  HslChannel,
  HslSettings,
} from '@/lib/photo-editor/types';

export interface AdjustStackCallbacks {
  readonly onAdjustment: (key: AdjustmentKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onCurves: (channel: CurveChannel, points: readonly CurvePoint[], opts?: { commit?: boolean }) => void;
  readonly onColorWheel: (
    region: ColorWheelRegion,
    hue: number,
    saturation: number,
    opts?: { commit?: boolean }
  ) => void;
  readonly onColorWheelLuminance: (region: ColorWheelRegion, value: number, opts?: { commit?: boolean }) => void;
  readonly onColorGradingGlobal: (key: ColorGradingGlobalKey, value: number, opts?: { commit?: boolean }) => void;
  readonly onHsl: (band: HslBand, channel: HslChannel, value: number, opts?: { commit?: boolean }) => void;
}

interface AdjustStackProps {
  readonly adjustments: AdjustmentSettings;
  readonly curves: CurvesSettings;
  readonly colorGrading: ColorGradingSettings;
  readonly hsl: HslSettings;
  readonly callbacks: AdjustStackCallbacks;
  readonly titlePrefix?: string;
  readonly extraCategories?: readonly EditorCategory[];
}

function countNonZero(values: readonly number[]): number {
  return values.filter((value) => Math.abs(value) > 0.001).length;
}

export function AdjustStack({
  adjustments,
  curves,
  colorGrading,
  hsl,
  callbacks,
  titlePrefix = '',
  extraCategories = [],
}: AdjustStackProps) {
  const lightActive = countNonZero([
    adjustments.exposure,
    adjustments.contrast,
    adjustments.highlights,
    adjustments.shadows,
    adjustments.whites,
    adjustments.blacks,
  ]);
  const colorActive = countNonZero([adjustments.temperature, adjustments.saturation, adjustments.vibrance]);
  const gradingActive = countNonZero([
    colorGrading.shadows.hue,
    colorGrading.shadows.saturation,
    colorGrading.shadows.luminance,
    colorGrading.midtones.hue,
    colorGrading.midtones.saturation,
    colorGrading.midtones.luminance,
    colorGrading.highlights.hue,
    colorGrading.highlights.saturation,
    colorGrading.highlights.luminance,
    colorGrading.balance,
    colorGrading.blending - 50,
  ]);
  const hslActive = countNonZero(
    Object.values(hsl).flatMap((band) => [band.hue, band.saturation, band.luminance])
  );
  const curvesActive = Object.values(curves).some(
    (points) =>
      points.length !== 2 ||
      points[0]?.x !== 0 ||
      points[0]?.y !== 0 ||
      points[1]?.x !== 1 ||
      points[1]?.y !== 1
  );

  const categories: EditorCategory[] = [
    {
      id: 'light',
      label: `${titlePrefix}Light`,
      description: 'Exposure, contrast, and tonal range',
      badge: lightActive > 0 ? String(lightActive) : null,
      content: (
        <LightPanel
          adjustments={adjustments}
          onChange={(key, value) => callbacks.onAdjustment(key, value)}
          onCommit={(key, value) => callbacks.onAdjustment(key, value, { commit: true })}
        />
      ),
    },
    {
      id: 'curves',
      label: `${titlePrefix}Curves`,
      description: 'Tone curve and channel mapping',
      badge: curvesActive ? 'On' : null,
      content: (
        <CurvesPanel
          curves={curves}
          onChange={(channel, points) => callbacks.onCurves(channel, points)}
          onCommit={(channel, points) => callbacks.onCurves(channel, points, { commit: true })}
        />
      ),
    },
    {
      id: 'color',
      label: `${titlePrefix}Color`,
      description: 'Temperature, saturation, vibrance',
      badge: colorActive > 0 ? String(colorActive) : null,
      content: (
        <ColorPanel
          adjustments={adjustments}
          onChange={(key, value) => callbacks.onAdjustment(key, value)}
          onCommit={(key, value) => callbacks.onAdjustment(key, value, { commit: true })}
        />
      ),
    },
    {
      id: 'color-grading',
      label: `${titlePrefix}Color Grading`,
      description: 'Shadows, midtones, and highlights',
      badge: gradingActive > 0 ? String(gradingActive) : null,
      content: (
        <ColorGradingPanel
          colorGrading={colorGrading}
          onWheelChange={(region, hue, saturation) => callbacks.onColorWheel(region, hue, saturation)}
          onWheelCommit={(region, hue, saturation) =>
            callbacks.onColorWheel(region, hue, saturation, { commit: true })
          }
          onLuminanceChange={(region, value) => callbacks.onColorWheelLuminance(region, value)}
          onLuminanceCommit={(region, value) => callbacks.onColorWheelLuminance(region, value, { commit: true })}
          onGlobalChange={(key, value) => callbacks.onColorGradingGlobal(key, value)}
          onGlobalCommit={(key, value) => callbacks.onColorGradingGlobal(key, value, { commit: true })}
        />
      ),
    },
    {
      id: 'hsl',
      label: `${titlePrefix}HSL`,
      description: 'Per-band hue, sat, and luminance',
      badge: hslActive > 0 ? String(hslActive) : null,
      content: (
        <HslPanel
          hsl={hsl}
          onChange={(band, channel, value) => callbacks.onHsl(band, channel, value)}
          onCommit={(band, channel, value) => callbacks.onHsl(band, channel, value, { commit: true })}
        />
      ),
    },
  ];

  return <EditorCategoryDrawer categories={[...categories, ...extraCategories]} />;
}
