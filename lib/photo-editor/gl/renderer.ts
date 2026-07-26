import type { PhotoEditSettings } from '../types';
import { bakeCurvesLut } from '../curves';
import { base64ToUint8 } from '../types';
import { globalSettingsWithoutMasks, maskHasLocalEffect, mergeGlobalWithLocal } from '../mask-merge';
import {
  bindRenderTarget,
  createFloatSourceTexture,
  createMaskTexture,
  createProgram,
  createRenderTarget,
  createSourceTexture,
  drawFullscreenQuad,
  updateMaskTexture,
  type Program,
  type RenderTarget,
} from './webgl-utils';
import {
  BLUR_FRAGMENT_SOURCE,
  COPY_FRAGMENT_SOURCE,
  GEOMETRY_ADJUST_FRAGMENT_SOURCE,
  GRAIN_FRAGMENT_SOURCE,
  MASK_BLEND_FRAGMENT_SOURCE,
  MASK_OVERLAY_FRAGMENT_SOURCE,
  ORTON_FRAGMENT_SOURCE,
  UNSHARP_FRAGMENT_SOURCE,
} from './shaders';
import { canonicalDimensions, rotatedFrameDimensions, rotationQuarterTurns } from './geometry';

const REFERENCE_LONG_EDGE = 1600;
const CURVES_LUT_SIZE = 256;
const DEFAULT_MASK_OVERLAY_COLOR = [1.0, 0.2, 0.55] as const;
const DEFAULT_MASK_OVERLAY_OPACITY = 0.55;

export interface RenderOutputSize {
  readonly width: number;
  readonly height: number;
}

export interface RenderTileRegion {
  readonly fullWidth: number;
  readonly fullHeight: number;
  readonly originX: number;
  readonly originY: number;
}

export interface MaskOverlayOptions {
  readonly maskId: string;
  readonly color?: readonly [number, number, number];
  readonly opacity?: number;
}

