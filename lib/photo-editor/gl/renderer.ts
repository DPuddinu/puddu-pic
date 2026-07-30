import type { FrequencySeparationRetouch, PhotoEditSettings } from '../types';
import { bakeCurvesLut } from '../curves';
import { base64ToUint8, uint8ToBase64 } from '../types';
import {
  cumulativeSettingsThroughMasks,
  globalSettingsWithoutMasks,
  maskHasLocalEffect,
} from '../mask-merge';
import { maskLayerBlendWeight } from '../mask-compose';
import {
  bindRenderTarget,
  createFloatSourceTexture,
  createFloatSourceTextureAsync,
  createMaskTexture,
  createProgram,
  createRenderTarget,
  createRgbaTexture,
  createSourceTexture,
  drawFullscreenQuad,
  readTargetPixelsTopDown,
  updateMaskTexture,
  updateRgbaTexture,
  type Program,
  type RenderTarget,
} from './webgl-utils';
import {
  BLUR_FRAGMENT_SOURCE,
  COPY_FRAGMENT_SOURCE,
  FS_RECOMBINE_FRAGMENT_SOURCE,
  GEOMETRY_ADJUST_FRAGMENT_SOURCE,
  GRAIN_FRAGMENT_SOURCE,
  MASK_BLEND_FRAGMENT_SOURCE,
  MASK_OVERLAY_FRAGMENT_SOURCE,
  ORTON_FRAGMENT_SOURCE,
  UNSHARP_FRAGMENT_SOURCE,
} from './shaders';
import { buildGeometryUniforms } from './geometry-uniforms';

const REFERENCE_LONG_EDGE = 1600;
const CURVES_LUT_SIZE = 256;
const DEFAULT_MASK_OVERLAY_COLOR = [1.0, 0.2, 0.55] as const;
const DEFAULT_MASK_OVERLAY_OPACITY = 0.55;

/**
 * A single render pass allocates up to seven full-size RGBA16F targets (two per
 * stack, two blur scratch buffers, one mask composite). Capping the pixels per
 * pass keeps peak GPU memory bounded so phones do not fail mid-export.
 */
const MAX_PIXELS_PER_PASS = 4_194_304;

export interface RenderOutputSize {
  readonly width: number;
  readonly height: number;
}

export interface RenderTileRegion {
  readonly fullWidth: number;
  readonly fullHeight: number;
  /** Tile offset within the full output, in GL space (origin bottom-left). */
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
  private readonly fsRecombineProgram: Program;
  private readonly grainProgram: Program;
  private readonly copyProgram: Program;
  private readonly maskBlendProgram: Program;
  private readonly maskOverlayProgram: Program;

  private retouchLowTexture: WebGLTexture | null = null;
  private retouchHighTexture: WebGLTexture | null = null;
  private retouchWidth = 0;
  private retouchHeight = 0;
  private liveRetouch: {
    lowFreq: Uint8ClampedArray;
    highFreq: Uint8ClampedArray;
    width: number;
    height: number;
  } | null = null;

  private targets = new Map<string, RenderTarget>();

  get canvas(): HTMLCanvasElement {
    return this.canvasElement;
  }

  isContextLost(): boolean {
    return this.gl.isContextLost();
  }

