// dist/를 배포 주소와 같은 경로(BASE_PATH)로 띄우는 확인용 서버
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const BASE = process.env.BASE_PATH || '/turn-back-time/';
const PORT = +process.env.PORT || 4173;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
const dist = new URL('../dist/', import.meta.url);

createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (path === '/') { res.writeHead(302, { Location: BASE }).end(); return; }
  if (!path.startsWith(BASE) || path.includes('..')) path = `${BASE}404.html`;
  let rel = path.slice(BASE.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  try {
    const body = await readFile(new URL(rel, dist));
    res.writeHead(rel === '404.html' ? 404 : 200, { 'Content-Type': TYPES[extname(rel)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': TYPES['.html'] }).end(await readFile(new URL('404.html', dist)));
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}${BASE}`));
