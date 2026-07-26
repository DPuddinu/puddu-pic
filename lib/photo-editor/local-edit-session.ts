import { removeLocalSourceCache } from './local-source-cache';
import { isRawFilename } from './raw-formats';

const DB_NAME = 'puddu-pic:local-edit';
const DB_VERSION = 2;
const RECENTS_STORE = 'recents';
const META_STORE = 'meta';
const CURRENT_KEY = 'currentId';
const MAX_RECENTS = 12;
const THUMB_MAX_EDGE = 96;

export interface LocalEditRecentSummary {
  readonly id: string;
  readonly name: string;
  readonly thumbnail: Blob | null;
  readonly editedAt: number;
}

interface LocalEditRecentRecord {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly lastModified: number;
  readonly size: number;
  readonly blob: Blob;
  readonly thumbnail: Blob | null;
  readonly editedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local edit DB'));
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains('session')) {
        db.deleteObjectStore('session');
      }
      if (!db.objectStoreNames.contains(RECENTS_STORE)) {
        db.createObjectStore(RECENTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };
  });
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    request.onsuccess = () => resolve(request.result);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function recentIdForFile(file: File): string {
  return `local:${file.name}:${file.size}:${file.lastModified}`;
}

function fileFromRecord(record: LocalEditRecentRecord): File {
  return new File([record.blob], record.name, {
    type: record.type,
    lastModified: record.lastModified,
  });
}

function isRecentRecord(value: unknown): value is LocalEditRecentRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.type === 'string' &&
    typeof record.lastModified === 'number' &&
    typeof record.size === 'number' &&
    record.blob instanceof Blob &&
    (record.thumbnail === null || record.thumbnail instanceof Blob) &&
    typeof record.editedAt === 'number'
  );
}

async function makeThumbnail(file: File): Promise<Blob | null> {
  if (isRawFilename(file.name)) return null;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, THUMB_MAX_EDGE / Math.max(bitmap.width, bitmap.height, 1));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, width, height);
      return await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.72);
      });
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

async function pruneRecentsInStore(store: IDBObjectStore): Promise<void> {
  const all = await idbRequest(store.getAll());
  const records = all.filter(isRecentRecord).sort((a, b) => b.editedAt - a.editedAt);
  for (const record of records.slice(MAX_RECENTS)) {
    await idbRequest(store.delete(record.id));
  }
}

export async function saveLocalEditSession(file: File): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    try {
      const id = recentIdForFile(file);
      const readTx = db.transaction(RECENTS_STORE, 'readonly');
      const existing = await idbRequest(readTx.objectStore(RECENTS_STORE).get(id));
      await txDone(readTx);
      const previousThumb =
        isRecentRecord(existing) && existing.thumbnail instanceof Blob ? existing.thumbnail : null;

      const record: LocalEditRecentRecord = {
        id,
        name: file.name,
        type: file.type,
        lastModified: file.lastModified,
        size: file.size,
        blob: file,
        thumbnail: previousThumb,
        editedAt: Date.now(),
      };

      const writeTx = db.transaction([RECENTS_STORE, META_STORE], 'readwrite');
      const recents = writeTx.objectStore(RECENTS_STORE);
      await idbRequest(recents.put(record));
      await idbRequest(writeTx.objectStore(META_STORE).put(id, CURRENT_KEY));
      await pruneRecentsInStore(recents);
      await txDone(writeTx);

      if (!previousThumb) {
        const thumbnail = await makeThumbnail(file);
        if (!thumbnail) return;
        const updateTx = db.transaction(RECENTS_STORE, 'readwrite');
        const latest = await idbRequest(updateTx.objectStore(RECENTS_STORE).get(id));
        if (isRecentRecord(latest)) {
          await idbRequest(
            updateTx.objectStore(RECENTS_STORE).put({
              ...latest,
              thumbnail,
            })
          );
        }
        await txDone(updateTx);
      }
    } finally {
      db.close();
    }
  } catch {
    // Quota or private mode — ignore
  }
}

export async function loadLocalEditSession(): Promise<File | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDb();
    try {
      const metaTx = db.transaction(META_STORE, 'readonly');
      const currentId = await idbRequest(metaTx.objectStore(META_STORE).get(CURRENT_KEY));
      await txDone(metaTx);
      if (typeof currentId !== 'string') return null;

      const readTx = db.transaction(RECENTS_STORE, 'readonly');
      const record = await idbRequest(readTx.objectStore(RECENTS_STORE).get(currentId));
      await txDone(readTx);
      if (!isRecentRecord(record)) return null;
      return fileFromRecord(record);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearLocalEditSession(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(META_STORE, 'readwrite');
      await idbRequest(tx.objectStore(META_STORE).delete(CURRENT_KEY));
      await txDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

export async function listLocalEditRecents(): Promise<LocalEditRecentSummary[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(RECENTS_STORE, 'readonly');
      const all = await idbRequest(tx.objectStore(RECENTS_STORE).getAll());
      await txDone(tx);
      return all
        .filter(isRecentRecord)
        .sort((a, b) => b.editedAt - a.editedAt)
        .map((record) => ({
          id: record.id,
          name: record.name,
          thumbnail: record.thumbnail,
          editedAt: record.editedAt,
        }));
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function loadLocalEditRecent(id: string): Promise<File | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDb();
    try {
      const tx = db.transaction([RECENTS_STORE, META_STORE], 'readwrite');
      const record = await idbRequest(tx.objectStore(RECENTS_STORE).get(id));
      if (!isRecentRecord(record)) {
        await txDone(tx);
        return null;
      }
      const next: LocalEditRecentRecord = { ...record, editedAt: Date.now() };
      await idbRequest(tx.objectStore(RECENTS_STORE).put(next));
      await idbRequest(tx.objectStore(META_STORE).put(id, CURRENT_KEY));
      await txDone(tx);
      return fileFromRecord(next);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function removeLocalEditRecent(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    try {
      const metaTx = db.transaction(META_STORE, 'readonly');
      const currentId = await idbRequest(metaTx.objectStore(META_STORE).get(CURRENT_KEY));
      await txDone(metaTx);

      const tx = db.transaction([RECENTS_STORE, META_STORE], 'readwrite');
      await idbRequest(tx.objectStore(RECENTS_STORE).delete(id));
      if (currentId === id) {
        await idbRequest(tx.objectStore(META_STORE).delete(CURRENT_KEY));
      }
      await txDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
  await removeLocalSourceCache(id);
}
