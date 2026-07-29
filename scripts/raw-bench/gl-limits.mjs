import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://localhost:4322/');

const result = await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  const limits = {
    MAX_TEXTURE_SIZE: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    MAX_RENDERBUFFER_SIZE: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    MAX_VIEWPORT_DIMS: Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS)),
    renderer: gl.getExtension('WEBGL_debug_renderer_info')
      ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
      : 'n/a',
  };

  const program = (() => {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, `#version 300 es
in vec2 aPosition; out vec2 vUv;
void main(){ vUv = aPosition*0.5+0.5; gl_Position = vec4(aPosition,0.,1.); }`);
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    // Renders a coordinate gradient so we can detect crop vs scale.
    gl.shaderSource(fs, `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
void main(){ o = vec4(vUv.x, vUv.y, 0.5, 1.0); }`);
    gl.compileShader(fs);
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'aPosition');
    gl.linkProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return p;
  })();

  const cases = [];
  for (const [w, h] of [[7752, 5178], [16384, 5178], [20000, 5178], [40000, 20000]]) {
    canvas.width = w;
    canvas.height = h;
    const entry = {
      requested: [w, h],
      canvasAttr: [canvas.width, canvas.height],
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    entry.glError = gl.getError();

    // Read the top-right-most pixel of the drawing buffer. With a correct
    // full-frame render it should be ~ (255, 255). If the viewport overflowed
    // the drawing buffer the gradient is cut off mid-way.
    const px = new Uint8Array(4);
    gl.readPixels(gl.drawingBufferWidth - 1, gl.drawingBufferHeight - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    entry.topRightPixel = [px[0], px[1]];

    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    if (blob) {
      const bmp = await createImageBitmap(blob);
      entry.exported = [bmp.width, bmp.height];
      const c2 = document.createElement('canvas');
      c2.width = bmp.width; c2.height = bmp.height;
      const ctx = c2.getContext('2d');
      ctx.drawImage(bmp, 0, 0);
      const d = ctx.getImageData(bmp.width - 1, 0, 1, 1).data;
      entry.exportedTopRightPixel = [d[0], d[1]];
      bmp.close();
    } else {
      entry.exported = null;
    }
    cases.push(entry);
  }

  // 2D canvas limits (used by the tiled export composite).
  const twoD = [];
  for (const [w, h] of [[7752, 5178], [16384, 16384], [32768, 32768]]) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    let ok = false;
    try {
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 4, 4);
      ok = ctx.getImageData(0, 0, 1, 1).data[0] === 255;
    } catch (e) { ok = String(e.message); }
    twoD.push({ requested: [w, h], attr: [c.width, c.height], hasCtx: Boolean(ctx), paints: ok });
  }

  return { limits, cases, twoD };
});

console.log(JSON.stringify(result, null, 2));
await browser.close();
