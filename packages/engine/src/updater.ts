// Keeps piDMX up to date without ever interrupting a show.
//
// It checks a small "latest.json" feed in the background (every 6 hours, and when you press Check),
// downloads a new version next to the running one, checks its SHA-256, and only switches over when
// you press Install (or, with auto-install on, once the lights have been idle for 10 minutes).
// Switching = write the install state and exit with code 75; the launcher (deploy/launcher.mjs) then
// starts the new version. If the new version fails to start, the launcher goes back to the old one.
//
// Install folder (PIDMX_ROOT, set by the launcher):
//   launcher.mjs, state.json, versions/<version>/..., downloads/
// state.json: { current, previous, pending: {version, from, at} | null, bad: [versions], rolledBack }
// The feed (latest.json): { version, date, notes, bundle: { url, sha256, size } }

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { UpdateStatus } from '@pidmx/core';

export const DEFAULT_FEED = 'https://github.com/thecapitolbrockville-droid/piDMX-releases/releases/latest/download/latest.json';
export const RESTART_FOR_UPDATE = 75;
const CHECK_EVERY = 6 * 3600_000;
const IDLE_BEFORE_AUTO = 10 * 60_000;
const IDLE_BEFORE_WAITING = 30_000;

export interface Feed { version: string; date?: string; notes?: string; bundle: { url: string; sha256: string; size?: number } }
export interface InstallState { current: string; previous?: string | null; pending?: { version: string; from: string; at: number } | null; bad?: string[]; rolledBack?: string | null }

/** 1 if a > b, -1 if a < b, 0 if equal ("0.10.0" > "0.9.3"; a "-beta" suffix sorts before the release). */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => { const [main, pre] = v.replace(/^v/, '').split('-'); return { n: main.split('.').map(x => Number(x) || 0), pre }; };
  const A = parse(a), B = parse(b);
  for (let i = 0; i < 3; i++) { const d = (A.n[i] ?? 0) - (B.n[i] ?? 0); if (d) return Math.sign(d); }
  if (A.pre && !B.pre) return -1;
  if (!A.pre && B.pre) return 1;
  return (A.pre ?? '').localeCompare(B.pre ?? '');
}

/** Only for local tests of the update path (PIDMX_UPDATE_INSECURE=1): allows plain http addresses. */
const urlOk = (u: string) => /^https:\/\//.test(u) || (process.env.PIDMX_UPDATE_INSECURE === '1' && /^http:\/\//.test(u));

export function validFeed(x: unknown): x is Feed {
  const f = x as Feed;
  return !!f && typeof f.version === 'string' && /^v?\d+\.\d+\.\d+/.test(f.version) && !!f.bundle && typeof f.bundle.url === 'string' && urlOk(f.bundle.url) && /^[0-9a-f]{64}$/i.test(f.bundle.sha256 ?? '');
}

export interface UpdaterHooks {
  /** true when nothing is lit by scenes, chases, cue lists, the board or the programmer (or blackout is on) */
  isIdle(): boolean;
  /** save everything before the switch */
  flush(): void;
  changed(): void;
  log(msg: string): void;
}

export class Updater {
  readonly root = process.env.PIDMX_ROOT ? path.resolve(process.env.PIDMX_ROOT) : null;
  status: UpdateStatus;
  private feedData: Feed | null = null;
  private timer: NodeJS.Timeout | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private idleSince: number | null = null;
  private settingsFile: string;

  constructor(private version: string, dataDir: string, private hooks: UpdaterHooks, feedOverride?: string) {
    this.settingsFile = path.join(dataDir, 'updates.json');
    let saved: Partial<UpdateStatus> = {};
    try { saved = JSON.parse(fs.readFileSync(this.settingsFile, 'utf8')); } catch { /* first run */ }
    const st = this.readState();
    this.status = {
      managed: !!this.root, feed: feedOverride ?? saved.feed ?? DEFAULT_FEED,
      autoCheck: saved.autoCheck ?? true, autoInstall: saved.autoInstall ?? false,
      state: 'idle', lastCheck: saved.lastCheck, previous: st?.previous ?? undefined, rolledBack: st?.rolledBack ?? undefined,
    };
    if (st?.rolledBack) {
      this.status.message = `Version ${st.rolledBack} did not start, so piDMX went back to ${this.version}. Your show is safe.`;
      try { this.writeState({ ...st, rolledBack: null }); } catch { /* read-only: the message just shows again next time */ }
    }
  }

