import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { toast } from 'sonner';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return fallback;
}

export function galleryDownloadLabel(
  isDownloading: boolean,
  isLoading: boolean,
  filteredTotalCount: number,
  progressLabel?: string | null,
): string {
  if (isDownloading) return progressLabel || 'Starting download…';
  if (isLoading) return 'Download';
  return `Download (${filteredTotalCount})`;
}

export function parseOptionalNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value);
  return undefined;
}

export async function to<T>(
  promise: Promise<T>,
  toastOptions?: { duration?: number },
): Promise<{ data: T | null; error: Error | null }> {
  try {
    const data = await promise;
    return { data, error: null };
  } catch (error) {
    const err = new Error(getErrorMessage(error));
    toast.error(err.message, toastOptions);
    return {
      data: null,
      error: err,
    };
  }
}
