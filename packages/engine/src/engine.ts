// The engine: single source of truth. Holds the show and the live state, runs the mixer
// at the show's frame rate, feeds the output thread, and applies commands from clients.

import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import {
  BoardDesk, cleanBoardLive, checkIncomingShow, checkPatch, mergeIncomingShow, cueBack, cueGo, cueGoto, cueRelease, cueTick, describeRule, parseGameEvent, makeEffect, matchRules, emptyLive, emptyMusicLive, emptyShow, eventsAt, fromOfl, lastOccurrence, localParts, Mixer, normalizeShow, oflRawUrl, oflUrl, sceneLevel, venueShow, WizardSession,
  type BoardCommand, type Command, type EngineInfo, type GameEvent, type GameLogEntry, type LiveState, type ModeLive, type OutputStatus, type Scene, type Show, type ShowKey,
} from '@pidmx/core';
import { listAudioInputs, Music } from './music.js';
import { Store } from './store.js';
import { listSerialPorts } from './outputs/enttec.js';
import { FixtureLibrary } from './library.js';
import { Updater } from './updater.js';

declare const __PIDMX_VERSION__: string;
/** Set at build time from the root package.json (packages/engine/build.mjs). */
export const VERSION = typeof __PIDMX_VERSION__ !== 'undefined' ? __PIDMX_VERSION__ : '0.0.0-dev';
const MAX_UNIVERSES = 16;

export interface EngineOptions {
  dataDir: string;
  /** Overrides every universe's outputs at start (e.g. --output sim). */
  outputOverride?: Show['universes'][number]['outputs'];
  workerUrl: URL;
  /** Audio thread for music sync (null = no microphone listening, e.g. in tests). */
  audioWorkerUrl?: URL | null;
  /** Folder with the offline Open Fixture Library. */
  libraryDir: string;
  /** Where to look for new versions (latest.json). */
  updateFeed?: string;
  /** Start in planning mode (no lights connected; everything goes to the simulator). */
  planning?: boolean;
}

export class Engine extends EventEmitter {
  show: Show;
  live: LiveState;
  mixer: Mixer;
  wizard: WizardSession | null = null;
  library: FixtureLibrary;
  updater: Updater;
  frames = new Map<number, Uint8Array>();
  outputs: OutputStatus[] = [];
  private store: Store;
  private worker: Worker | null = null;
  private shared = new SharedArrayBuffer(512 * MAX_UNIVERSES);
  private sharedView = new Uint8Array(this.shared);
  private slots = new Map<number, number>();
  private timer: NodeJS.Timeout | null = null;
  private started = Date.now();
  private taps = new Map<string, number[]>();
  private saveShowT: NodeJS.Timeout | null = null;
  private saveLiveT: NodeJS.Timeout | null = null;
  private tickCount = 0;
  private measuredFps = 0;
  /** The last game events, newest last, for the setup screen's log. */
  gameLog: GameLogEntry[] = [];
  private gameTimers = new Set<NodeJS.Timeout>();
  /** Planning mode: the show's outputs are kept as they are, but nothing is sent to them. */
  planning = false;
  music: Music;
  /** Custom boards: applies their buttons and keeps the Undo history. */
  private desk: BoardDesk;
  private schedT: NodeJS.Timeout | null = null;
  private lastMinuteKey = '';

  constructor(private opts: EngineOptions) {
    super();
    this.store = new Store(opts.dataDir);
    this.library = new FixtureLibrary(opts.libraryDir);
    this.updater = new Updater(VERSION, opts.dataDir, {
      isIdle: () => this.isIdle(), flush: () => this.flushSaves(), changed: () => this.emit('updateStatus'), log: m => console.log('[update] ' + m),
    }, opts.updateFeed);
    const saved = this.store.read<Show>('show.json');
    let show: Show;
    try { show = saved ? normalizeShow(saved) : venueShow(); } catch { show = venueShow(); }
    if (opts.outputOverride) show.universes = show.universes.map(u => ({ ...u, outputs: opts.outputOverride! }));
    this.show = show;
    this.mixer = new Mixer(show);
    this.live = this.restoreLive();
    this.desk = this.makeDesk();
    this.planning = opts.planning ?? !!this.store.read<{ planning?: boolean }>('engine.json')?.planning;
    this.music = new Music(opts.audioWorkerUrl ?? null, {
      live: () => this.live.music, settings: () => this.show.music,
      changed: persist => (persist ? this.liveChanged() : this.emit('live', this.live)),
    });
    this.music.restore(this.live.music.source === 'tap' ? this.live.music.bpm : 0, Date.now());
    if (!saved) this.store.write('show.json', show, true);
  }

  // ---------- lifecycle ----------

