import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { createServer } from 'vite';
import {
  GOLDENS_DIR,
  MANIFEST_PATH,
  SOURCE_PATH,
  listEvalCases,
  type EvalCaseMeta,
} from './cases';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface CaseExportResult {
  readonly name: string;
  readonly png: Buffer;
  readonly width: number;
  readonly height: number;
}

async function waitForEvalReady(page: Page) {
  await page.waitForFunction(() => window.__photoEditorEvalReady === true, null, {
    timeout: 60_000,
  });
}

async function withEvalPage<T>(fn: (page: Page, imageBytes: Buffer) => Promise<T>): Promise<T> {
  const root = path.resolve(__dirname);
  const server = await createServer({
    configFile: false,
    root,
    appType: 'spa',
    server: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '../..'),
      },
    },
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4173/';

  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage();
    page.on('pageerror', (error) => {
      console.error('pageerror', error);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('console', msg.text());
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForEvalReady(page);
    const imageBytes = fs.readFileSync(SOURCE_PATH);
    return await fn(page, imageBytes);
  } finally {
    await browser?.close();
    await server.close();
  }
}

async function exportOne(page: Page, imageBytes: Buffer, meta: EvalCaseMeta): Promise<CaseExportResult> {
  const settingsJson = fs.readFileSync(meta.settingsPath, 'utf8');
  const result = await page.evaluate(
    async ({ image, settings }) => {
      const binary = atob(image);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const exportFn = window.__photoEditorEvalExport;
      if (!exportFn) throw new Error('Eval export missing');
      const out = await exportFn({ imageBytes: bytes.buffer, settingsJson: settings });
      const png = Array.from(new Uint8Array(out.pngBytes));
      return { png, width: out.width, height: out.height };
    },
    { image: imageBytes.toString('base64'), settings: settingsJson }
  );

  return {
    name: meta.name,
    png: Buffer.from(result.png),
    width: result.width,
    height: result.height,
  };
}

export async function exportAllCases(): Promise<CaseExportResult[]> {
  const cases = listEvalCases();
  if (cases.length === 0) {
    throw new Error('No eval cases found. Run generate-fixtures first.');
  }

  return withEvalPage(async (page, imageBytes) => {
    const results: CaseExportResult[] = [];
    for (const meta of cases) {
      results.push(await exportOne(page, imageBytes, meta));
    }
    return results;
  });
}

export async function writeGoldensFromExports(results: CaseExportResult[]) {
  fs.mkdirSync(GOLDENS_DIR, { recursive: true });
  const manifest = results.map((result) => {
    const goldenPath = path.join(GOLDENS_DIR, `${result.name}.png`);
    fs.writeFileSync(goldenPath, result.png);
    return {
      name: result.name,
      width: result.width,
      height: result.height,
      bytes: result.png.byteLength,
    };
  });
  fs.writeFileSync(
    MANIFEST_PATH,
    JSON.stringify({ generatedAt: new Date().toISOString(), cases: manifest }, null, 2)
  );
}
