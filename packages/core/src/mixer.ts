// The output mixer (spec 5.7). For every channel, every frame:
// 1 fixture defaults, 2 scenes/chases (intensity HTP, everything else LTP, with fades),
// 3 phone live overrides per group, 4 group faders + grand master (intensity only),
// 5 programmer, 6 highlight / flash-all, 7 blackout, 8 raw test overrides.
// Fixtures with no dimmer channel (cheap 3ch RGB) get a "virtual dimmer":
// the master and group faders scale their colour channels instead.

import { pulseFactor } from './beat.js';
import { colorToChannelValues, isColor, rgbToHex } from './color.js';
import { BoardRuntime, boardRig, defaultBoards, effectChannel } from './boards.js';
import { effectLook } from './game.js';
import { ProfileRegistry } from './profiles.js';
import { diffusionChannel, diffusionToDmx } from './diffusion.js';
import type { ActiveScene, ChannelDef, ChannelType, LiveState, MusicLive, PatchedFixture, RunningChase, RunningCueList, Scene, Show } from './types.js';

export interface FixtureLayout {
  fixture: PatchedFixture;
  universe: number;
  channels: { name: string; def: ChannelDef; index: number /* 0-based DMX slot */ }[];
  hasDimmer: boolean;
  groups: string[];
}

interface LayerValue { v: number; l: number }
interface Layer { seq: number; level: number; values: Map<string, LayerValue> }

const key = (fixtureId: string, channel: string) => fixtureId + '\u0000' + channel;

const HTP_TYPES: ReadonlySet<ChannelType> = new Set(['intensity']);
const BLACKOUT_TYPES = (t: ChannelType) => t === 'intensity' || isColor(t) || t === 'generic' || t === 'strobe' || t === 'program' || t === 'fog';

export function emptyMusicLive(): MusicLive {
  return { on: false, source: 'tap', bpm: 0, lastBeat: 0, beats: 0, confidence: 0, level: 0, pulse: false, listening: false, status: '' };
}

export function emptyLive(): LiveState {
  return { scenes: [], chases: [], cueLists: [], master: 1, groupLevels: {}, blackout: false, flashAll: false, groupOverrides: {}, programmer: {}, highlight: [], effects: [], seqCounter: 0, music: emptyMusicLive(), scheduleHold: false };
}

export function sceneLevel(s: ActiveScene, scene: Scene | undefined, now: number): number {
  const fadeIn = scene && scene.mode !== 'flash' ? scene.fadeIn * 1000 : 0;
  const fadeOut = scene && scene.mode !== 'flash' ? scene.fadeOut * 1000 : 0;
  const up = fadeIn > 0 ? Math.min(1, Math.max(0, (now - s.on) / fadeIn)) : 1;
  if (s.off === undefined) return up;
  const from = s.offFrom ?? up;
  if (fadeOut <= 0) return 0;
  return Math.max(0, from * (1 - (now - s.off) / fadeOut));
}

/** Values part-way from look a to look b (p = 0..1). Channels only in a fade out, channels only in b fade in. */
function crossfade(a: Map<string, number>, b: Map<string, number>, p: number): Map<string, LayerValue> {
  const values = new Map<string, LayerValue>();
  for (const [k, v] of b) { const pv = a.get(k); values.set(k, pv === undefined ? { v, l: p } : { v: pv + (v - pv) * p, l: 1 }); }
  for (const [k, v] of a) if (!b.has(k)) values.set(k, { v, l: 1 - p });
  return values;
}

export class Mixer {
  readonly reg: ProfileRegistry;
  readonly layouts: FixtureLayout[] = [];
  private byId = new Map<string, FixtureLayout>();
  private sceneMaps = new Map<string, Map<string, number>>();
  private scenes = new Map<string, Scene>();
  readonly universes: number[];
  /** Raw per-universe test values (channel test page, wizard). index 0-511 -> value */
  rawOverrides = new Map<number, Map<number, number>>();
  /** Custom boards: what they can control, and what they are doing. */
  readonly rig: ReturnType<typeof boardRig>;
  private board: BoardRuntime;

