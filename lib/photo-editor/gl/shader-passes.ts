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

export const FS_RECOMBINE_FRAGMENT_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uLowFreq;
uniform sampler2D uHighFreq;

void main() {
  vec3 lowFreq = texture(uLowFreq, vUv).rgb;
  vec3 highFreq = texture(uHighFreq, vUv).rgb;
  vec3 recombined = clamp(lowFreq + 2.0 * (highFreq - 0.5), 0.0, 1.0);
  outColor = vec4(recombined, 1.0);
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
uniform vec2 uMaskUvOrigin;
uniform vec2 uMaskUvSize;

void main() {
  vec4 base = texture(uBase, vUv);
  vec4 local = texture(uLocal, vUv);
  vec2 maskUv = uMaskUvOrigin + vUv * uMaskUvSize;
  float mask = texture(uMask, vec2(maskUv.x, 1.0 - maskUv.y)).r;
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
uniform vec2 uMaskUvOrigin;
uniform vec2 uMaskUvSize;

void main() {
  vec4 src = texture(uSource, vUv);
  vec2 maskUv = uMaskUvOrigin + vUv * uMaskUvSize;
  float mask = texture(uMask, vec2(maskUv.x, 1.0 - maskUv.y)).r;
  if (uInvert == 1) mask = 1.0 - mask;
  float alpha = clamp(mask * (uAmount / 100.0) * uOverlayOpacity, 0.0, 1.0);
  outColor = vec4(mix(src.rgb, uOverlayColor, alpha), src.a);
}
`;
