"use client";

import { usePhotoUpload } from "@/hooks/use-photo-upload";
import { Button } from "@/components/ui/button";
import { Loader2, Upload } from "lucide-react";
import { Id } from "@/convex/_generated/dataModel";

export function UploadButton({ galleryId }: { galleryId?: Id<"galleries"> }) {
  const {
    isUploading,
    progress,
    uploadStats,
    fileInputRef,
    handleUpload,
    startUpload,
  } = usePhotoUpload(galleryId);

  if (!galleryId) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          ref={fileInputRef}
          onChange={handleUpload}
          // @ts-ignore - allow folder upload
          webkitdirectory=""
          // @ts-ignore
          directory=""
        />
        <Button 
          onClick={startUpload} 
          disabled={isUploading}
          className="gap-2"
        >
          {isUploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          <span>
            {isUploading 
              ? `Uploading ${uploadStats.completed}/${uploadStats.total} (${progress}%)` 
              : "Upload"}
          </span>
        </Button>
      </div>
      {isUploading && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div 
            className="h-full bg-primary transition-all duration-300 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </div>
  );
}
