import {
  readErrorMessage,
  triggerDownload,
  type DownloadProgress,
} from '@/features/gallery/lib/download-helpers';

type JobView = {
  id: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  zipName: string;
  photoCount: number;
  processedCount: number;
  error: string | null;
  downloadUrl?: string;
};

function isJobView(value: unknown): value is JobView {
  if (typeof value !== 'object' || value === null) return false;
  if (!('id' in value) || typeof value.id !== 'string') return false;
  if (!('status' in value) || typeof value.status !== 'string') return false;
  if (!('zipName' in value) || typeof value.zipName !== 'string') return false;
  if (!('photoCount' in value) || typeof value.photoCount !== 'number') return false;
  if (!('processedCount' in value) || typeof value.processedCount !== 'number') return false;
  return (
    value.status === 'pending' ||
    value.status === 'processing' ||
    value.status === 'ready' ||
    value.status === 'failed'
  );
}

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function backgroundJobDownload(
  args: {
    galleryId: string;
    minRating?: number;
    color?: string;
    searchTerm?: string;
  },
  onProgress?: (progress: DownloadProgress) => void,
) {
  const createResponse = await fetch('/api/gallery/download-jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      galleryId: args.galleryId,
      minRating: args.minRating,
      color: args.color,
      searchTerm: args.searchTerm,
    }),
  });

  if (!createResponse.ok) {
    throw new Error(await readErrorMessage(createResponse, 'Failed to start download job'));
  }

  const created: unknown = await createResponse.json();
  if (
    typeof created !== 'object' ||
    created === null ||
    !('jobId' in created) ||
    typeof created.jobId !== 'string'
  ) {
    throw new Error('Invalid download job response');
  }

  const jobId = created.jobId;
  const total =
    'photoCount' in created && typeof created.photoCount === 'number' ? created.photoCount : 0;

  onProgress?.({
    phase: 'job',
    completed: 0,
    total,
    label: 'Preparing ZIP on server…',
  });

  for (;;) {
    await wait(2000);
    const statusResponse = await fetch(`/api/gallery/download-jobs/${jobId}`);
    if (!statusResponse.ok) {
      throw new Error(await readErrorMessage(statusResponse, 'Download job failed'));
    }

    const view: unknown = await statusResponse.json();
    if (!isJobView(view)) {
      throw new Error('Invalid download job status');
    }

    onProgress?.({
      phase: 'job',
      completed: view.processedCount,
      total: view.photoCount,
      label:
        view.status === 'ready'
          ? 'Download ready'
          : `Preparing ZIP on server… ${view.processedCount}/${view.photoCount}`,
    });

    if (view.status === 'ready') {
      if (!view.downloadUrl) {
        throw new Error('Download URL missing');
      }
      triggerDownload(view.downloadUrl, view.zipName);
      return;
    }

    if (view.status === 'failed') {
      throw new Error(view.error || 'Download job failed');
    }
  }
}