  /**
   * Mobile browsers often clear GPU resources after backgrounding without
   * reporting `isContextLost()`. Drop cached textures/targets so the next
   * source upload + render rebuilds from CPU data.
   */
  invalidateGpuCaches() {
    if (this.gl.isContextLost()) return;
    if (this.sourceTexture) {
      this.gl.deleteTexture(this.sourceTexture);
      this.sourceTexture = null;
    }
    if (this.curvesLutTexture) {
      this.gl.deleteTexture(this.curvesLutTexture);
      this.curvesLutTexture = null;
    }
    for (const texture of this.maskTextures.values()) this.gl.deleteTexture(texture);
    this.maskTextures.clear();
    if (this.retouchLowTexture) {
      this.gl.deleteTexture(this.retouchLowTexture);
      this.retouchLowTexture = null;
    }
    if (this.retouchHighTexture) {
      this.gl.deleteTexture(this.retouchHighTexture);
      this.retouchHighTexture = null;
    }
    this.retouchWidth = 0;
    this.retouchHeight = 0;
    for (const target of this.targets.values()) target.destroy();
    this.targets.clear();
    this.curvesLutTexture = this.createCurvesLutTexture();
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
    this.fsRecombineProgram = createProgram(gl, FS_RECOMBINE_FRAGMENT_SOURCE);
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

  async loadFloatImageAsync(data: Float32Array, width: number, height: number, yieldFn: () => Promise<void>) {
    if (this.sourceTexture) this.gl.deleteTexture(this.sourceTexture);
    this.sourceTexture = await createFloatSourceTextureAsync(this.gl, data, width, height, yieldFn);
    this.sourceWidth = width;
    this.sourceHeight = height;
    this.sourceIsLinear = true;
  }

  getMaxSafeDimension(): number {
    const gl = this.gl;
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const maxRenderbuffer = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
    const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    return Math.max(
      256,
      Math.min(maxTexture, maxRenderbuffer, maxViewport[0] ?? maxTexture, maxViewport[1] ?? maxTexture) - 8
    );
  }

  /** Largest tile side length that respects both GPU limits and the memory budget. */
  getMaxTileDimension(): number {
    return Math.max(256, Math.min(this.getMaxSafeDimension(), Math.floor(Math.sqrt(MAX_PIXELS_PER_PASS))));
  }

  /**
   * The size the browser actually granted the canvas drawing buffer. Chrome
   * silently shrinks it when the requested size exceeds its pixel budget while
   * leaving `canvas.width`/`canvas.height` untouched.
   */
  getDrawingBufferSize(): RenderOutputSize {
    return { width: this.gl.drawingBufferWidth, height: this.gl.drawingBufferHeight };
  }

  private target(
    name: string,
    width: number,
    height: number,
    options?: { preferFloat?: boolean }
  ): RenderTarget {
    const existing = this.targets.get(name);
    if (existing && existing.width === width && existing.height === height) return existing;
    existing?.destroy();
    const created = createRenderTarget(this.gl, width, height, options);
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

  setLiveRetouchLayers(
    lowFreq: Uint8ClampedArray,
    highFreq: Uint8ClampedArray,
    width: number,
    height: number
  ) {
    this.liveRetouch = { lowFreq, highFreq, width, height };
    this.uploadRetouchTextures(lowFreq, highFreq, width, height);
  }

  clearLiveRetouchLayers() {
    this.liveRetouch = null;
  }

  private uploadRetouchTextures(
    lowFreq: Uint8ClampedArray,
    highFreq: Uint8ClampedArray,
    width: number,
    height: number
  ) {
    const gl = this.gl;
    if (this.retouchLowTexture && this.retouchWidth === width && this.retouchHeight === height) {
      updateRgbaTexture(gl, this.retouchLowTexture, lowFreq, width, height);
      updateRgbaTexture(gl, this.retouchHighTexture!, highFreq, width, height);
      return;
    }
    if (this.retouchLowTexture) gl.deleteTexture(this.retouchLowTexture);
    if (this.retouchHighTexture) gl.deleteTexture(this.retouchHighTexture);
    this.retouchLowTexture = createRgbaTexture(gl, lowFreq, width, height);
    this.retouchHighTexture = createRgbaTexture(gl, highFreq, width, height);
    this.retouchWidth = width;
    this.retouchHeight = height;
  }

  private ensureRetouchTextures(retouch: FrequencySeparationRetouch): void {
    if (this.liveRetouch) {
      this.uploadRetouchTextures(
        this.liveRetouch.lowFreq,
        this.liveRetouch.highFreq,
        this.liveRetouch.width,
        this.liveRetouch.height
      );
      return;
    }
    const lowFreq = new Uint8ClampedArray(base64ToUint8(retouch.lowFreqBase64));
    const highFreq = new Uint8ClampedArray(base64ToUint8(retouch.highFreqBase64));
    this.uploadRetouchTextures(lowFreq, highFreq, retouch.width, retouch.height);
  }

  private recombineRetouchSource(outputWidth: number, outputHeight: number): RenderTarget {
    if (!this.retouchLowTexture || !this.retouchHighTexture) {
      throw new Error('Retouch layers are not loaded');
    }
    const gl = this.gl;
    const target = this.target('fsRecombine', outputWidth, outputHeight);
    bindRenderTarget(gl, target);
    this.fsRecombineProgram.setUniforms({
      uLowFreq: { texture: this.retouchLowTexture, unit: 0 },
      uHighFreq: { texture: this.retouchHighTexture, unit: 1 },
    });
    this.fsRecombineProgram.use();
    drawFullscreenQuad(gl);
    return target;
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

    const longEdge = Math.max(fullWidth, fullHeight);
    const scale = longEdge / REFERENCE_LONG_EDGE;

    let sourceTexture = this.sourceTexture;
    let sourceIsLinear = this.sourceIsLinear;
    let sourceWidth = this.sourceWidth;
    let sourceHeight = this.sourceHeight;

    if (settings.retouch) {
      this.ensureRetouchTextures(settings.retouch);
      const recombined = this.recombineRetouchSource(settings.retouch.width, settings.retouch.height);
      sourceTexture = recombined.texture;
      sourceIsLinear = false;
      sourceWidth = settings.retouch.width;
      sourceHeight = settings.retouch.height;
    }

    let current = this.target(`${targetPrefix}A`, outputWidth, outputHeight);
    bindRenderTarget(gl, current);
    this.geometryProgram.setUniforms({
      uSource: { texture: sourceTexture, unit: 0 },
      uCurvesLut: { texture: this.curvesLutTexture, unit: 1 },
      ...buildGeometryUniforms(
        settings,
        sourceWidth,
        sourceHeight,
        sourceIsLinear,
        outputWidth,
        outputHeight,
        fullWidth,
        fullHeight,
        originX,
        originY
      ),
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

  private composite(
    settings: PhotoEditSettings,
    outputSize: RenderOutputSize,
    tile?: RenderTileRegion,
    overlay?: MaskOverlayOptions | null
  ): RenderTarget {
    if (!this.sourceTexture || !this.curvesLutTexture) throw new Error('No image loaded');
    const gl = this.gl;
    const { width: outputWidth, height: outputHeight } = outputSize;
    const fullWidth = tile?.fullWidth ?? outputWidth;
    const fullHeight = tile?.fullHeight ?? outputHeight;
    const originX = tile?.originX ?? 0;
    const originY = tile?.originY ?? 0;

    // Masks live in full-output UV space, so a tile has to sample its own slice.
    const maskUvOrigin = [originX / fullWidth, originY / fullHeight] as const;
    const maskUvSize = [outputWidth / fullWidth, outputHeight / fullHeight] as const;

    const globalOnly = globalSettingsWithoutMasks(settings);
    let current = this.renderStack(globalOnly, outputWidth, outputHeight, fullWidth, fullHeight, originX, originY, 'main');

    const activeMasks = settings.masks.filter((mask) => mask.amount > 0 && maskHasLocalEffect(mask));
    const coverageAccumulator =
      activeMasks.length > 0
        ? new Uint8Array(activeMasks[0]!.width * activeMasks[0]!.height)
        : null;
    for (let i = 0; i < activeMasks.length; i++) {
      const mask = activeMasks[i]!;
      const localSettings = cumulativeSettingsThroughMasks(globalOnly, activeMasks, i);
      const local = this.renderStack(localSettings, outputWidth, outputHeight, fullWidth, fullHeight, originX, originY, `mask${i}`);
      const rawAlpha = base64ToUint8(mask.alphaBase64);
      const layerMode = i === 0 ? 'add' : (mask.combineWithPrevious ?? 'add');
      const blendAlpha =
        coverageAccumulator !== null
          ? maskLayerBlendWeight(coverageAccumulator, rawAlpha, layerMode)
          : rawAlpha;
      const maskTex = this.ensureMaskTexture(
        `${mask.id}:blend`,
        uint8ToBase64(blendAlpha),
        mask.width,
        mask.height
      );
      const blended = this.target(current === this.targets.get('compA') ? 'compB' : 'compA', outputWidth, outputHeight);
      bindRenderTarget(gl, blended);
      this.maskBlendProgram.setUniforms({
        uBase: { texture: current.texture, unit: 0 },
        uLocal: { texture: local.texture, unit: 1 },
        uMask: { texture: maskTex, unit: 2 },
        uAmount: mask.amount,
        uInvert: mask.invert ? 1 : 0,
        uMaskUvOrigin: maskUvOrigin,
        uMaskUvSize: maskUvSize,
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
          uMaskUvOrigin: maskUvOrigin,
          uMaskUvSize: maskUvSize,
        });
        this.maskOverlayProgram.use();
        drawFullscreenQuad(gl);
        current = overlaid;
      }
    }

    return current;
  }

  /** Renders to the canvas for on-screen preview. */
  render(
    settings: PhotoEditSettings,
    outputSize: RenderOutputSize,
    tile?: RenderTileRegion,
    overlay?: MaskOverlayOptions | null
  ): void {
    const gl = this.gl;
    const { width: outputWidth, height: outputHeight } = outputSize;

    if (this.canvasElement.width !== outputWidth || this.canvasElement.height !== outputHeight) {
      this.canvasElement.width = outputWidth;
      this.canvasElement.height = outputHeight;
    }

    const composited = this.composite(settings, outputSize, tile, overlay);

    bindRenderTarget(gl, null);
    // Never exceed the buffer the browser granted, or the excess is clipped away.
    gl.viewport(0, 0, Math.min(outputWidth, gl.drawingBufferWidth), Math.min(outputHeight, gl.drawingBufferHeight));
    this.copyProgram.setUniforms({ uSource: { texture: composited.texture, unit: 0 } });
    this.copyProgram.use();
    drawFullscreenQuad(gl);
  }

  /**
   * Renders offscreen and reads the result back as top-down RGBA bytes. Used for
   * export so output size is bounded by texture limits rather than by whatever
   * drawing buffer the browser is willing to hand the visible canvas.
   */
  renderToPixels(
    settings: PhotoEditSettings,
    outputSize: RenderOutputSize,
    tile?: RenderTileRegion
  ): Uint8ClampedArray<ArrayBuffer> {
    const composited = this.composite(settings, outputSize, tile, null);
    const { width, height } = outputSize;

    const readback = this.target('readback', width, height, { preferFloat: false });
    bindRenderTarget(this.gl, readback);
    this.copyProgram.setUniforms({ uSource: { texture: composited.texture, unit: 0 } });
    this.copyProgram.use();
    drawFullscreenQuad(this.gl);

    return readTargetPixelsTopDown(this.gl, readback);
  }

  destroy() {
    if (this.gl.isContextLost()) {
      this.sourceTexture = null;
      this.curvesLutTexture = null;
      this.maskTextures.clear();
      this.liveMaskAlphas.clear();
      this.targets.clear();
      return;
    }
    if (this.sourceTexture) this.gl.deleteTexture(this.sourceTexture);
    if (this.curvesLutTexture) this.gl.deleteTexture(this.curvesLutTexture);
    for (const texture of this.maskTextures.values()) this.gl.deleteTexture(texture);
    this.maskTextures.clear();
    this.liveMaskAlphas.clear();
    if (this.retouchLowTexture) this.gl.deleteTexture(this.retouchLowTexture);
    if (this.retouchHighTexture) this.gl.deleteTexture(this.retouchHighTexture);
    this.retouchLowTexture = null;
    this.retouchHighTexture = null;
    this.liveRetouch = null;
    for (const target of this.targets.values()) target.destroy();
    this.targets.clear();
  }
}
