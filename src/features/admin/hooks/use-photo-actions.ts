'use client';

import { usePhotoStore, getOrCreateClientFingerprint } from '@/shared/lib/store';
import {
  ratePhotoAction,
  updatePhotoColorAction,
  deletePhotoAction,
} from '@/features/admin/actions/photos';
import { getErrorMessage, to } from '@/shared/lib/utils';
import { toast } from 'sonner';

interface RateResult {
  readonly avgRating: number;
  readonly totalRatings: number;
  readonly userRating: number;
}

interface UsePhotoActionsOptions {
  readonly onRateOptimistic?: (newRating: number) => void;
  readonly onRateConfirmed?: (result: RateResult) => void;
  readonly onColorOptimistic?: (newColor: string | undefined) => void;
  readonly onColorConfirmed?: (result: { color?: string } | null) => void;
  readonly onDeleted?: (photoId: string) => void;
}

export function usePhotoActions(photoId: string, options?: UsePhotoActionsOptions) {
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const isAdmin = usePhotoStore((state) => state.isAdmin);

  const handleRate = async (newRating: number) => {
    const clientFingerprint = getOrCreateClientFingerprint();
    options?.onRateOptimistic?.(newRating);
    const { data, error } = await to(
      ratePhotoAction({
        photoId,
        rating: newRating,
        clientFingerprint,
      }),
    );
    if (error || !data) {
      toast.error(getErrorMessage(error, 'Could not save rating'));
      return;
    }
    options?.onRateConfirmed?.(data);
  };

  const handleColorSelect = async (color: string, currentColor?: string) => {
    const newColor = currentColor === color ? undefined : color;
    options?.onColorOptimistic?.(newColor);
    const result = await updatePhotoColorAction(photoId, newColor);
    options?.onColorConfirmed?.(result);
  };

  const handleDelete = async () => {
    options?.onDeleted?.(photoId);
    await deletePhotoAction(photoId);
  };

  return {
    handleRate,
    handleColorSelect,
    handleDelete,
    isAdmin,
    fingerprint,
  };
}
