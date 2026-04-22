"use client";

import { usePhotoStore } from "@/lib/store";
import { ratePhotoAction, updatePhotoColorAction, deletePhotoAction } from "@/actions/photos";

export function usePhotoActions(photoId: string) {
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const isAdmin = usePhotoStore((state) => state.isAdmin);

  const handleRate = async (newRating: number) => {
    if (!fingerprint) return;
    await ratePhotoAction({
      photoId,
      rating: newRating,
      clientFingerprint: fingerprint,
    });
  };

  const handleColorSelect = async (color: string, currentColor?: string) => {
    const newColor = currentColor === color ? undefined : color;
    await updatePhotoColorAction(photoId, newColor);
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Are you sure you want to delete this photo?")) {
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
