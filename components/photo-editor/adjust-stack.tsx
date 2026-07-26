'use client';

import { LightPanel } from './light-panel';
import { CurvesPanel } from './curves-panel';
import { ColorPanel } from './color-panel';
import { ColorGradingPanel } from './color-grading-panel';
import { HslPanel } from './hsl-panel';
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
}

export function AdjustStack({
  adjustments,
  curves,
  colorGrading,
  hsl,
  callbacks,
  titlePrefix = '',
}: AdjustStackProps) {
  return (
    <div className='space-y-6'>
      <section className='space-y-3'>
        <p className='text-xs font-semibold text-foreground'>{titlePrefix}Light</p>
        <LightPanel
          adjustments={adjustments}
          onChange={(key, value) => callbacks.onAdjustment(key, value)}
          onCommit={(key, value) => callbacks.onAdjustment(key, value, { commit: true })}
        />
      </section>
      <div className='h-px bg-border' />
      <section className='space-y-3'>
        <p className='text-xs font-semibold text-foreground'>{titlePrefix}Curves</p>
        <CurvesPanel
          curves={curves}
          onChange={(channel, points) => callbacks.onCurves(channel, points)}
          onCommit={(channel, points) => callbacks.onCurves(channel, points, { commit: true })}
        />
      </section>
      <div className='h-px bg-border' />
      <section className='space-y-3'>
        <p className='text-xs font-semibold text-foreground'>{titlePrefix}Color</p>
        <ColorPanel
          adjustments={adjustments}
          onChange={(key, value) => callbacks.onAdjustment(key, value)}
          onCommit={(key, value) => callbacks.onAdjustment(key, value, { commit: true })}
        />
      </section>
      <div className='h-px bg-border' />
      <section className='space-y-3'>
        <p className='text-xs font-semibold text-foreground'>{titlePrefix}Color Grading</p>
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
      </section>
      <div className='h-px bg-border' />
      <section className='space-y-3'>
        <p className='text-xs font-semibold text-foreground'>{titlePrefix}HSL</p>
        <HslPanel
          hsl={hsl}
          onChange={(band, channel, value) => callbacks.onHsl(band, channel, value)}
          onCommit={(band, channel, value) => callbacks.onHsl(band, channel, value, { commit: true })}
        />
      </section>
    </div>
  );
}
