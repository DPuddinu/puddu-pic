export interface LineSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export function infiniteLineThrough(
  ox: number,
  oy: number,
  dirX: number,
  dirY: number,
  span: number
): LineSegment {
  const len = Math.hypot(dirX, dirY) || 1;
  const px = (-dirY / len) * span;
  const py = (dirX / len) * span;
  return { x1: ox - px, y1: oy - py, x2: ox + px, y2: oy + py };
}

export function linearFeatherOffsetPx(feather: number, width: number, height: number): number {
  return Math.max(0, feather / 100) * Math.hypot(width, height);
}