  start() {
    this.startWorker();
    this.music.configure();
    // the schedule is checked once a second, outside the DMX loop
    this.scheduleTick();
    this.schedT = setInterval(() => this.scheduleTick(), 1000);
    this.updater.start();
    const period = 1000 / this.show.settings.fps;
    let next = Date.now() + period;
    let last = Date.now();
    const loop = () => {
      this.tick();
      this.tickCount++;
      const now = Date.now();
      if (now - last >= 2000) { this.measuredFps = Math.round((this.tickCount * 1000) / (now - last)); this.tickCount = 0; last = now; }
      next += period;
      const wait = next - now;
      if (wait < -period * 5) next = now + period;
      this.timer = setTimeout(loop, Math.max(0, wait));
    };
    this.timer = setTimeout(loop, period);
  }

  async stop() {
    if (this.timer) clearTimeout(this.timer);
    if (this.schedT) clearInterval(this.schedT);
    await this.music.stop();
    this.updater.stop();
    for (const t of this.gameTimers) clearTimeout(t);
    this.flushSaves();
    if (this.worker) {
      const w = this.worker; this.worker = null;
      w.postMessage({ t: 'stop' });
      await new Promise(res => { const t = setTimeout(res, 1500); w.once('exit', () => { clearTimeout(t); res(null); }); });
    }
  }

  private startWorker() {
    const w = new Worker(this.opts.workerUrl, { workerData: { buffer: this.shared } });
    this.worker = w;
    w.on('message', (m: { t: string; outputs: OutputStatus[] }) => { if (m.t === 'status') { this.outputs = m.outputs; } });
    w.on('error', e => { console.error('[output] worker error', e); });
    w.on('exit', code => {
      if (this.worker !== w) return;
      console.error(`[output] worker stopped (${code}); restarting`);
      this.worker = null;
      setTimeout(() => this.startWorker(), 500);
    });
    this.configureOutputs();
  }

  private configureOutputs() {
    this.slots.clear();
    const universes = this.show.universes.slice(0, MAX_UNIVERSES).map((u, i) => { this.slots.set(u.id, i); return { id: u.id, slot: i, outputs: this.planning ? [{ type: 'sim' as const }] : u.outputs, enabled: u.enabled }; });
    this.worker?.postMessage({ t: 'config', cfg: { universes, fps: this.show.settings.fps } });
  }

  // ---------- the frame ----------

  private tick() {
    const now = Date.now();
    if (this.wizard) {
      const vals = this.wizard.values(now);
      const m = new Map<number, number>();
      vals.forEach((v, i) => { const idx = this.wizard!.s.address - 1 + i; if (idx < 512) m.set(idx, v); });
      // wizard owns that light's channels; nothing else should drive them
      const existing = this.mixer.rawOverrides.get(this.wizard.s.universe);
      if (existing) for (const [i, v] of existing) if (!m.has(i)) m.set(i, v);
      this.mixer.rawOverrides.set(this.wizard.s.universe, m);
      if (this.wizard.s.phase === 'ranges' && this.wizard.sweepDone(now)) { this.wizard.finishRanges(now); this.emitWizard(); }
    }
    const beats = this.music.tick(now);
    if (beats.length) this.onBeats(beats);
    if (cueTick(this.show, this.live, now)) this.liveChanged();   // auto-follow cues and finished releases
    const { frames, finished, finishedFx } = this.mixer.compute(this.live, now);
    if (finished.length || finishedFx.length) {
      this.live.scenes = this.live.scenes.filter(s => !finished.includes(s.id) || s.off === undefined);
      if (finishedFx.length) this.live.effects = this.live.effects.filter(fx => !finishedFx.includes(fx.id));
      this.liveChanged();
    }
    this.frames = frames;
    for (const [u, f] of frames) {
      const slot = this.slots.get(u);
      if (slot !== undefined) this.sharedView.set(f, slot * 512);
    }
    this.emit('frame', frames);
  }

  // ---------- persistence ----------

  private restoreLive(): LiveState {
    const saved = this.store.read<LiveState>('live.json');
    const live = { ...emptyLive(), ...(saved ?? {}) };
    const now = Date.now();
    // bring back the last look instantly: scenes that were on are fully on, fading-out ones are gone
    live.scenes = (live.scenes ?? []).filter(s => s.off === undefined && this.mixer.scene(s.id)?.mode !== 'flash').map(s => ({ ...s, on: now - 3600_000 }));
    live.chases = (live.chases ?? []).filter(c => this.show.chases.some(x => x.id === c.id)).map(c => ({ ...c, started: now }));
    // cue lists come back on the cue they were on, with no fade; ones that were fading out are gone
    live.cueLists = (live.cueLists ?? []).filter(c => !c.released && this.show.cueLists?.some(x => x.id === c.id)).map(c => ({ ...c, prev: -1, started: now - 3600_000 }));
    live.highlight = []; live.flashAll = false;
    // music: keep the choices (on, source, pulse, a tapped tempo), not the moment-to-moment readings
    const m = { ...emptyMusicLive(), ...(saved?.music ?? {}) };
    live.music = { ...emptyMusicLive(), on: !!m.on, source: m.source === 'mic' || m.source === 'browser' ? m.source : 'tap', pulse: !!m.pulse, bpm: m.source === 'tap' ? Number(m.bpm) || 0 : 0 };
    live.scheduleHold = !!live.scheduleHold;
    if (live.mode && !this.show.modes.some(x => x.id === live.mode!.id)) live.mode = undefined;
    if (live.console) live.console = { ...live.console, flash: [] };   // a held flash button is never "held" after a restart
    live.board = cleanBoardLive(live.board);
    // a booked lane stays lit after a restart; one-shot flashes are long over
    live.effects = (live.effects ?? []).filter(fx => fx.kind === 'hold' && (fx.duration === 0 || fx.start + fx.duration > now));
    return live;
  }

