'use client';

import { usePhotoUpload, UPLOAD_ACCEPT } from '@/features/admin/hooks/use-photo-upload';
import { useSharedPhotoUpload } from '@/features/admin/components/photo-upload-provider';
import { Button } from '@/shared/ui/button';
import { Loader2, Upload, File, Folder } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

function UploadControls({
  isUploading,
  progress,
  uploadStats,
  fileInputRef,
  folderInputRef,
  handleUpload,
  startUpload,
  startFolderUpload,
}: ReturnType<typeof usePhotoUpload>) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          type="file"
          accept={UPLOAD_ACCEPT}
          multiple
          className="hidden"
          ref={fileInputRef}
          onChange={handleUpload}
        />
        <input
          type="file"
          accept={UPLOAD_ACCEPT}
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
            render={<Button disabled={isUploading} size="sm" className="h-9 gap-2 px-3" />}
          >
            {isUploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            <span>
              {isUploading
                ? `Uploading ${uploadStats.completed}/${uploadStats.total} (${progress}%)`
                : 'Upload'}
            </span>
          </PopoverTrigger>
          <PopoverContent className="w-48 p-1">
            <div className="flex flex-col gap-1">
              <Button
                variant="ghost"
                className="justify-start gap-2 h-9 font-normal"
                onClick={startUpload}
              >
                <File className="size-4" />
                Select Files
              </Button>
              <Button
                variant="ghost"
                className="justify-start gap-2 h-9 font-normal"
                onClick={startFolderUpload}
              >
                <Folder className="size-4" />
                Select Folder
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {isUploading && (
        <div
          role="progressbar"
          aria-label="Upload progress"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1 w-full overflow-hidden rounded-full bg-secondary transition-opacity duration-200 starting:opacity-0"
        >
          <div
            className="h-full origin-left bg-primary transition-[scale] duration-300 ease-linear"
            style={{ scale: `${progress / 100} 1` }}
          />
        </div>
      )}
    </div>
  );
}

function OwnedUploadButton({
  galleryId,
  onUploadComplete,
}: {
  galleryId?: string;
  onUploadComplete?: () => void;
}) {
  const upload = usePhotoUpload(galleryId, onUploadComplete);
  if (!galleryId) return null;
  return <UploadControls {...upload} />;
}

export function UploadButton({
  galleryId,
  onUploadComplete,
}: {
  galleryId?: string;
  onUploadComplete?: () => void;
}) {
  const shared = useSharedPhotoUpload();
  if (shared) return <UploadControls {...shared} />;
  return <OwnedUploadButton galleryId={galleryId} onUploadComplete={onUploadComplete} />;
}
