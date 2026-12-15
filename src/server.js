// Lokální server: dashboard + JSON API s průběhem skenování.
// Sken stovek titulů trvá desítky sekund, proto běží na pozadí a UI sleduje stav.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { scan, saveScan, DISCLAIMER } from './predict.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const MIN_GAP_MS = 10 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

let lastResult = null;
let lastAt = 0;
let job = { running: false, done: 0, total: 0, startedAt: null, completedAt: null, error: null };

async function loadFromDisk() {
  try {
    lastResult = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'last-scan.json'), 'utf8'));
    lastAt = Date.now();
  } catch {
    /* žádný předchozí sken */
  }
}

function startJob() {
  if (job.running) return job;
  job = { running: true, done: 0, total: 0, startedAt: Date.now(), completedAt: null, error: null };
  scan(null, {
    onProgress: ({ done, total }) => {
      job.done = done;
      job.total = total;
    },
  })
    .then(async (result) => {
      lastResult = result;
      lastAt = Date.now();
      await saveScan(result).catch(() => {});
      job.running = false;
      job.completedAt = Date.now();
    })
    .catch((e) => {
      job.running = false;
      job.error = e.message;
    });
  return job;
}

const statusBody = () => ({
  running: job.running,
  done: job.done,
  total: job.total,
  startedAt: job.startedAt,
  completedAt: job.completedAt,
  error: job.error,
  hasResult: Boolean(lastResult),
  generatedAt: lastResult?.summary?.generatedAt ?? null,
});

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

async function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Zakázáno', 'text/plain');
  try {
    const data = await fs.readFile(file);
    send(res, 200, data, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  } catch {
    send(res, 404, 'Nenalezeno', 'text/plain');
  }
}

export function startServer(cfg, port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    try {
      if (url.pathname === '/api/status') {
        return send(res, 200, JSON.stringify(statusBody()));
      }
      if (url.pathname === '/api/scan') {
        const force = url.searchParams.get('force') === '1';
        const stale = !lastResult || Date.now() - lastAt > MIN_GAP_MS;
        if (force || stale) {
          startJob();
          const status = statusBody();
          if (!lastResult) return send(res, 202, JSON.stringify({ ...status, data: null }));
          return send(res, 200, JSON.stringify({ ...status, data: lastResult }));
        }
        return send(res, 200, JSON.stringify({ ...statusBody(), data: lastResult }));
      }
      if (url.pathname === '/api/last') {
        if (!lastResult) await loadFromDisk();
        if (!lastResult) {
          return send(res, 404, JSON.stringify({ error: 'Zatím žádný sken. Spusťte: node src/cli.js scan' }));
        }
        return send(res, 200, JSON.stringify(lastResult));
      }
      if (url.pathname === '/api/health') {
        return send(res, 200, JSON.stringify({ ok: true, disclaimer: DISCLAIMER }));
      }
      if (url.pathname.startsWith('/api/')) return send(res, 404, JSON.stringify({ error: 'Neznámý endpoint' }));
      return await serveStatic(res, url.pathname);
    } catch (e) {
      send(res, 500, JSON.stringify({ error: e.message }));
    }
  });

  loadFromDisk().then(() => {
    server.listen(port, '127.0.0.1', () => {
      console.log(`\n  Provisor – dashboard: http://127.0.0.1:${port}`);
      console.log('  API: /api/scan  /api/last  /api/status  /api/health\n');
      console.log(`  ${DISCLAIMER}\n`);
    });
  });

  return server;
}
