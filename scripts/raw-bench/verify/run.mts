import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const server = await createServer({
  configFile: false,
  root: __dirname,
  appType: 'spa',
  server: { host: '127.0.0.1', port: 4174, strictPort: true },
  resolve: { alias: { '@': path.resolve(__dirname, '../../..') } },
});
await server.listen();
const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4174/';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.error('console', m.text());
});
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__verifyReady === true, null, { timeout: 60_000 });

const cases = [
  { label: 'X-H2 full res, plain', width: 7752, height: 5178, useClarity: false, useRadialMask: false },
  { label: 'X-H2 full res, clarity + radial mask', width: 7752, height: 5178, useClarity: true, useRadialMask: true },
  { label: 'small, clarity + radial mask', width: 1600, height: 1067, useClarity: true, useRadialMask: true },
];

for (const { label, ...request } of cases) {
  const result = await page.evaluate((req) => window.__verify!(req), request);
  const [rw, rh] = result.requested;
  const [ew, eh] = result.exported;
  console.log(`\n=== ${label}`);
  console.log(`  requested ${rw}x${rh} -> exported ${ew}x${eh}  ${ew === rw && eh === rh ? 'OK' : 'MISMATCH'}`);
  console.log(`  maxTileDimension=${result.maxTileDimension} drawingBuffer=${result.drawingBuffer.join('x')}`);
  console.log(`  corners tl=${result.corners.topLeft} tr=${result.corners.topRight} bl=${result.corners.bottomLeft} br=${result.corners.bottomRight}`);
  console.log(`  maxRowStep=${result.maxRowStep}`);
  console.log(`  brightRuns=${result.brightRuns} (expect 1 when a mask is used, 0 otherwise)`);
  console.log(`  diagnostics=${JSON.stringify(result.diagnostics)}`);
}

await browser.close();
await server.close();
