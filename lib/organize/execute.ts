import { planMoveRaw } from "@/lib/organize/move-raw";
import {
  ensureSubdirectory,
  listDirectoryFilenames,
  moveFileToBin,
  moveFileToDirectory,
} from "@/lib/organize/fs/browser";

export type MoveRawResult = {
  moved: string[];
  skipped: string[];
};

export async function executeMoveRaw(
  directory: FileSystemDirectoryHandle,
  options?: { targetFolder?: string },
): Promise<MoveRawResult> {
  const targetFolder = options?.targetFolder ?? "RAW";
  const filenames = await listDirectoryFilenames(directory);
  const plan = planMoveRaw(filenames, { targetFolder });
  const moved: string[] = [];
  const planSources = new Set(plan.map((entry) => entry.source));
  const skipped = filenames.filter((name) => !planSources.has(name));

  if (plan.length === 0) {
    return { moved, skipped };
  }

  const rawDirectory = await ensureSubdirectory(directory, targetFolder);

  for (const entry of plan) {
    const fileName = entry.destination.split("/").pop() ?? entry.source;
    await moveFileToDirectory(directory, entry.source, rawDirectory, fileName);
    moved.push(entry.source);
  }

  return { moved, skipped };
}

export async function executeDeleteSyncRaw(
  jpegDirectory: FileSystemDirectoryHandle,
  jpegName: string,
  rawDirectory: FileSystemDirectoryHandle | null,
  rawName: string | null,
): Promise<void> {
  await moveFileToBin(jpegDirectory, jpegName);
  if (rawDirectory && rawName) {
    await moveFileToBin(rawDirectory, rawName);
  }
}

export async function executeSelectRaw(
  sourceDirectory: FileSystemDirectoryHandle,
  entries: ReadonlyArray<{ source: string }>,
  options?: { targetFolder?: string },
): Promise<string[]> {
  const targetFolder = options?.targetFolder ?? "selected";
  const moved: string[] = [];

  if (entries.length === 0) {
    return moved;
  }

  const destinationDirectory = await ensureSubdirectory(
    sourceDirectory,
    targetFolder,
  );

  for (const entry of entries) {
    await moveFileToDirectory(
      sourceDirectory,
      entry.source,
      destinationDirectory,
    );
    moved.push(entry.source);
  }

  return moved;
}
