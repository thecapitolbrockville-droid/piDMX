#!/usr/bin/env node
// piDMX launcher: starts the installed version of the engine and keeps it running.
// It is what the Pi service and the Windows shortcut run. It has no dependencies, so it keeps
// working across updates.
//
//   node launcher.mjs [--log] [engine options such as --port 80 --data /var/lib/pidmx]
//
// Layout next to this file:
//   state.json        { current, previous, pending: {version, from, at} | null, bad: [], rolledBack }
//   versions/<v>/     one complete piDMX version each (engine/, web/, library/, node_modules/, VERSION)
//   logs/             with --log: launcher.log and pidmx.log (Windows, where there is no console)
//
// Updates: the engine downloads a new version into versions/, writes state.json and exits with
// code 75. The launcher then starts the new version. If it doesn't answer on /api/health within
// 60 seconds, or keeps crashing, the launcher goes back to the previous version and marks the
// new one as bad so it isn't tried again.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.join(ROOT, 'state.json');
const RESTART_FOR_UPDATE = 75;
const HEALTH_TIMEOUT = 60_000;

const argv = process.argv.slice(2);
const toLog = argv.includes('--log');
const engineArgs = argv.filter(a => a !== '--log');
const portArg = engineArgs.indexOf('--port');
const PORT = Number(portArg >= 0 ? engineArgs[portArg + 1] : process.env.PIDMX_PORT ?? 8080);

const logDir = path.join(ROOT, 'logs');
if (toLog) fs.mkdirSync(logDir, { recursive: true });
function rotate(file) { try { if (fs.statSync(file).size > 5_000_000) fs.renameSync(file, file + '.1'); } catch { /* none yet */ } }
function log(msg) {
  const line = `${new Date().toISOString()} [launcher] ${msg}`;
  console.log(line);
  if (toLog) { const f = path.join(logDir, 'launcher.log'); rotate(f); fs.appendFileSync(f, line + '\n'); }
}

const cmpVer = (a, b) => { const p = v => v.split('-')[0].split('.').map(Number); const A = p(a), B = p(b); for (let i = 0; i < 3; i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) - (B[i] || 0); return 0; };
const installed = () => { try { return fs.readdirSync(path.join(ROOT, 'versions')).filter(v => fs.existsSync(path.join(ROOT, 'versions', v, 'engine', 'engine.js'))); } catch { return []; } };

function readState() {
  let st = null;
  try { st = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { /* first start */ }
  const have = installed();
  if (!have.length) { log('No piDMX version is installed in ' + path.join(ROOT, 'versions')); process.exit(1); }
  if (!st || !have.includes(st.current)) {
    const newest = have.sort(cmpVer).at(-1);
    log(st ? `Version ${st.current} is missing; using ${newest}` : `First start: using ${newest}`);
    st = { current: newest, previous: st?.previous && have.includes(st.previous) ? st.previous : null, pending: null, bad: st?.bad ?? [], rolledBack: null };
    writeState(st);
  }
  st.bad ??= [];
  return st;
}
function writeState(st) {
  const tmp = STATE + '.tmp';
  const fd = fs.openSync(tmp, 'w'); fs.writeSync(fd, JSON.stringify(st, null, 2)); fs.fsyncSync(fd); fs.closeSync(fd);
  fs.renameSync(tmp, STATE);
}

function health() {
  return new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/api/health', timeout: 1500 }, res => {
      let b = ''; res.on('data', d => { b += d; }); res.on('end', () => { try { resolve(JSON.parse(b)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null)); req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

function prune(st) {
  for (const v of installed()) if (v !== st.current && v !== st.previous) { try { fs.rmSync(path.join(ROOT, 'versions', v), { recursive: true, force: true }); log(`Removed old version ${v}`); } catch { /* in use */ } }
  try { fs.rmSync(path.join(ROOT, 'downloads'), { recursive: true, force: true }); } catch { /* fine */ }
}

function rollback(st, why) {
  const bad = st.pending?.version ?? st.current;
  const back = st.pending?.from ?? st.previous;
  if (!back || !installed().includes(back)) { log(`${why}, and there is no earlier version to go back to`); return st; }
  log(`${why}: going back from ${bad} to ${back}`);
  const next = { current: back, previous: null, pending: null, bad: [...new Set([...(st.bad ?? []), bad])], rolledBack: bad };
  writeState(next);
  return next;
}

let child = null, stopping = false;
const crashes = [];

async function run() {
  let st = readState();
  const dir = path.join(ROOT, 'versions', st.current);
  const args = [path.join(dir, 'engine', 'engine.js'), '--web', path.join(dir, 'web'), '--library', path.join(dir, 'library'), ...engineArgs];
  log(`Starting piDMX ${st.current}${st.pending ? ' (just updated)' : ''}`);
  let out = 'inherit';
  if (toLog) { const f = path.join(logDir, 'pidmx.log'); rotate(f); out = fs.openSync(f, 'a'); }
  const started = Date.now();
  child = spawn(process.execPath, args, { cwd: dir, env: { ...process.env, PIDMX_ROOT: ROOT, PIDMX_VERSION: st.current }, stdio: ['ignore', out, out], windowsHide: true });
  const me = child;

  // after an update: the new version must answer within 60 s, or we go back
  let healthy = !st.pending;
  if (st.pending) {
    (async () => {
      while (!stopping && me.exitCode === null && Date.now() - started < HEALTH_TIMEOUT) {
        const h = await health();
        if (h?.ok && h.version === st.current) {
          healthy = true;
          log(`Update to ${st.current} is running fine`);
          st = { ...readState(), pending: null };
          writeState(st); prune(st);
          return;
        }
        await new Promise(r => setTimeout(r, 2000));
      }
      if (!healthy && me.exitCode === null && !stopping) { st = rollback(readState(), `Version ${st.current} did not answer within 60 seconds`); me.kill(); }
    })();
  }

  me.on('exit', code => {
    if (typeof out === 'number') fs.closeSync(out);
    if (stopping) process.exit(0);
    if (code === RESTART_FOR_UPDATE) { log('Switching version'); setImmediate(run); return; }
    const cur = readState();
    if (cur.pending && !healthy) { rollback(cur, `Version ${cur.current} stopped while starting (exit ${code})`); setImmediate(run); return; }
    crashes.push(Date.now()); while (crashes.length && Date.now() - crashes[0] > 120_000) crashes.shift();
    if (crashes.length >= 5 && cur.previous) { crashes.length = 0; rollback({ ...cur, pending: { version: cur.current, from: cur.previous } }, `Version ${cur.current} keeps stopping`); }
    log(`piDMX stopped (exit ${code}); restarting in 1 second`);
    setTimeout(run, 1000);
  });
}

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopping = true; if (child && child.exitCode === null) child.kill(sig); else process.exit(0); });

// only one copy at a time (the Windows shortcut may be double-clicked while piDMX is already running)
const already = await health();
if (already?.ok) { log(`piDMX ${already.version} is already running on port ${PORT}`); process.exit(0); }
run();
