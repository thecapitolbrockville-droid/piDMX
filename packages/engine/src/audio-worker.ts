// Audio thread for music sync. Runs in its own worker thread so listening to music can never
// slow down the DMX loop. Sound comes from a small capture program reading the engine
// computer's microphone or line-in:
//   Raspberry Pi / Linux: arecord (part of alsa-utils, already on Raspberry Pi OS)
//   Windows / Mac: ffmpeg (if installed)
// We ask for 11 kHz mono, which is plenty for finding a kick drum and costs almost no CPU.

import { parentPort } from 'node:worker_threads';
import { spawn, type ChildProcess } from 'node:child_process';
import os from 'node:os';
import { BeatDetector } from '@pidmx/core';

const SR = 11025;

interface Config { want: boolean; device: string; sensitivity: number; minBpm: number; maxBpm: number }

let cfg: Config = { want: false, device: 'default', sensitivity: 0.5, minBpm: 70, maxBpm: 180 };
let child: ChildProcess | null = null;
let det: BeatDetector | null = null;
let retryT: NodeJS.Timeout | null = null;
let reportT: NodeJS.Timeout | null = null;
let gotSound = false;
let lastErr = '';
let leftover: number | null = null;

const post = (m: unknown) => parentPort?.postMessage(m);

export function captureCommand(device: string, platform = process.platform): { cmd: string; args: string[] } | { error: string } {
  if (platform === 'linux') {
    return { cmd: 'arecord', args: ['-q', '-D', device || 'default', '-f', 'S16_LE', '-c', '1', '-r', String(SR), '-t', 'raw', '--buffer-time=100000', '--period-time=20000'] };
  }
  const out = ['-ac', '1', '-ar', String(SR), '-f', 's16le', '-'];
  if (platform === 'win32') {
    if (!device || device === 'default') return { error: 'Pick your microphone or line-in in Music settings (Find inputs).' };
    return { cmd: 'ffmpeg', args: ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-audio_buffer_size', '20', '-i', `audio=${device}`, ...out] };
  }
  if (platform === 'darwin') {
    return { cmd: 'ffmpeg', args: ['-hide_banner', '-loglevel', 'error', '-f', 'avfoundation', '-i', `:${device && device !== 'default' ? device : '0'}`, ...out] };
  }
  return { error: `Listening is not supported on ${platform}.` };
}

function start() {
  stopChild();
  const c = captureCommand(cfg.device);
  if ('error' in c) { status(false, c.error); return; }
  det = new BeatDetector(SR, cfg);
  gotSound = false; lastErr = ''; leftover = null;
  let p: ChildProcess;
  try { p = spawn(c.cmd, c.args, { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { status(false, (e as Error).message); return; }
  child = p;
  // listening is less important than the lights: run the capture program at low priority
  try { if (p.pid) os.setPriority(p.pid, 10); } catch {}
  status(true, `Starting ${c.cmd}...`);
  p.stdout!.on('data', (buf: Buffer) => {
    if (child !== p || !det) return;
    // 16-bit little-endian samples; a chunk can end half way through a sample
    let i = 0;
    const n = Math.floor((buf.length + (leftover !== null ? 1 : 0)) / 2);
    const s = new Int16Array(n);
    let k = 0;
    if (leftover !== null) { s[k++] = (buf[0] << 8 | leftover) << 16 >> 16; i = 1; leftover = null; }
    for (; i + 1 < buf.length; i += 2) s[k++] = buf.readInt16LE(i);
    if (i < buf.length) leftover = buf[i];
    const { onsets } = det.push(s.subarray(0, k), Date.now(), true);
    if (!gotSound) { gotSound = true; status(true, 'Listening'); }
    if (onsets.length) post({ t: 'onsets', onsets });
  });
  p.stderr!.on('data', (b: Buffer) => { const line = String(b).trim().split('\n').pop(); if (line) lastErr = line.slice(0, 200); });
  p.on('error', (e: NodeJS.ErrnoException) => {
    if (child !== p) return;
    child = null;
    status(false, e.code === 'ENOENT'
      ? (c.cmd === 'arecord' ? 'arecord is missing: run "sudo apt install alsa-utils".' : 'ffmpeg is missing: install ffmpeg to listen on this computer, or use "This browser\'s microphone".')
      : e.message);
    retry();
  });
  p.on('exit', code => {
    if (child !== p) return;
    child = null;
    status(false, lastErr ? `Sound input stopped: ${lastErr}` : `Sound input stopped (code ${code}). Is a microphone or line-in plugged in?`);
    retry();
  });
}

function retry() {
  if (retryT || !cfg.want) return;
  retryT = setTimeout(() => { retryT = null; if (cfg.want) start(); }, 4000);
}

function stopChild() {
  const p = child; child = null;
  if (p) { try { p.kill('SIGTERM'); } catch {} }
}

function status(ok: boolean, message: string) { post({ t: 'status', ok, message }); }

function report() {
  if (!det || !child) return;
  post({ t: 'report', bpm: det.bpm, confidence: det.confidence, level: det.level, silent: det.silent });
}

parentPort?.on('message', (m: { t: 'config'; cfg: Config } | { t: 'stop' }) => {
  if (m.t === 'stop') { cfg.want = false; stopChild(); process.exit(0); }
  if (m.t === 'config') {
    const deviceChanged = m.cfg.device !== cfg.device;
    const was = cfg.want;
    cfg = m.cfg;
    det?.configure(cfg);
    if (!cfg.want) { stopChild(); if (retryT) { clearTimeout(retryT); retryT = null; } status(false, 'Not listening'); }
    else if (!was || deviceChanged || !child) start();
  }
});

reportT = setInterval(report, 200);
reportT.unref?.();
