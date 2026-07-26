const LUMA_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;

function srgbToLinearChannel(value: number): number {
  const c = Math.min(1, Math.max(0, value));
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgbChannel(value: number): number {
  const c = Math.max(0, value);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

export function softShoulderChannel(x: number, compression = 0.3): number {
  const v = Math.max(0, x);
  return v / (1 + v * compression);
}

export function filmicTonemapChannel(x: number): number {
  const compressed = softShoulderChannel(x);
  const toeLifted = compressed ** 0.9;
  const display = linearToSrgbChannel(toeLifted);
  const contrasted = (display - 0.5) * 1.28 + 0.5;
  const blackPoint = 0.03;
  return Math.min(1, Math.max(0, (contrasted - blackPoint) / (1 - blackPoint)));
}

export function filmicTonemapRgb(r: number, g: number, b: number): [number, number, number] {
  return [filmicTonemapChannel(r), filmicTonemapChannel(g), filmicTonemapChannel(b)];
}

function lumaLinear(r: number, g: number, b: number): number {
  return r * LUMA_WEIGHTS[0] + g * LUMA_WEIGHTS[1] + b * LUMA_WEIGHTS[2];
}

export function linearRgbToDisplayBytes(r: number, g: number, b: number): [number, number, number] {
  const [tr, tg, tb] = filmicTonemapRgb(r, g, b);
  return [
    Math.round(Math.min(255, Math.max(0, tr * 255))),
    Math.round(Math.min(255, Math.max(0, tg * 255))),
    Math.round(Math.min(255, Math.max(0, tb * 255))),
  ];
}

export function srgbFloatToDisplayBytes(r: number, g: number, b: number): [number, number, number] {
  return [
    Math.round(Math.min(255, Math.max(0, r * 255))),
    Math.round(Math.min(255, Math.max(0, g * 255))),
    Math.round(Math.min(255, Math.max(0, b * 255))),
  ];
}