  private liveChanged() {
    this.emit('live', this.live);
    if (this.saveLiveT) clearTimeout(this.saveLiveT);
    this.saveLiveT = setTimeout(() => { this.saveLiveT = null; this.saveLive(); }, 500);
  }

  private saveLive() { try { this.store.write('live.json', this.live); } catch (e) { console.error('[store] live save failed', e); } }

  private showChanged(outputsToo = false) {
    this.mixer = new Mixer(this.show);
    // drop live references to things that no longer exist
    this.live.scenes = this.live.scenes.filter(s => this.mixer.scene(s.id));
    this.live.chases = this.live.chases.filter(c => this.show.chases.some(x => x.id === c.id));
    this.live.cueLists = (this.live.cueLists ?? []).filter(c => { const l = this.show.cueLists?.find(x => x.id === c.id); return !!l && c.index < l.cues.length; });
    const fixtureIds = new Set(this.show.fixtures.map(f => f.id));
    for (const id of Object.keys(this.live.programmer)) if (!fixtureIds.has(id)) delete this.live.programmer[id];
    if (this.live.console) for (const id of Object.keys(this.live.console.fixtures)) if (!fixtureIds.has(id)) delete this.live.console.fixtures[id];
    this.live.effects = this.live.effects.map(fx => ({ ...fx, fixtureIds: fx.fixtureIds.filter(id => fixtureIds.has(id)) })).filter(fx => fx.fixtureIds.length);
    if (outputsToo) this.configureOutputs();
    this.music?.configure();
    this.emit('show', this.show);
    this.liveChanged();
    if (this.saveShowT) clearTimeout(this.saveShowT);
    this.saveShowT = setTimeout(() => { this.saveShowT = null; this.saveShow(); }, 300);
  }

  private saveShow() { try { this.store.write('show.json', this.show, true); } catch (e) { console.error('[store] show save failed', e); } }

  flushSaves() {
    if (this.saveShowT) { clearTimeout(this.saveShowT); this.saveShowT = null; this.saveShow(); }
    if (this.saveLiveT) { clearTimeout(this.saveLiveT); this.saveLiveT = null; }
    this.saveLive();
  }

