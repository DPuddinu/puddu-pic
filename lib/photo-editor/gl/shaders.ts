const QUAD_VERTEX_SOURCE = `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = vec2(aPosition.x * 0.5 + 0.5, 1.0 - (aPosition.y * 0.5 + 0.5));
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const GEOMETRY_ADJUST_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSource;
uniform vec2 uCropOffset;
uniform vec2 uCropSize;
uniform int uRotationSteps;
uniform float uStraightenSin;
uniform float uStraightenCos;
uniform vec2 uRotatedSize;
uniform vec2 uCanonicalSize;

uniform float uSourceLinear;
uniform float uExposure;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uWhites;
uniform float uBlacks;
uniform float uTemperature;
uniform float uSaturation;
uniform float uVibrance;
uniform float uDehaze;
uniform float uVignetteAmount;
uniform vec2 uOutputResolution;
uniform vec2 uFullOutputResolution;
uniform vec2 uVignetteUvOrigin;
uniform vec2 uVignetteUvSize;

uniform vec3 uGradeShadows;
uniform vec3 uGradeMidtones;
uniform vec3 uGradeHighlights;
uniform float uGradeShadowsSat;
uniform float uGradeMidtonesSat;
uniform float uGradeHighlightsSat;
uniform float uGradeShadowsLum;
uniform float uGradeMidtonesLum;
uniform float uGradeHighlightsLum;
uniform float uGradeBlending;
uniform float uGradeBalance;

uniform vec4 uHslHueA;
uniform vec4 uHslHueB;
uniform vec4 uHslSatA;
uniform vec4 uHslSatB;
uniform vec4 uHslLumA;
uniform vec4 uHslLumB;

uniform sampler2D uCurvesLut;

const vec3 LUMA_WEIGHTS = vec3(0.2126, 0.7152, 0.0722);
const float MIDDLE_GRAY = 0.18;

float srgbToLinearChannel(float c) {
  return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}

vec3 srgbToLinear(vec3 c) {
  return vec3(srgbToLinearChannel(c.r), srgbToLinearChannel(c.g), srgbToLinearChannel(c.b));
}

float linearToSrgbChannel(float c) {
  float v = max(c, 0.0);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}

vec3 filmicTonemap(vec3 x) {
  vec3 v = max(x, vec3(0.0));
  vec3 compressed = v / (1.0 + v * 0.3);
  vec3 toeLifted = pow(compressed, vec3(0.9));
  vec3 display = vec3(
    linearToSrgbChannel(toeLifted.r),
    linearToSrgbChannel(toeLifted.g),
    linearToSrgbChannel(toeLifted.b)
  );
  display = (display - 0.5) * 1.28 + 0.5;
  const float blackPoint = 0.03;
  display = (display - blackPoint) / (1.0 - blackPoint);
  return clamp(display, 0.0, 1.0);
}

vec3 linearToDisplay(vec3 x) {
  if (uSourceLinear > 0.5) {
    return filmicTonemap(x);
  }
  return vec3(
    linearToSrgbChannel(max(x.r, 0.0)),
    linearToSrgbChannel(max(x.g, 0.0)),
    linearToSrgbChannel(max(x.b, 0.0))
  );
}

vec3 scaleLumaPreserveChroma(vec3 color, float newLuma) {
  float luma = max(dot(color, LUMA_WEIGHTS), 1e-6);
  return color * (max(newLuma, 0.0) / luma);
}

vec3 applyToneRegionControls(vec3 color) {
  float luma = max(dot(color, LUMA_WEIGHTS), 0.0);
  float shadowsAmt = uShadows / 100.0;
  float highlightsAmt = uHighlights / 100.0;
  float whitesAmt = uWhites / 100.0;
  float blacksAmt = uBlacks / 100.0;

  float shadowMask = 1.0 - smoothstep(0.0, MIDDLE_GRAY * 1.35, luma);
  shadowMask *= shadowMask;
  float highlightMask = smoothstep(MIDDLE_GRAY * 0.9, MIDDLE_GRAY * 3.8, luma);
  float blacksMask = 1.0 - smoothstep(0.0, MIDDLE_GRAY * 0.55, luma);
  float whitesMask =
    uSourceLinear > 0.5
      ? smoothstep(MIDDLE_GRAY * 1.25, MIDDLE_GRAY * 5.0, luma)
      : smoothstep(MIDDLE_GRAY * 1.8, MIDDLE_GRAY * 5.5, luma);

  float shadowGain = pow(2.0, shadowsAmt * shadowMask * 1.35);
  float highlightGain = pow(2.0, highlightsAmt * highlightMask * 1.05);
  float whitesGain = pow(2.0, whitesAmt * whitesMask * 0.95);
  float newLuma = luma * shadowGain * highlightGain * whitesGain;

  if (blacksAmt >= 0.0) {
    newLuma += blacksAmt * blacksMask * MIDDLE_GRAY * 0.35 * (1.0 - smoothstep(0.0, MIDDLE_GRAY * 0.35, luma));
  } else {
    newLuma *= 1.0 + blacksAmt * blacksMask * 0.9;
  }

  return scaleLumaPreserveChroma(max(color, 0.0), max(newLuma, 0.0));
}

vec3 rgbToHsl(vec3 c) {
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float l = (maxC + minC) * 0.5;
  float d = maxC - minC;
  if (d < 1e-5) return vec3(0.0, 0.0, l);
  float s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
  float h;
  if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  h /= 6.0;
  return vec3(h, s, l);
}

float hueToRgbChannel(float p, float q, float t) {
  float tt = t;
  if (tt < 0.0) tt += 1.0;
  if (tt > 1.0) tt -= 1.0;
  if (tt < 1.0 / 6.0) return p + (q - p) * 6.0 * tt;
  if (tt < 0.5) return q;
  if (tt < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - tt) * 6.0;
  return p;
}

vec3 hslToRgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;
  if (s < 1e-5) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hueToRgbChannel(p, q, h + 1.0 / 3.0),
    hueToRgbChannel(p, q, h),
    hueToRgbChannel(p, q, h - 1.0 / 3.0)
  );
}

vec3 hueToRgb(float hueDeg) {
  float h = mod(hueDeg, 360.0) / 60.0;
  float x = 1.0 - abs(mod(h, 2.0) - 1.0);
  if (h < 1.0) return vec3(1.0, x, 0.0);
  if (h < 2.0) return vec3(x, 1.0, 0.0);
  if (h < 3.0) return vec3(0.0, 1.0, x);
  if (h < 4.0) return vec3(0.0, x, 1.0);
  if (h < 5.0) return vec3(x, 0.0, 1.0);
  return vec3(1.0, 0.0, x);
}

float hslBandWeight(float hue, float center, float width) {
  float d = abs(hue - center);
  d = min(d, 1.0 - d);
  return 1.0 - smoothstep(width * 0.4, width, d);
}

vec3 applySelectiveHsl(vec3 color) {
  vec3 hsl = rgbToHsl(clamp(color, 0.0, 1.0));
  float hue = hsl.x;
  float sat = hsl.y;
  float lum = hsl.z;

  float centers[8];
  centers[0] = 0.0 / 360.0;
  centers[1] = 30.0 / 360.0;
  centers[2] = 60.0 / 360.0;
  centers[3] = 120.0 / 360.0;
  centers[4] = 180.0 / 360.0;
  centers[5] = 240.0 / 360.0;
  centers[6] = 275.0 / 360.0;
  centers[7] = 315.0 / 360.0;

  float widths[8];
  widths[0] = 32.0 / 360.0;
  widths[1] = 28.0 / 360.0;
  widths[2] = 32.0 / 360.0;
  widths[3] = 55.0 / 360.0;
  widths[4] = 40.0 / 360.0;
  widths[5] = 45.0 / 360.0;
  widths[6] = 28.0 / 360.0;
  widths[7] = 28.0 / 360.0;

  float hueAdj[8];
  hueAdj[0] = uHslHueA.x; hueAdj[1] = uHslHueA.y; hueAdj[2] = uHslHueA.z; hueAdj[3] = uHslHueA.w;
  hueAdj[4] = uHslHueB.x; hueAdj[5] = uHslHueB.y; hueAdj[6] = uHslHueB.z; hueAdj[7] = uHslHueB.w;

  float satAdj[8];
  satAdj[0] = uHslSatA.x; satAdj[1] = uHslSatA.y; satAdj[2] = uHslSatA.z; satAdj[3] = uHslSatA.w;
  satAdj[4] = uHslSatB.x; satAdj[5] = uHslSatB.y; satAdj[6] = uHslSatB.z; satAdj[7] = uHslSatB.w;

  float lumAdj[8];
  lumAdj[0] = uHslLumA.x; lumAdj[1] = uHslLumA.y; lumAdj[2] = uHslLumA.z; lumAdj[3] = uHslLumA.w;
  lumAdj[4] = uHslLumB.x; lumAdj[5] = uHslLumB.y; lumAdj[6] = uHslLumB.z; lumAdj[7] = uHslLumB.w;

  float hueShift = 0.0;
  float satShift = 0.0;
  float lumShift = 0.0;
  float weightSum = 0.0;

  for (int i = 0; i < 8; i++) {
    float w = hslBandWeight(hue, centers[i], widths[i]);
    hueShift += w * hueAdj[i];
    satShift += w * satAdj[i];
    lumShift += w * lumAdj[i];
    weightSum += w;
  }

  if (weightSum > 1e-4) {
    hueShift /= weightSum;
    satShift /= weightSum;
    lumShift /= weightSum;
  }

  hue = fract(hue + hueShift * 0.18);
  sat = clamp(sat * (1.0 + satShift), 0.0, 1.0);
  lum = clamp(lum + lumShift * 0.35, 0.0, 1.0);

  return hslToRgb(vec3(hue, sat, lum));
}

vec3 applyCurves(vec3 color) {
  float masterR = texture(uCurvesLut, vec2(color.r, 0.5)).a;
  float masterG = texture(uCurvesLut, vec2(color.g, 0.5)).a;
  float masterB = texture(uCurvesLut, vec2(color.b, 0.5)).a;
  vec3 mapped = vec3(masterR, masterG, masterB);
  mapped.r = texture(uCurvesLut, vec2(mapped.r, 0.5)).r;
  mapped.g = texture(uCurvesLut, vec2(mapped.g, 0.5)).g;
  mapped.b = texture(uCurvesLut, vec2(mapped.b, 0.5)).b;
  return clamp(mapped, 0.0, 1.0);
}

vec3 applyColorGrading(vec3 color) {
  float luma = dot(color, LUMA_WEIGHTS);
  float blend = mix(0.15, 0.55, clamp(uGradeBlending / 100.0, 0.0, 1.0));
  float balance = clamp(uGradeBalance / 100.0, -1.0, 1.0);

  float shadowPivot = 0.35 + balance * 0.15;
  float highlightPivot = 0.65 + balance * 0.15;

  float shadowMask = 1.0 - smoothstep(shadowPivot - blend, shadowPivot + blend, luma);
  float highlightMask = smoothstep(highlightPivot - blend, highlightPivot + blend, luma);
  float midMask = clamp(1.0 - shadowMask - highlightMask, 0.0, 1.0);
  float maskSum = shadowMask + midMask + highlightMask + 1e-5;
  shadowMask /= maskSum;
  midMask /= maskSum;
  highlightMask /= maskSum;

  vec3 shadowsTint = hueToRgb(uGradeShadows.x);
  vec3 midtonesTint = hueToRgb(uGradeMidtones.x);
  vec3 highlightsTint = hueToRgb(uGradeHighlights.x);

  float shadowsSat = clamp(uGradeShadowsSat / 100.0, 0.0, 1.0);
  float midtonesSat = clamp(uGradeMidtonesSat / 100.0, 0.0, 1.0);
  float highlightsSat = clamp(uGradeHighlightsSat / 100.0, 0.0, 1.0);

  vec3 graded = color;
  graded = mix(graded, graded * (1.0 - shadowsSat) + shadowsTint * shadowsSat * max(luma, 0.08) * 2.0, shadowMask * shadowsSat * 0.85);
  graded = mix(graded, graded * (1.0 - midtonesSat) + midtonesTint * midtonesSat * max(luma, 0.08) * 2.0, midMask * midtonesSat * 0.7);
  graded = mix(graded, graded * (1.0 - highlightsSat) + highlightsTint * highlightsSat * max(luma, 0.08) * 2.0, highlightMask * highlightsSat * 0.85);

  graded += shadowMask * (uGradeShadowsLum / 100.0) * 0.25;
  graded += midMask * (uGradeMidtonesLum / 100.0) * 0.2;
  graded += highlightMask * (uGradeHighlightsLum / 100.0) * 0.25;

  return clamp(graded, 0.0, 1.0);
}

vec3 applyDehaze(vec3 color) {
  float amount = clamp(uDehaze / 100.0, -1.0, 1.0);
  if (abs(amount) < 1e-5) return color;

  vec3 atmospheric = vec3(0.9, 0.93, 1.0);
  float dark = min(color.r, min(color.g, color.b));

  if (amount > 0.0) {
    float strength = amount * 0.9;
    float t = max(1.0 - strength * min(dark, 1.0), 0.12);
    color = (color - atmospheric * (1.0 - t)) / t;
    float luma = max(dot(color, LUMA_WEIGHTS), 0.0);
    color = mix(vec3(luma), color, 1.0 + amount * 0.28);
    color -= amount * 0.02;
  } else {
    float strength = -amount;
    float t = 1.0 - strength * (0.3 + 0.45 * (1.0 - min(dark, 1.0)));
    color = color * t + atmospheric * (1.0 - t);
    float luma = max(dot(color, LUMA_WEIGHTS), 0.0);
    color = mix(vec3(luma), color, 1.0 - strength * 0.22);
  }

  return max(color, 0.0);
}

void main() {
  vec2 canonicalPoint = (uCropOffset + vUv * uCropSize) * uCanonicalSize;
  vec2 centered = canonicalPoint - uCanonicalSize * 0.5;

  vec2 rotFramePoint;
  rotFramePoint.x = centered.x * uStraightenCos + centered.y * uStraightenSin;
  rotFramePoint.y = -centered.x * uStraightenSin + centered.y * uStraightenCos;
  rotFramePoint += uRotatedSize * 0.5;

  float ru = rotFramePoint.x / uRotatedSize.x;
  float rv = rotFramePoint.y / uRotatedSize.y;

  if (ru < 0.0 || ru > 1.0 || rv < 0.0 || rv > 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float su;
  float sv;
  if (uRotationSteps == 0) {
    su = ru; sv = rv;
  } else if (uRotationSteps == 1) {
    su = rv; sv = 1.0 - ru;
  } else if (uRotationSteps == 2) {
    su = 1.0 - ru; sv = 1.0 - rv;
  } else {
    su = 1.0 - rv; sv = ru;
  }

  vec4 color = texture(uSource, vec2(su, 1.0 - sv));
  if (uSourceLinear < 0.5) {
    color.rgb = srgbToLinear(color.rgb);
  }

  float temperature = uTemperature / 100.0;
  float miredShift = temperature * 0.35;
  color.rgb *= vec3(
    1.0 + 0.18 * miredShift + 0.04 * miredShift * miredShift,
    1.0 + 0.02 * miredShift,
    1.0 - 0.22 * miredShift + 0.03 * miredShift * miredShift
  );

  color.rgb *= pow(2.0, uExposure);
  color.rgb = max(color.rgb, 0.0);
  color.rgb = applyToneRegionControls(color.rgb);

  float lumaAfterTone = max(dot(color.rgb, LUMA_WEIGHTS), 0.0);
  color.rgb = mix(vec3(lumaAfterTone), color.rgb, 1.0 + uSaturation / 100.0);
  color.rgb = max(color.rgb, 0.0);

  float maxChannel = max(color.r, max(color.g, color.b));
  float minChannel = min(color.r, min(color.g, color.b));
  float currentSaturation = maxChannel > 1e-5 ? (maxChannel - minChannel) / maxChannel : 0.0;
  float lumaForVibrance = max(dot(color.rgb, LUMA_WEIGHTS), 0.0);
  float vibranceAmount = (uVibrance / 100.0) * (1.0 - currentSaturation);
  color.rgb = mix(vec3(lumaForVibrance), color.rgb, 1.0 + vibranceAmount);
  color.rgb = max(color.rgb, 0.0);

  color.rgb = applyDehaze(color.rgb);
  color.rgb = max(color.rgb, 0.0);

  color.rgb = linearToDisplay(color.rgb);

  float contrastFactor = 1.0 + uContrast * 0.0045;
  color.rgb = max((color.rgb - 0.5) * contrastFactor + 0.5, 0.0);

  color.rgb = applyCurves(color.rgb);
  color.rgb = applySelectiveHsl(color.rgb);
  color.rgb = applyColorGrading(color.rgb);

  vec2 fullUv = uVignetteUvOrigin + vUv * uVignetteUvSize;
  vec2 p = (fullUv - 0.5) * 2.0;
  p *= uFullOutputResolution / max(uFullOutputResolution.x, uFullOutputResolution.y);
  float dist = length(p);
  float vignetteFactor = 1.0 - (uVignetteAmount / 100.0) * smoothstep(0.4, 1.15, dist);
  color.rgb *= clamp(vignetteFactor, 0.0, 4.0);

  outColor = vec4(clamp(color.rgb, 0.0, 1.0), 1.0);
}
`;

