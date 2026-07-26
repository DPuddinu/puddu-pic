import { floatMaskToUint8 } from './resample';

const SKY_MODEL = 'Xenova/segformer-b0-finetuned-ade-512-512';

type SkySegmenter = (
  input: Blob,
  options?: { threshold?: number }
) => Promise<
  readonly {
    readonly label: string | null;
    readonly mask: {
      readonly data: Uint8Array | Uint8ClampedArray | Float32Array;
      readonly width: number;
      readonly height: number;
      readonly channels: number;
    };
  }[]
>;

let pipelinePromise: Promise<SkySegmenter> | null = null;

async function getSkyPipeline(): Promise<SkySegmenter> {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      const segmenter = await pipeline('image-segmentation', SKY_MODEL, {
        dtype: 'q8',
      });
      return ((input: Blob, options?: { threshold?: number }) =>
        segmenter(input, options)) as SkySegmenter;
    })().catch((error: unknown) => {
      pipelinePromise = null;
      throw error;
    });
  }
  return pipelinePromise;
}

export type SkyMaskResult = {
  readonly alpha: Uint8Array;
  readonly width: number;
  readonly height: number;
};

export async function segmentSky(imageBlob: Blob): Promise<SkyMaskResult> {
  const segmenter = await getSkyPipeline();
  const outputs = await segmenter(imageBlob);

  const sky = outputs.find((item) => (item.label ?? '').toLowerCase() === 'sky');
  if (!sky) {
    const first = outputs[0];
    if (!first) {
      throw new Error('No sky detected in this photo');
    }
    return {
      alpha: new Uint8Array(first.mask.width * first.mask.height),
      width: first.mask.width,
      height: first.mask.height,
    };
  }

  const maskData = sky.mask.data;
  const channelCount = Math.max(1, sky.mask.channels);
  if (channelCount > 1 && maskData.length >= sky.mask.width * sky.mask.height * channelCount) {
    const pixels = sky.mask.width * sky.mask.height;
    const mono = new Uint8Array(pixels);
    for (let i = 0; i < pixels; i++) {
      mono[i] = maskData[i * channelCount] ?? 0;
    }
    return {
      alpha: floatMaskToUint8(mono),
      width: sky.mask.width,
      height: sky.mask.height,
    };
  }

  return {
    alpha: floatMaskToUint8(maskData),
    width: sky.mask.width,
    height: sky.mask.height,
  };
}
