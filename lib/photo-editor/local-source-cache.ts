import {
  decodeFloatImageCache,
  encodeFloatImageCache,
  type FloatImage,
} from './float-image';

const DB_NAME = 'puddu-pic:local-source-cache';
const DB_VERSION = 1;
const STORE = 'source';
const MAX_MEMORY = 2;
const MAX_PERSISTED = 4;

export type LocalSourceCacheEntry =
  | { readonly kind: 'raw'; readonly image: FloatImage }
  | { readonly kind: 'raster'; readonly bitmap: ImageBitmap };

type PersistedSourceRecord =
  | { readonly kind: 'raw'; readonly buffer: ArrayBuffer; readonly editedAt: number }
  | { readonly kind: 'raster'; readonly bitmap: ImageBitmap; readonly editedAt: number };

const memory = new Map<string, LocalSourceCacheEntry>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('Failed to open source cache DB'));
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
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

function isPersistedRecord(value: unknown): value is PersistedSourceRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.editedAt !== 'number') return false;
  if (record.kind === 'raw') return record.buffer instanceof ArrayBuffer;
  if (record.kind === 'raster') return record.bitmap instanceof ImageBitmap;
  return false;
}

function releaseEntry(entry: LocalSourceCacheEntry): void {
  if (entry.kind === 'raster') entry.bitmap.close();
}

function touchMemory(key: string, entry: LocalSourceCacheEntry): void {
  const previous = memory.get(key);
  if (previous && previous !== entry) releaseEntry(previous);
  memory.delete(key);
  memory.set(key, entry);
  while (memory.size > MAX_MEMORY) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    const evicted = memory.get(oldest);
    memory.delete(oldest);
    if (evicted) releaseEntry(evicted);
  }
}

async function cloneEntry(entry: LocalSourceCacheEntry): Promise<LocalSourceCacheEntry> {
  if (entry.kind === 'raw') return entry;
  return { kind: 'raster', bitmap: await createImageBitmap(entry.bitmap) };
}

export async function loadLocalSourceCache(key: string): Promise<LocalSourceCacheEntry | null> {
  const cached = memory.get(key);
  if (cached) {
    touchMemory(key, cached);
    return cloneEntry(cached);
  }

  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readonly');
      const value = await idbRequest(tx.objectStore(STORE).get(key));
      await txDone(tx);
      if (!isPersistedRecord(value)) return null;

      let entry: LocalSourceCacheEntry | null = null;
      if (value.kind === 'raw') {
        const image = decodeFloatImageCache(value.buffer);
        if (image) entry = { kind: 'raw', image };
      } else {
        entry = { kind: 'raster', bitmap: value.bitmap };
      }
      if (!entry) return null;
      touchMemory(key, entry);
      return cloneEntry(entry);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export function putLocalSourceCache(key: string, entry: LocalSourceCacheEntry): void {
  touchMemory(key, entry);
}

export async function savePersistedLocalSourceCache(
  key: string,
  entry: LocalSourceCacheEntry
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const record: PersistedSourceRecord =
      entry.kind === 'raw'
        ? { kind: 'raw', buffer: encodeFloatImageCache(entry.image), editedAt: Date.now() }
        : { kind: 'raster', bitmap: entry.bitmap, editedAt: Date.now() };

    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      await idbRequest(store.put(record, key));
      const keys = await idbRequest(store.getAllKeys());
      if (keys.length > MAX_PERSISTED) {
        const values = await Promise.all(keys.map((entryKey) => idbRequest(store.get(entryKey))));
        const entries = keys.map((entryKey, index) => {
          const value = values[index];
          return {
            key: entryKey,
            editedAt: isPersistedRecord(value) ? value.editedAt : 0,
          };
        });
        entries.sort((a, b) => b.editedAt - a.editedAt);
        await Promise.all(
          entries.slice(MAX_PERSISTED).map(async (stale) => {
            const value = await idbRequest(store.get(stale.key));
            if (isPersistedRecord(value) && value.kind === 'raster') {
              value.bitmap.close();
            }
            await idbRequest(store.delete(stale.key));
          })
        );
      }
      await txDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // Quota or private mode — ignore
  }
}

export async function removeLocalSourceCache(key: string): Promise<void> {
  const cached = memory.get(key);
  if (cached) {
    memory.delete(key);
    releaseEntry(cached);
  }
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const value = await idbRequest(store.get(key));
      if (isPersistedRecord(value) && value.kind === 'raster') {
        value.bitmap.close();
      }
      await idbRequest(store.delete(key));
      await txDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}
