import {
  Circle,
  Cloud,
  Droplets,
  Image,
  Paintbrush,
  Pipette,
  Square,
  User,
} from 'lucide-react';
import type { MaskToolKind } from '@/hooks/use-photo-editor';
import type { AiMaskKind, MaskCombineMode, MaskComponent } from '@/lib/photo-editor/types';

export const TOOLS: {
  readonly id: MaskToolKind;
  readonly label: string;
  readonly icon: typeof Paintbrush;
}[] = [
  { id: 'brush', label: 'Brush', icon: Paintbrush },
  { id: 'linear', label: 'Linear', icon: Square },
  { id: 'radial', label: 'Radial', icon: Circle },
  { id: 'colorRange', label: 'Color range', icon: Pipette },
  { id: 'luminanceRange', label: 'Luminance range', icon: Droplets },
];

export const COMBINE_MODES: { readonly id: MaskCombineMode; readonly label: string }[] = [
  { id: 'add', label: 'Add' },
  { id: 'subtract', label: 'Subtract' },
  { id: 'intersect', label: 'Intersect' },
];

export const AI_SELECTS: {
  readonly id: AiMaskKind;
  readonly label: string;
  readonly icon: typeof User;
}[] = [
  { id: 'subject', label: 'Subject', icon: User },
  { id: 'background', label: 'Background', icon: Image },
  { id: 'sky', label: 'Sky', icon: Cloud },
];

export const COMPONENT_KIND_LABELS: Record<MaskComponent['kind'], string> = {
  brush: 'Brush',
  linear: 'Linear',
  radial: 'Radial',
  colorRange: 'Color',
  luminanceRange: 'Luminance',
  subject: 'Subject',
  background: 'Background',
  sky: 'Sky',
};

export function modeBadge(mode: MaskCombineMode): string {
  if (mode === 'subtract') return '−';
  if (mode === 'intersect') return '∩';
  return '+';
}
