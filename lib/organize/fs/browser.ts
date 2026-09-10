export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!isFileSystemAccessSupported()) return null;
  return window.showDirectoryPicker({ mode: 'readwrite' });
}

export async function pickReadOnlyDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!isFileSystemAccessSupported()) return null;
  return window.showDirectoryPicker({ mode: 'read' });
}

export async function pickTextFile(): Promise<File | null> {
  if (typeof window === 'undefined' || !('showOpenFilePicker' in window)) return null;
  const handles = await window.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: 'Text files',
        accept: { 'text/plain': ['.txt', '.csv'] },
      },
    ],
  });
  const handle = handles[0];
  if (!handle) return null;
  return handle.getFile();
}

export async function listDirectoryFilenames(
  directory: FileSystemDirectoryHandle
): Promise<string[]> {
  const names: string[] = [];
  for await (const entry of directory.values()) {
    if (entry.kind === 'file') {
      names.push(entry.name);
    }
  }
  return names;
}

export async function ensureSubdirectory(
  parent: FileSystemDirectoryHandle,
  name: string
): Promise<FileSystemDirectoryHandle> {
  return parent.getDirectoryHandle(name, { create: true });
}

async function copyThenRemove(
  sourceDirectory: FileSystemDirectoryHandle,
  sourceName: string,
  targetDirectory: FileSystemDirectoryHandle,
  targetName: string
): Promise<void> {
  const sourceHandle = await sourceDirectory.getFileHandle(sourceName);
  const file = await sourceHandle.getFile();
  const destHandle = await targetDirectory.getFileHandle(targetName, { create: true });
  const writable = await destHandle.createWritable();
  await writable.write(file);
  await writable.close();
  await sourceDirectory.removeEntry(sourceName);
}

export async function moveFileToDirectory(
  sourceDirectory: FileSystemDirectoryHandle,
  sourceName: string,
  targetDirectory: FileSystemDirectoryHandle,
  targetName: string = sourceName
): Promise<void> {
  const sourceHandle = await sourceDirectory.getFileHandle(sourceName);

  if (typeof sourceHandle.move === 'function') {
    await sourceHandle.move(targetDirectory, targetName);
    return;
  }

  await copyThenRemove(sourceDirectory, sourceName, targetDirectory, targetName);
}

export async function moveFileInDirectory(
  directory: FileSystemDirectoryHandle,
  sourceName: string,
  destinationPath: string
): Promise<void> {
  const parts = destinationPath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) throw new Error('Invalid destination path');

  let targetDir = directory;
  for (const part of parts) {
    targetDir = await ensureSubdirectory(targetDir, part);
  }

  await moveFileToDirectory(directory, sourceName, targetDir, fileName);
}

export async function deleteFileInDirectory(
  directory: FileSystemDirectoryHandle,
  name: string
): Promise<void> {
  await directory.removeEntry(name);
}

export const BIN_FOLDER_NAME = 'Bin';

async function unusedFilename(
  directory: FileSystemDirectoryHandle,
  name: string
): Promise<string> {
  const existing = new Set(await listDirectoryFilenames(directory));
  if (!existing.has(name)) return name;

  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let suffix = 1;
  while (existing.has(`${stem} (${suffix})${ext}`)) {
    suffix += 1;
  }
  return `${stem} (${suffix})${ext}`;
}

export async function moveFileToBin(
  directory: FileSystemDirectoryHandle,
  name: string,
  binFolderName: string = BIN_FOLDER_NAME
): Promise<void> {
  const bin = await ensureSubdirectory(directory, binFolderName);
  const targetName = await unusedFilename(bin, name);
  await moveFileToDirectory(directory, name, bin, targetName);
}

export async function writeBlobToDirectory(
  directory: FileSystemDirectoryHandle,
  fileName: string,
  blob: Blob
): Promise<void> {
  const handle = await directory.getFileHandle(fileName, { create: true });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function readDirectoryFile(
  directory: FileSystemDirectoryHandle,
  name: string
): Promise<File> {
  const handle = await directory.getFileHandle(name);
  return handle.getFile();
}