  constructor(readonly show: Show) {
    this.reg = new ProfileRegistry(show.profiles);
    const groupsOf = new Map<string, string[]>();
    for (const g of show.groups) for (const id of g.fixtureIds) groupsOf.set(id, [...(groupsOf.get(id) ?? []), g.id]);
    for (const f of show.fixtures) {
      const p = this.reg.get(f.profileId);
      const m = p?.modes.find(x => x.name === f.mode);
      if (!p || !m) continue;
      const channels: FixtureLayout['channels'] = [];
      m.channels.forEach((name, i) => {
        if (!name) return;
        const def = p.channels[name] ?? { name, type: 'generic' as const };
        const index = f.address - 1 + i;
        if (index < 0 || index > 511) return;
        channels.push({ name, def, index });
      });
      // a softness setting on a light with a real frost/zoom channel becomes that channel's resting value
      if (f.diffusion !== undefined) {
        const dc = diffusionChannel(channels);
        if (dc) dc.def = { ...dc.def, default: diffusionToDmx(f.diffusion) };
      }
      const layout = { fixture: f, universe: f.universe, channels, hasDimmer: channels.some(c => c.def.type === 'intensity'), groups: groupsOf.get(f.id) ?? [] };
      this.layouts.push(layout);
      this.byId.set(f.id, layout);
    }
    for (const s of show.scenes) {
      this.scenes.set(s.id, s);
      const m = new Map<string, number>();
      for (const v of s.values) m.set(key(v.fixtureId, v.channel), v.value);
      this.sceneMaps.set(s.id, m);
    }
    const us = new Set<number>(show.universes.map(u => u.id));
    for (const l of this.layouts) us.add(l.universe);
    this.universes = [...us].sort((a, b) => a - b);
    this.rig = boardRig(show, this.reg.all());
    this.board = new BoardRuntime(this.rig, show.boards ?? defaultBoards(this.rig));
  }

  layout(id: string) { return this.byId.get(id); }

  /** The control board's level and colour for one light: its own fader, or a group fader it is in, whichever is higher. Flash = full. */
  consoleFor(live: LiveState, L: FixtureLayout): { level: number; color: string } | null {
    const con = live.console;
    if (!con) return null;
    const flash = con.flash ?? [];
    let level = 0, color: string | undefined;
    const take = (f: { level: number; color?: string } | undefined, flashKey: string) => {
      const lv = flash.includes(flashKey) ? 1 : f?.level ?? 0;
      if (lv > level) { level = lv; color = f?.color; }
    };
    take(con.fixtures?.[L.fixture.id], 'f:' + L.fixture.id);
    for (const g of L.groups) take(con.groups?.[g], 'g:' + g);
    return level > 0 ? { level, color: color ?? '#ffffff' } : null;
  }

  /** Is this light shown while something is soloed? */
  private inSolo(live: LiveState, L: FixtureLayout): boolean {
    const solo = live.console?.solo;
    if (!solo) return true;
    return solo === 'f:' + L.fixture.id || L.groups.some(g => solo === 'g:' + g);
  }

  /** Channel values for the control board's look on a light (for "Save board as scene"). */
  consoleValues(live: LiveState, L: FixtureLayout): Record<string, number> | null {
    const c = this.consoleFor(live, L);
    if (!c) return null;
    const vals = colorToChannelValues(c.color, L.channels.map(x => ({ name: x.name, type: x.def.type })));
    for (const ch of L.channels) {
      if (ch.def.type === 'intensity') vals[ch.name] = Math.round(c.level * 255);
      else if (!L.hasDimmer && ch.name in vals) vals[ch.name] = Math.round(vals[ch.name] * c.level);
    }
    return vals;
  }
  scene(id: string) { return this.scenes.get(id); }

