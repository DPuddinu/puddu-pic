"use client";

import { usePhotoStore } from "@/lib/store";
import { ratePhotoAction, updatePhotoColorAction, deletePhotoAction } from "@/actions/photos";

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
    if (!fingerprint) return;
    options?.onRateOptimistic?.(newRating);
    const result = await ratePhotoAction({
      photoId,
      rating: newRating,
      clientFingerprint: fingerprint,
    });
    options?.onRateConfirmed?.(result);
  };

  const handleColorSelect = async (color: string, currentColor?: string) => {
    const newColor = currentColor === color ? undefined : color;
    options?.onColorOptimistic?.(newColor);
    const result = await updatePhotoColorAction(photoId, newColor);
    options?.onColorConfirmed?.(result);
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Are you sure you want to delete this photo?")) {
      options?.onDeleted?.(photoId);
      await deletePhotoAction(photoId);
    }
  };

  return {
    handleRate,
    handleColorSelect,
    handleDelete,
    isAdmin,
    fingerprint,
  };
}
