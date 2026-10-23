const SLUG_PATTERN = /^[\w-]+$/;

export function parseGalleryLink(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const fromPath = /\/gallery\/([^/?#\s]+)/.exec(trimmed)?.[1];
  const candidate = (fromPath ?? trimmed).toLowerCase();
  return SLUG_PATTERN.test(candidate) ? candidate : null;
}
