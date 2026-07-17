'use server';

import { db } from '@/db';
import { photoPresets } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { requireAuth } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { isPresetSettings, parsePresetSettings, serializePresetSettings, type PresetSettings } from '@/lib/photo-editor/types';

export interface CustomPreset {
  readonly id: string;
  readonly name: string;
  readonly settings: PresetSettings;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function toCustomPreset(row: typeof photoPresets.$inferSelect): CustomPreset | null {
  const settings = parsePresetSettings(row.settingsJson);
  if (!settings) return null;
  return {
    id: row.id,
    name: row.name,
    settings,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPhotoPresetsAction(): Promise<CustomPreset[]> {
  await requireAuth();

  const rows = await db.select().from(photoPresets).orderBy(desc(photoPresets.updatedAt));
  const presets: CustomPreset[] = [];
  for (const row of rows) {
    const preset = toCustomPreset(row);
    if (preset) presets.push(preset);
  }
  return presets;
}

export async function createPhotoPresetAction(name: string, settings: PresetSettings): Promise<CustomPreset> {
  await requireAuth();

  const trimmedName = name.trim();
  if (!trimmedName) throw new Error('Preset name is required');
  if (!isPresetSettings(settings)) throw new Error('Invalid preset settings');

  const [row] = await db
    .insert(photoPresets)
    .values({ name: trimmedName, settingsJson: serializePresetSettings(settings) })
    .returning();

  if (!row) throw new Error('Failed to create preset');
  const preset = toCustomPreset(row);
  if (!preset) throw new Error('Failed to create preset');

  revalidatePath('/');
  return preset;
}

export async function updatePhotoPresetAction(
  id: string,
  updates: { name?: string; settings?: PresetSettings }
): Promise<CustomPreset> {
  await requireAuth();

  const existing = await db.select().from(photoPresets).where(eq(photoPresets.id, id)).then((res) => res[0]);
  if (!existing) throw new Error('Preset not found');

  const nextName = updates.name?.trim();
  if (updates.name !== undefined && !nextName) throw new Error('Preset name is required');
  if (updates.settings !== undefined && !isPresetSettings(updates.settings)) {
    throw new Error('Invalid preset settings');
  }

  const [row] = await db
    .update(photoPresets)
    .set({
      name: nextName ?? existing.name,
      settingsJson: updates.settings ? serializePresetSettings(updates.settings) : existing.settingsJson,
      updatedAt: new Date(),
    })
    .where(eq(photoPresets.id, id))
    .returning();

  if (!row) throw new Error('Failed to update preset');
  const preset = toCustomPreset(row);
  if (!preset) throw new Error('Failed to update preset');

  revalidatePath('/');
  return preset;
}

export async function deletePhotoPresetAction(id: string): Promise<void> {
  await requireAuth();
  await db.delete(photoPresets).where(eq(photoPresets.id, id));
  revalidatePath('/');
}
