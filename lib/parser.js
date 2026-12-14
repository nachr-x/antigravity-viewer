/**
 * ETL, indexing, analytics, search, session discovery, and media resolution
 * for Antigravity CLI transcript JSONL files (zero-dependency Node.js ESM).
 */

import fs from 'node:fs';
import path from 'node:path';

const TS_PAIR_RE = /Created At:\s*(\S+)\r?\nCompleted At:\s*(\S+)/;
const TS_CREATED_RE = /Created At:\s*(\S+)/;
const TS_HEADER_LINE_RE = /^\s*(?:Created At|Completed At):\s*\S+\r?\n?/;
const XML_TAG_RE = /<([A-Z_]+)>\s*([\s\S]*?)\s*<\/\1>/g;
const EXIT_CODE_RE = /Command exited with code\s+(-?\d+)/;
const TZ_OFFSET_RE = /([+-])(\d{2}):(\d{2})$/;

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
};

function guessMime(filename, fallback = 'image/png') {
  const ext = path.extname(filename || '').toLowerCase();
  return MIME_BY_EXT[ext] || fallback;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseIsoMs(tsStr) {
  if (!tsStr) return null;
  let s = String(tsStr).trim();
  if (!s) return null;
  // Normalize naive ISO without TZ to UTC
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    s += 'Z';
  }
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

function formatWithTzOffset(ms, tzOffsetHours) {
  const shifted = new Date(ms + tzOffsetHours * 3600000);
  const y = shifted.getUTCFullYear();
  const m = pad2(shifted.getUTCMonth() + 1);
  const d = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  const dateStr = `${y}-${m}-${d}`;
  return {
    localIso: `${dateStr} ${hh}:${mm}:${ss}`,
    dateStr,
    hour: shifted.getUTCHours(),
  };
}

function detectTzOffset(steps) {
  for (const step of steps) {
    if (step.type === 'GENERIC') {
      const content = step.content || '';
      const m = TS_CREATED_RE.exec(content);
      if (m) {
        const tzM = TZ_OFFSET_RE.exec(m[1]);
        if (tzM) {
          const sign = tzM[1] === '+' ? 1 : -1;
          const hours = Number.parseInt(tzM[2], 10);
          const mins = Number.parseInt(tzM[3], 10);
          return sign * (hours + mins / 60);
        }
      }
    }
  }
  return -new Date().getTimezoneOffset() / 60;
}

function cleanUserInput(raw) {
  const tags = {};
  XML_TAG_RE.lastIndex = 0;
  let m;
  while ((m = XML_TAG_RE.exec(raw)) !== null) {
    tags[m[1]] = m[2].trim();
  }
  const request = tags.USER_REQUEST !== undefined ? tags.USER_REQUEST : raw.trim();
  const extras = {};
  for (const [k, v] of Object.entries(tags)) {
    if (k !== 'USER_REQUEST') extras[k] = v;
  }
  return { text: request, extras };
}

function cleanGeneric(step) {
  const raw = step.content || '';
  let durationMs = null;
  const mPair = TS_PAIR_RE.exec(raw);
  if (mPair) {
    const startMs = parseIsoMs(mPair[1]);
    const endMs = parseIsoMs(mPair[2]);
    if (startMs !== null && endMs !== null) {
      durationMs = Math.max(0, Math.round(endMs - startMs));
    }
  }

  let output = raw;
  while (true) {
    const nextOut = output.replace(TS_HEADER_LINE_RE, '');
    if (nextOut === output) break;
    output = nextOut;
  }

  const status = step.status || 'DONE';
  const isBackground =
    status === 'RUNNING' || output.includes('Tool is running as a background task');

  let exitCode = null;
  const mExit = EXIT_CODE_RE.exec(output);
  if (mExit) {
    const parsed = Number.parseInt(mExit[1], 10);
    if (!Number.isNaN(parsed)) exitCode = parsed;
  }

  return {
    output: output.replace(/^[\r\n]+|[\r\n]+$/g, ''),
    duration_ms: durationMs,
    is_background: isBackground,
    exit_code: exitCode,
    error: step.error ?? null,
  };
}

function categorizeSystemMessage(raw) {
  const lower = raw.toLowerCase();
  let category = 'other';
  if (lower.includes('reminder:')) category = 'reminder';
  else if (lower.includes('background')) category = 'background_task';
  else if (lower.includes('[plan review')) category = 'plan_review';
  else if (lower.includes('[message]')) category = 'agent_message';

  let body = raw;
  const m = /<SYSTEM_MESSAGE>\s*([\s\S]*?)\s*<\/SYSTEM_MESSAGE>/.exec(raw);
  if (m) {
    body = m[1].trim();
  } else {
    const prefix =
      'The following is a <SYSTEM_MESSAGE> not actually sent by the user. ' +
      'It is provided by the system as important information to pay attention to.';
    if (body.startsWith(prefix)) {
      body = body.slice(prefix.length).trim();
    }
  }

  const lines = body.split(/\r?\n/);
  const firstLine = lines.map((l) => l.trim()).find((l) => l.length > 0) || category;
  return {
    category,
    summary: firstLine.slice(0, 140),
    body,
  };
}

function extractCheckpointInfo(content, fallbackTitle) {
  const lines = content.split(/\r?\n/);
  const reqs = [];
  let inReqs = false;
  for (const ln of lines) {
    const stripped = ln.trim();
    if (stripped.startsWith('# User Requests')) {
      inReqs = true;
      continue;
    }
    if (inReqs && stripped.startsWith('# ')) break;
    if (inReqs && /^\d+\.\s+/.test(stripped)) {
      reqs.push(stripped.replace(/^\d+\.\s+/, ''));
    }
  }

  let title = fallbackTitle;
  if (!title && reqs.length > 0) title = reqs[0];
  if (!title) title = 'Compaction Checkpoint';
  title = title.replace(/\s+/g, ' ').trim().slice(0, 64);

  let excerpt = reqs.length > 0 ? reqs.slice(0, 3).join(' | ') : content.replace(/\n/g, ' ').trim();
  excerpt = excerpt.replace(/\s+/g, ' ').slice(0, 240);
  return { title, excerpt };
}

function lineCount(text) {
  if (!text) return 0;
  return String(text).split(/\r?\n/).length;
}

function pairDelta(target, replacement) {
  const tLines = target ? String(target).split(/\r?\n/) : [];
  const rLines = replacement ? String(replacement).split(/\r?\n/) : [];
  let i = 0;
  while (i < tLines.length && i < rLines.length && tLines[i] === rLines[i]) {
    i++;
  }
  let j = 0;
  while (
    j < tLines.length - i &&
    j < rLines.length - i &&
    tLines[tLines.length - 1 - j] === rLines[rLines.length - 1 - j]
  ) {
    j++;
  }
  return {
    added: rLines.length - i - j,
    removed: tLines.length - i - j,
  };
}

function diffLineStats(args) {
  if (Array.isArray(args?.Edits)) {
    let added = 0;
    let removed = 0;
    for (const ed of args.Edits) {
      if (ed && typeof ed === 'object') {
        const d = pairDelta(ed.Target, ed.Replacement);
        added += d.added;
        removed += d.removed;
      }
    }
    return { added, removed };
  }
  return pairDelta(args?.Target, args?.Replacement);
}

function percentile(sortedVals, pct) {
  if (!sortedVals.length) return 0;
  const idx = Math.round((sortedVals.length - 1) * pct);
  return sortedVals[Math.max(0, Math.min(sortedVals.length - 1, idx))];
}

function isInsideDir(resolvedPath, allowedDir) {
  if (!allowedDir) return false;
  const rel = path.relative(allowedDir, resolvedPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function readPrefixUtf8(filePath, maxBytes = 65536) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead).toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

export function discoverSessions(brainDir) {
  if (!brainDir) return [];
  let entries;
  try {
    if (!fs.statSync(brainDir).isDirectory()) return [];
    entries = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const sessions = [];
  for (const dirent of entries) {
    if (!dirent.isDirectory()) continue;
    const convId = dirent.name;
    const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');

    let candidate = path.join(logsDir, 'transcript_full.jsonl');
    let st;
    try {
      st = fs.statSync(candidate);
      if (!st.isFile()) throw new Error('not file');
    } catch {
      candidate = path.join(logsDir, 'transcript.jsonl');
      try {
        st = fs.statSync(candidate);
        if (!st.isFile()) continue;
      } catch {
        continue;
      }
    }

    if (st.size === 0) continue;

    let preview = '';
    let startTime = '';
    try {
      const chunk = readPrefixUtf8(candidate, 65536);
      const lines = chunk.split('\n');
      const maxLines = Math.min(lines.length, 25);
      for (let i = 0; i < maxLines; i++) {
        const raw = lines[i].trim();
        if (!raw) continue;
        let obj;
        try {
          obj = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!startTime && obj.created_at) {
          startTime = String(obj.created_at);
        }
        if (obj.type === 'USER_INPUT') {
          const cleaned = cleanUserInput(String(obj.content || ''));
          const firstLine =
            cleaned.text
              .split(/\r?\n/)
              .map((l) => l.trim())
              .find((l) => l.length > 0) || '';
          preview = firstLine.replace(/\s+/g, ' ').slice(0, 72);
          break;
        }
      }
    } catch {
      continue;
    }

    const d = new Date(st.mtimeMs);
    const mtimeIso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    sessions.push({
      id: convId,
      path: path.resolve(candidate),
      filename: path.basename(candidate),
      size_bytes: st.size,
      mtime: st.mtimeMs / 1000,
      mtime_iso: mtimeIso,
      start_time: startTime,
      preview: preview || convId.slice(0, 16),
    });
  }

  sessions.sort((a, b) => b.mtime - a.mtime);
  return sessions;
}

export class TranscriptStore {
  constructor(jsonlPath, tzOffsetHours = null) {
    this.jsonlPath = path.resolve(jsonlPath);
    const st = fs.statSync(this.jsonlPath);
    if (!st.isFile()) {
      throw new Error(`Transcript file not found: ${this.jsonlPath}`);
    }
    this.fileSizeBytes = st.size;
    this.transcriptDir = path.dirname(this.jsonlPath);
    this.mediaDir = this._safeRealpath(path.join(this.transcriptDir, 'media'));
    this.uploadedDir = this._safeRealpath(
      path.resolve(this.transcriptDir, '..', '..', '.user_uploaded')
    );

    const rawText = fs.readFileSync(this.jsonlPath, 'utf8');
    const rawLines = rawText.split(/\r?\n/);
    const rawSteps = [];
    for (let lineNo = 0; lineNo < rawLines.length; lineNo++) {
      const line = rawLines[lineNo].trim();
      if (!line) continue;
      const obj = JSON.parse(line);
      if (obj.step_index === undefined || obj.step_index === null) {
        obj.step_index = lineNo;
      }
      rawSteps.push(obj);
    }

    this.rawSteps = rawSteps;
    this.totalSteps = rawSteps.length;
    this.tzOffsetHours =
      tzOffsetHours !== null && tzOffsetHours !== undefined
        ? Number(tzOffsetHours)
        : detectTzOffset(rawSteps);

    this.mediaIndex = new Map(); // key: `${step}:${idx}` -> { path, mimeType }
    this.mediaMeta = new Map();
    this._buildMediaIndex();

    this.stepToLocation = new Map();
    this.chapters = [];
    this.chapterMeta = [];
    this.anomalies = [];
    this._searchableRecords = [];

    this._buildHierarchy();

    this._overviewCache = this._computeOverview();
    this._telemetryCache = this._computeTelemetry();
    this._executionCache = this._computeExecution();
    this._codebaseCache = this._computeCodebase();
  }

  _safeRealpath(targetPath) {
    try {
      return fs.realpathSync(targetPath);
    } catch {
      return null;
    }
  }

  _toLocalIso(tsStr) {
    const ms = parseIsoMs(tsStr);
    if (ms === null) {
      const s = tsStr || '';
      return { localIso: s, dateStr: s.slice(0, 10) };
    }
    const fmt = formatWithTzOffset(ms, this.tzOffsetHours);
    return { localIso: fmt.localIso, dateStr: fmt.dateStr };
  }

  _toLocalHour(tsStr) {
    const ms = parseIsoMs(tsStr);
    if (ms === null) return null;
    const fmt = formatWithTzOffset(ms, this.tzOffsetHours);
    return { dateStr: fmt.dateStr, hour: fmt.hour };
  }

  _resolveAllowedFile(candidate) {
    try {
      const resolved = fs.realpathSync(candidate);
      if (!fs.statSync(resolved).isFile()) return null;
      if (isInsideDir(resolved, this.mediaDir) || isInsideDir(resolved, this.uploadedDir)) {
        return resolved;
      }
      return null;
    } catch {
      return null;
    }
  }

  _buildMediaIndex() {
    const mediaDirFiles = new Map();
    const prefixMap = new Map();
    if (this.mediaDir) {
      try {
        for (const name of fs.readdirSync(this.mediaDir)) {
          const full = path.join(this.mediaDir, name);
          try {
            if (fs.statSync(full).isFile()) {
              mediaDirFiles.set(name, full);
              const stem = path.basename(name, path.extname(name));
              prefixMap.set(stem, full);
            }
          } catch {
            // ignore unreadable entries
          }
        }
      } catch {
        // ignore missing media dir
      }
    }

    for (const step of this.rawSteps) {
      if (!Array.isArray(step.media)) continue;
      const si = Number(step.step_index);
      for (let idx = 0; idx < step.media.length; idx++) {
        const m = step.media[idx];
        if (!m || typeof m !== 'object') continue;
        const uri = String(m.uri || '');
        const cleanUri = uri.startsWith('file://') ? uri.slice(7) : uri;
        const basename = cleanUri ? path.basename(cleanUri) : `step_${si}_media_${idx}`;
        const mimeType = String(m.mime_type || guessMime(basename, 'image/png'));

        let resolved = null;
        if (mediaDirFiles.has(basename)) {
          resolved = this._resolveAllowedFile(mediaDirFiles.get(basename));
        }
        if (!resolved) {
          const key = `step_${si}_media_${idx}`;
          if (prefixMap.has(key)) {
            resolved = this._resolveAllowedFile(prefixMap.get(key));
          }
        }
        if (!resolved && basename && this.uploadedDir) {
          resolved = this._resolveAllowedFile(path.join(this.uploadedDir, basename));
        }

        const mapKey = `${si}:${idx}`;
        if (resolved) {
          this.mediaIndex.set(mapKey, { path: resolved, mimeType });
        }
        this.mediaMeta.set(mapKey, {
          idx,
          filename: basename,
          mime_type: mimeType,
          exists: Boolean(resolved),
          url: `/api/media?step=${si}&idx=${idx}`,
        });
      }
    }
  }

  _mediaEntriesForStep(step) {
    if (!Array.isArray(step.media)) return [];
    const si = Number(step.step_index);
    const out = [];
    for (let idx = 0; idx < step.media.length; idx++) {
      const meta = this.mediaMeta.get(`${si}:${idx}`);
      if (meta) out.push(meta);
    }
    return out;
  }

  _buildHierarchy() {
    const steps = this.rawSteps;
    const n = steps.length;

    const chaptersRaw = [
      {
        id: 0,
        checkpoint: null,
        turns: [],
        first_user_title: null,
        step_indices: [],
        models: new Set(),
        error_count: 0,
        media_count: 0,
        tool_count: 0,
        max_context_tokens: 0,
        start_ts: null,
        end_ts: null,
      },
    ];
    let currentChap = chaptersRaw[0];
    let currentTurn = null;

    const ensureTurn = (chap, ts, stepIdx) => {
      if (!currentTurn) {
        const { localIso } = this._toLocalIso(ts);
        currentTurn = {
          turn_index: chap.turns.length,
          start_step: stepIdx,
          created_at: ts || '',
          local_time: localIso,
          user: null,
          items: [],
          has_error: false,
          has_media: false,
          has_thinking: false,
          tool_names: [],
          models: [],
        };
        chap.turns.push(currentTurn);
      }
      return currentTurn;
    };

    let i = 0;
    while (i < n) {
      const step = steps[i];
      const si = Number(step.step_index);
      const stype = step.type || 'GENERIC';
      const status = step.status || 'DONE';
      const ts = step.created_at || '';
      const { localIso: localTs } = this._toLocalIso(ts);

      if (stype === 'CHECKPOINT') {
        const chapId = chaptersRaw.length;
        const inTok = Number(step.input_tokens || 0);
        const cacheTok = Number(step.cache_read_tokens || 0);
        const outTok = Number(step.output_tokens || 0);
        currentChap = {
          id: chapId,
          checkpoint: {
            step_index: si,
            created_at: ts,
            local_time: localTs,
            input_tokens: inTok,
            cache_read_tokens: cacheTok,
            output_tokens: outTok,
            content: step.content || '',
          },
          turns: [],
          first_user_title: null,
          step_indices: [si],
          models: new Set(),
          error_count: 0,
          media_count: 0,
          tool_count: 0,
          max_context_tokens: inTok + cacheTok,
          start_ts: ts,
          end_ts: ts,
        };
        chaptersRaw.push(currentChap);
        currentTurn = null;
        this.stepToLocation.set(si, { chapter_id: chapId, turn_index: 0 });
        this._searchableRecords.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: 0,
          type: 'CHECKPOINT',
          status,
          ts: localTs,
          model: '',
          tool_names: [],
          has_media: false,
          text: step.content || '',
        });
        i++;
        continue;
      }

      const chapId = currentChap.id;
      if (currentChap.start_ts === null) currentChap.start_ts = ts;
      if (ts) currentChap.end_ts = ts;
      currentChap.step_indices.push(si);

      if (stype === 'USER_INPUT') {
        const parsedUser = cleanUserInput(step.content || '');
        const mediaEntries = this._mediaEntriesForStep(step);
        if (mediaEntries.length > 0) currentChap.media_count += mediaEntries.length;

        const firstLine =
          parsedUser.text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 0) || '';
        if (currentChap.first_user_title === null && firstLine) {
          currentChap.first_user_title = firstLine.slice(0, 64);
        }

        const turnIdx = currentChap.turns.length;
        currentTurn = {
          turn_index: turnIdx,
          start_step: si,
          created_at: ts,
          local_time: localTs,
          user: {
            step_index: si,
            created_at: ts,
            local_time: localTs,
            status,
            text: parsedUser.text,
            extras: parsedUser.extras,
            media: mediaEntries,
            preview: firstLine.slice(0, 90),
          },
          items: [],
          has_error: status === 'ERROR' || status === 'CANCELED' || status === 'INVALID',
          has_media: mediaEntries.length > 0,
          has_thinking: false,
          tool_names: [],
          models: [],
        };
        currentChap.turns.push(currentTurn);
        this.stepToLocation.set(si, { chapter_id: chapId, turn_index: turnIdx });
        this._searchableRecords.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: turnIdx,
          type: 'USER_INPUT',
          status,
          ts: localTs,
          model: '',
          tool_names: [],
          has_media: mediaEntries.length > 0,
          text: parsedUser.text,
        });
        i++;
        continue;
      }

      const turn = ensureTurn(currentChap, ts, si);
      const turnIdx = turn.turn_index;
      this.stepToLocation.set(si, { chapter_id: chapId, turn_index: turnIdx });

      if (stype === 'PLANNER_RESPONSE') {
        const model = step.model || '';
        if (model) {
          currentChap.models.add(model);
          if (!turn.models.includes(model)) turn.models.push(model);
        }
        const inTok = Number(step.input_tokens || 0);
        const cacheTok = Number(step.cache_read_tokens || 0);
        const outTok = Number(step.output_tokens || 0);
        const ctxTok = inTok + cacheTok;
        if (ctxTok > currentChap.max_context_tokens) {
          currentChap.max_context_tokens = ctxTok;
        }

        const thinking = step.thinking || '';
        if (thinking) turn.has_thinking = true;
        const content = step.content || '';
        const error = step.error ?? null;
        if (error || status === 'ERROR' || status === 'CANCELED' || status === 'INVALID') {
          currentChap.error_count++;
          turn.has_error = true;
          this.anomalies.push({
            step_index: si,
            chapter_id: chapId,
            turn_index: turnIdx,
            ts: localTs,
            kind: status,
            tool_name: '',
            summary: String(error || content || status).slice(0, 220),
          });
        }

        const rawToolCalls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
        const toolExecutions = [];
        const searchParts = [];
        if (content) searchParts.push(content);
        if (thinking) searchParts.push(thinking);

        if (rawToolCalls.length > 0) {
          let j = i + 1;
          const consumedGeneric = [];
          const deferredSys = [];
          while (j < n && consumedGeneric.length < rawToolCalls.length) {
            const nxt = steps[j];
            if (nxt.type === 'GENERIC') {
              consumedGeneric.push(nxt);
              j++;
            } else if (nxt.type === 'SYSTEM_MESSAGE') {
              deferredSys.push(nxt);
              j++;
            } else {
              break;
            }
          }

          for (let tcIdx = 0; tcIdx < rawToolCalls.length; tcIdx++) {
            const tc = rawToolCalls[tcIdx];
            const tname = String(tc?.name || 'unknown');
            const targs =
              tc?.args && typeof tc.args === 'object' && !Array.isArray(tc.args)
                ? tc.args
                : {};
            currentChap.tool_count++;
            if (!turn.tool_names.includes(tname)) turn.tool_names.push(tname);

            searchParts.push(tname);
            if (Object.keys(targs).length > 0) {
              searchParts.push(JSON.stringify(targs));
            }

            if (tcIdx < consumedGeneric.length) {
              const gstep = consumedGeneric[tcIdx];
              const gsi = Number(gstep.step_index);
              const gstatus = gstep.status || 'DONE';
              const gTs = gstep.created_at || ts;
              const { localIso: gLocalTs } = this._toLocalIso(gTs);
              const cleanedG = cleanGeneric(gstep);
              currentChap.step_indices.push(gsi);
              if (gTs) currentChap.end_ts = gTs;
              this.stepToLocation.set(gsi, { chapter_id: chapId, turn_index: turnIdx });

              if (
                cleanedG.error ||
                gstatus === 'ERROR' ||
                gstatus === 'CANCELED' ||
                gstatus === 'INVALID'
              ) {
                currentChap.error_count++;
                turn.has_error = true;
                this.anomalies.push({
                  step_index: gsi,
                  chapter_id: chapId,
                  turn_index: turnIdx,
                  ts: gLocalTs,
                  kind: gstatus,
                  tool_name: tname,
                  summary: String(cleanedG.error || cleanedG.output || gstatus).slice(0, 220),
                });
              }

              if (cleanedG.output || cleanedG.error) {
                this._searchableRecords.push({
                  step_index: gsi,
                  chapter_id: chapId,
                  turn_index: turnIdx,
                  type: 'GENERIC',
                  status: gstatus,
                  ts: gLocalTs,
                  model,
                  tool_names: [tname],
                  has_media: false,
                  text: `${cleanedG.error || ''}\n${cleanedG.output}`,
                });
              }

              toolExecutions.push({
                name: tname,
                args: targs,
                result_step_index: gsi,
                status: gstatus,
                duration_ms: cleanedG.duration_ms,
                is_background: cleanedG.is_background,
                exit_code: cleanedG.exit_code,
                output: cleanedG.output,
                error: cleanedG.error,
                created_at: gLocalTs,
              });
            } else {
              currentChap.error_count++;
              turn.has_error = true;
              this.anomalies.push({
                step_index: si,
                chapter_id: chapId,
                turn_index: turnIdx,
                ts: localTs,
                kind: 'INTERRUPTED',
                tool_name: tname,
                summary: `Tool call '${tname}' had no following GENERIC result (interrupted).`,
              });
              toolExecutions.push({
                name: tname,
                args: targs,
                result_step_index: null,
                status: 'INTERRUPTED',
                duration_ms: null,
                is_background: false,
                exit_code: null,
                output: '',
                error: 'Tool call interrupted before completion (no GENERIC response recorded).',
                created_at: localTs,
              });
            }
          }

          turn.items.push({
            kind: 'PLANNER_RESPONSE',
            step_index: si,
            created_at: ts,
            local_time: localTs,
            status,
            model,
            input_tokens: inTok,
            cache_read_tokens: cacheTok,
            output_tokens: outTok,
            thinking,
            content,
            error,
            tool_executions: toolExecutions,
          });

          this._searchableRecords.push({
            step_index: si,
            chapter_id: chapId,
            turn_index: turnIdx,
            type: 'PLANNER_RESPONSE',
            status,
            ts: localTs,
            model,
            tool_names: toolExecutions.map((te) => te.name),
            has_media: false,
            text: searchParts.join('\n'),
          });

          for (const sysStep of deferredSys) {
            const sysSi = Number(sysStep.step_index);
            const sysTs = sysStep.created_at || '';
            const { localIso: sysLocalTs } = this._toLocalIso(sysTs);
            const cat = categorizeSystemMessage(sysStep.content || '');
            currentChap.step_indices.push(sysSi);
            this.stepToLocation.set(sysSi, { chapter_id: chapId, turn_index: turnIdx });
            turn.items.push({
              kind: 'SYSTEM_MESSAGE',
              step_index: sysSi,
              created_at: sysTs,
              local_time: sysLocalTs,
              status: sysStep.status || 'DONE',
              ...cat,
            });
          }

          i = j;
          continue;
        }

        turn.items.push({
          kind: 'PLANNER_RESPONSE',
          step_index: si,
          created_at: ts,
          local_time: localTs,
          status,
          model,
          input_tokens: inTok,
          cache_read_tokens: cacheTok,
          output_tokens: outTok,
          thinking,
          content,
          error,
          tool_executions: [],
        });
        this._searchableRecords.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: turnIdx,
          type: 'PLANNER_RESPONSE',
          status,
          ts: localTs,
          model,
          tool_names: [],
          has_media: false,
          text: searchParts.join('\n'),
        });
        i++;
        continue;
      }

      if (stype === 'SYSTEM_MESSAGE') {
        const cat = categorizeSystemMessage(step.content || '');
        turn.items.push({
          kind: 'SYSTEM_MESSAGE',
          step_index: si,
          created_at: ts,
          local_time: localTs,
          status,
          ...cat,
        });
        this._searchableRecords.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: turnIdx,
          type: 'SYSTEM_MESSAGE',
          status,
          ts: localTs,
          model: '',
          tool_names: [],
          has_media: false,
          text: cat.body,
        });
        i++;
        continue;
      }

      if (stype === 'ERROR_MESSAGE') {
        const errText = String(step.error || step.content || 'Unknown Error');
        currentChap.error_count++;
        turn.has_error = true;
        this.anomalies.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: turnIdx,
          ts: localTs,
          kind: 'ERROR_MESSAGE',
          tool_name: '',
          summary: errText.slice(0, 220),
        });
        turn.items.push({
          kind: 'ERROR_MESSAGE',
          step_index: si,
          created_at: ts,
          local_time: localTs,
          status,
          error: errText,
        });
        this._searchableRecords.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: turnIdx,
          type: 'ERROR_MESSAGE',
          status,
          ts: localTs,
          model: '',
          tool_names: [],
          has_media: false,
          text: errText,
        });
        i++;
        continue;
      }

      const cleanedG = cleanGeneric(step);
      if (cleanedG.error || status === 'ERROR' || status === 'CANCELED' || status === 'INVALID') {
        currentChap.error_count++;
        turn.has_error = true;
        this.anomalies.push({
          step_index: si,
          chapter_id: chapId,
          turn_index: turnIdx,
          ts: localTs,
          kind: status,
          tool_name: '',
          summary: String(cleanedG.error || cleanedG.output || status).slice(0, 220),
        });
      }
      turn.items.push({
        kind: 'GENERIC',
        step_index: si,
        created_at: ts,
        local_time: localTs,
        status,
        ...cleanedG,
      });
      this._searchableRecords.push({
        step_index: si,
        chapter_id: chapId,
        turn_index: turnIdx,
        type: 'GENERIC',
        status,
        ts: localTs,
        model: '',
        tool_names: [],
        has_media: false,
        text: `${cleanedG.error || ''}\n${cleanedG.output}`,
      });
      i++;
    }

    for (const chap of chaptersRaw) {
      const cid = chap.id;
      const cp = chap.checkpoint;
      let title;
      let excerpt;
      if (cid === 0) {
        title = chap.first_user_title || 'Initial Session';
        excerpt = '';
      } else {
        const info = extractCheckpointInfo(cp.content, chap.first_user_title);
        title = info.title;
        excerpt = info.excerpt;
      }

      const { localIso: startLocal, dateStr: startDate } = this._toLocalIso(chap.start_ts);
      const { localIso: endLocal } = this._toLocalIso(chap.end_ts);
      const stepIndices = chap.step_indices;
      let startStep = 0;
      let endStep = 0;
      if (stepIndices.length > 0) {
        startStep = stepIndices[0];
        endStep = stepIndices[0];
        for (const sIdx of stepIndices) {
          if (sIdx < startStep) startStep = sIdx;
          if (sIdx > endStep) endStep = sIdx;
        }
      }

      const turnSummaries = chap.turns.map((t) => ({
        turn_index: t.turn_index,
        start_step: t.start_step,
        local_time: t.local_time,
        preview: t.user ? t.user.preview : '(Preamble / System)',
        has_error: t.has_error,
        has_media: t.has_media,
        item_count: t.items.length,
      }));

      const meta = {
        id: cid,
        title,
        excerpt,
        is_checkpoint: cp !== null,
        start_step: startStep,
        end_step: endStep,
        start_time: startLocal,
        end_time: endLocal,
        date: startDate,
        turn_count: chap.turns.length,
        step_count: stepIndices.length,
        error_count: chap.error_count,
        media_count: chap.media_count,
        tool_count: chap.tool_count,
        max_context_tokens: chap.max_context_tokens,
        models: Array.from(chap.models).sort(),
        turn_summaries: turnSummaries,
      };
      this.chapterMeta.push(meta);
      this.chapters.push({
        meta,
        checkpoint: cp,
        turns: chap.turns,
      });
    }
  }

  _computeOverview() {
    const typeCounts = {};
    const statusCounts = {};
    const modelCounts = {};
    const toolCounts = {};
    let totalIn = 0;
    let totalCache = 0;
    let totalOut = 0;
    let maxCtx = 0;
    let firstTs = null;
    let lastTs = null;
    const activeDates = new Set();

    for (const s of this.rawSteps) {
      const stype = s.type || 'UNKNOWN';
      const sstat = s.status || 'UNKNOWN';
      typeCounts[stype] = (typeCounts[stype] || 0) + 1;
      statusCounts[sstat] = (statusCounts[sstat] || 0) + 1;
      if (s.model) modelCounts[s.model] = (modelCounts[s.model] || 0) + 1;
      for (const tc of s.tool_calls || []) {
        const tname = tc.name || 'unknown';
        toolCounts[tname] = (toolCounts[tname] || 0) + 1;
      }
      const inT = Number(s.input_tokens || 0);
      const caT = Number(s.cache_read_tokens || 0);
      const ouT = Number(s.output_tokens || 0);
      totalIn += inT;
      totalCache += caT;
      totalOut += ouT;
      if (inT + caT > maxCtx) maxCtx = inT + caT;

      if (s.created_at) {
        if (firstTs === null) firstTs = s.created_at;
        lastTs = s.created_at;
        const { dateStr } = this._toLocalIso(s.created_at);
        if (dateStr) activeDates.add(dateStr);
      }
    }

    const sortedTools = {};
    for (const [k, v] of Object.entries(toolCounts).sort((a, b) => b[1] - a[1])) {
      sortedTools[k] = v;
    }

    const denom = totalIn + totalCache;
    const cacheHitRate = denom > 0 ? Math.round((totalCache / denom) * 10000) / 100 : 0;
    const { localIso: startLocal } = this._toLocalIso(firstTs);
    const { localIso: endLocal } = this._toLocalIso(lastTs);

    return {
      file: {
        name: path.basename(this.jsonlPath),
        path: this.jsonlPath,
        size_bytes: this.fileSizeBytes,
        tz_offset_hours: this.tzOffsetHours,
      },
      summary: {
        total_steps: this.totalSteps,
        total_chapters: this.chapters.length,
        total_checkpoints: typeCounts.CHECKPOINT || 0,
        total_turns: typeCounts.USER_INPUT || 0,
        total_tool_calls: Object.values(toolCounts).reduce((a, b) => a + b, 0),
        total_media: this.mediaMeta.size,
        total_anomalies: this.anomalies.length,
        active_days: activeDates.size,
        start_time: startLocal,
        end_time: endLocal,
        tokens: {
          input: totalIn,
          cache_read: totalCache,
          output: totalOut,
          cache_hit_rate: cacheHitRate,
          peak_context: maxCtx,
        },
      },
      counts: {
        types: typeCounts,
        statuses: statusCounts,
        models: modelCounts,
        tools: sortedTools,
      },
      chapters: this.chapterMeta,
    };
  }

  _computeTelemetry() {
    const series = [];
    const checkpoints = [];
    const modelStats = new Map();
    const daily = new Map();

    let cpIdx = 0;
    for (const s of this.rawSteps) {
      const si = Number(s.step_index);
      const stype = s.type || '';
      const ts = s.created_at || '';
      const { localIso: localTs, dateStr: localDate } = this._toLocalIso(ts);

      let dRec = null;
      if (localDate) {
        dRec = daily.get(localDate);
        if (!dRec) {
          dRec = {
            date: localDate,
            steps: 0,
            turns: 0,
            input: 0,
            cache: 0,
            output: 0,
            errors: 0,
          };
          daily.set(localDate, dRec);
        }
        dRec.steps++;
        if (stype === 'USER_INPUT') dRec.turns++;
        if (
          stype === 'ERROR_MESSAGE' ||
          s.status === 'ERROR' ||
          s.status === 'CANCELED' ||
          s.status === 'INVALID'
        ) {
          dRec.errors++;
        }
      }

      if (stype === 'PLANNER_RESPONSE' || stype === 'CHECKPOINT') {
        const inT = Number(s.input_tokens || 0);
        const caT = Number(s.cache_read_tokens || 0);
        const ouT = Number(s.output_tokens || 0);
        const model = s.model || (stype === 'CHECKPOINT' ? 'checkpoint' : 'unknown');
        const totalCtx = inT + caT;

        if (dRec) {
          dRec.input += inT;
          dRec.cache += caT;
          dRec.output += ouT;
        }

        series.push({
          step: si,
          ts: localTs,
          model,
          type: stype,
          input: inT,
          cache: caT,
          output: ouT,
          total_ctx: totalCtx,
        });

        if (stype === 'CHECKPOINT') {
          cpIdx++;
          const chapTitle =
            cpIdx < this.chapterMeta.length
              ? this.chapterMeta[cpIdx].title
              : `Chapter ${cpIdx}`;
          checkpoints.push({
            step: si,
            chapter_id: cpIdx,
            ts: localTs,
            title: chapTitle,
            total_ctx: totalCtx,
          });
        } else {
          let mRec = modelStats.get(model);
          if (!mRec) {
            mRec = {
              model,
              calls: 0,
              input: 0,
              cache: 0,
              output: 0,
              thinking_calls: 0,
              tool_calls: 0,
            };
            modelStats.set(model, mRec);
          }
          mRec.calls++;
          mRec.input += inT;
          mRec.cache += caT;
          mRec.output += ouT;
          if (s.thinking) mRec.thinking_calls++;
          mRec.tool_calls += Array.isArray(s.tool_calls) ? s.tool_calls.length : 0;
        }
      }
    }

    const modelsOut = Array.from(modelStats.values())
      .map((m) => {
        const calls = m.calls || 1;
        const denom = m.input + m.cache;
        return {
          ...m,
          avg_output: Math.round((m.output / calls) * 10) / 10,
          thinking_rate: Math.round((m.thinking_calls / calls) * 1000) / 10,
          cache_hit_rate: denom > 0 ? Math.round((m.cache / denom) * 10000) / 100 : 0,
        };
      })
      .sort((a, b) => b.calls - a.calls);

    return {
      series,
      checkpoints,
      models: modelsOut,
      daily: Array.from(daily.values()).sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  _computeExecution() {
    const heatmapMap = new Map();
    for (const s of this.rawSteps) {
      const dh = this._toLocalHour(s.created_at);
      if (dh) {
        let arr = heatmapMap.get(dh.dateStr);
        if (!arr) {
          arr = new Array(24).fill(0);
          heatmapMap.set(dh.dateStr, arr);
        }
        arr[dh.hour]++;
      }
    }

    const heatmap = Array.from(heatmapMap.keys())
      .sort()
      .map((d) => ({ date: d, hours: heatmapMap.get(d) }));

    const toolAgg = new Map();
    for (const chap of this.chapters) {
      for (const turn of chap.turns) {
        for (const item of turn.items) {
          if (item.kind !== 'PLANNER_RESPONSE') continue;
          for (const te of item.tool_executions) {
            const name = te.name;
            let rec = toolAgg.get(name);
            if (!rec) {
              rec = {
                name,
                count: 0,
                errors: 0,
                backgrounds: 0,
                interrupted: 0,
                durations: [],
              };
              toolAgg.set(name, rec);
            }
            rec.count++;
            if (te.status === 'INTERRUPTED') {
              rec.interrupted++;
            } else if (
              te.error ||
              te.status === 'ERROR' ||
              te.status === 'CANCELED' ||
              te.status === 'INVALID'
            ) {
              rec.errors++;
            }
            if (te.is_background) rec.backgrounds++;
            if (te.duration_ms !== null && te.duration_ms !== undefined) {
              rec.durations.push(te.duration_ms);
            }
          }
        }
      }
    }

    const toolsOut = Array.from(toolAgg.values())
      .map((rec) => {
        const durs = rec.durations.slice().sort((a, b) => a - b);
        const totalMs = durs.reduce((a, b) => a + b, 0);
        return {
          name: rec.name,
          count: rec.count,
          errors: rec.errors,
          backgrounds: rec.backgrounds,
          interrupted: rec.interrupted,
          measured: durs.length,
          p50_ms: percentile(durs, 0.5),
          p95_ms: percentile(durs, 0.95),
          avg_ms: durs.length ? Math.round(totalMs / durs.length) : 0,
          max_ms: durs.length ? durs[durs.length - 1] : 0,
          total_ms: totalMs,
        };
      })
      .sort((a, b) => b.count - a.count);

    return {
      heatmap,
      tools: toolsOut,
      anomalies: this.anomalies,
    };
  }

  _computeCodebase() {
    const files = new Map();
    const dirs = new Map();
    let totalReads = 0;
    let totalEdits = 0;
    let totalWrites = 0;
    let totalAdded = 0;
    let totalRemoved = 0;

    for (const chap of this.chapters) {
      const cid = chap.meta.id;
      for (const turn of chap.turns) {
        for (const item of turn.items) {
          if (item.kind !== 'PLANNER_RESPONSE') continue;
          for (const te of item.tool_executions) {
            const name = te.name;
            if (name !== 'read_file' && name !== 'edit_file' && name !== 'write_file') continue;
            const args = te.args || {};
            const fpath = String(args.Path || '').trim();
            if (!fpath) continue;

            const dirStr = path.dirname(fpath);
            const baseStr = path.basename(fpath);

            let fRec = files.get(fpath);
            if (!fRec) {
              fRec = {
                path: fpath,
                dir: dirStr,
                basename: baseStr,
                reads: 0,
                edits: 0,
                writes: 0,
                total: 0,
                lines_added: 0,
                lines_removed: 0,
                first_step: item.step_index,
                last_step: item.step_index,
                events: [],
              };
              files.set(fpath, fRec);
            }

            let added = 0;
            let removed = 0;
            let op = 'read';
            if (name === 'read_file') {
              fRec.reads++;
              totalReads++;
              op = 'read';
            } else if (name === 'edit_file') {
              fRec.edits++;
              totalEdits++;
              op = 'edit';
              const d = diffLineStats(args);
              added = d.added;
              removed = d.removed;
            } else {
              fRec.writes++;
              totalWrites++;
              op = 'write';
              added = lineCount(args.Content);
            }

            fRec.total++;
            fRec.lines_added += added;
            fRec.lines_removed += removed;
            totalAdded += added;
            totalRemoved += removed;
            fRec.last_step = item.step_index;
            fRec.events.push({
              step_index: item.step_index,
              chapter_id: cid,
              ts: item.local_time,
              op,
              added,
              removed,
            });

            let dRec = dirs.get(dirStr);
            if (!dRec) {
              dRec = {
                dir: dirStr,
                files: new Set(),
                reads: 0,
                edits: 0,
                writes: 0,
                total: 0,
              };
              dirs.set(dirStr, dRec);
            }
            dRec.files.add(fpath);
            dRec.total++;
            if (op === 'read') dRec.reads++;
            else if (op === 'edit') dRec.edits++;
            else dRec.writes++;
          }
        }
      }
    }

    const filesList = Array.from(files.values()).sort((a, b) => b.total - a.total);
    const dirsList = Array.from(dirs.values())
      .map((d) => ({
        dir: d.dir,
        file_count: d.files.size,
        reads: d.reads,
        edits: d.edits,
        writes: d.writes,
        total: d.total,
      }))
      .sort((a, b) => b.total - a.total);

    return {
      summary: {
        unique_files: filesList.length,
        total_reads: totalReads,
        total_edits: totalEdits,
        total_writes: totalWrites,
        lines_added: totalAdded,
        lines_removed: totalRemoved,
      },
      directories: dirsList,
      files: filesList,
    };
  }

  getOverview() {
    return this._overviewCache;
  }

  getChapter(chapterId) {
    if (chapterId >= 0 && chapterId < this.chapters.length) {
      return this.chapters[chapterId];
    }
    return null;
  }

  getStepLocation(stepIndex) {
    const loc = this.stepToLocation.get(stepIndex);
    if (!loc) return null;
    return { step_index: stepIndex, ...loc };
  }

  getTelemetry() {
    return this._telemetryCache;
  }

  getExecution() {
    return this._executionCache;
  }

  getCodebase() {
    return this._codebaseCache;
  }

  resolveMedia(stepIndex, idx) {
    const entry = this.mediaIndex.get(`${stepIndex}:${idx}`);
    if (!entry) return null;
    const verified = this._resolveAllowedFile(entry.path);
    if (!verified) return null;
    return { path: verified, mimeType: entry.mimeType };
  }

  search({
    q = '',
    typeFilter = '',
    toolFilter = '',
    modelFilter = '',
    statusFilter = '',
    hasMedia = false,
    limit = 100,
  } = {}) {
    const needle = String(q || '').trim().toLowerCase();
    const cappedLimit = Math.max(1, Math.min(Number(limit) || 100, 500));
    const results = [];
    let totalMatches = 0;

    for (const rec of this._searchableRecords) {
      if (typeFilter && rec.type !== typeFilter) continue;
      if (toolFilter && !rec.tool_names.includes(toolFilter)) continue;
      if (modelFilter && rec.model !== modelFilter) continue;
      if (statusFilter && rec.status !== statusFilter) continue;
      if (hasMedia && !rec.has_media) continue;

      let snippet = '';
      if (needle) {
        const text = rec.text;
        const pos = text.toLowerCase().indexOf(needle);
        if (pos === -1) continue;
        const start = Math.max(0, pos - 70);
        const end = Math.min(text.length, pos + needle.length + 110);
        snippet = text.slice(start, end).replace(/\n/g, ' ');
        if (start > 0) snippet = '...' + snippet;
        if (end < text.length) snippet = snippet + '...';
      } else {
        snippet = rec.text.slice(0, 160).replace(/\n/g, ' ');
      }

      totalMatches++;
      if (results.length < cappedLimit) {
        results.push({
          step_index: rec.step_index,
          chapter_id: rec.chapter_id,
          turn_index: rec.turn_index,
          type: rec.type,
          status: rec.status,
          ts: rec.ts,
          model: rec.model,
          tool_name: rec.tool_names[0] || '',
          snippet,
        });
      }
    }

    return { total_matches: totalMatches, results };
  }
}
