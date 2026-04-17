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
    await updateColor({
      photoId: photoId as Id<"photos">,
      color: currentColor === color ? undefined : color,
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