  private chaseLayer(rc: RunningChase, now: number, beatSync: boolean): Layer | null {
    const chase = this.show.chases.find(c => c.id === rc.id);
    if (!chase || !chase.steps.length) return null;
    const n = chase.steps.length;
    const bpm = rc.bpm ?? chase.bpm;
    const durOf = (i: number) => Math.max(0.05, bpm ? 60 / bpm : chase.steps[i].hold) / rc.speed;
    const order: number[] = [];
    if (chase.direction === 'reverse') for (let i = n - 1; i >= 0; i--) order.push(i);
    else if (chase.direction === 'bounce') { for (let i = 0; i < n; i++) order.push(i); for (let i = n - 2; i > 0; i--) order.push(i); }
    else for (let i = 0; i < n; i++) order.push(i);
    const total = order.reduce((a, i) => a + durOf(i), 0);
    let t = ((now - rc.started) / 1000) % total;
    let pos = 0;
    let cycle = Math.floor((now - rc.started) / 1000 / total);
    for (; pos < order.length; pos++) { const d = durOf(order[pos]); if (t < d) break; t -= d; }
    pos = Math.min(pos, order.length - 1);
    let cur = order[pos], prev = order[(pos - 1 + order.length) % order.length];
    if (chase.direction === 'random') {
      // deterministic pseudo-random step per slot so every client sees the same thing
      const slot = cycle * order.length + pos;
      const rnd = (k: number) => Math.abs(Math.sin(k * 12.9898 + rc.started * 0.001) * 43758.5453) % 1;
      cur = Math.floor(rnd(slot) * n); prev = Math.floor(rnd(slot - 1) * n);
    }
    const onBeat = chase.sync === 'beat' && beatSync;
    if (onBeat) {
      // music sync: the engine moves beatStep on the beat; we only work out which scene and the crossfade
      const k = rc.beatStep ?? 0;
      pos = ((k % order.length) + order.length) % order.length;
      cur = order[pos]; prev = order[(pos - 1 + order.length) % order.length];
      if (chase.direction === 'random') {
        const rnd = (x: number) => Math.abs(Math.sin(x * 12.9898 + rc.started * 0.001) * 43758.5453) % 1;
        cur = Math.floor(rnd(k) * n); prev = Math.floor(rnd(k - 1) * n);
      }
      t = rc.beatAt ? (now - rc.beatAt) / 1000 : 1e9;
      if (k === 0) t = 1e9;   // the first step appears straight away
    }
    const fade = onBeat ? chase.steps[cur].fade : Math.min(chase.steps[cur].fade / rc.speed, durOf(cur));
    const p = fade > 0 ? Math.min(1, t / fade) : 1;
    const a = this.sceneMaps.get(chase.steps[prev].sceneId) ?? new Map();
    const b = this.sceneMaps.get(chase.steps[cur].sceneId) ?? new Map();
    return { seq: rc.seq, level: 1, values: crossfade(a, b, p) };
  }

  /** A running cue list: crossfade from the previous cue's look to the current one (or to nothing on release). */
  private cueLayer(rc: RunningCueList, now: number): Layer | null {
    const list = this.show.cueLists?.find(l => l.id === rc.id);
    if (!list) return null;
    const look = (i: number) => { const id = i >= 0 ? list.cues[i]?.sceneId : undefined; return (id && this.sceneMaps.get(id)) || new Map<string, number>(); };
    const p = rc.fade > 0 ? Math.min(1, Math.max(0, (now - rc.started) / (rc.fade * 1000))) : 1;
    return { seq: rc.seq, level: 1, values: crossfade(look(rc.prev), rc.released ? new Map() : look(rc.index), p) };
  }

