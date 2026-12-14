/**
 * Zero-dependency local HTTP server and LRU SessionManager for Antigravity Viewer.
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { TranscriptStore, discoverSessions } from './parser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const STATIC_DIR = path.resolve(ROOT_DIR, 'static');

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

export function defaultBrainDir() {
  const envDir = process.env.ANTIGRAVITY_BRAIN_DIR;
  if (envDir) {
    return path.resolve(envDir.replace(/^~(?=$|[\\/])/, os.homedir()));
  }
  return path.resolve(os.homedir(), '.gemini', 'antigravity-cli', 'brain');
}

export class SessionManager {
  constructor({ explicitTranscript = null, brainDir, tzOffsetHours = null, maxCached = 3 }) {
    this.brainDir = path.resolve(brainDir);
    this.tzOffsetHours = tzOffsetHours;
    this.maxCached = Math.max(1, maxCached);
    this._cache = new Map(); // insertion-ordered LRU
    this._sessions = new Map();
    this._orderedIds = [];
    this._explicitPath = explicitTranscript ? path.resolve(explicitTranscript) : null;
    this._activeId = null;

    this.refresh();

    if (this._explicitPath !== null) {
      let st;
      try {
        st = fs.statSync(this._explicitPath);
        if (!st.isFile()) throw new Error('not file');
      } catch {
        throw new Error(`Transcript file not found: ${this._explicitPath}`);
      }

      let matchedId = null;
      for (const [sid, meta] of this._sessions.entries()) {
        if (path.resolve(meta.path) === this._explicitPath) {
          matchedId = sid;
          break;
        }
      }
      if (matchedId === null) {
        matchedId = 'custom';
        const d = new Date(st.mtimeMs);
        const p2 = (n) => String(n).padStart(2, '0');
        this._sessions.set(matchedId, {
          id: matchedId,
          path: this._explicitPath,
          filename: path.basename(this._explicitPath),
          size_bytes: st.size,
          mtime: st.mtimeMs / 1000,
          mtime_iso: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`,
          start_time: '',
          preview: path.basename(this._explicitPath),
          is_explicit: true,
        });
        this._orderedIds.unshift(matchedId);
      }
      this._activeId = matchedId;
      this._getOrLoad(matchedId);
    } else if (this._orderedIds.length > 0) {
      this._activeId = this._orderedIds[0];
      this._getOrLoad(this._activeId);
    }
  }

  refresh() {
    const discovered = discoverSessions(this.brainDir);
    const nextSessions = new Map();
    const nextOrder = [];

    const existingCustom = this._sessions.get('custom');
    if (existingCustom && existingCustom.is_explicit) {
      nextSessions.set('custom', existingCustom);
      nextOrder.push('custom');
    }

    for (const item of discovered) {
      nextSessions.set(item.id, item);
      nextOrder.push(item.id);
    }

    this._sessions = nextSessions;
    this._orderedIds = nextOrder;

    if (!this._sessions.has(this._activeId)) {
      this._activeId = this._orderedIds.length > 0 ? this._orderedIds[0] : null;
    }

    return this.listSessions();
  }

  listSessions() {
    return this._orderedIds.map((sid) => this._sessions.get(sid));
  }

  getActiveId() {
    return this._activeId;
  }

  _getOrLoad(sessionId) {
    if (!this._sessions.has(sessionId)) {
      const err = new Error(`Unknown session: ${sessionId}`);
      err.code = 'ENOENT_SESSION';
      throw err;
    }
    if (this._cache.has(sessionId)) {
      const cached = this._cache.get(sessionId);
      this._cache.delete(sessionId);
      this._cache.set(sessionId, cached);
      return cached;
    }

    const targetPath = this._sessions.get(sessionId).path;
    const t0 = performance.now();
    const store = new TranscriptStore(targetPath, this.tzOffsetHours);
    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
    console.log(
      `Loaded session '${sessionId.slice(0, 12)}' (${store.totalSteps} steps, ` +
        `${store.chapters.length} chapters, ${store.mediaIndex.size} local media) in ${elapsedSec}s`
    );

    this._cache.set(sessionId, store);
    while (this._cache.size > this.maxCached) {
      const oldestKey = this._cache.keys().next().value;
      this._cache.delete(oldestKey);
    }
    return store;
  }

  getActiveStore() {
    if (this._activeId === null) return null;
    return this._getOrLoad(this._activeId);
  }

  selectSession(sessionId) {
    const store = this._getOrLoad(sessionId);
    this._activeId = sessionId;
    return store;
  }
}

function sendBytes(req, res, status, buffer, contentType, { cacheControl = 'no-cache', compress = false, headOnly = false } = {}) {
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  let payload = buffer;
  let useGzip = false;
  if (compress && buffer.length > 1024 && acceptEnc.includes('gzip')) {
    payload = zlib.gzipSync(buffer, { level: 5 });
    useGzip = true;
  }

  const headers = {
    'Content-Type': contentType,
    'Content-Length': String(payload.length),
    'Cache-Control': cacheControl,
  };
  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, headers);
  if (headOnly) {
    res.end();
  } else {
    res.end(payload);
  }
}

function sendJson(req, res, status, payload) {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  sendBytes(req, res, status, raw, 'application/json; charset=utf-8', { compress: true });
}

function sendErrorJson(req, res, status, message) {
  sendJson(req, res, status, { error: message });
}

function serveStatic(req, res, relPath, headOnly = false) {
  let cleanRel;
  try {
    cleanRel = decodeURIComponent(relPath).replace(/^\/+/, '');
  } catch {
    sendErrorJson(req, res, 400, 'Malformed path');
    return;
  }
  if (!cleanRel) cleanRel = 'index.html';

  const target = path.resolve(STATIC_DIR, cleanRel);
  const rel = path.relative(STATIC_DIR, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    sendErrorJson(req, res, 403, 'Forbidden static path');
    return;
  }

  let st;
  try {
    st = fs.statSync(target);
    if (!st.isFile()) {
      sendErrorJson(req, res, 404, 'Static asset not found');
      return;
    }
  } catch {
    sendErrorJson(req, res, 404, 'Static asset not found');
    return;
  }

  const ext = path.extname(target).toLowerCase();
  const mime = STATIC_MIME[ext] || 'application/octet-stream';
  const data = fs.readFileSync(target);
  const compress = mime.startsWith('text/') || mime.startsWith('application/javascript');
  sendBytes(req, res, 200, data, mime, {
    cacheControl: 'no-cache',
    compress,
    headOnly,
  });
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

export function createServer({
  transcriptPath = null,
  brainDir = null,
  tzOffsetHours = null,
} = {}) {
  const resolvedBrain = brainDir ? path.resolve(brainDir) : defaultBrainDir();
  const manager = new SessionManager({
    explicitTranscript: transcriptPath,
    brainDir: resolvedBrain,
    tzOffsetHours,
  });

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = urlObj.pathname;
      const qs = urlObj.searchParams;
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'HEAD') {
        if (pathname === '/' || pathname === '/index.html') {
          serveStatic(req, res, 'index.html', true);
          return;
        }
        if (pathname.startsWith('/static/')) {
          serveStatic(req, res, pathname.slice('/static/'.length), true);
          return;
        }
        res.writeHead(404);
        res.end();
        return;
      }

      if (method === 'POST') {
        if (pathname === '/api/sessions/select') {
          let payload;
          try {
            payload = await readJsonBody(req);
          } catch (err) {
            sendErrorJson(req, res, 400, err.message);
            return;
          }
          const sid = String(payload?.id || '').trim();
          if (!sid) {
            sendErrorJson(req, res, 400, 'Missing session id');
            return;
          }
          try {
            const store = manager.selectSession(sid);
            sendJson(req, res, 200, {
              active_id: sid,
              overview: store.getOverview(),
            });
          } catch (err) {
            if (err.code === 'ENOENT_SESSION' || err.code === 'ENOENT') {
              sendErrorJson(req, res, 404, err.message);
            } else {
              sendErrorJson(req, res, 500, err.message);
            }
          }
          return;
        }
        sendErrorJson(req, res, 404, `Unknown POST endpoint: ${pathname}`);
        return;
      }

      if (method !== 'GET') {
        sendErrorJson(req, res, 405, `Method ${method} not allowed`);
        return;
      }

      if (pathname === '/' || pathname === '/index.html') {
        serveStatic(req, res, 'index.html');
        return;
      }

      if (pathname.startsWith('/static/')) {
        serveStatic(req, res, pathname.slice('/static/'.length));
        return;
      }

      if (pathname === '/api/sessions') {
        const ref = (qs.get('refresh') || '').toLowerCase();
        const doRefresh = ref === '1' || ref === 'true' || ref === 'yes';
        const sessions = doRefresh ? manager.refresh() : manager.listSessions();
        sendJson(req, res, 200, {
          brain_dir: manager.brainDir,
          active_id: manager.getActiveId(),
          sessions,
        });
        return;
      }

      const store = manager.getActiveStore();
      if (pathname === '/api/overview') {
        if (!store) {
          sendJson(req, res, 200, {
            empty: true,
            brain_dir: manager.brainDir,
          });
          return;
        }
        sendJson(req, res, 200, store.getOverview());
        return;
      }

      if (!store) {
        sendErrorJson(req, res, 404, 'No transcript loaded');
        return;
      }

      if (pathname.startsWith('/api/chapters/')) {
        const idStr = pathname.slice('/api/chapters/'.length).replace(/\/+$/, '');
        if (!/^\d+$/.test(idStr)) {
          sendErrorJson(req, res, 400, 'Invalid chapter ID');
          return;
        }
        const chapId = Number.parseInt(idStr, 10);
        const chap = store.getChapter(chapId);
        if (!chap) {
          sendErrorJson(req, res, 404, `Chapter ${chapId} not found`);
          return;
        }
        sendJson(req, res, 200, chap);
        return;
      }

      if (pathname.startsWith('/api/step/')) {
        const stepStr = pathname.slice('/api/step/'.length).replace(/\/+$/, '');
        if (!/^-?\d+$/.test(stepStr)) {
          sendErrorJson(req, res, 400, 'Invalid step index');
          return;
        }
        const stepIdx = Number.parseInt(stepStr, 10);
        const loc = store.getStepLocation(stepIdx);
        if (!loc) {
          sendErrorJson(req, res, 404, `Step ${stepIdx} not found`);
          return;
        }
        sendJson(req, res, 200, loc);
        return;
      }

      if (pathname === '/api/search') {
        const hasMediaStr = (qs.get('has_media') || '').toLowerCase();
        const hasMedia = hasMediaStr === '1' || hasMediaStr === 'true' || hasMediaStr === 'yes';
        const limitRaw = Number.parseInt(qs.get('limit') || '100', 10);
        const resObj = store.search({
          q: qs.get('q') || '',
          typeFilter: qs.get('type') || '',
          toolFilter: qs.get('tool') || '',
          modelFilter: qs.get('model') || '',
          statusFilter: qs.get('status') || '',
          hasMedia,
          limit: Number.isNaN(limitRaw) ? 100 : limitRaw,
        });
        sendJson(req, res, 200, resObj);
        return;
      }

      if (pathname === '/api/analytics/telemetry') {
        sendJson(req, res, 200, store.getTelemetry());
        return;
      }

      if (pathname === '/api/analytics/execution') {
        sendJson(req, res, 200, store.getExecution());
        return;
      }

      if (pathname === '/api/analytics/codebase') {
        sendJson(req, res, 200, store.getCodebase());
        return;
      }

      if (pathname === '/api/media') {
        const stepStr = qs.get('step') || '';
        const idxStr = qs.get('idx') || '0';
        if (!/^\d+$/.test(stepStr) || !/^\d+$/.test(idxStr)) {
          sendErrorJson(req, res, 400, 'Invalid media query parameters');
          return;
        }
        const resolved = store.resolveMedia(Number.parseInt(stepStr, 10), Number.parseInt(idxStr, 10));
        if (!resolved) {
          sendErrorJson(req, res, 404, 'Media file not found');
          return;
        }
        const data = fs.readFileSync(resolved.path);
        sendBytes(req, res, 200, data, resolved.mimeType, {
          cacheControl: 'public, max-age=86400',
          compress: false,
        });
        return;
      }

      sendErrorJson(req, res, 404, `Unknown endpoint: ${pathname}`);
    } catch (err) {
      console.error('Unhandled server error:', err);
      if (!res.headersSent) {
        sendErrorJson(req, res, 500, 'Internal server error');
      } else {
        res.end();
      }
    }
  });

  server.manager = manager;
  return server;
}
