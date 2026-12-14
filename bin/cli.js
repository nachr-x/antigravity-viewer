#!/usr/bin/env node

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, defaultBrainDir } from '../lib/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_PATH = path.resolve(__dirname, '..', 'package.json');

function readVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
    return pkg.version || '0.1.0';
  } catch {
    return '0.1.0';
  }
}

function expandHome(p) {
  return path.resolve(String(p).replace(/^~(?=$|[\\/])/, os.homedir()));
}

function printHelp() {
  console.log(`antigravity-viewer v${readVersion()}
Local Web Viewer for Antigravity CLI transcripts (transcript_full.jsonl).

Usage:
  antigravity-viewer [transcript] [options]

Arguments:
  transcript             Optional path to transcript_full.jsonl / transcript.jsonl

Options:
  --brain-dir <dir>      Directory to auto-discover sessions (default: ~/.gemini/antigravity-cli/brain)
  --host <host>          Bind host (default: 127.0.0.1)
  -p, --port <port>      Bind port (default: 8765)
  --tz-offset <hours>    Display timezone offset in hours (auto-detected if omitted)
  --no-open              Do not open the web browser automatically
  -v, --version          Print version and exit
  -h, --help             Show this help message and exit`);
}

function parseArgs(argv) {
  const opts = {
    transcript: null,
    brainDir: null,
    host: '127.0.0.1',
    port: 8765,
    tzOffset: null,
    noOpen: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-v' || arg === '--version') {
      opts.version = true;
    } else if (arg === '--no-open') {
      opts.noOpen = true;
    } else if (arg === '--brain-dir' || arg.startsWith('--brain-dir=')) {
      const val = arg.includes('=') ? arg.split('=', 2)[1] : argv[++i];
      if (!val) throw new Error('--brain-dir requires a directory path');
      opts.brainDir = expandHome(val);
    } else if (arg === '--host' || arg.startsWith('--host=')) {
      const val = arg.includes('=') ? arg.split('=', 2)[1] : argv[++i];
      if (!val) throw new Error('--host requires a value');
      opts.host = val;
    } else if (arg === '-p' || arg === '--port' || arg.startsWith('--port=')) {
      const val = arg.includes('=') ? arg.split('=', 2)[1] : argv[++i];
      const portNum = Number.parseInt(val, 10);
      if (!val || Number.isNaN(portNum) || portNum < 0 || portNum > 65535) {
        throw new Error(`Invalid port: ${val}`);
      }
      opts.port = portNum;
    } else if (arg === '--tz-offset' || arg.startsWith('--tz-offset=')) {
      const val = arg.includes('=') ? arg.split('=', 2)[1] : argv[++i];
      const offsetNum = Number.parseFloat(val);
      if (!val || Number.isNaN(offsetNum)) {
        throw new Error(`Invalid timezone offset: ${val}`);
      }
      opts.tzOffset = offsetNum;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!opts.transcript) {
      opts.transcript = expandHome(arg);
    } else {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
  }

  return opts;
}

function openBrowser(url) {
  try {
    let cmd;
    let args;
    if (process.platform === 'darwin') {
      cmd = 'open';
      args = [url];
    } else if (process.platform === 'win32') {
      cmd = 'cmd';
      args = ['/c', 'start', '', url];
    } else {
      cmd = 'xdg-open';
      args = [url];
    }
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Non-fatal if browser cannot be opened automatically
  }
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  if (opts.version) {
    console.log(readVersion());
    process.exit(0);
  }

  const server = createServer({
    transcriptPath: opts.transcript,
    brainDir: opts.brainDir || defaultBrainDir(),
    tzOffsetHours: opts.tzOffset,
  });

  server.on('error', (err) => {
    console.error(`Failed to start server: ${err.message}`);
    process.exit(1);
  });

  server.listen(opts.port, opts.host, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : opts.port;
    const displayHost = opts.host === '0.0.0.0' || opts.host === '::' ? '127.0.0.1' : opts.host;
    const browserUrl = `http://${displayHost}:${actualPort}/`;
    console.log(`Antigravity Viewer listening on http://${opts.host}:${actualPort}/ (open ${browserUrl})`);
    console.log('Press Ctrl+C to stop.');
    if (!opts.noOpen) {
      openBrowser(browserUrl);
    }
  });

  const shutdown = () => {
    console.log('\nShutting down...');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