  /** Compute all universes. Returns the frames and the ids of scenes whose fade-out has finished. */
  compute(live: LiveState, now: number): { frames: Map<number, Uint8Array>; finished: string[]; finishedFx: string[] } {
    const frames = new Map<number, Uint8Array>();
    for (const u of this.universes) frames.set(u, new Uint8Array(512));
    const finished: string[] = [];
    const layers: Layer[] = [];
    for (const s of live.scenes) {
      const sc = this.scenes.get(s.id);
      const level = sceneLevel(s, sc, now);
      if (s.off !== undefined && level <= 0) { finished.push(s.id); continue; }
      const m = this.sceneMaps.get(s.id);
      if (!m || level <= 0) continue;
      const values = new Map<string, LayerValue>();
      for (const [k, v] of m) values.set(k, { v, l: 1 });
      layers.push({ seq: s.seq, level, values });
    }
    const beatSync = !!live.music?.on;
    for (const c of live.chases) { const l = this.chaseLayer(c, now, beatSync); if (l) layers.push(l); }
    for (const c of live.cueLists ?? []) { const l = this.cueLayer(c, now); if (l) layers.push(l); }
    layers.sort((a, b) => a.seq - b.seq);

    // game effects: holds underneath, one-shot effects on top, newest wins
    const finishedFx: string[] = [];
    const fxBy = new Map<string, { r: number; g: number; b: number; level: number; hold: boolean }>();
    const fxList = [...(live.effects ?? [])].sort((a, b) => (a.kind === 'hold' ? 0 : 1) - (b.kind === 'hold' ? 0 : 1) || a.seq - b.seq);
    for (const fx of fxList) {
      const look = effectLook(fx, now);
      if (look === 'done') { finishedFx.push(fx.id); continue; }
      for (const id of fx.fixtureIds) fxBy.set(id, { ...look.color, level: look.level, hold: fx.kind === 'hold' });
    }

    const board = live.board ? this.board.frame(live.board, now, live.music) : null;
    const highlight = new Set(live.highlight);
    // pulse on the beat (music sync)
    const ms = this.show.music;
    const pulse = live.music?.on && live.music.pulse && ms ? pulseFactor(now, live.music.lastBeat, ms.pulseDepth, ms.pulseDecay) : 1;
    const pulseAll = !ms?.pulseGroups.length;
    const pulseGroups = new Set(ms?.pulseGroups ?? []);
    for (const L of this.layouts) {
      const frame = frames.get(L.universe)!;
      const id = L.fixture.id;
      // live phone overrides from every group this fixture is in (later groups win)
      let ovColor: string | undefined, ovInt: number | undefined, strobeHz = 0;
      let groupFactor = 1;
      for (const g of L.groups) {
        groupFactor *= live.groupLevels[g] ?? 1;
        const o = live.groupOverrides[g];
        if (o) { if (o.color) ovColor = o.color; if (o.intensity !== undefined) ovInt = o.intensity; if (o.strobe) strobeHz = Math.max(strobeHz, o.strobe); }
      }
      const ovColorVals = ovColor ? colorToChannelValues(ovColor, L.channels.map(c => ({ name: c.name, type: c.def.type }))) : null;
      const gate = strobeHz > 0 ? ((now * strobeHz / 1000) % 1 < 0.35 ? 1 : 0) : 1;
      const pf = pulse !== 1 && (pulseAll || L.groups.some(g => pulseGroups.has(g))) ? pulse : 1;
      const factor = live.master * groupFactor * gate * pf;
      const prog = live.programmer[id];
      // control board: brings the light up on top of scenes (intensity: highest wins; colour: the board's while its fader is up)
      const con = this.consoleFor(live, L);
      const conVals = con ? this.consoleValues(live, L) : null;
      const soloOut = !this.inSolo(live, L);
      const fx = fxBy.get(id);
      const fxVals = fx ? colorToChannelValues(rgbToHex(fx), L.channels.map(c => ({ name: c.name, type: c.def.type }))) : null;
      const bd = board?.get(id);
      const types = bd ? L.channels.map(c => ({ name: c.name, type: c.def.type })) : [];
      const bdVals = bd ? colorToChannelValues(rgbToHex(bd), types) : null;
      const hitVals = bd?.hit ? colorToChannelValues(rgbToHex(bd.hit), types) : null;
      const isDim = (t: ChannelType) => t === 'intensity' || (!L.hasDimmer && isColor(t));
      for (const c of L.channels) {
        const t = c.def.type;
        let v = c.def.default ?? 0;
        if (!c.def.locked) {
          const k = key(id, c.name);
          if (HTP_TYPES.has(t)) {
            for (const layer of layers) { const lv = layer.values.get(k); if (lv) v = Math.max(v, lv.v * lv.l * layer.level); }
          } else {
            for (const layer of layers) { const lv = layer.values.get(k); if (lv) v = v + (lv.v - v) * lv.l * layer.level; }
          }
          if (ovColorVals && c.name in ovColorVals) v = ovColorVals[c.name];
          if (ovInt !== undefined) {
            if (t === 'intensity') v = ovInt * 255;
            else if (!L.hasDimmer && isColor(t)) v = v * ovInt;   // virtual dimmer
          }
          if (conVals && c.name in conVals) v = t === 'intensity' ? Math.max(v, conVals[c.name]) : conVals[c.name];
          // a held game colour ("lane booked") sits under the board; one-shot flashes sit on top of it
          const applyFx = () => {
            if (!fx || !fxVals) return;
            if (t === 'intensity') v = 255 * fx.level;
            else if (isColor(t)) v = (fxVals[c.name] ?? 0) * (L.hasDimmer ? 1 : fx.level);
            else if (t === 'strobe' || t === 'program' || t === 'sound' || t === 'colorMacro') v = c.def.default ?? 0;
          };
          if (fx?.hold) applyFx();
          if (bd && bdVals) {
            if (bd.effect) v = effectChannel(c.def, bd.effect) ?? v;
            else if (t === 'intensity') v = v + (bd.level * 255 - v) * bd.w;
            else if (isColor(t)) v = v + ((bdVals[c.name] ?? 0) * (L.hasDimmer ? 1 : bd.level) - v) * bd.w;
            else if (t === 'strobe' || t === 'program' || t === 'sound' || t === 'colorMacro') v = v + ((c.def.default ?? 0) - v) * bd.w;
            if (isDim(t)) v *= bd.gain;
          }
          if (!fx?.hold) applyFx();
          if (bd?.hit && bd.effect) v = c.def.default ?? 0;
          else if (bd?.hit && hitVals) {
            if (t === 'intensity') v = bd.hit.level * 255;
            else if (isColor(t)) v = (hitVals[c.name] ?? 0) * (L.hasDimmer ? 1 : bd.hit.level);
          }
          if (t === 'intensity' || (!L.hasDimmer && isColor(t))) v *= factor;
          if (soloOut && (t === 'intensity' || (!L.hasDimmer && isColor(t)))) v = 0;
          // target guard: a lane in play stays bright enough to throw at, and never strobes
          if (bd?.guard) {
            const wash = fx && !fx.hold ? 0.2 : 0.5;   // let a bullseye flash keep its colour
            if (t === 'intensity') v = Math.max(v, bd.guard * 255);
            else if (t === 'red' || t === 'green' || t === 'blue') v = Math.max(v, 255 * wash * (L.hasDimmer ? 1 : bd.guard));
            else if (t === 'strobe') v = c.def.default ?? 0;
          }
          if (prog && c.name in prog) v = prog[c.name];
          if (highlight.has(id) || live.flashAll) {
            if (t === 'intensity' || t === 'red' || t === 'green' || t === 'blue' || t === 'white') v = c.def.highlight ?? 255;
            else if (t === 'strobe' || t === 'program' || t === 'sound') v = 0;
          }
          if (live.blackout && BLACKOUT_TYPES(t)) v = 0;
        }
        frame[c.index] = Math.max(0, Math.min(255, Math.round(v)));
      }
    }
    for (const [u, m] of this.rawOverrides) {
      let f = frames.get(u);
      if (!f) { f = new Uint8Array(512); frames.set(u, f); }
      for (const [i, v] of m) f[i] = v;
    }
    return { frames, finished, finishedFx };
  }
}
