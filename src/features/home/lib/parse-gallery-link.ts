const SLUG_PATTERN = /^[\w-]+$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;
const SHARE_KINDS = new Set(['e', 'v', 'r', 'd']);

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function pathFromInput(input: string): string {
  const withoutHash = input.split('#')[0] ?? input;
  const withoutQuery = withoutHash.split('?')[0] ?? withoutHash;

  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(withoutQuery)) {
    try {
      return new URL(withoutQuery).pathname;
    } catch {
      return withoutQuery;
    }
  }

  if (/^[\w.-]+:\d+\//.test(withoutQuery) || /^[\w.-]+\.[A-Za-z]{2,}\//.test(withoutQuery)) {
    try {
      return new URL(`https://${withoutQuery}`).pathname;
    } catch {
      return withoutQuery;
    }
  }

  return withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
}

export function parseGalleryLink(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const path = pathFromInput(trimmed);
  const segments = path
    .split('/')
    .filter((segment) => segment.length > 0)
    .map(decodeSegment);

  if (segments.length === 1 && !trimmed.includes('/')) {
    const slug = segments[0]?.toLowerCase();
    if (slug && SLUG_PATTERN.test(slug)) {
      return `/gallery/${slug}`;
    }
    return null;
  }

  const kind = segments[0];
  const tokenOrSlug = segments[1];
  if (!kind || !tokenOrSlug) return null;

  if (SHARE_KINDS.has(kind)) {
    if (!TOKEN_PATTERN.test(tokenOrSlug)) return null;
    const rest = segments.slice(2);
    if (rest.length === 0 || (rest.length === 1 && rest[0] === 'g')) {
      return `/${kind}/${tokenOrSlug}`;
    }
    return null;
  }

  if (kind === 'gallery') {
    const slug = tokenOrSlug.toLowerCase();
    if (!SLUG_PATTERN.test(slug) || segments.length > 2) return null;
    return `/gallery/${slug}`;
  }

  return null;
}