export class PhotoEditorRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly canvasElement: HTMLCanvasElement;
  private sourceTexture: WebGLTexture | null = null;
  private sourceWidth = 0;
  private sourceHeight = 0;
  private sourceIsLinear = false;
  private curvesLutTexture: WebGLTexture | null = null;
  private readonly maskTextures = new Map<string, WebGLTexture>();
  private readonly liveMaskAlphas = new Map<string, { data: Uint8Array; width: number; height: number }>();

  private readonly geometryProgram: Program;
  private readonly blurProgram: Program;
  private readonly unsharpProgram: Program;
  private readonly ortonProgram: Program;
  private readonly grainProgram: Program;
  private readonly copyProgram: Program;
  private readonly maskBlendProgram: Program;
  private readonly maskOverlayProgram: Program;

  private targets = new Map<string, RenderTarget>();

  get canvas(): HTMLCanvasElement {
    return this.canvasElement;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvasElement = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not supported in this browser');
    this.gl = gl;
    gl.drawingBufferColorSpace = 'srgb';
    gl.unpackColorSpace = 'srgb';

    this.geometryProgram = createProgram(gl, GEOMETRY_ADJUST_FRAGMENT_SOURCE);
    if (!this.geometryProgram.hasUniform('uContrast') || !this.geometryProgram.hasUniform('uSourceLinear')) {
      throw new Error('Photo editor shader is outdated. Hard-refresh the page.');
    }
    this.blurProgram = createProgram(gl, BLUR_FRAGMENT_SOURCE);
    this.unsharpProgram = createProgram(gl, UNSHARP_FRAGMENT_SOURCE);
    this.ortonProgram = createProgram(gl, ORTON_FRAGMENT_SOURCE);
    this.grainProgram = createProgram(gl, GRAIN_FRAGMENT_SOURCE);
    this.copyProgram = createProgram(gl, COPY_FRAGMENT_SOURCE);
    this.maskBlendProgram = createProgram(gl, MASK_BLEND_FRAGMENT_SOURCE);
    this.maskOverlayProgram = createProgram(gl, MASK_OVERLAY_FRAGMENT_SOURCE);
    this.curvesLutTexture = this.createCurvesLutTexture();
  }

  private createCurvesLutTexture(): WebGLTexture {
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) throw new Error('Could not create curves LUT texture');
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CURVES_LUT_SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return texture;
  }

  private uploadCurvesLut(settings: PhotoEditSettings) {
    if (!this.curvesLutTexture) return;
    const gl = this.gl;
    const data = bakeCurvesLut(settings.curves);
    gl.bindTexture(gl.TEXTURE_2D, this.curvesLutTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CURVES_LUT_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  loadImage(source: TexImageSource, width: number, height: number) {
    if (this.sourceTexture) this.gl.deleteTexture(this.sourceTexture);
    this.sourceTexture = createSourceTexture(this.gl, source);
    this.sourceWidth = width;
    this.sourceHeight = height;
    this.sourceIsLinear = false;
  }

  loadFloatImage(data: Float32Array, width: number, height: number) {
    if (this.sourceTexture) this.gl.deleteTexture(this.sourceTexture);
    this.sourceTexture = createFloatSourceTexture(this.gl, data, width, height);
    this.sourceWidth = width;
    this.sourceHeight = height;
    this.sourceIsLinear = true;
  }

  getMaxSafeDimension(): number {
    const maxTexture = this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
    const maxRenderbuffer = this.gl.getParameter(this.gl.MAX_RENDERBUFFER_SIZE) as number;
    return Math.max(256, Math.min(maxTexture, maxRenderbuffer) - 8);
  }

  private target(name: string, width: number, height: number): RenderTarget {
    const existing = this.targets.get(name);
    if (existing && existing.width === width && existing.height === height) return existing;
    existing?.destroy();
    const created = createRenderTarget(this.gl, width, height);
    this.targets.set(name, created);
    return created;
  }

  setLiveMaskAlpha(maskId: string, data: Uint8Array, width: number, height: number) {
    this.liveMaskAlphas.set(maskId, { data, width, height });
    const existing = this.maskTextures.get(maskId);
    if (existing) {
      updateMaskTexture(this.gl, existing, data, width, height);
      return;
    }
    this.maskTextures.set(maskId, createMaskTexture(this.gl, data, width, height));
  }

  clearLiveMaskAlpha(maskId?: string) {
    if (maskId) this.liveMaskAlphas.delete(maskId);
    else this.liveMaskAlphas.clear();
  }

  private ensureMaskTexture(maskId: string, alphaBase64: string, width: number, height: number): WebGLTexture {
    const live = this.liveMaskAlphas.get(maskId);
    const data = live ? live.data : base64ToUint8(alphaBase64);
    const texWidth = live ? live.width : width;
    const texHeight = live ? live.height : height;
    const existing = this.maskTextures.get(maskId);
    if (existing) {
      updateMaskTexture(this.gl, existing, data, texWidth, texHeight);
      return existing;
    }
    const texture = createMaskTexture(this.gl, data, texWidth, texHeight);
    this.maskTextures.set(maskId, texture);
    return texture;
  }

  private separableBlur(sourceTexture: WebGLTexture, width: number, height: number, radiusPx: number): RenderTarget {
    const gl = this.gl;
    const horizontal = this.target('blurH', width, height);
    bindRenderTarget(gl, horizontal);
    this.blurProgram.setUniforms({
      uSource: { texture: sourceTexture, unit: 0 },
      uTexelStep: [1 / width, 0],
      uRadius: radiusPx,
    });
    this.blurProgram.use();
    drawFullscreenQuad(gl);

    const vertical = this.target('blurV', width, height);
    bindRenderTarget(gl, vertical);
    this.blurProgram.setUniforms({
      uSource: { texture: horizontal.texture, unit: 0 },
      uTexelStep: [0, 1 / height],
      uRadius: radiusPx,
    });
    this.blurProgram.use();
    drawFullscreenQuad(gl);

    return vertical;
  }

  private renderStack(
    settings: PhotoEditSettings,
    outputWidth: number,
    outputHeight: number,
    fullWidth: number,
    fullHeight: number,
    originX: number,
    originY: number,
    targetPrefix: string
  ): RenderTarget {
    const gl = this.gl;
    if (!this.sourceTexture || !this.curvesLutTexture) throw new Error('No image loaded');

    this.uploadCurvesLut(settings);

    const { rotatedWidth, rotatedHeight } = rotatedFrameDimensions(this.sourceWidth, this.sourceHeight, settings.crop.rotation);
    const canonical = canonicalDimensions(this.sourceWidth, this.sourceHeight, settings.crop.rotation, settings.crop.straighten);
    const straightenRad = (settings.crop.straighten * Math.PI) / 180;
    const longEdge = Math.max(fullWidth, fullHeight);
    const scale = longEdge / REFERENCE_LONG_EDGE;

    let current = this.target(`${targetPrefix}A`, outputWidth, outputHeight);
    bindRenderTarget(gl, current);
    this.geometryProgram.setUniforms({
      uSource: { texture: this.sourceTexture, unit: 0 },
      uCurvesLut: { texture: this.curvesLutTexture, unit: 1 },
      uCropOffset: [settings.crop.x, settings.crop.y],
      uCropSize: [settings.crop.width, settings.crop.height],
      uRotationSteps: rotationQuarterTurns(settings.crop.rotation),
      uStraightenSin: Math.sin(straightenRad),
      uStraightenCos: Math.cos(straightenRad),
      uRotatedSize: [rotatedWidth, rotatedHeight],
      uCanonicalSize: [canonical.width, canonical.height],
      uSourceLinear: this.sourceIsLinear ? 1 : 0,
      uExposure: settings.adjustments.exposure ?? 0,
      uContrast: settings.adjustments.contrast ?? 0,
      uHighlights: settings.adjustments.highlights ?? 0,
      uShadows: settings.adjustments.shadows ?? 0,
      uWhites: settings.adjustments.whites ?? 0,
      uBlacks: settings.adjustments.blacks ?? 0,
      uTemperature: settings.adjustments.temperature ?? 0,
      uSaturation: settings.adjustments.saturation ?? 0,
      uVibrance: settings.adjustments.vibrance ?? 0,
      uDehaze: settings.adjustments.dehaze ?? 0,
      uVignetteAmount: settings.effects.vignetteAmount,
      uOutputResolution: [outputWidth, outputHeight],
      uFullOutputResolution: [fullWidth, fullHeight],
      uVignetteUvOrigin: [originX / fullWidth, originY / fullHeight],
      uVignetteUvSize: [outputWidth / fullWidth, outputHeight / fullHeight],
      uGradeShadows: [settings.colorGrading.shadows.hue, 0, 0],
      uGradeMidtones: [settings.colorGrading.midtones.hue, 0, 0],
      uGradeHighlights: [settings.colorGrading.highlights.hue, 0, 0],
      uGradeShadowsSat: settings.colorGrading.shadows.saturation,
      uGradeMidtonesSat: settings.colorGrading.midtones.saturation,
      uGradeHighlightsSat: settings.colorGrading.highlights.saturation,
      uGradeShadowsLum: settings.colorGrading.shadows.luminance,
      uGradeMidtonesLum: settings.colorGrading.midtones.luminance,
      uGradeHighlightsLum: settings.colorGrading.highlights.luminance,
      uGradeBlending: settings.colorGrading.blending,
      uGradeBalance: settings.colorGrading.balance,
      uHslHueA: [
        settings.hsl.red.hue / 100,
        settings.hsl.orange.hue / 100,
        settings.hsl.yellow.hue / 100,
        settings.hsl.green.hue / 100,
      ],
      uHslHueB: [
        settings.hsl.aqua.hue / 100,
        settings.hsl.blue.hue / 100,
        settings.hsl.purple.hue / 100,
        settings.hsl.magenta.hue / 100,
      ],
      uHslSatA: [
        settings.hsl.red.saturation / 100,
        settings.hsl.orange.saturation / 100,
        settings.hsl.yellow.saturation / 100,
        settings.hsl.green.saturation / 100,
      ],
      uHslSatB: [
        settings.hsl.aqua.saturation / 100,
        settings.hsl.blue.saturation / 100,
        settings.hsl.purple.saturation / 100,
        settings.hsl.magenta.saturation / 100,
      ],
      uHslLumA: [
        settings.hsl.red.luminance / 100,
        settings.hsl.orange.luminance / 100,
        settings.hsl.yellow.luminance / 100,
        settings.hsl.green.luminance / 100,
      ],
      uHslLumB: [
        settings.hsl.aqua.luminance / 100,
        settings.hsl.blue.luminance / 100,
        settings.hsl.purple.luminance / 100,
        settings.hsl.magenta.luminance / 100,
      ],
    });
    this.geometryProgram.use();
    drawFullscreenQuad(gl);

    if (settings.adjustments.texture !== 0) {
      const radius = (1 + 3 * (Math.abs(settings.adjustments.texture) / 100)) * scale;
      const blurred = this.separableBlur(current.texture, outputWidth, outputHeight, radius);
      const next = this.target(`${targetPrefix}B`, outputWidth, outputHeight);
      bindRenderTarget(gl, next);
      this.unsharpProgram.setUniforms({
        uOriginal: { texture: current.texture, unit: 0 },
        uBlurred: { texture: blurred.texture, unit: 1 },
        uAmount: (settings.adjustments.texture / 100) * 0.8,
      });
      this.unsharpProgram.use();
      drawFullscreenQuad(gl);
      current = next;
    }

    if (settings.adjustments.clarity !== 0) {
      const radius = (4 + 20 * (Math.abs(settings.adjustments.clarity) / 100)) * scale;
      const nextName = current === this.targets.get(`${targetPrefix}A`) ? `${targetPrefix}B` : `${targetPrefix}A`;
      const blurred = this.separableBlur(current.texture, outputWidth, outputHeight, radius);
      const next = this.target(nextName, outputWidth, outputHeight);
      bindRenderTarget(gl, next);
      this.unsharpProgram.setUniforms({
        uOriginal: { texture: current.texture, unit: 0 },
        uBlurred: { texture: blurred.texture, unit: 1 },
        uAmount: (settings.adjustments.clarity / 100) * 1.2,
      });
      this.unsharpProgram.use();
      drawFullscreenQuad(gl);
      current = next;
    }

    if (settings.effects.ortonAmount > 0) {
      const radius = (8 + 32 * (settings.effects.ortonAmount / 100)) * scale;
      const nextName = current === this.targets.get(`${targetPrefix}A`) ? `${targetPrefix}B` : `${targetPrefix}A`;
      const blurred = this.separableBlur(current.texture, outputWidth, outputHeight, radius);
      const next = this.target(nextName, outputWidth, outputHeight);
      bindRenderTarget(gl, next);
      this.ortonProgram.setUniforms({
        uOriginal: { texture: current.texture, unit: 0 },
        uBlurred: { texture: blurred.texture, unit: 1 },
        uAmount: settings.effects.ortonAmount / 100,
      });
      this.ortonProgram.use();
      drawFullscreenQuad(gl);
      current = next;
    }

    if (settings.effects.grainAmount > 0) {
      const cellSize = (1 + 5 * (settings.effects.grainSize / 100)) * scale;
      const nextName = current === this.targets.get(`${targetPrefix}A`) ? `${targetPrefix}B` : `${targetPrefix}A`;
      const next = this.target(nextName, outputWidth, outputHeight);
      bindRenderTarget(gl, next);
      this.grainProgram.setUniforms({
        uSource: { texture: current.texture, unit: 0 },
        uAmount: settings.effects.grainAmount / 100,
        uCellSize: cellSize,
        uSeed: settings.effects.grainSeed,
        uResolution: [outputWidth, outputHeight],
        uPixelOrigin: [originX, originY],
      });
      this.grainProgram.use();
      drawFullscreenQuad(gl);
      current = next;
    }

    return current;
  }

  render(
    settings: PhotoEditSettings,
    outputSize: RenderOutputSize,
    tile?: RenderTileRegion,
    overlay?: MaskOverlayOptions | null
  ): void {
    if (!this.sourceTexture || !this.curvesLutTexture) throw new Error('No image loaded');
    const gl = this.gl;
    const { width: outputWidth, height: outputHeight } = outputSize;
    const fullWidth = tile?.fullWidth ?? outputWidth;
    const fullHeight = tile?.fullHeight ?? outputHeight;
    const originX = tile?.originX ?? 0;
    const originY = tile?.originY ?? 0;

    if (this.canvasElement.width !== outputWidth || this.canvasElement.height !== outputHeight) {
      this.canvasElement.width = outputWidth;
      this.canvasElement.height = outputHeight;
    }

    const globalOnly = globalSettingsWithoutMasks(settings);
    let current = this.renderStack(globalOnly, outputWidth, outputHeight, fullWidth, fullHeight, originX, originY, 'main');

    const activeMasks = settings.masks.filter((mask) => mask.amount > 0 && maskHasLocalEffect(mask));
    for (let i = 0; i < activeMasks.length; i++) {
      const mask = activeMasks[i]!;
      const localSettings = mergeGlobalWithLocal(globalOnly, mask.settings);
      const local = this.renderStack(localSettings, outputWidth, outputHeight, fullWidth, fullHeight, originX, originY, `mask${i}`);
      const maskTex = this.ensureMaskTexture(mask.id, mask.alphaBase64, mask.width, mask.height);
      const blended = this.target(current === this.targets.get('compA') ? 'compB' : 'compA', outputWidth, outputHeight);
      bindRenderTarget(gl, blended);
      this.maskBlendProgram.setUniforms({
        uBase: { texture: current.texture, unit: 0 },
        uLocal: { texture: local.texture, unit: 1 },
        uMask: { texture: maskTex, unit: 2 },
        uAmount: mask.amount,
        uInvert: mask.invert ? 1 : 0,
      });
      this.maskBlendProgram.use();
      drawFullscreenQuad(gl);
      current = blended;
    }

    if (overlay) {
      const overlayMask = settings.masks.find((mask) => mask.id === overlay.maskId);
      if (overlayMask) {
        const maskTex = this.ensureMaskTexture(
          overlayMask.id,
          overlayMask.alphaBase64,
          overlayMask.width,
          overlayMask.height
        );
        const overlaid = this.target(current === this.targets.get('compA') ? 'compB' : 'compA', outputWidth, outputHeight);
        const color = overlay.color ?? DEFAULT_MASK_OVERLAY_COLOR;
        bindRenderTarget(gl, overlaid);
        this.maskOverlayProgram.setUniforms({
          uSource: { texture: current.texture, unit: 0 },
          uMask: { texture: maskTex, unit: 1 },
          uOverlayColor: [color[0], color[1], color[2]],
          uOverlayOpacity: overlay.opacity ?? DEFAULT_MASK_OVERLAY_OPACITY,
          uAmount: overlayMask.amount,
          uInvert: overlayMask.invert ? 1 : 0,
        });
        this.maskOverlayProgram.use();
        drawFullscreenQuad(gl);
        current = overlaid;
      }
    }

    bindRenderTarget(gl, null);
    gl.viewport(0, 0, outputWidth, outputHeight);
    this.copyProgram.setUniforms({ uSource: { texture: current.texture, unit: 0 } });
    this.copyProgram.use();
    drawFullscreenQuad(gl);
  }

  destroy() {
    if (this.sourceTexture) this.gl.deleteTexture(this.sourceTexture);
    if (this.curvesLutTexture) this.gl.deleteTexture(this.curvesLutTexture);
    for (const texture of this.maskTextures.values()) this.gl.deleteTexture(texture);
    this.maskTextures.clear();
    this.liveMaskAlphas.clear();
    for (const target of this.targets.values()) target.destroy();
    this.targets.clear();
  }
}
