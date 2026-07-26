import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { floatMaskToUint8 } from './resample';

const MEDIAPIPE_VERSION = '0.10.35';
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_PATH = '/models/mediapipe/selfie_segmenter.tflite';

let segmenterPromise: Promise<ImageSegmenter> | null = null;

async function getPersonSegmenter(): Promise<ImageSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
      try {
        return await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_PATH,
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      } catch {
        return await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_PATH,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      }
    })().catch((error: unknown) => {
      segmenterPromise = null;
      throw error;
    });
  }
  return segmenterPromise;
}

export type PersonMaskResult = {
  readonly alpha: Uint8Array;
  readonly width: number;
  readonly height: number;
};

export async function segmentPerson(image: TexImageSource): Promise<PersonMaskResult> {
  const segmenter = await getPersonSegmenter();
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
  return await new Promise<PersonMaskResult>((resolve, reject) => {
    setTimeout(() => {
      try {
        const result = segmenter.segment(image);
        try {
          const masks = result.confidenceMasks;
          if (!masks || masks.length === 0) {
            throw new Error('Person segmentation returned no mask');
          }
          const personMask = masks.length > 1 ? masks[1]! : masks[0]!;
          const width = personMask.width;
          const height = personMask.height;
          const floats = personMask.getAsFloat32Array();
          const alpha = floatMaskToUint8(floats);
          resolve({ alpha, width, height });
        } finally {
          result.close();
        }
      } catch (error: unknown) {
        reject(error instanceof Error ? error : new Error('Person segmentation failed'));
      }
    }, 0);
  });
}
