import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { handle } from './lib/api.js';
import { Budget } from './lib/budget.js';
import { loadEnv } from './lib/env.js';
import { Sarvam } from './lib/sarvam.js';
import { FolderStore } from './lib/store.js';

const ROOT = fileURLToPath(new URL('./public/', import.meta.url)), DATA = fileURLToPath(new URL('./data/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

export function createApp({ sarvam, budget, hasKey, store = new FolderStore(join(DATA, 'recipes')) }) {
  const env = { sarvam, hasKey, store, status: () => ({ spent: +budget.spent.toFixed(2), cap: budget.cap, by: budget.state.by }) };
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname.startsWith('/api/')) {
        const post = req.method === 'POST';
        const out = await handle(new Request(url, { method: req.method, headers: req.headers, ...(post && { body: Readable.toWeb(req), duplex: 'half' }) }), env);
        res.writeHead(out.status, Object.fromEntries(out.headers));
        return res.end(Buffer.from(await out.arrayBuffer()));
      }
      let name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      if (!extname(name)) name += '.html';
      const path = normalize(join(ROOT, name));
      if (!path.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) { res.writeHead(403); return res.end(); }
      const data = await readFile(path);
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    } catch (e) {
      const missing = e.code === 'ENOENT' || e.code === 'EISDIR';
      if (!missing) console.error(e.message);
      res.writeHead(missing ? 404 : 400, { 'Content-Type': 'text/plain' }); res.end(missing ? 'Not found' : 'Bad request');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = loadEnv(), budget = new Budget(join(DATA, 'credits.json'), env.cap);
  createApp({ sarvam: new Sarvam(env.key, budget), budget, hasKey: !!env.key }).listen(env.port, '127.0.0.1', () => {
    console.log(`Andaaz: http://localhost:${env.port}`);
    console.log(env.key ? `Sarvam key found. ${budget.spent.toFixed(2)} of ${env.cap} credits used.` : 'No Sarvam key yet: paste it into .env and restart.');
  });
}
