// A small piDMX engine inside the page, so boards can be tried with no Pi and no lights.
// It uses the same mixer and the same board logic as the real engine; only the network and hardware are missing.

import { BoardDesk, cleanBoardLive, cueBack, cueGo, cueTick, emptyLive, makeEffect, matchRules, Mixer, normalizeShow, sceneLevel, type BoardCommand, type Command, type LiveState, type Show, type ShowKey } from '@pidmx/core';
import type { BoardLink } from '../link.js';

const KEY = 'pidmx-boards-demo-v1';

export class DemoEngine implements BoardLink {
  show: Show; live: LiveState; frames = new Map<number, Uint8Array>(); connected = true;
  private mixer: Mixer; private desk: BoardDesk;
  private subs = new Map<string, ((a?: any) => void)[]>();
  private saveT = 0;

  constructor(show: Show, firstScene: string) {
    this.show = show; this.live = emptyLive();
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (s) {
        this.show = normalizeShow({ ...show, boards: s.boards, scenes: s.scenes ?? show.scenes });
        this.live.board = cleanBoardLive(s.board); this.live.master = typeof s.master === 'number' ? s.master : 1;
        for (const id of s.on ?? []) this.live.scenes.push({ id, on: Date.now() - 1e7, seq: ++this.live.seqCounter });
      }
    } catch { /* first visit, or a private window */ }
    this.mixer = new Mixer(this.show);
    this.live.scenes = this.live.scenes.filter(s => this.mixer.scene(s.id));
    const e = this;
    this.desk = new BoardDesk({
      get show() { return e.show; }, get live() { return e.live; }, rig: () => e.mixer.rig,
      activeScenes: () => e.live.scenes.filter(s => s.off === undefined).map(s => s.id),
      setScenes: ids => { for (const s of [...e.live.scenes]) if (s.off === undefined && !ids.includes(s.id)) e.release(s.id); ids.forEach(i => e.sceneOn(i)); },
      event: (type, lane) => { const now = Date.now(); e.desk.gameEvent(type, lane, now); for (const m of matchRules(e.show.game, { type, lane }, e.show.groups)) { const fx = makeEffect(m.rule, m.fixtureIds, m.lane, now, ++e.live.seqCounter); if (fx) e.live.effects.push(fx); } },
      saveBoards: b => e.setShow({ ...e.show, boards: b }),
    });
    if (!localStorageHas()) this.sceneOn(firstScene);
    this.tick();
  }
  /** Nothing saved yet: the page may set up a lively starting state. */
  static get fresh() { return !localStorageHas(); }

  engineNow() { return Date.now(); }
  on(ev: string, fn: (a?: any) => void) { this.subs.set(ev, [...(this.subs.get(ev) ?? []), fn]); }
  private emit(ev: string, a?: unknown) { this.subs.get(ev)?.forEach(f => f(a)); }
  fire(c: Command) { this.cmd(c).catch(e => this.emit('toast', (e as Error).message)); }

  tick() {
    const now = Date.now();
    cueTick(this.show, this.live, now);
    const { frames, finished, finishedFx } = this.mixer.compute(this.live, now);
    if (finished.length) this.live.scenes = this.live.scenes.filter(s => !finished.includes(s.id) || s.off === undefined);
    if (finishedFx.length) this.live.effects = this.live.effects.filter(f => !finishedFx.includes(f.id));
    this.frames = frames;
  }

  private setShow(s: Show) { this.show = normalizeShow(s); this.mixer = new Mixer(this.show); this.emit('show', this.show); this.save(); }
  private save() {
    clearTimeout(this.saveT);
    this.saveT = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ boards: this.show.boards, scenes: this.show.scenes, board: this.live.board, master: this.live.master, on: this.live.scenes.filter(s => s.off === undefined).map(s => s.id) })); } catch { /* private window */ } }, 400);
  }
  private sceneOn(id: string) {
    const sc = this.mixer.scene(id); if (!sc) return;
    const cur = this.live.scenes.find(s => s.id === id); if (cur && cur.off === undefined) return;
    if (sc.mode === 'exclusive') for (const s of [...this.live.scenes]) { const o = this.mixer.scene(s.id); if (s.id !== id && s.off === undefined && o?.mode === 'exclusive' && (o.bank ?? '') === (sc.bank ?? '')) this.release(s.id); }
    this.live.scenes = this.live.scenes.filter(s => s !== cur);
    this.live.scenes.push({ id, on: Date.now(), seq: ++this.live.seqCounter });
  }
  private release(id: string) { const s = this.live.scenes.find(v => v.id === id && v.off === undefined); if (!s) return; s.offFrom = sceneLevel(s, this.mixer.scene(id), Date.now()); s.off = Date.now(); }

  async cmd<T = unknown>(c: Command): Promise<T> {
    const L = this.live, now = Date.now(); let r: unknown;
    if (c.op.startsWith('board.')) r = this.desk.apply(c as BoardCommand, now);
    else switch (c.op) {
      case 'scene.toggle': L.scenes.some(s => s.id === c.id && s.off === undefined) ? this.release(c.id) : this.sceneOn(c.id); break;
      case 'master': L.master = Math.max(0, Math.min(1, c.value)); break;
      case 'blackout': L.blackout = c.on; break;
      case 'cue.go': cueGo(this.show, L, c.id, now); break;
      case 'cue.back': cueBack(this.show, L, c.id, now); break;
      case 'programmer.set': for (const id of c.fixtureIds) { const l = this.mixer.layout(id); for (const [k, v] of Object.entries(c.values)) if (l?.channels.some(x => x.name === k)) (L.programmer[id] ??= {})[k] = v; } break;
      case 'programmer.clear': L.programmer = {}; break;
      case 'programmer.record': {
        const values = Object.entries(L.programmer).flatMap(([fixtureId, ch]) => Object.entries(ch).map(([channel, value]) => ({ fixtureId, channel, value })));
        if (!values.length) throw new Error('Set some lights first');
        const sc = { id: 's-' + now.toString(36), name: c.name, values, fadeIn: 2, fadeOut: 2, mode: c.mode ?? 'exclusive' as const, bank: c.bank, color: c.color ?? '#ffd9a0' };
        this.setShow({ ...this.show, scenes: [...this.show.scenes, sc] }); this.sceneOn(sc.id); r = sc; break;
      }
      case 'show.set': this.setShow({ ...this.show, [c.key as ShowKey]: c.value }); break;
      default: throw new Error('That needs the real piDMX');
    }
    this.save(); this.emit('live', L);
    return r as T;
  }
  static reset() { try { localStorage.removeItem(KEY); } catch { /* private window */ } }
}
function localStorageHas() { try { return !!localStorage.getItem(KEY); } catch { return false; } }
