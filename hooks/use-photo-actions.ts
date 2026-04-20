"use client";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { usePhotoStore } from "@/lib/store";

export function usePhotoActions(photoId: string) {
  const ratePhoto = useMutation(api.photos.ratePhoto);
  const updateColor = useMutation(api.photos.updateColor);
  const deletePhoto = useMutation(api.photos.deletePhoto);
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const isAdmin = usePhotoStore((state) => state.isAdmin);

  const handleRate = async (newRating: number) => {
    if (!fingerprint) return;
    await ratePhoto({
      photoId: photoId as Id<"photos">,
      rating: newRating,
      clientFingerprint: fingerprint,
    });
  };

  const handleColorSelect = async (color: string, currentColor?: string) => {
    const newColor = currentColor === color ? undefined : color;
    await updateColor({
      photoId: photoId as Id<"photos">,
      color: newColor,
    });
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm("Are you sure you want to delete this photo?")) {
      await deletePhoto({ photoId: photoId as Id<"photos"> });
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