export const BLUR_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSource;
uniform vec2 uTexelStep;
uniform float uRadius;

void main() {
  float sigma = max(uRadius, 0.0001);
  float twoSigmaSq = 2.0 * sigma * sigma;
  vec4 sum = vec4(0.0);
  float weightSum = 0.0;
  const int MAX_TAPS = 16;
  for (int i = -MAX_TAPS; i <= MAX_TAPS; i++) {
    float w = exp(-float(i * i) / twoSigmaSq);
    sum += texture(uSource, vUv + uTexelStep * float(i)) * w;
    weightSum += w;
  }
  outColor = sum / weightSum;
}
`;

export const UNSHARP_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uOriginal;
uniform sampler2D uBlurred;
uniform float uAmount;

void main() {
  vec4 original = texture(uOriginal, vUv);
  vec4 blurred = texture(uBlurred, vUv);
  vec3 detail = original.rgb - blurred.rgb;
  outColor = vec4(clamp(original.rgb + detail * uAmount, 0.0, 1.0), original.a);
}
`;

export const ORTON_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uOriginal;
uniform sampler2D uBlurred;
uniform float uAmount;

void main() {
  vec4 original = texture(uOriginal, vUv);
  vec3 bright = clamp(texture(uBlurred, vUv).rgb * 1.2, 0.0, 1.0);
  vec3 screen = 1.0 - (1.0 - original.rgb) * (1.0 - bright);
  outColor = vec4(mix(original.rgb, screen, uAmount), original.a);
}
`;

export const GRAIN_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSource;
uniform float uAmount;
uniform float uCellSize;
uniform float uSeed;
uniform vec2 uResolution;
uniform vec2 uPixelOrigin;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec4 color = texture(uSource, vUv);
  vec2 pixel = uPixelOrigin + vUv * uResolution;
  vec2 cell = floor(pixel / max(uCellSize, 1.0));
  float n1 = hash(cell + uSeed);
  float n2 = hash(cell + uSeed + 91.7);
  float noise = n1 + n2 - 1.0;
  float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  float envelope = 1.0 - abs(luma * 2.0 - 1.0);
  outColor = vec4(clamp(color.rgb + noise * uAmount * 0.25 * envelope, 0.0, 1.0), color.a);
}
`;