  start() {
    // first check a couple of minutes after boot, so starting up stays quick
    if (this.status.autoCheck) setTimeout(() => this.check().catch(() => {}), 2 * 60_000).unref();
    this.timer = setInterval(() => { if (this.status.autoCheck) this.check().catch(() => {}); }, CHECK_EVERY);
    this.timer.unref();
    // watches for "lights idle" to install a waiting update
    this.idleTimer = setInterval(() => this.idleTick(), 5000);
    this.idleTimer.unref();
  }

  stop() { if (this.timer) clearInterval(this.timer); if (this.idleTimer) clearInterval(this.idleTimer); }

  settings(p: { feed?: string; autoCheck?: boolean; autoInstall?: boolean }) {
    if (p.feed !== undefined) { if (p.feed && !urlOk(p.feed)) throw new Error('The update address must start with https://'); this.status.feed = p.feed || DEFAULT_FEED; }
    if (p.autoCheck !== undefined) this.status.autoCheck = !!p.autoCheck;
    if (p.autoInstall !== undefined) this.status.autoInstall = !!p.autoInstall;
    this.saveSettings();
    this.hooks.changed();
  }

  private saveSettings() {
    const { feed, autoCheck, autoInstall, lastCheck } = this.status;
    try { fs.mkdirSync(path.dirname(this.settingsFile), { recursive: true }); fs.writeFileSync(this.settingsFile, JSON.stringify({ feed, autoCheck, autoInstall, lastCheck }, null, 2)); } catch (e) { this.hooks.log('could not save update settings: ' + (e as Error).message); }
  }

  private set(patch: Partial<UpdateStatus>) { Object.assign(this.status, patch); this.hooks.changed(); }

  readState(): InstallState | null {
    if (!this.root) return null;
    try { return JSON.parse(fs.readFileSync(path.join(this.root, 'state.json'), 'utf8')); } catch { return null; }
  }

  private writeState(st: InstallState) {
    const file = path.join(this.root!, 'state.json'), tmp = file + '.tmp';
    const fd = fs.openSync(tmp, 'w'); fs.writeSync(fd, JSON.stringify(st, null, 2)); fs.fsyncSync(fd); fs.closeSync(fd);
    fs.renameSync(tmp, file);
  }

