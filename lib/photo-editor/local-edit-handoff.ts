type PendingListener = (file: File) => void;

let pendingLocalEditFile: File | null = null;
const listeners = new Set<PendingListener>();

export function setPendingLocalEditFile(file: File) {
  if (listeners.size > 0) {
    for (const listener of listeners) listener(file);
    return;
  }
  pendingLocalEditFile = file;
}

export function takePendingLocalEditFile(): File | null {
  const file = pendingLocalEditFile;
  pendingLocalEditFile = null;
  return file;
}

export function subscribePendingLocalEditFile(listener: PendingListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
