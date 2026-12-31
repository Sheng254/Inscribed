// Serves dist the way GitHub Pages does: under a project path, with 404.html for unknown addresses.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
const base = '/inscribed/',
  dist = decodeURIComponent(new URL('../dist', import.meta.url).pathname),
  T = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
  };
createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (!p.startsWith(base)) {
    r.writeHead(302, { location: base }).end();
    return;
  }
  let f = normalize('/' + p.slice(base.length));
  if (f.endsWith('/')) f += 'index.html';
  let code = 200,
    b;
  try {
    b = await readFile(join(dist, f));
  } catch {
    code = 404;
    f = '/404.html';
    b = await readFile(join(dist, f));
  }
  const t = T[extname(f)] ?? 'application/octet-stream',
    z = /text|json|svg/.test(t);
  r.writeHead(code, { 'content-type': t, ...(z && { 'content-encoding': 'gzip' }) }).end(z ? gzipSync(b) : b);
}).listen(+(process.env.PORT ?? 5199), () => console.log('ready'));
