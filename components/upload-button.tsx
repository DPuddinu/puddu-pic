"use client";

import { usePhotoUpload } from "@/hooks/use-photo-upload";
import { Button } from "@/components/ui/button";
import { Loader2, Upload, File, Folder } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function UploadButton({ 
  galleryId, 
  onUploadComplete 
}: { 
  galleryId?: string;
  onUploadComplete?: () => void;
}) {
  const {
    isUploading,
    progress,
    uploadStats,
    fileInputRef,
    folderInputRef,
    handleUpload,
    startUpload,
    startFolderUpload,
  } = usePhotoUpload(galleryId, onUploadComplete);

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
        />
        <input
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          ref={folderInputRef}
          onChange={handleUpload}
          // @ts-ignore - allow folder upload
          webkitdirectory=""
          // @ts-ignore
          directory=""
        />
        <Popover>
          <PopoverTrigger
            render={
              <Button 
                disabled={isUploading}
                className="gap-2"
              />
            }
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
          </PopoverTrigger>
          <PopoverContent className="w-48 p-1">
            <div className="flex flex-col gap-1">
              <Button
                variant="ghost"
                className="justify-start gap-2 h-9 font-normal"
                onClick={startUpload}
              >
                <File className="h-4 w-4" />
                Select Files
              </Button>
              <Button
                variant="ghost"
                className="justify-start gap-2 h-9 font-normal"
                onClick={startFolderUpload}
              >
                <Folder className="h-4 w-4" />
                Select Folder
              </Button>
            </div>
          </PopoverContent>
        </Popover>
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
