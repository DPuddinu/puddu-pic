import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const crossOriginIsolated = process.env.COI === '1';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.map': 'application/json',
  '.raf': 'application/octet-stream',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let filePath;
  if (url.pathname === '/') filePath = join(import.meta.dirname, 'index.html');
  else if (url.pathname.startsWith('/libraw/')) {
    filePath = join(root, 'node_modules/libraw-wasm/dist', url.pathname.slice('/libraw/'.length));
  } else filePath = join(root, url.pathname.slice(1));

  try {
    const info = await stat(filePath);
    const headers = {
      'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': String(info.size),
    };
    if (crossOriginIsolated) {
      headers['Cross-Origin-Opener-Policy'] = 'same-origin';
      headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
      headers['Cross-Origin-Resource-Policy'] = 'same-origin';
    }
    res.writeHead(200, headers);
    if (info.size > 4 * 1024 * 1024) {
      createReadStream(filePath).pipe(res);
    } else {
      res.end(await readFile(filePath));
    }
  } catch {
    res.writeHead(404).end('not found');
  }
});

server.listen(4322, () => {
  console.log(`bench server on http://localhost:4322 (crossOriginIsolated=${crossOriginIsolated})`);
});
