// Music sync controller: owns the beat clock and the audio thread, and turns beats into
// chase steps. The DMX loop only calls tick(), which is a few comparisons per frame.

import { Worker } from 'node:worker_threads';
import { execFile } from 'node:child_process';
import { BeatClock, type MusicLive, type MusicSettings } from '@pidmx/core';

export interface MusicHost {
  live(): MusicLive;
  settings(): MusicSettings;
  /** something visible changed (persist = also save live.json) */
  changed(persist: boolean): void;
}

export class Music {
  clock = new BeatClock();
  private worker: Worker | null = null;
  private wantWorker = false;
  private lastBrowserFeed = 0;
  private lastLevelEmit = 0;
  private stopped = false;

  constructor(private workerUrl: URL | null, private host: MusicHost) {}

  /** Call after any change to music settings or live.music. */
  configure() {
    const L = this.host.live(), S = this.host.settings();
    this.clock.opts = { whenSilent: S.whenSilent, offset: S.offset };
    if (L.source === 'tap') this.clock.silent = false;
    this.wantWorker = L.on && L.source === 'mic' && !this.stopped;
    if (this.wantWorker && !this.worker) this.startWorker();
    if (this.worker) this.worker.postMessage({ t: 'config', cfg: { want: this.wantWorker, device: S.device, sensitivity: S.sensitivity, minBpm: S.minBpm, maxBpm: S.maxBpm } });
    if (!L.on) { L.listening = false; }
  }

  private startWorker() {
    if (!this.workerUrl) return;
    const w = new Worker(this.workerUrl);
    this.worker = w;
    w.on('message', (m: any) => this.onWorker(m));
    w.on('error', e => console.error('[music] audio thread error', e));
    w.on('exit', () => {
      if (this.worker !== w) return;
      this.worker = null;
      if (this.wantWorker && !this.stopped) setTimeout(() => { if (!this.worker && this.wantWorker) { this.startWorker(); this.configure(); } }, 2000);
    });
  }

  private onWorker(m: any) {
    const L = this.host.live();
    if (L.source !== 'mic') return;
    if (m.t === 'status') { L.listening = !!m.ok && m.message === 'Listening'; L.status = String(m.message ?? ''); this.host.changed(false); }
    else if (m.t === 'onsets') this.feed({ onsetsAgo: (m.onsets as number[]).map(t => Date.now() - t) }, Date.now());
    else if (m.t === 'report') this.feed({ bpm: m.bpm, confidence: m.confidence, level: m.level, silent: m.silent }, Date.now());
  }

  /** What a detector heard: hits (as ms ago), tempo, level. From the audio thread or a browser. */
  feed(f: { onsetsAgo?: number[]; bpm?: number; confidence?: number; level?: number; silent?: boolean }, now: number, fromBrowser = false) {
    const L = this.host.live();
    if (!L.on) return;
    if (fromBrowser) {
      if (L.source !== 'browser') return;
      this.lastBrowserFeed = now;
      if (!L.listening) { L.listening = true; L.status = 'Listening (browser microphone)'; this.host.changed(false); }
    }
    if (typeof f.silent === 'boolean') this.clock.silent = f.silent;
    if (typeof f.level === 'number') L.level = Math.max(0, Math.min(1, f.level));
    if (typeof f.confidence === 'number') L.confidence = Math.max(0, Math.min(1, f.confidence));
    if (typeof f.bpm === 'number' && f.bpm > 0 && (f.confidence ?? 1) > 0.15) {
      // the detector's tempo leads, but keep a tempo the user picked with x2 / half
      const cur = this.clock.bpm;
      let b = f.bpm;
      if (cur) for (const k of [2, 0.5]) if (Math.abs(b * k - cur) < Math.abs(b - cur) && Math.abs(b * k - cur) / cur < 0.05) b *= k;
      this.clock.setTempo(cur && Math.abs(b - cur) / cur < 0.02 ? cur + (b - cur) * 0.2 : b, now);
      L.bpm = Math.round(this.clock.bpm * 10) / 10;
    }
    for (const ago of f.onsetsAgo ?? []) if (ago >= 0 && ago < 2000) this.clock.hit(now - ago);
    if (now - this.lastLevelEmit > 250) { this.lastLevelEmit = now; this.host.changed(false); }
  }

  tap(now: number) {
    const L = this.host.live();
    this.clock.silent = false;
    this.clock.tap(now);
    L.bpm = Math.round(this.clock.bpm * 10) / 10;
  }

  setBpm(bpm: number, now: number) {
    this.clock.bpm = 0;
    this.clock.setTempo(bpm, now);
    this.host.live().bpm = Math.round(this.clock.bpm * 10) / 10;
  }

  resync(now: number) { this.clock.resync(now); }
  scale(f: number) { this.clock.scale(f); this.host.live().bpm = Math.round(this.clock.bpm * 10) / 10; }

  /** Restore a typed / tapped tempo after a restart. */
  restore(bpm: number, now: number) { if (bpm > 0) { this.clock.setTempo(bpm, now); } }

  /** Every frame: returns beat times that just happened. */
  tick(now: number): number[] {
    const L = this.host.live();
    if (!L.on) return [];
    if (L.source === 'browser' && L.listening && now - this.lastBrowserFeed > 3000) {
      L.listening = false; L.status = 'The browser stopped listening'; this.clock.silent = true; this.host.changed(false);
    }
    const beats = this.clock.tick(now);
    if (beats.length) { L.lastBeat = beats[beats.length - 1]; L.beats = this.clock.beats; }
    return beats;
  }

  async stop() {
    this.stopped = true; this.wantWorker = false;
    const w = this.worker; this.worker = null;
    if (w) { w.postMessage({ t: 'stop' }); await new Promise(res => { const t = setTimeout(res, 800); w.once('exit', () => { clearTimeout(t); res(null); }); }); }
  }
}

/** Sound inputs on the engine computer, for the Music settings list. */
export function listAudioInputs(): Promise<{ id: string; name: string }[]> {
  return new Promise(resolve => {
    if (process.platform === 'linux') {
      execFile('arecord', ['-l'], { timeout: 4000 }, (err, out) => {
        if (err) return resolve([]);
        const list = [{ id: 'default', name: 'Default input' }];
        for (const line of out.split('\n')) {
          const m = /^card (\d+): [^[]*\[([^\]]+)\], device (\d+): [^[]*\[([^\]]+)\]/.exec(line);
          if (m) list.push({ id: `plughw:${m[1]},${m[3]}`, name: `${m[2]} (${m[4]})` });
        }
        resolve(list);
      });
    } else if (process.platform === 'win32' || process.platform === 'darwin') {
      const args = process.platform === 'win32' ? ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'] : ['-hide_banner', '-f', 'avfoundation', '-list_devices', 'true', '-i', ''];
      execFile('ffmpeg', args, { timeout: 5000 }, (_err, _out, errOut) => {
        const list: { id: string; name: string }[] = [];
        const text = String(errOut ?? '');
        if (process.platform === 'win32') {
          for (const m of text.matchAll(/"([^"]+)" \(audio\)/g)) list.push({ id: m[1], name: m[1] });
        } else {
          const audio = text.split(/AVFoundation audio devices:/)[1] ?? '';
          for (const m of audio.matchAll(/\[(\d+)\] (.+)/g)) list.push({ id: m[1], name: m[2].trim() });
        }
        resolve(list);
      });
    } else resolve([]);
  });
}