  /** Ask the feed for the newest version. Never throws into the show; errors go into the status. */
  async check(): Promise<UpdateStatus> {
    if (['downloading', 'installing'].includes(this.status.state)) return this.status;
    this.set({ state: 'checking', message: undefined });
    try {
      const res = await fetch(this.status.feed, { headers: { accept: 'application/json', 'user-agent': 'piDMX-updater' }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(res.status === 404 ? 'No published versions found yet.' : `The update server answered ${res.status}.`);
      const feed = await res.json();
      if (!validFeed(feed)) throw new Error('The update information is not in the expected format.');
      this.feedData = feed;
      const bad = this.readState()?.bad ?? [];
      const newer = compareVersions(feed.version, this.version) > 0 && !bad.includes(feed.version);
      const ready = newer && this.root && this.isDownloaded(feed.version);
      this.set({
        state: ready ? 'ready' : 'idle', lastCheck: Date.now(), latest: { version: feed.version, date: feed.date, notes: feed.notes },
        message: newer ? (this.root ? undefined : `Version ${feed.version} is available. This copy was started from source, so update it with git pull and npm run build.`)
          : bad.includes(feed.version) ? `Version ${feed.version} failed to start here before, so it is skipped.` : `You have the latest version (${this.version}).`,
      });
      this.saveSettings();
      if (newer && this.root && !ready && this.status.autoInstall) this.download().catch(() => {});
    } catch (e) {
      this.set({ state: 'error', lastCheck: Date.now(), message: `Could not check for updates: ${(e as Error).message} The lights are not affected.` });
    }
    return this.status;
  }

  private versionDir(v: string) { return path.join(this.root!, 'versions', v); }
  private isDownloaded(v: string) { try { return fs.readFileSync(path.join(this.versionDir(v), 'VERSION'), 'utf8').trim() === v; } catch { return false; } }

  /** Download and unpack the new version next to the running one. The running show is not touched. */
  async download(): Promise<void> {
    if (!this.root) throw new Error('This copy was started from source: update it with git pull.');
    if (!this.feedData) await this.check();
    const feed = this.feedData;
    if (!feed || compareVersions(feed.version, this.version) <= 0) throw new Error('There is no newer version to download.');
    if (this.isDownloaded(feed.version)) { this.set({ state: 'ready' }); return; }
    if (this.status.state === 'downloading') return;
    this.set({ state: 'downloading', progress: 0, message: undefined });
    const dl = path.join(this.root, 'downloads'); fs.mkdirSync(dl, { recursive: true });
    const file = path.join(dl, `pidmx-${feed.version}.tgz`);
    try {
      const res = await fetch(feed.bundle.url, { headers: { 'user-agent': 'piDMX-updater' }, signal: AbortSignal.timeout(15 * 60_000) });
      if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
      const total = Number(res.headers.get('content-length')) || feed.bundle.size || 0;
      const hash = crypto.createHash('sha256');
      let got = 0, lastReport = 0;
      const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream<Uint8Array>);
      body.on('data', (c: Buffer) => { hash.update(c); got += c.length; if (total && Date.now() - lastReport > 500) { lastReport = Date.now(); this.set({ progress: got / total }); } });
      await pipeline(body, fs.createWriteStream(file));
      const sum = hash.digest('hex');
      if (sum.toLowerCase() !== feed.bundle.sha256.toLowerCase()) throw new Error('the download was damaged (checksum did not match), so it was thrown away');
      const tmp = this.versionDir(feed.version) + '.tmp';
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
      await run('tar', ['-xzf', file, '-C', tmp]);
      const ver = fs.readFileSync(path.join(tmp, 'VERSION'), 'utf8').trim();
      if (ver !== feed.version || !fs.existsSync(path.join(tmp, 'engine', 'engine.js'))) throw new Error('the downloaded package is not a complete piDMX version');
      fs.rmSync(this.versionDir(feed.version), { recursive: true, force: true });
      fs.renameSync(tmp, this.versionDir(feed.version));
      fs.rmSync(file, { force: true });
      this.set({ state: 'ready', progress: 1, message: `Version ${feed.version} is downloaded and ready to install.` });
      this.hooks.log(`update ${feed.version} downloaded and verified`);
    } catch (e) {
      fs.rmSync(file, { force: true });
      this.set({ state: 'error', progress: undefined, message: `Update not installed: ${(e as Error).message}. The lights are not affected.` });
      throw e;
    }
  }

  /** Switch to the downloaded version: now (after saving), or as soon as the lights are idle. */
  async install(when: 'now' | 'idle') {
    if (!this.root) throw new Error('This copy was started from source: update it with git pull.');
    if (this.status.state !== 'ready' && this.status.state !== 'waiting-idle') await this.download();
    if (when === 'idle' && !this.hooks.isIdle()) { this.idleSince = null; this.set({ state: 'waiting-idle', message: 'The update will install as soon as the lights have been idle for 30 seconds (everything off, or Blackout).' }); return; }
    this.switchTo(this.status.latest!.version);
  }

  cancel() { if (this.status.state === 'waiting-idle') this.set({ state: 'ready', message: 'Install cancelled. The update stays downloaded.' }); }

  /** Go back to the version this one replaced. */
  rollback() {
    const st = this.readState();
    if (!this.root || !st?.previous || !fs.existsSync(path.join(this.versionDir(st.previous), 'engine', 'engine.js'))) throw new Error('There is no earlier version to go back to.');
    this.hooks.log(`going back to ${st.previous}`);
    this.writeState({ ...st, current: st.previous, previous: st.current, pending: null, rolledBack: null });
    this.exitForSwitch();
  }

  private switchTo(v: string) {
    const st = this.readState() ?? { current: this.version };
    this.set({ state: 'installing', message: `Installing ${v}. piDMX restarts in a few seconds and brings the same look back.` });
    this.hooks.log(`switching to ${v}`);
    this.writeState({ ...st, current: v, previous: this.version, pending: { version: v, from: this.version, at: Date.now() }, rolledBack: null });
    this.exitForSwitch();
  }

  private exitForSwitch() {
    this.hooks.flush();
    setTimeout(() => process.exit(RESTART_FOR_UPDATE), 300);
  }

  private idleTick() {
    const idle = this.hooks.isIdle();
    if (!idle) { this.idleSince = null; return; }
    this.idleSince ??= Date.now();
    const quiet = Date.now() - this.idleSince;
    if (this.status.state === 'waiting-idle' && quiet >= IDLE_BEFORE_WAITING) this.switchTo(this.status.latest!.version);
    else if (this.status.state === 'ready' && this.status.autoInstall && quiet >= IDLE_BEFORE_AUTO) this.switchTo(this.status.latest!.version);
  }
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${cmd} failed: ${err.trim() || code}`))));
  });
}