export const COPY_FRAGMENT_SOURCE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
void main() {
  outColor = texture(uSource, vUv);
}
`;

export const MASK_BLEND_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uBase;
uniform sampler2D uLocal;
uniform sampler2D uMask;
uniform float uAmount;
uniform int uInvert;

void main() {
  vec4 base = texture(uBase, vUv);
  vec4 local = texture(uLocal, vUv);
  float mask = texture(uMask, vec2(vUv.x, 1.0 - vUv.y)).r;
  if (uInvert == 1) mask = 1.0 - mask;
  float weight = clamp(mask * (uAmount / 100.0), 0.0, 1.0);
  outColor = mix(base, local, weight);
}
`;

export const MASK_OVERLAY_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSource;
uniform sampler2D uMask;
uniform vec3 uOverlayColor;
uniform float uOverlayOpacity;
uniform float uAmount;
uniform int uInvert;

void main() {
  vec4 src = texture(uSource, vUv);
  float mask = texture(uMask, vec2(vUv.x, 1.0 - vUv.y)).r;
  if (uInvert == 1) mask = 1.0 - mask;
  float alpha = clamp(mask * (uAmount / 100.0) * uOverlayOpacity, 0.0, 1.0);
  outColor = vec4(mix(src.rgb, uOverlayColor, alpha), src.a);
}
`;
