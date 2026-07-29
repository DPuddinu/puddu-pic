export type UniformValue =
  | number
  | readonly number[]
  | { readonly texture: WebGLTexture; readonly unit: number };

export function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not create shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info ?? 'unknown error'}`);
  }
  return shader;
}

export interface Program {
  readonly program: WebGLProgram;
  use: () => void;
  setUniforms: (uniforms: Record<string, UniformValue>) => void;
  hasUniform: (name: string) => boolean;
}

const QUAD_VERTEX_SOURCE = `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export function createProgram(
  gl: WebGL2RenderingContext,
  fragmentSource: string,
  vertexSource: string = QUAD_VERTEX_SOURCE
): Program {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) throw new Error('Could not create program');
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.bindAttribLocation(program, 0, 'aPosition');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${info ?? 'unknown error'}`);
  }
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  const uniformLocations = new Map<string, WebGLUniformLocation>();
  const uniformTypes = new Map<string, number>();
  const activeCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < activeCount; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const location = gl.getUniformLocation(program, info.name);
    if (!location) continue;
    const baseName = info.name.replace(/\[0\]$/, '');
    uniformLocations.set(baseName, location);
    uniformTypes.set(baseName, info.type);
  }

  function locationFor(name: string): WebGLUniformLocation | null {
    return uniformLocations.get(name) ?? null;
  }

  function use() {
    gl.useProgram(program);
  }

  function setUniforms(uniforms: Record<string, UniformValue>) {
    gl.useProgram(program);
    for (const [name, value] of Object.entries(uniforms)) {
      const location = locationFor(name);
      if (!location) continue;
      if (typeof value === 'number') {
        const type = uniformTypes.get(name);
        if (type === gl.INT || type === gl.SAMPLER_2D) {
          gl.uniform1i(location, value);
        } else {
          gl.uniform1f(location, value);
        }
      } else if (value !== null && typeof value === 'object' && 'unit' in value) {
        gl.activeTexture(gl.TEXTURE0 + value.unit);
        gl.bindTexture(gl.TEXTURE_2D, value.texture);
        gl.uniform1i(location, value.unit);
      } else {
        const list = value as readonly number[];
        const data = new Float32Array(list);
        switch (list.length) {
          case 2: {
            gl.uniform2fv(location, data);
            break;
          }
          case 3: {
            gl.uniform3fv(location, data);
            break;
          }
          case 4: {
            gl.uniform4fv(location, data);
            break;
          }
          default: {
            gl.uniform1fv(location, data);
          }
        }
      }
    }
  }

  function hasUniform(name: string): boolean {
    return uniformLocations.has(name);
  }

  return { program, use, setUniforms, hasUniform };
}

const quadVaoByContext = new WeakMap<WebGL2RenderingContext, WebGLVertexArrayObject>();

export function bindFullscreenQuad(gl: WebGL2RenderingContext) {
  let vao = quadVaoByContext.get(gl);
  if (!vao) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const created = gl.createVertexArray();
    if (!created) throw new Error('Could not create vertex array');
    vao = created;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    quadVaoByContext.set(gl, vao);
  }
  gl.bindVertexArray(vao);
}

export function drawFullscreenQuad(gl: WebGL2RenderingContext) {
  bindFullscreenQuad(gl);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindVertexArray(null);
}

export interface RenderTarget {
  readonly texture: WebGLTexture;
  readonly framebuffer: WebGLFramebuffer;
  readonly width: number;
  readonly height: number;
  readonly isFloat: boolean;
  destroy: () => void;
}

function tryCreateRenderTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  internalFormat: number,
  format: number,
  type: number
): RenderTarget | null {
  const texture = gl.createTexture();
  if (!texture) return null;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);

  const framebuffer = gl.createFramebuffer();
  if (!framebuffer) {
    gl.deleteTexture(texture);
    return null;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteTexture(texture);
    gl.deleteFramebuffer(framebuffer);
    return null;
  }

  return {
    texture,
    framebuffer,
    width,
    height,
    isFloat: type === gl.HALF_FLOAT,
    destroy: () => {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
    },
  };
}

export function createRenderTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  { preferFloat = true }: { preferFloat?: boolean } = {}
): RenderTarget {
  if (preferFloat) {
    const floatExt = gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    if (floatExt) {
      const floatTarget = tryCreateRenderTarget(gl, width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
      if (floatTarget) return floatTarget;
    }
  }
  const byteTarget = tryCreateRenderTarget(gl, width, height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  if (!byteTarget) throw new Error('Could not create a render target');
  return byteTarget;
}

/**
 * Reads an RGBA8 render target into a top-down pixel buffer. WebGL stores
 * framebuffer row 0 at the bottom, so rows are reversed to match ImageData.
 */
export function readTargetPixelsTopDown(
  gl: WebGL2RenderingContext,
  target: RenderTarget
): Uint8ClampedArray<ArrayBuffer> {
  const { width, height } = target;
  const bottomUp = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bottomUp);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const stride = width * 4;
  const topDown = new Uint8ClampedArray(new ArrayBuffer(bottomUp.length));
  for (let row = 0; row < height; row++) {
    const from = (height - 1 - row) * stride;
    topDown.set(bottomUp.subarray(from, from + stride), row * stride);
  }
  return topDown;
}

export function createSourceTexture(
  gl: WebGL2RenderingContext,
  source: TexImageSource
): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) throw new Error('Could not create texture');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  return texture;
}

export function createFloatSourceTexture(
  gl: WebGL2RenderingContext,
  data: Float32Array,
  width: number,
  height: number
): WebGLTexture {
  gl.getExtension('EXT_color_buffer_float');
  const texture = gl.createTexture();
  if (!texture) throw new Error('Could not create float source texture');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // RGBA16F halves GPU memory versus RGBA32F and is linear-filterable in core
  // WebGL2. The render targets downstream are already half-float, so this loses
  // no precision the pipeline was keeping anyway.
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  return texture;
}

export async function createFloatSourceTextureAsync(
  gl: WebGL2RenderingContext,
  data: Float32Array,
  width: number,
  height: number,
  yieldFn: () => Promise<void>
): Promise<WebGLTexture> {
  gl.getExtension('EXT_color_buffer_float');
  const texture = gl.createTexture();
  if (!texture) throw new Error('Could not create float source texture');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, null);

  const rowsPerChunk = Math.max(1, Math.floor(262_144 / Math.max(1, width)));
  for (let y = 0; y < height; y += rowsPerChunk) {
    const rows = Math.min(rowsPerChunk, height - y);
    const offset = y * width * 4;
    const slice = data.subarray(offset, offset + rows * width * 4);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, rows, gl.RGBA, gl.FLOAT, slice);
    if (y + rows < height) await yieldFn();
  }
  return texture;
}

export function createMaskTexture(
  gl: WebGL2RenderingContext,
  data: Uint8Array,
  width: number,
  height: number
): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) throw new Error('Could not create mask texture');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const prevAlign = gl.getParameter(gl.UNPACK_ALIGNMENT) as number;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, prevAlign);
  return texture;
}

export function updateMaskTexture(
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  data: Uint8Array,
  width: number,
  height: number
) {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  const prevAlign = gl.getParameter(gl.UNPACK_ALIGNMENT) as number;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, prevAlign);
}

export function createRgbaTexture(
  gl: WebGL2RenderingContext,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): WebGLTexture {
  const texture = gl.createTexture();
  if (!texture) throw new Error('Could not create RGBA texture');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return texture;
}

export function updateRgbaTexture(
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
) {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
}


export function bindRenderTarget(gl: WebGL2RenderingContext, target: RenderTarget | null) {
  if (!target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
  gl.viewport(0, 0, target.width, target.height);
}

export function isWebGL2Supported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}
