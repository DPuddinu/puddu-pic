'use server';

import { db } from '@/db';
import { photoEdits, photoEditSnapshots, photos } from '@/db/schema';
import { desc, eq } from 'drizzle-orm';
import { requireAuth } from '@/lib/auth';
import {
  createInitialEditorHistory,
  type EditorHistory,
  type HistoryEntry,
} from '@/lib/photo-editor/history';
import {
  clampSettings,
  isPhotoEditSettings,
  parsePhotoEditSettings,
  serializePhotoEditSettings,
  type PhotoEditSettings,
} from '@/lib/photo-editor/types';

export interface PhotoEditSnapshot {
  readonly id: string;
  readonly photoId: string;
  readonly name: string;
  readonly settings: PhotoEditSettings;
  readonly createdAt: string;
}

export interface PhotoEditDocument {
  readonly history: EditorHistory;
  readonly snapshots: readonly PhotoEditSnapshot[];
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.label === 'string' &&
    typeof record.createdAt === 'number' &&
    isPhotoEditSettings(record.settings)
  );
}

function normalizeEntry(value: unknown): HistoryEntry | null {
  if (!isHistoryEntry(value)) return null;
  return {
    id: value.id,
    label: value.label,
    settings: clampSettings(value.settings),
    createdAt: value.createdAt,
  };
}

function parseEditorHistory(json: string): EditorHistory | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const present = normalizeEntry(record.present);
    if (!present) return null;
    const pastRaw = Array.isArray(record.past) ? record.past : [];
    const futureRaw = Array.isArray(record.future) ? record.future : [];
    const past = pastRaw.map(normalizeEntry).filter((entry): entry is HistoryEntry => entry !== null);
    const future = futureRaw.map(normalizeEntry).filter((entry): entry is HistoryEntry => entry !== null);
    return { past, present, future };
  } catch {
    return null;
  }
}

function serializeEditorHistory(history: EditorHistory): string {
  return JSON.stringify({
    past: history.past.map((entry) => ({
      id: entry.id,
      label: entry.label,
      createdAt: entry.createdAt,
      settings: entry.settings,
    })),
    present: {
      id: history.present.id,
      label: history.present.label,
      createdAt: history.present.createdAt,
      settings: history.present.settings,
    },
    future: history.future.map((entry) => ({
      id: entry.id,
      label: entry.label,
      createdAt: entry.createdAt,
      settings: entry.settings,
    })),
  });
}

function toSnapshot(row: typeof photoEditSnapshots.$inferSelect): PhotoEditSnapshot | null {
  const settings = parsePhotoEditSettings(row.settingsJson);
  if (!settings) return null;
  return {
    id: row.id,
    photoId: row.photoId,
    name: row.name,
    settings,
    createdAt: row.createdAt.toISOString(),
  };
}

async function assertPhotoExists(photoId: string): Promise<void> {
  const photo = await db.select({ id: photos.id }).from(photos).where(eq(photos.id, photoId)).then((rows) => rows[0]);
  if (!photo) throw new Error('Photo not found');
}

export async function getPhotoEditAction(photoId: string): Promise<PhotoEditDocument | null> {
  await requireAuth();

  const editRow = await db.select().from(photoEdits).where(eq(photoEdits.photoId, photoId)).then((rows) => rows[0]);
  const snapshotRows = await db
    .select()
    .from(photoEditSnapshots)
    .where(eq(photoEditSnapshots.photoId, photoId))
    .orderBy(desc(photoEditSnapshots.createdAt));

  const snapshots: PhotoEditSnapshot[] = [];
  for (const row of snapshotRows) {
    const snapshot = toSnapshot(row);
    if (snapshot) snapshots.push(snapshot);
  }

  if (!editRow && snapshots.length === 0) return null;

  const history = editRow ? parseEditorHistory(editRow.historyJson) : null;
  return {
    history: history ?? createInitialEditorHistory(),
    snapshots,
  };
}

export async function upsertPhotoEditHistoryAction(photoId: string, history: EditorHistory): Promise<void> {
  await requireAuth();
  await assertPhotoExists(photoId);

  const historyJson = serializeEditorHistory(history);
  const existing = await db.select().from(photoEdits).where(eq(photoEdits.photoId, photoId)).then((rows) => rows[0]);

  if (existing) {
    await db
      .update(photoEdits)
      .set({ historyJson, updatedAt: new Date() })
      .where(eq(photoEdits.photoId, photoId));
    return;
  }

  await db.insert(photoEdits).values({ photoId, historyJson });
}

export async function createPhotoEditSnapshotAction(
  photoId: string,
  name: string,
  settings: PhotoEditSettings
): Promise<PhotoEditSnapshot> {
  await requireAuth();
  await assertPhotoExists(photoId);

  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Snapshot name is required');
  if (!isPhotoEditSettings(settings)) throw new Error('Invalid edit settings');

  const [row] = await db
    .insert(photoEditSnapshots)
    .values({
      photoId,
      name: trimmedName,
      settingsJson: serializePhotoEditSettings(settings),
    })
    .returning();

  if (!row) throw new Error('Failed to create snapshot');
  const snapshot = toSnapshot(row);
  if (!snapshot) throw new Error('Failed to create snapshot');
  return snapshot;
}

export async function renamePhotoEditSnapshotAction(id: string, name: string): Promise<PhotoEditSnapshot> {
  await requireAuth();

  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Snapshot name is required');

  const existing = await db
    .select()
    .from(photoEditSnapshots)
    .where(eq(photoEditSnapshots.id, id))
    .then((rows) => rows[0]);
  if (!existing) throw new Error('Snapshot not found');

  const [row] = await db
    .update(photoEditSnapshots)
    .set({ name: trimmedName })
    .where(eq(photoEditSnapshots.id, id))
    .returning();

  if (!row) throw new Error('Failed to rename snapshot');
  const snapshot = toSnapshot(row);
  if (!snapshot) throw new Error('Failed to rename snapshot');
  return snapshot;
}

export async function deletePhotoEditSnapshotAction(id: string): Promise<void> {
  await requireAuth();
  await db.delete(photoEditSnapshots).where(eq(photoEditSnapshots.id, id));
}
