export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const ZOOM_EPS = 0.02;
export const DOUBLE_TAP_ZOOM = 2;
export const DOUBLE_TAP_DELAY_MS = 300;
export const DOUBLE_TAP_DISTANCE_PX = 30;
export const TAP_MOVE_THRESHOLD_PX = 10;

export interface SafariGestureEvent extends Event {
  readonly scale: number;
  readonly clientX: number;
  readonly clientY: number;
}

export function isSafariGestureEvent(event: Event): event is SafariGestureEvent {
  if (!('scale' in event) || !('clientX' in event) || !('clientY' in event)) return false;
  return typeof Reflect.get(event, 'scale') === 'number';
}

export function clampZoom(scale: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

export function touchDistance(a: Touch, b: Touch) {
  return Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
}

export function touchMidpoint(a: Touch, b: Touch) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

export function clampPan(scale: number, x: number, y: number, width: number, height: number) {
  if (scale <= 1 + ZOOM_EPS) return { x: 0, y: 0 };
  const maxX = ((scale - 1) * width) / 2;
  const maxY = ((scale - 1) * height) / 2;
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

export function zoomPanAtPoint(
  rect: DOMRect,
  clientX: number,
  clientY: number,
  prevScale: number,
  nextScale: number,
  originX: number,
  originY: number,
) {
  const offsetX = clientX - rect.left - rect.width / 2;
  const offsetY = clientY - rect.top - rect.height / 2;
  const focalX = (offsetX - originX) / prevScale;
  const focalY = (offsetY - originY) / prevScale;
  return clampPan(
    nextScale,
    offsetX - focalX * nextScale,
    offsetY - focalY * nextScale,
    rect.width,
    rect.height,
  );
}