  async info(withPorts = false): Promise<EngineInfo> {
    return {
      version: VERSION, update: this.updater.status, host: os.hostname(), uptime: Math.round((Date.now() - this.started) / 1000), fps: this.measuredFps,
      outputs: this.outputs, dataDir: this.opts.dataDir, planning: this.planning, serialPorts: withPorts ? await listSerialPorts() : undefined,
      now: Date.now(), systemTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }

  /** The show as a file to take to another engine, stamped with where and how it was made. */
  exportShow(): Show {
    const offline = this.planning || this.show.universes.every(u => u.outputs.every(o => o.type === 'sim' || o.type === 'none'));
    return { ...this.show, exportInfo: { at: new Date().toISOString(), host: os.hostname(), engineVersion: VERSION, offline } };
  }

  // ---------- custom boards ----------

  private makeDesk(): BoardDesk {
    const e = this;
    return new BoardDesk({
      get show() { return e.show; }, get live() { return e.live; },
      rig: () => e.mixer.rig,
      activeScenes: () => e.live.scenes.filter(s => s.off === undefined && e.mixer.scene(s.id)?.mode !== 'flash').map(s => s.id),
      setScenes: ids => {
        const now = Date.now();
        for (const s of [...e.live.scenes]) if (s.off === undefined && !ids.includes(s.id)) e.release(s.id, now);
        for (const id of ids) { const sc = e.mixer.scene(id); if (sc) e.sceneOn(sc, now); }
      },
      event: (type, lane) => { e.gameEvent(parseGameEvent({ type, lane }, 'board')); },
      saveBoards: cfg => { e.show = normalizeShow({ ...e.show, boards: cfg }); e.showChanged(); },
    });
  }

  // ---------- commands ----------

  private sceneOn(scene: Scene, now: number) {
    if (scene.mode === 'exclusive') {
      for (const s of this.live.scenes) {
        const other = this.mixer.scene(s.id);
        if (s.id !== scene.id && other?.mode === 'exclusive' && (other.bank ?? '') === (scene.bank ?? '') && s.off === undefined) this.release(s.id, now);
      }
    }
    const existing = this.live.scenes.find(s => s.id === scene.id);
    if (existing && existing.off === undefined) return;
    if (existing) this.live.scenes = this.live.scenes.filter(s => s !== existing);
    this.live.scenes.push({ id: scene.id, on: now, seq: ++this.live.seqCounter });
  }

  private release(id: string, now: number) {
    const s = this.live.scenes.find(x => x.id === id && x.off === undefined);
    if (!s) return;
    const sc = this.mixer.scene(id);
    s.offFrom = sceneLevel(s, sc, now);
    s.off = now;
    if (sc?.mode === 'flash' || !sc?.fadeOut) this.live.scenes = this.live.scenes.filter(x => x !== s);
  }

  private startChase(id: string, now: number) {
    if (this.live.chases.some(c => c.id === id) || !this.show.chases.some(c => c.id === id)) return;
    this.live.chases.push({ id, started: now, seq: ++this.live.seqCounter, speed: 1, beats: 0, beatStep: 0 });
  }

  // ---------- music sync ----------

  /** Beats just happened: move beat-synced chases on. */
  private onBeats(beats: number[]) {
    for (const t of beats) {
      for (const rc of this.live.chases) {
        const ch = this.show.chases.find(c => c.id === rc.id);
        if (ch?.sync !== 'beat') continue;
        rc.beats = (rc.beats ?? 0) + 1;
        if (rc.beats % Math.max(1, ch.beatsPerStep ?? 1) === 0) { rc.beatStep = (rc.beatStep ?? 0) + 1; rc.beatAt = t; }
      }
    }
    // tell screens (beat light on the phone), but don't write live.json on every beat
    this.emit('live', this.live);
  }

  // ---------- modes and schedule ----------

  /** Switch the venue to a mode (Open, Party, Closed...). */
  applyMode(id: string, by: ModeLive['by'], now = Date.now()) {
    const m = this.show.modes.find(x => x.id === id);
    if (!m) throw new Error('No such mode');
    const L = this.live;
    if (m.clearOthers) {
      for (const s of [...L.scenes]) if (!m.scenes.includes(s.id)) this.release(s.id, now);
      L.chases = L.chases.filter(c => m.chases.includes(c.id));
    }
    for (const sid of m.scenes) { const sc = this.mixer.scene(sid); if (sc) this.sceneOn(sc, now); }
    for (const cid of m.chases) this.startChase(cid, now);
    if (m.master !== undefined) L.master = m.master;
    L.blackout = !!m.blackout;
    if (m.music === 'on') L.music.on = true;
    if (m.music === 'off') L.music.on = false;
    L.mode = { id: m.id, since: now, by };
    this.music.configure();
    this.liveChanged();
  }

  /** Once a second: fire schedule events whose minute has come. */
  scheduleTick(now = Date.now()) {
    const s = this.show.schedule;
    const p = localParts(now, s.timezone);
    const key = `${s.timezone} ${p.date} ${p.minutes}`;
    if (key === this.lastMinuteKey) return;
    const first = !this.lastMinuteKey;
    this.lastMinuteKey = key;
    if (!s.enabled || this.live.scheduleHold) return;
    if (first) { this.catchUp(now, false); return; }
    const evs = eventsAt(s, this.show.modes, p);
    if (evs.length) this.applyMode(evs[evs.length - 1].modeId, 'schedule', now);
  }

  /**
   * After a restart (or when the schedule is turned on / resumed): put the venue in the mode the
   * schedule says it should be in now. Without `force`, a mode someone picked after the last
   * scheduled change is kept.
   */
  catchUp(now: number, force: boolean) {
    const s = this.show.schedule;
    if (!s.enabled) return;
    const o = lastOccurrence(s, this.show.modes, now);
    if (!o) return;
    const cur = this.live.mode;
    if (!force && cur && cur.since >= o.at - 60_000) return;
    this.applyMode(o.event.modeId, force ? 'schedule' : 'startup', now);
  }

  /** Nothing is lit by piDMX right now (or Blackout is on): a safe moment to install an update. */
  isIdle(): boolean {
    const L = this.live;
    if (L.blackout) return true;
    if (L.board && (L.board.party.on || Object.values(L.board.zones).some(z => z.status && z.status !== 'dark' || z.color))) return false;
    const board = L.console && (Object.values(L.console.fixtures).some(f => f.level > 0) || Object.values(L.console.groups).some(g => g.level > 0) || L.console.flash.length > 0);
    return !this.wizard && !L.scenes.length && !L.chases.length && !(L.cueLists ?? []).some(c => !c.released) && !board
      && !Object.keys(L.programmer).length && !L.flashAll && !L.highlight.length && !Object.keys(L.groupOverrides).length;
  }

  isOn(id: string) { return this.live.scenes.some(s => s.id === id && s.off === undefined); }

  async apply(cmd: Command): Promise<unknown> {
    const now = Date.now();
    const L = this.live;
    switch (cmd.op) {
      case 'scene.toggle': { const sc = this.mixer.scene(cmd.id); if (!sc) throw new Error('No such scene'); this.isOn(cmd.id) ? this.release(cmd.id, now) : this.sceneOn(sc, now); break; }
      case 'scene.on': { const sc = this.mixer.scene(cmd.id); if (sc) this.sceneOn(sc, now); break; }
      case 'scene.off': this.release(cmd.id, now); break;
      case 'scene.flash': { const sc = this.mixer.scene(cmd.id); if (!sc) break; if (cmd.down) this.sceneOn(sc, now); else this.release(cmd.id, now); break; }
      case 'scenes.clear': for (const s of [...L.scenes]) this.release(s.id, now); L.chases = []; for (const c of [...(L.cueLists ?? [])]) cueRelease(this.show, L, c.id, now); break;
      case 'cue.go': if (!cueGo(this.show, L, cmd.id, now)) throw new Error('No next cue'); break;
      case 'cue.back': cueBack(this.show, L, cmd.id, now); break;
      case 'cue.goto': if (!cueGoto(this.show, L, cmd.id, cmd.index, now)) throw new Error('No such cue'); break;
      case 'cue.release': cueRelease(this.show, L, cmd.id, now); break;
      case 'chase.toggle': {
        if (L.chases.some(c => c.id === cmd.id)) L.chases = L.chases.filter(c => c.id !== cmd.id);
        else this.startChase(cmd.id, now);
        break;
      }
      case 'chase.tap': {
        const t = (this.taps.get(cmd.id) ?? []).filter(x => now - x < 2500); t.push(now); this.taps.set(cmd.id, t.slice(-5));
        const rc = L.chases.find(c => c.id === cmd.id);
        if (rc && t.length >= 2) { const iv = (t[t.length - 1] - t[0]) / (t.length - 1); rc.bpm = Math.round(60000 / iv); rc.started = now; }
        break;
      }
      case 'chase.speed': { const rc = L.chases.find(c => c.id === cmd.id); if (rc) rc.speed = Math.max(0.25, Math.min(4, cmd.speed)); break; }
      case 'console.level': case 'console.color': case 'console.flash': case 'console.solo': case 'console.clear': {
        const con = (L.console ??= { fixtures: {}, groups: {}, flash: [] });
        const exists = cmd.op === 'console.clear' || (cmd.op === 'console.solo' && !cmd.id) ||
          (cmd.kind === 'group' ? this.show.groups.some(g => g.id === cmd.id) : this.show.fixtures.some(f => f.id === cmd.id));
        if (!exists) throw new Error('No such light or group');
        const key = cmd.op !== 'console.clear' && cmd.id ? (cmd.kind === 'group' ? 'g:' : 'f:') + cmd.id : '';
        const map = cmd.op !== 'console.clear' && cmd.kind === 'group' ? con.groups : con.fixtures;
        if (cmd.op === 'console.level') map[cmd.id] = { ...map[cmd.id], level: clamp01(cmd.value) };
        else if (cmd.op === 'console.color') { if (!/^#[0-9a-f]{6}$/i.test(cmd.color)) throw new Error('Bad colour'); map[cmd.id] = { level: map[cmd.id]?.level ?? 0, color: cmd.color }; }
        else if (cmd.op === 'console.flash') con.flash = cmd.down ? [...new Set([...con.flash, key])] : con.flash.filter(k => k !== key);
        else if (cmd.op === 'console.solo') con.solo = key && con.solo !== key ? key : undefined;
        else L.console = { fixtures: {}, groups: {}, flash: [] };
        break;
      }
      case 'console.record': {
        const values = this.mixer.layouts.flatMap(lay => Object.entries(this.mixer.consoleValues(L, lay) ?? {}).map(([channel, value]) => ({ fixtureId: lay.fixture.id, channel, value })));
        if (!values.length) throw new Error('Nothing is up on the board: raise a fader first.');
        const scene: Scene = { id: 's-' + Math.random().toString(36).slice(2, 9), name: cmd.name || 'Board look', values, fadeIn: this.show.settings.defaultFade, fadeOut: this.show.settings.defaultFade, mode: 'exclusive', bank: 'look', color: cmd.color ?? '#ffb347' };
        this.show.scenes.push(scene);
        this.showChanged();
        return scene;
      }
      case 'board.zone': case 'board.release': case 'board.lane': case 'board.time': case 'board.party': case 'board.tap': case 'board.hit': case 'board.focus':
      case 'board.duel': case 'board.countdown': case 'board.guard': case 'board.event': case 'board.recall': case 'board.record': case 'board.undo': {
        const r = this.desk.apply(cmd as BoardCommand, now);
        if (cmd.op === 'board.tap' && L.music.on) this.music.tap(now);
        this.liveChanged();
        return r;
      }
      case 'master': L.master = clamp01(cmd.value); break;
      case 'group.level': L.groupLevels[cmd.id] = clamp01(cmd.value); break;
      case 'group.override': if (cmd.value) L.groupOverrides[cmd.id] = { ...L.groupOverrides[cmd.id], ...cmd.value }; else delete L.groupOverrides[cmd.id]; break;
      case 'overrides.clear': L.groupOverrides = {}; break;
      case 'blackout': L.blackout = !!cmd.on; break;
      case 'flashAll': L.flashAll = !!cmd.on; break;
      case 'game.event': return this.gameEvent(parseGameEvent(cmd.event, 'test panel'));
      case 'game.clear': L.effects = cmd.lane ? L.effects.filter(fx => fx.lane !== cmd.lane) : []; break;
      case 'music.set': {
        const M = L.music;
        if (cmd.source && cmd.source !== M.source) {
          M.source = cmd.source === 'mic' || cmd.source === 'browser' ? cmd.source : 'tap';
          M.listening = false; M.status = ''; M.level = 0; M.confidence = 0;
          if (M.source !== 'tap') { this.music.clock.stop(); M.bpm = 0; }
        }
        if (typeof cmd.on === 'boolean') M.on = cmd.on;
        if (typeof cmd.pulse === 'boolean') M.pulse = cmd.pulse;
        if (typeof cmd.bpm === 'number' && cmd.bpm > 0) this.music.setBpm(Math.max(30, Math.min(300, cmd.bpm)), now);
        this.music.configure();
        break;
      }
      case 'music.tap': this.music.tap(now); break;
      case 'music.resync':
        this.music.resync(now);
        for (const rc of L.chases) { rc.beats = 0; }
        break;
      case 'music.scale': this.music.scale(cmd.factor === 2 ? 2 : 0.5); break;
      case 'music.feed': this.music.feed(cmd, now, true); return undefined;   // no save, the music module tells screens
      case 'music.devices': return listAudioInputs();
      case 'mode.apply': this.applyMode(cmd.id, 'manual', now); return undefined;
      case 'schedule.hold': L.scheduleHold = !!cmd.on; break;
      case 'schedule.resume': L.scheduleHold = false; if (this.show.schedule.enabled) this.catchUp(now, true); break;
      case 'programmer.set':
        for (const id of cmd.fixtureIds) {
          const lay = this.mixer.layout(id); if (!lay) continue;
          const p = (L.programmer[id] ??= {});
          for (const [ch, v] of Object.entries(cmd.values)) if (lay.channels.some(c => c.name === ch)) p[ch] = Math.max(0, Math.min(255, Math.round(v)));
        }
        break;
      case 'programmer.clear': if (cmd.fixtureIds) for (const id of cmd.fixtureIds) delete L.programmer[id]; else L.programmer = {}; break;
      case 'programmer.record': {
        const values = Object.entries(L.programmer).flatMap(([fixtureId, chans]) => Object.entries(chans).map(([channel, value]) => ({ fixtureId, channel, value })));
        if (!values.length) throw new Error('The programmer is empty: set some lights first.');
        let scene = cmd.sceneId ? this.show.scenes.find(s => s.id === cmd.sceneId) : undefined;
        if (scene) {
          const merged = cmd.merge ? new Map(scene.values.map(v => [v.fixtureId + '\0' + v.channel, v])) : new Map();
          for (const v of values) merged.set(v.fixtureId + '\0' + v.channel, v);
          scene.values = [...merged.values()];
          Object.assign(scene, pick(cmd, ['name', 'color', 'fadeIn', 'fadeOut', 'mode', 'bank']));
        } else {
          scene = { id: 's-' + Math.random().toString(36).slice(2, 9), name: cmd.name || 'Scene', values, fadeIn: cmd.fadeIn ?? this.show.settings.defaultFade, fadeOut: cmd.fadeOut ?? this.show.settings.defaultFade, mode: cmd.mode ?? 'toggle', bank: cmd.bank, color: cmd.color ?? '#ffb347' };
          this.show.scenes.push(scene);
        }
        this.showChanged();
        return scene;
      }
      case 'highlight': L.highlight = cmd.fixtureIds; break;
      case 'raw.set': {
        const m = this.mixer.rawOverrides.get(cmd.universe) ?? new Map<number, number>();
        m.set(cmd.channel - 1, Math.max(0, Math.min(255, Math.round(cmd.value))));
        this.mixer.rawOverrides.set(cmd.universe, m);
        break;
      }
      case 'raw.clear': if (cmd.universe) this.mixer.rawOverrides.delete(cmd.universe); else this.mixer.rawOverrides.clear(); break;
      case 'show.set': {
        const k = cmd.key as ShowKey;
        const wasOn = this.show.schedule.enabled;
        const next = normalizeShow({ ...this.show, [k]: cmd.value });
        this.show = next;
        this.showChanged(k === 'universes' || k === 'settings');
        // turning the schedule on puts the venue in the mode it should be in right now
        if (k === 'schedule' && !wasOn && this.show.schedule.enabled && !L.scheduleHold) { this.lastMinuteKey = ''; this.catchUp(now, true); }
        if (k === 'fixtures') return checkPatch(this.mixer.reg, this.show.fixtures);
        break;
      }
      case 'show.replace': this.show = normalizeShow(cmd.show); this.live = emptyLive(); this.mixer.rawOverrides.clear(); this.showChanged(true); break;
      case 'show.reset': this.show = cmd.template === 'venue' ? venueShow() : emptyShow(); this.live = emptyLive(); this.showChanged(true); break;
      case 'output.restart': this.configureOutputs(); break;
      // ----- plan away from the venue -----
      case 'show.check': return checkIncomingShow(normalizeShow(cmd.show), this.show, { keepOutputs: cmd.keepOutputs });
      case 'show.import': {
        const incoming = normalizeShow(cmd.show);
        const check = checkIncomingShow(incoming, this.show, { keepOutputs: cmd.keepOutputs });
        this.show = normalizeShow(mergeIncomingShow(incoming, this.show, { keepOutputs: cmd.keepOutputs, keepPatch: cmd.keepPatch }));
        this.live = emptyLive(); this.mixer.rawOverrides.clear();
        this.showChanged(true);
        return check;
      }
      case 'plan.set':
        this.planning = !!cmd.on;
        try { this.store.write('engine.json', { planning: this.planning }); } catch (e) { console.error('[store] engine settings save failed', e); }
        this.configureOutputs();
        this.emit('info-changed');
        break;
      // ----- "What is this light?" wizard -----
      case 'wizard.start':
        this.wizard = new WizardSession({ universe: cmd.universe, address: cmd.address ?? 1, channels: cmd.channels }, now);
        break;
      case 'wizard.answer': this.wizard?.answer(cmd.answer, cmd.description, now); break;
      case 'wizard.mark': this.wizard?.markChange(cmd.label, now); break;
      case 'wizard.renameMarker': this.wizard?.renameMarker(cmd.index, cmd.label); break;
      case 'wizard.finishRanges': this.wizard?.finishRanges(now); break;
      case 'wizard.lightBack': this.wizard?.lightIsBack(now); break;
      case 'wizard.replay': this.wizard?.replay(now); break;
      case 'wizard.hold': this.wizard?.hold(cmd.value); break;
      case 'wizard.footprint': this.wizard?.confirmFootprint(cmd.channels); break;
      case 'wizard.stop': this.wizard?.stop(); break;
      case 'wizard.resume': this.wizard?.resume(now); break;
      case 'wizard.save': {
        if (!this.wizard) throw new Error('No wizard running');
        const id = 'wiz-' + Math.random().toString(36).slice(2, 9);
        const profile = this.wizard.toProfile({ id, model: cmd.model || 'Learned light', manufacturer: cmd.manufacturer, shape: (cmd.shape as any) || 'par' });
        this.show.profiles.push(profile);
        this.endWizard();
        this.showChanged();
        return profile;
      }
      case 'wizard.cancel': this.endWizard(); break;
      case 'update.check': return this.updater.check();
      case 'update.download': await this.updater.download(); return this.updater.status;
      case 'update.install': await this.updater.install(cmd.when === 'idle' ? 'idle' : 'now'); return this.updater.status;
      case 'update.cancel': this.updater.cancel(); return this.updater.status;
      case 'update.rollback': this.updater.rollback(); return this.updater.status;
      case 'update.settings': this.updater.settings(cmd); return this.updater.status;
      case 'ofl.fetch': {
        const key = String(cmd.key).trim().replace(/^https?:\/\/open-fixture-library\.org\//, '').replace(/\.json$/, '');
        if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(key)) throw new Error('Use the form manufacturer/fixture, e.g. chauvet-dj/slimpar-64');
        // the offline copy first: works at the venue with no internet
        const offline = this.library.has(key) ? this.library.profile(key) : null;
        if (offline) {
          this.show.profiles = [...this.show.profiles.filter(p => p.id !== offline.id), offline];
          this.showChanged();
          return offline;
        }
        let json: unknown = null, why = '';
        for (const url of [oflUrl(key), oflRawUrl(key)]) {
          try { const res = await fetch(url, { signal: AbortSignal.timeout(10_000) }); if (res.ok) { json = await res.json(); break; } why = `answered ${res.status}`; }
          catch (e) { why = (e as Error).message; }
        }
        if (!json) throw new Error(`Could not download ${key} from the Open Fixture Library (${why}). Is the engine online? You can also import the .json file.`);
        const profile = fromOfl(json as any, { key });
        this.show.profiles = [...this.show.profiles.filter(p => p.id !== profile.id), profile];
        this.showChanged();
        return profile;
      }
      case 'library.search': return { info: this.library.info(), results: this.library.search(cmd.query ?? '') };
      default: throw new Error('Unknown command');
    }
    if (cmd.op.startsWith('wizard.')) this.emitWizard();
    this.liveChanged();
    return undefined;
  }

  // ---------- game-aware lighting ----------

  /** A scoring or booking system says something happened. Returns what piDMX did, for the log. */
  gameEvent(ev: GameEvent): GameLogEntry {
    const now = Date.now();
    this.desk.gameEvent(ev.type, ev.lane, now);
    const L = this.live;
    const cfg = this.show.game;
    const entry: GameLogEntry = { at: now, event: ev, did: [] };
    if (!cfg.enabled) entry.note = 'Game lighting is switched off, so nothing happened.';
    const matches = matchRules(cfg, ev, this.show.groups);
    if (cfg.enabled && ev.lane && !cfg.lanes.some(l => l.lane === ev.lane) && !matches.length) entry.note = `Lane ${ev.lane} has no lights set up on the Game lighting tab.`;
    for (const { rule, lane, fixtureIds } of matches) {
      const e = rule.effect;
      const where = lane ? `lane ${lane}` : 'the venue';
      switch (e.kind) {
        case 'release': {
          const ids = new Set(fixtureIds);
          L.effects = L.effects.map(fx => (fx.kind === 'hold' ? { ...fx, fixtureIds: fx.fixtureIds.filter(id => !ids.has(id)) } : fx)).filter(fx => fx.fixtureIds.length);
          entry.did.push(`Back to normal on ${where}.`);
          break;
        }
        case 'scene': {
          const sc = e.sceneId ? this.mixer.scene(e.sceneId) : undefined;
          if (!sc) { entry.did.push('Skipped: the scene for this rule was deleted.'); break; }
          this.sceneOn(sc, now);
          const secs = e.duration || (sc.mode === 'flash' ? 1.5 : 0);
          if (secs) this.later(secs, () => { this.release(sc.id, Date.now()); this.liveChanged(); });
          entry.did.push(`Scene "${sc.name}"${secs ? ` for ${secs}s` : ''}.`);
          break;
        }
        case 'chase': {
          const ch = this.show.chases.find(c => c.id === e.chaseId);
          if (!ch) { entry.did.push('Skipped: the chase for this rule was deleted.'); break; }
          if (!L.chases.some(c => c.id === ch.id)) L.chases.push({ id: ch.id, started: now, seq: ++L.seqCounter, speed: 1 });
          if (e.duration) this.later(e.duration, () => { this.live.chases = this.live.chases.filter(c => c.id !== ch.id); this.liveChanged(); });
          entry.did.push(`Chase "${ch.name}"${e.duration ? ` for ${e.duration}s` : ''}.`);
          break;
        }
        default: {
          const fx = makeEffect(rule, fixtureIds, lane, now, ++L.seqCounter);
          if (!fx) { entry.did.push(`Skipped: no lights for this rule on ${where}.`); break; }
          if (fx.kind === 'hold') {
            // a new hold replaces an older one on the same lights
            const ids = new Set(fixtureIds);
            L.effects = L.effects.map(x => (x.kind === 'hold' ? { ...x, fixtureIds: x.fixtureIds.filter(id => !ids.has(id)) } : x)).filter(x => x.fixtureIds.length);
          }
          L.effects.push(fx);
          if (L.effects.length > 200) L.effects = L.effects.slice(-200);
          entry.did.push(describeRule(rule, this.show.groups, this.show.scenes, this.show.chases).replace(/^[^:]*: /, '').replace('that lane', where));
        }
      }
    }
    this.gameLog.push(entry);
    if (this.gameLog.length > 60) this.gameLog = this.gameLog.slice(-60);
    this.emit('gameEvent', entry);
    this.liveChanged();
    return entry;
  }

  private later(seconds: number, fn: () => void) {
    const t = setTimeout(() => { this.gameTimers.delete(t); fn(); }, seconds * 1000);
    this.gameTimers.add(t);
  }

  private endWizard() {
    if (this.wizard) this.mixer.rawOverrides.delete(this.wizard.s.universe);
    this.wizard = null;
    this.emitWizard();
  }

  emitWizard() { this.emit('wizard', this.wizardView()); }

  wizardView() {
    const w = this.wizard; if (!w) return null;
    const now = Date.now();
    return { ...structuredClone(w.s), summary: w.summary(), value: w.currentValue(now), sweepStep: w.sweepStep(now) };
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number(v) || 0));
function pick<T extends object, K extends keyof T>(o: T, keys: K[]): Partial<T> {
  const out: Partial<T> = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}
