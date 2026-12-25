// Custom boards: purpose-built control surfaces for a venue ("Lane board", "Party board"...).
//
// Three things live here, all pure so the engine, the tests and the browser demo agree:
//  1. The board state (BoardLive): lane sessions, party engine, hold buttons, focus, target-light guard.
//  2. boardReduce(): what every board button does to that state.
//  3. BoardRuntime: turns the state into light values each frame, for the mixer to lay over scenes.
//
// The board never edits scenes. A lane or area the board isn't using shows whatever the scenes show.

import { hexToRgb, isColor, type RGB } from './color.js';
import { lanesFromPatch, type LanePart } from './game.js';
import type { ChannelDef, Show } from './types.js';

// ---------- the rig: what a board can control ----------

export interface BoardZone {
  /** "lane:3" or "area:wall-lights" */
  id: string;
  kind: 'lane' | 'area' | 'effect';
  name: string;
  /** Short name for a key cap. */
  short: string;
  lane?: number;
  parts: Record<LanePart, string[]>;
}
export const PARTS: LanePart[] = ['target', 'seating', 'extra'];

const hasRgb = (show: Show, profiles: Map<string, Show['profiles'][number]>, id: string) => {
  const f = show.fixtures.find(x => x.id === id), p = f && profiles.get(f.profileId);
  if (!p) return true;   // built-in profiles are looked up by the caller; unknown = treat as a colour light
  const m = p.modes.find(x => x.name === f!.mode);
  return !!m?.channels.some(c => c && isColor(p.channels[c]?.type));
};

/** Lanes come from Game lighting (or the patch); every other light is its own area; lights with no colours are effects (a party light). */
export function boardRig(show: Show, builtins: Show['profiles'] = []): BoardZone[] {
  const profiles = new Map([...builtins, ...show.profiles].map(p => [p.id, p]));
  const lanes = show.game?.lanes?.length ? show.game.lanes : lanesFromPatch(show);
  const known = new Set(show.fixtures.map(f => f.id));
  const used = new Set<string>();
  const zones: BoardZone[] = lanes.map(l => {
    const keep = (ids: string[]) => ids.filter(i => known.has(i));
    const parts = { target: keep(l.target), seating: keep(l.seating), extra: keep(l.extra) };
    for (const p of PARTS) parts[p].forEach(i => used.add(i));
    return { id: `lane:${l.lane}`, kind: 'lane' as const, name: l.name, short: String(l.lane), lane: l.lane, parts };
  });
  for (const f of show.fixtures) {
    if (used.has(f.id)) continue;
    const kind = hasRgb(show, profiles, f.id) ? 'area' as const : 'effect' as const;
    zones.push({ id: `area:${f.id}`, kind, name: f.name, short: f.name, parts: { target: [], seating: [f.id], extra: [] } });
  }
  return zones;
}

// ---------- settings stored in the show ----------

export type LaneStatus = 'ready' | 'playing' | 'last' | 'done' | 'clean' | 'dark';
export const LANE_STATUSES: { id: LaneStatus; label: string; hint: string }[] = [
  { id: 'ready', label: 'Ready', hint: 'Set up and waiting for the next group.' },
  { id: 'playing', label: 'Playing', hint: 'A group is throwing. The target is fully lit.' },
  { id: 'last', label: 'Last call', hint: 'Comes on by itself near the end of the session.' },
  { id: 'done', label: 'Time\'s up', hint: 'Comes on by itself when the session ends.' },
  { id: 'clean', label: 'Cleaning', hint: 'Everything white, to clean and swap boards.' },
  { id: 'dark', label: 'Dark', hint: 'Lane closed. Its lights are off.' },
];
export interface PartLook { color: string; level: number }
export type LaneLook = Record<LanePart, PartLook>;

export type PartyEffect = 'chase' | 'alternate' | 'wave' | 'sides' | 'mirror' | 'sparkle' | 'rainbow' | 'pulse';
export const PARTY_EFFECTS: { id: PartyEffect; label: string; hint: string }[] = [
  { id: 'chase', label: 'Chase', hint: 'One lane after another, with a tail.' },
  { id: 'alternate', label: 'Odd / even', hint: 'Odd and even lanes swap colours on the beat.' },
  { id: 'wave', label: 'Wave', hint: 'Brightness rolls smoothly down the lanes.' },
  { id: 'sides', label: 'Side to side', hint: 'The two sides of the room trade places.' },
  { id: 'mirror', label: 'Mirror', hint: 'Both sides run the same chase at once.' },
  { id: 'sparkle', label: 'Sparkle', hint: 'Random lanes pop and fade.' },
  { id: 'rainbow', label: 'Rainbow', hint: 'Every colour rolls through the room.' },
  { id: 'pulse', label: 'Pulse', hint: 'The whole room breathes on the beat.' },
];
export interface Palette { id: string; name: string; colors: string[] }

/** A key you can record a look onto, like the memory keys on a real desk. */
export interface BoardKey {
  id: string;
  name: string;
  color: string;
  zones: Record<string, ZoneState>;
  party?: Partial<PartyState>;
  /** Scenes that were on. */
  scenes: string[];
}

export type BoardItemType =
  | 'lanes' | 'areas' | 'fader' | 'party' | 'effects' | 'palettes' | 'tempo' | 'hits' | 'spinner' | 'keys' | 'looks' | 'cues'
  | 'map' | 'color' | 'calls' | 'duel' | 'guard' | 'blackout' | 'undo' | 'parts' | 'lights' | 'lanelooks' | 'label';
export interface BoardItem {
  id: string;
  type: BoardItemType;
  /** Position and size on a 24-column, 20-row surface. */
  x: number; y: number; w: number; h: number;
  opt?: { lanes?: number[]; target?: string; count?: number; from?: number; text?: string; size?: 'full' | 'compact' };
}
export interface BoardLayout { id: string; name: string; items: BoardItem[] }

export interface BoardsConfig {
  layouts: BoardLayout[];
  keys: (BoardKey | null)[];
  laneLooks: Record<LaneStatus, LaneLook>;
  palettes: Palette[];
  /** Minutes before the end that "Last call" comes on. */
  lastCall: number;
  /** Lowest brightness the guard allows on a target in play (0-1). */
  guardMin: number;
  /** Flashes per second for the Strobe button. */
  strobeHz: number;
}

const look = (t: [string, number], s: [string, number], x: [string, number]): LaneLook =>
  ({ target: { color: t[0], level: t[1] }, seating: { color: s[0], level: s[1] }, extra: { color: x[0], level: x[1] } });

export function defaultLaneLooks(): Record<LaneStatus, LaneLook> {
  return {
    ready: look(['#ffd9a0', 0.4], ['#ffb070', 0.55], ['#1f4dff', 0.25]),
    playing: look(['#ffffff', 1], ['#ffb070', 0.45], ['#000000', 0]),
    last: look(['#ffffff', 1], ['#ff8a00', 0.85], ['#ff8a00', 0.35]),
    done: look(['#ffffff', 0.8], ['#ff2410', 0.9], ['#ff2410', 0.6]),
    clean: look(['#ffffff', 1], ['#ffffff', 1], ['#ffffff', 1]),
    dark: look(['#000000', 0], ['#000000', 0], ['#000000', 0]),
  };
}

export const DEFAULT_PALETTES: Palette[] = [
  { id: 'neon', name: 'Neon', colors: ['#ff00c8', '#00e0ff', '#7a00ff'] },
  { id: 'fire', name: 'Fire', colors: ['#ff1a10', '#ff7a00', '#ffc400'] },
  { id: 'ice', name: 'Ice', colors: ['#0a5cff', '#00e0ff', '#e8f6ff'] },
  { id: 'candy', name: 'Candy', colors: ['#ff4f8b', '#ffe000', '#00ffb0'] },
  { id: 'forest', name: 'Northern lights', colors: ['#00ff66', '#00c8b4', '#5a00ff'] },
  { id: 'maple', name: 'Red & white', colors: ['#ff1010', '#ffffff'] },
  { id: 'holiday', name: 'Holiday', colors: ['#ff1a10', '#00d040', '#ffd9a0'] },
  { id: 'spooky', name: 'Halloween', colors: ['#ff6a00', '#7a00ff', '#38ff00'] },
];

/** Boards that suit this rig. Every one is ordinary layout data, so it can be edited, copied or thrown away. */
export function defaultLayouts(rig: BoardZone[]): BoardLayout[] {
  const lanes = rig.filter(z => z.kind === 'lane').map(z => z.lane!);
  const half = Math.ceil(lanes.length / 2);
  const left = lanes.slice(0, half), right = lanes.slice(half);
  let n = 0;
  const it = (type: BoardItemType, x: number, y: number, w: number, h: number, opt?: BoardItem['opt']): BoardItem => ({ id: `i${++n}`, type, x, y, w, h, ...(opt ? { opt } : {}) });
  if (!lanes.length) {
    return [{ id: 'b-room', name: 'Room', items: [
      it('areas', 0, 0, 12, 12), it('map', 12, 0, 8, 12), it('fader', 20, 0, 2, 12, { target: 'master' }), it('party', 0, 12, 6, 8), it('looks', 6, 12, 8, 8), it('keys', 14, 12, 8, 8, { count: 8 }), it('blackout', 22, 0, 2, 6), it('undo', 22, 6, 2, 6),
    ] }];
  }
  return [
    { id: 'b-lanes', name: 'Lanes', items: [
      it('lanes', 0, 0, 9, 13, { lanes: left }), it('areas', 9, 0, 6, 13), it('lanes', 15, 0, 9, 13, { lanes: right }),
      it('looks', 0, 13, 6, 7), it('party', 6, 13, 4, 7), it('keys', 10, 13, 6, 7, { count: 8 }), it('guard', 16, 13, 3, 7), it('fader', 19, 13, 2, 7, { target: 'master' }), it('undo', 21, 13, 3, 3), it('blackout', 21, 16, 3, 4),
    ] },
    { id: 'b-party', name: 'Party', items: [
      it('party', 0, 0, 6, 11), it('effects', 6, 0, 8, 11), it('fader', 14, 0, 2, 11, { target: 'energy' }), it('palettes', 16, 0, 5, 11), it('parts', 21, 0, 3, 11),
      it('tempo', 0, 11, 6, 9), it('hits', 6, 11, 8, 9), it('spinner', 14, 11, 4, 9), it('guard', 18, 11, 3, 9), it('fader', 21, 11, 1.5, 9, { target: 'master' }), it('blackout', 22.5, 11, 1.5, 9),
    ] },
    { id: 'b-game', name: 'Game night', items: [
      it('duel', 0, 0, 9, 10), it('calls', 9, 0, 9, 10), it('map', 18, 0, 6, 10),
      it('lanes', 0, 10, 16, 10, { lanes, size: 'compact' }), it('hits', 16, 10, 5, 10), it('guard', 21, 10, 3, 5), it('undo', 21, 15, 3, 5),
    ] },
    { id: 'b-program', name: 'Programming', items: [
      it('map', 0, 0, 9, 12), it('lights', 9, 0, 8, 20), it('lanelooks', 0, 12, 9, 8), it('keys', 17, 0, 7, 9, { count: 12 }), it('looks', 17, 9, 7, 7), it('undo', 17, 16, 4, 4), it('blackout', 21, 16, 3, 4),
    ] },
    { id: 'b-pocket', name: 'Pocket', items: [
      it('lanes', 0, 0, 14, 11, { lanes, size: 'compact' }), it('party', 14, 0, 5, 11), it('fader', 19, 0, 2.5, 11, { target: 'master' }), it('fader', 21.5, 0, 2.5, 11, { target: 'energy' }),
      it('looks', 0, 11, 9, 9), it('hits', 9, 11, 8, 9), it('guard', 17, 11, 3.5, 9), it('blackout', 20.5, 11, 3.5, 9),
    ] },
  ];
}

export function defaultBoards(rig: BoardZone[]): BoardsConfig {
  return { layouts: defaultLayouts(rig), keys: starterKeys(rig), laneLooks: defaultLaneLooks(), palettes: DEFAULT_PALETTES.map(p => ({ ...p, colors: [...p.colors] })), lastCall: 10, guardMin: 0.7, strobeHz: 5 };
}

/** A few keys that are useful on day one; the rest are blank, ready to record. */
function starterKeys(rig: BoardZone[]): (BoardKey | null)[] {
  const areas = rig.filter(z => z.kind === 'area'), lanes = rig.filter(z => z.kind === 'lane');
  const all = (laneColor: string, areaColor: string, lv = 1) => Object.fromEntries([...lanes.map(z => [z.id, { level: lv, color: laneColor }]), ...areas.map(z => [z.id, { level: lv, color: areaColor }])]);
  const keys: (BoardKey | null)[] = [
    { id: 'k-birthday', name: 'Birthday', color: '#ff4f8b', zones: all('#ff4f8b', '#ffe000'), scenes: [] },
    { id: 'k-league', name: 'League night', color: '#e8f0ff', zones: all('#e8f0ff', '#1f4dff', 0.9), scenes: [] },
    { id: 'k-date', name: 'Date night', color: '#ff3a20', zones: all('#ff3a20', '#ff7a30', 0.55), scenes: [] },
    { id: 'k-glow', name: 'Glow throw', color: '#7a00ff', zones: all('#5a00ff', '#5a00ff', 0.9), scenes: [] },
  ];
  while (keys.length < 12) keys.push(null);
  return keys;
}

// ---------- live state ----------

export interface ZoneState {
  /** 0-1: the zone's fader. */
  level?: number;
  /** The zone's colour. Unset = the lane look's own colours, or the scene underneath. */
  color?: string;
  parts?: Partial<Record<LanePart, number>>;
  status?: LaneStatus;
  /** ms epoch */
  startedAt?: number;
  /** ms epoch the session ends. Unset = no time limit. */
  endsAt?: number;
}
export interface PartyState {
  on: boolean;
  effect: PartyEffect;
  palette: string;
  /** 0-1: how fast and how deep. */
  energy: number;
  bpm: number;
  /** ms epoch of a beat. */
  beat0: number;
  parts: Record<LanePart | 'areas' | 'effects', boolean>;
  /** Party light: -1 (fast left) .. 1 (fast right), 'sway', or 'auto' for its own program. */
  spin: number | 'sway' | 'auto';
  /** The last few taps, to work out the tempo. */
  taps?: number[];
}
export type HitKind = 'strobe' | 'white' | 'uv' | 'color' | 'drop';
export interface BoardLive {
  zones: Record<string, ZoneState>;
  party: PartyState;
  hits: HitKind[];
  /** Spotlight: these lanes stay up, the rest dim. */
  focus: number[];
  /** Keep the targets of lanes in play lit, whatever else happens (Blackout still wins). */
  guard: boolean;
  /** ms epoch a 3-2-1 countdown started. */
  countdown?: number;
  /** Last key pressed, for its lamp. */
  key?: string;
}

export function emptyBoardLive(): BoardLive {
  return {
    zones: {}, hits: [], focus: [], guard: true,
    party: { on: false, effect: 'chase', palette: 'neon', energy: 0.55, bpm: 120, beat0: 0, parts: { target: true, seating: true, extra: true, areas: true, effects: true }, spin: 0.4 },
  };
}

/** What a lane is doing now: the clock moves Playing to Last call to Time's up by itself. */
export function laneStatus(z: ZoneState | undefined, now: number, lastCallMin: number): LaneStatus | undefined {
  if (!z?.status) return undefined;
  if (z.status === 'playing' && z.endsAt) {
    if (now >= z.endsAt) return 'done';
    if (now >= z.endsAt - lastCallMin * 60_000) return 'last';
  }
  return z.status;
}
/** Someone may be throwing. Time's up counts too: a last axe can still be in the air until staff clear the lane. */
export const inPlay = (s: LaneStatus | undefined) => s === 'playing' || s === 'last' || s === 'done';
/** Targets the guard is looking after right now. */
export function guardedLanes(b: BoardLive | undefined, now: number, cfg: Pick<BoardsConfig, 'lastCall'>): number[] {
  if (!b?.guard) return [];
  return Object.entries(b.zones).filter(([id, z]) => id.startsWith('lane:') && inPlay(laneStatus(z, now, cfg.lastCall))).map(([id]) => Number(id.slice(5))).sort((a, c) => a - c);
}

// ---------- commands ----------

export type LaneAct = 'start' | 'ready' | 'clean' | 'dark' | 'release';
export type BoardCommand =
  | { op: 'board.zone'; zones: string[]; set: { level?: number; color?: string | null; parts?: Partial<Record<LanePart, number>> } }
  | { op: 'board.release'; zones?: string[] }
  | { op: 'board.lane'; lanes: number[]; act: LaneAct; minutes?: number }
  | { op: 'board.time'; lanes: number[]; minutes: number }
  | { op: 'board.party'; set: Partial<Omit<PartyState, 'parts' | 'beat0' | 'taps'>> & { parts?: Partial<PartyState['parts']> } }
  | { op: 'board.tap' }
  | { op: 'board.hit'; kind: HitKind; down: boolean }
  | { op: 'board.focus'; lanes: number[] }
  | { op: 'board.duel'; a: number; b: number; colorA: string; colorB: string }
  | { op: 'board.countdown' }
  | { op: 'board.guard'; on: boolean }
  | { op: 'board.event'; type: string; lane?: number }
  | { op: 'board.recall'; id: string }
  | { op: 'board.record'; slot: number; name: string; color?: string }
  | { op: 'board.undo' };

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number(v) || 0));
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: string) => { if (!HEX.test(v)) throw new Error('Bad colour'); return v.toLowerCase(); };
const zoneOf = (b: BoardLive, id: string) => (b.zones[id] ??= {});

/** Apply one board button. Changes `b` in place. Recall, record, undo and game events need the engine: see BoardDesk. */
export function boardReduce(b: BoardLive, cmd: BoardCommand, now: number, rig: BoardZone[]): void {
  const known = new Set(rig.map(z => z.id));
  const laneIds = (lanes: number[]) => lanes.map(n => `lane:${Number(n)}`).filter(id => known.has(id));
  switch (cmd.op) {
    case 'board.zone':
      for (const id of cmd.zones) {
        if (!known.has(id)) continue;
        const z = zoneOf(b, id);
        if (cmd.set.level !== undefined) z.level = clamp01(cmd.set.level);
        if (cmd.set.color === null) delete z.color; else if (cmd.set.color) z.color = hex(cmd.set.color);
        if (cmd.set.parts) for (const p of PARTS) if (cmd.set.parts[p] !== undefined) z.parts = { ...z.parts, [p]: clamp01(cmd.set.parts[p]!) };
      }
      break;
    case 'board.release':
      // "back to the house look": colours and faders let go, but a running session keeps its clock
      for (const id of cmd.zones ?? Object.keys(b.zones)) {
        const z = b.zones[id]; if (!z) continue;
        if (inPlay(z.status) && !cmd.zones) b.zones[id] = { status: z.status, startedAt: z.startedAt, endsAt: z.endsAt };
        else delete b.zones[id];
      }
      if (!cmd.zones) { b.focus = []; b.hits = []; b.key = undefined; }
      break;
    case 'board.lane':
      for (const id of laneIds(cmd.lanes)) {
        if (cmd.act === 'release') { delete b.zones[id]; continue; }
        const z = zoneOf(b, id);
        z.status = cmd.act === 'start' ? 'playing' : cmd.act;
        delete z.startedAt; delete z.endsAt;
        if (cmd.act === 'start') { z.startedAt = now; const m = Math.min(720, Number(cmd.minutes) || 0); if (m > 0) z.endsAt = now + m * 60_000; }
        // a fresh lane starts with its fader up and its own colours
        delete z.level; delete z.parts; if (cmd.act !== 'start') delete z.color;
      }
      break;
    case 'board.time':
      for (const id of laneIds(cmd.lanes)) {
        const z = b.zones[id]; if (z?.status !== 'playing') continue;
        const m = Math.max(-720, Math.min(720, Number(cmd.minutes) || 0));
        z.endsAt = Math.max(now, z.endsAt ?? now) + m * 60_000;
      }
      break;
    case 'board.party': {
      const s = cmd.set, p = b.party;
      if (typeof s.on === 'boolean') { if (s.on && !p.on && !p.beat0) p.beat0 = now; p.on = s.on; }
      if (s.effect && PARTY_EFFECTS.some(e => e.id === s.effect)) p.effect = s.effect;
      if (typeof s.palette === 'string') p.palette = s.palette;
      if (s.energy !== undefined) p.energy = clamp01(s.energy);
      if (s.bpm !== undefined) p.bpm = Math.max(40, Math.min(220, Number(s.bpm) || 120));
      if (s.spin !== undefined) p.spin = s.spin === 'sway' || s.spin === 'auto' ? s.spin : Math.max(-1, Math.min(1, Number(s.spin) || 0));
      if (s.parts) for (const k of Object.keys(p.parts) as (keyof PartyState['parts'])[]) if (typeof s.parts[k] === 'boolean') p.parts[k] = s.parts[k]!;
      break;
    }
    case 'board.tap': {
      const taps = [...(b.party.taps ?? []).filter(t => now - t < 2500 && t <= now), now].slice(-6);
      b.party.taps = taps;
      b.party.beat0 = now;
      if (taps.length >= 3) b.party.bpm = Math.max(40, Math.min(220, Math.round(60_000 * (taps.length - 1) / (now - taps[0]))));
      break;
    }
    case 'board.hit':
      b.hits = b.hits.filter(h => h !== cmd.kind);
      if (cmd.down && ['strobe', 'white', 'uv', 'color', 'drop'].includes(cmd.kind)) b.hits.push(cmd.kind);
      break;
    case 'board.focus': b.focus = [...new Set(cmd.lanes.map(Number))].filter(n => known.has(`lane:${n}`)); break;
    case 'board.duel':
      for (const [n, c] of [[cmd.a, cmd.colorA], [cmd.b, cmd.colorB]] as const) if (known.has(`lane:${n}`)) { const z = zoneOf(b, `lane:${n}`); z.color = hex(c); z.level = 1; z.status ??= 'ready'; }
      b.focus = [cmd.a, cmd.b].filter(n => known.has(`lane:${n}`));
      break;
    case 'board.countdown': b.countdown = now; break;
    case 'board.guard': b.guard = !!cmd.on; break;
  }
}

/** Put a recorded key on. Lanes with a group playing keep their session and clock: a key never ends someone's game. */
export function recallKey(b: BoardLive, k: BoardKey, now: number): void {
  const next: BoardLive['zones'] = {};
  for (const [id, z] of Object.entries(k.zones)) next[id] = JSON.parse(JSON.stringify(z));
  for (const [id, z] of Object.entries(b.zones)) {
    if (z.status !== 'playing') continue;
    const n = (next[id] ??= {});
    n.status = z.status; n.startedAt = z.startedAt; n.endsAt = z.endsAt;
  }
  b.zones = next; b.focus = []; b.key = k.id;
  if (k.party) b.party = { ...b.party, ...k.party, parts: { ...b.party.parts, ...k.party.parts }, beat0: b.party.beat0 || now };
  else b.party.on = false;
}

export function makeKey(b: BoardLive, scenes: string[], name: string, color: string | undefined, id: string, palettes: Palette[]): BoardKey {
  const zones: BoardKey['zones'] = {};
  for (const [zid, z] of Object.entries(b.zones)) {
    const c = JSON.parse(JSON.stringify(z)) as ZoneState;
    delete c.startedAt; delete c.endsAt;
    if (c.status === 'playing') delete c.status;   // who is playing is not part of a look
    if (Object.keys(c).length) zones[zid] = c;
  }
  const { beat0: _b, taps: _t, ...party } = b.party;
  const first = b.party.on ? palettes.find(p => p.id === b.party.palette)?.colors[0] : Object.values(zones).find(z => z.color)?.color;
  return { id, name: name.trim().slice(0, 24) || 'Look', color: color && HEX.test(color) ? color : first ?? '#ffd9a0', zones, scenes, party: b.party.on ? { ...party, parts: { ...party.parts } } : undefined };
}

/** What a board needs from whoever runs the lights (the engine, or the browser demo). */
export interface BoardHost {
  show: Show;
  live: { board?: BoardLive };
  rig(): BoardZone[];
  activeScenes(): string[];
  setScenes(ids: string[]): void;
  event(type: string, lane?: number): void;
  saveBoards(cfg: BoardsConfig): void;
}

/** The desk: applies board commands and remembers what came before, for Undo. */
export class BoardDesk {
  private history: { board: string; scenes: string[] }[] = [];
  private lastKind = '';
  private lastAt = 0;
  constructor(private host: BoardHost) {}

  get canUndo() { return this.history.length > 0; }

  private remember(kind: string, now: number) {
    // a fader drag is one step, not two hundred
    if (kind === this.lastKind && now - this.lastAt < 800) { this.lastAt = now; return; }
    this.lastKind = kind; this.lastAt = now;
    this.history.push({ board: JSON.stringify(this.host.live.board ?? emptyBoardLive()), scenes: this.host.activeScenes() });
    if (this.history.length > 40) this.history.shift();
  }

  apply(cmd: BoardCommand, now: number): unknown {
    const h = this.host;
    const b = (h.live.board ??= emptyBoardLive());
    const cfg = h.show.boards ?? defaultBoards(h.rig());
    if (cmd.op === 'board.undo') {
      const prev = this.history.pop();
      this.lastKind = '';
      if (!prev) throw new Error('Nothing to undo');
      const was = JSON.parse(prev.board) as BoardLive;
      was.hits = [];
      h.live.board = was;
      h.setScenes(prev.scenes);
      return undefined;
    }
    if (cmd.op === 'board.record') {
      const slot = Math.max(0, Math.min(47, Math.round(Number(cmd.slot) || 0)));
      const keys = [...cfg.keys];
      while (keys.length <= slot) keys.push(null);
      const k = makeKey(b, h.activeScenes(), String(cmd.name ?? ''), cmd.color, 'k-' + now.toString(36) + slot, cfg.palettes);
      keys[slot] = k;
      b.key = k.id;
      h.saveBoards({ ...cfg, keys });
      return k;
    }
    if (cmd.op === 'board.event') { h.event(String(cmd.type), cmd.lane); return undefined; }
    if (cmd.op === 'board.recall') {
      const k = cfg.keys.find(x => x?.id === cmd.id);
      if (!k) throw new Error('That key is empty');
      this.remember('recall', now);
      recallKey(b, k, now);
      if (k.scenes.length) h.setScenes(k.scenes);
      return undefined;
    }
    if (cmd.op !== 'board.hit' && cmd.op !== 'board.tap' && cmd.op !== 'board.countdown') this.remember(cmd.op + JSON.stringify('zones' in cmd ? cmd.zones : 'lanes' in cmd ? cmd.lanes : '') + ('set' in cmd ? Object.keys(cmd.set).join() : ''), now);
    boardReduce(b, cmd, now, h.rig());
    return undefined;
  }

  /** A scoring or booking system said a lane started or finished: keep the board's lane in step. */
  gameEvent(type: string, lane: number | undefined, now: number) {
    const b = this.host.live.board;
    if (!b || !lane) return;
    if (type === 'session_start') boardReduce(b, { op: 'board.lane', lanes: [lane], act: 'start' }, now, this.host.rig());
    if (type === 'session_end') boardReduce(b, { op: 'board.lane', lanes: [lane], act: 'release' }, now, this.host.rig());
  }
}

// ---------- light output ----------

export interface BoardLight {
  /** 0-1: how much the board covers the scenes on this light. */
  w: number;
  r: number; g: number; b: number;
  /** 0-1 */
  level: number;
  /** 0-1: fader over whatever is showing. */
  gain: number;
  /** A held button: replaces everything except the guard, solo and blackout. */
  hit?: { r: number; g: number; b: number; level: number };
  /** This target is in play: never let it go below this brightness. */
  guard?: number;
  /** Party light with no colour channels: what to send, by channel. */
  effect?: { on: boolean; spin: PartyState['spin'] };
}

const mix = (a: RGB, c: RGB, k: number): RGB => ({ r: a.r + (c.r - a.r) * k, g: a.g + (c.g - a.g) * k, b: a.b + (c.b - a.b) * k });
const BLACK: RGB = { r: 0, g: 0, b: 0 };
const WHITE: RGB = { r: 255, g: 255, b: 255 };
const hue = (h: number): RGB => {
  const x = ((h % 1) + 1) % 1 * 6, i = Math.floor(x), f = x - i;
  const [r, g, b] = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][i % 6];
  return { r: r * 255, g: g * 255, b: b * 255 };
};
const rnd = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Beats per step at this energy: calm rooms move every 4 beats, a full-energy one twice a beat. */
export const partyRate = (energy: number) => (energy < 0.25 ? 0.25 : energy < 0.5 ? 0.5 : energy < 0.8 ? 1 : 2);

/** One light's party colour. i = lane position, n = lanes, phase = steps since the start. */
export function partyLook(effect: PartyEffect, i: number, n: number, phase: number, colors: RGB[], energy: number, shift = 0): { c: RGB; level: number } {
  const pal = colors.length ? colors : [WHITE];
  const at = (k: number) => pal[((Math.floor(k) % pal.length) + pal.length) % pal.length];
  const blend = (x: number) => { const k = Math.floor(x), f = x - k; return mix(at(k), at(k + 1), f * f * (3 - 2 * f)); };
  const floor = 0.55 - 0.5 * energy;   // how far lights fall between hits
  const lv = (x: number) => floor + (1 - floor) * Math.max(0, Math.min(1, x));
  const step = Math.floor(phase), frac = phase - step;
  const tail = (d: number) => (d === 0 ? 1 : d === 1 ? 0.55 - 0.3 * frac : d === 2 ? 0.25 * (1 - frac) : 0);
  switch (effect) {
    case 'chase': { const d = (((step - i) % n) + n) % n; return { c: at(Math.floor((step - d) / n) + shift), level: lv(tail(d)) }; }
    case 'mirror': { const m = Math.max(1, Math.ceil(n / 2)), d = (((step - (i % m)) % m) + m) % m; return { c: at(Math.floor(step / m) + d + shift), level: lv(tail(d)) }; }
    case 'alternate': { const on = (i + step) % 2 === 0; return { c: at(on ? shift : shift + 1), level: lv(on ? 1 - 0.25 * frac : 0.7) }; }
    case 'sides': { const right = i >= n / 2, on = (step % 2 === 0) !== right; return { c: at(Math.floor(step / 2) + (right ? 1 : 0) + shift), level: lv(on ? 1 - 0.2 * frac : 0.05) }; }
    case 'wave': return { c: blend(phase / 6 + (i / n) * pal.length + shift), level: lv(0.5 + 0.5 * Math.sin(2 * Math.PI * (phase / 4 - i / n))) };
    case 'sparkle': { const r = rnd(i + shift * 13, step); return { c: at(rnd(i, step + 7) * pal.length), level: lv(r > 0.55 ? 1 - frac * 0.8 : 0.05) }; }
    case 'rainbow': return { c: hue(phase / 16 + i / n + shift * 0.12), level: lv(0.8 + 0.2 * Math.cos(2 * Math.PI * frac)) };
    case 'pulse': return { c: at(Math.floor(step / 4) + shift), level: lv(Math.pow(1 - frac, 1.4)) };
  }
}

interface Slew { w: number; r: number; g: number; b: number; level: number; gain: number; party: number }

/** Works out every light the board touches, with smooth moves between looks. One per mixer. */
export class BoardRuntime {
  private at = new Map<string, Slew>();
  private last = 0;
  constructor(private rig: BoardZone[], private cfg: BoardsConfig) {}

  frame(b: BoardLive, now: number, music?: { on: boolean; bpm: number; lastBeat: number; beats: number }): Map<string, BoardLight> {
    const out = new Map<string, BoardLight>();
    const dt = this.last && now >= this.last ? (now - this.last) / 1000 : 99;   // first frame: no fade
    this.last = now;
    const P = b.party;
    const synced = !!music?.on && music.bpm > 0;
    const beats = synced ? music!.beats + Math.min(1, ((now - music!.lastBeat) / 60_000) * music!.bpm) : Math.max(0, ((now - P.beat0) / 60_000) * P.bpm);
    const phase = beats * partyRate(P.energy);
    const pal = (this.cfg.palettes.find(p => p.id === P.palette) ?? this.cfg.palettes[0] ?? DEFAULT_PALETTES[0]).colors.map(hexToRgb);
    const lanes = this.rig.filter(z => z.kind === 'lane');
    const strobeOn = ((now * this.cfg.strobeHz) / 1000) % 1 < 0.35;
    // 3-2-1: red, orange, yellow, then green. Uses the spotlit lanes, or every lane.
    const ct = b.countdown === undefined ? 1e9 : (now - b.countdown) / 1000;
    const count = ct >= 0 && ct < 4.5 ? { c: [hexToRgb('#ff1a10'), hexToRgb('#ff7a00'), hexToRgb('#ffe000'), hexToRgb('#00ff40')][Math.min(3, Math.floor(ct))], level: ct >= 3 ? 1 : 1 - 0.85 * (ct % 1) } : null;
    let area = 0;
    for (const zone of this.rig) {
      const z = b.zones[zone.id];
      const status = zone.lane ? laneStatus(z, now, this.cfg.lastCall) : undefined;
      const i = zone.lane ? lanes.indexOf(zone) : area++;
      const dim = b.focus.length && !(zone.lane && b.focus.includes(zone.lane)) ? 0.22 : 1;
      for (const part of PARTS) for (const id of zone.parts[part]) {
        const isEffect = zone.kind === 'effect';
        const base = status ? this.cfg.laneLooks[status][part] : undefined;
        // the zone's own look
        let w = 0, c = BLACK, level = 0;
        if (base) { w = 1; c = hexToRgb(base.color); level = base.level; }
        if (z?.color) {
          const zc = hexToRgb(z.color);
          if (part === 'target' && inPlay(status)) c = mix(c, zc, 0.35);   // a hint of the colour, still easy to see
          else if (status !== 'dark' && status !== 'clean' && status !== 'done' && status !== 'last') { c = zc; level = base ? Math.max(base.level, 0.85) : 1; }
          w = 1;
        }
        const gain = (z?.level ?? 1) * (z?.parts?.[part] ?? 1) * dim;
        // party on top
        const joins = P.on && (isEffect ? P.parts.effects : zone.lane ? P.parts[part] : P.parts.areas) && status !== 'dark' && status !== 'clean';
        const s = this.slew(id, dt, w, c, level, gain, joins ? 1 : 0);
        let light: BoardLight = { w: s.w, r: s.r, g: s.g, b: s.b, level: s.level, gain: s.gain };
        if (s.party > 0 && !isEffect) {
          const shift = part === 'seating' ? 1 : part === 'extra' ? 2 : 0;
          const p = zone.lane ? partyLook(P.effect, i, lanes.length, phase, pal, P.energy, shift) : partyLook(P.effect === 'rainbow' ? 'rainbow' : 'pulse', i, 4, phase / 2, pal, P.energy * 0.6, i);
          const under = s.w * s.level, k = s.party;
          light = { ...light, r: s.r + (p.c.r - s.r) * k, g: s.g + (p.c.g - s.g) * k, b: s.b + (p.c.b - s.b) * k, level: under + (p.level - under) * k, w: Math.max(s.w, k) };
        }
        if (isEffect) light.effect = { on: joins || !!z?.color, spin: P.spin };
        if (count && zone.lane && status !== 'dark' && (!b.focus.length || b.focus.includes(zone.lane))) light.hit = { ...count.c, level: count.level };
        const hit = b.hits[b.hits.length - 1];
        if (isEffect && hit === 'drop') light.hit = { ...BLACK, level: 0 };
        else if (hit && !isEffect && status !== 'dark') {
          const first = pal[0];
          light.hit = hit === 'strobe' ? { ...WHITE, level: strobeOn ? 1 : 0 } : hit === 'white' ? { ...WHITE, level: 1 }
            : hit === 'uv' ? (part === 'extra' ? { r: 90, g: 0, b: 255, level: 1 } : { r: 40, g: 0, b: 255, level: 0.25 })
            : hit === 'color' ? { ...first, level: 1 } : { ...BLACK, level: 0 };
        }
        if (part === 'target' && b.guard && inPlay(status)) light.guard = this.cfg.guardMin;
        if (light.w > 0.001 || light.gain < 0.999 || light.hit || light.guard || light.effect) out.set(id, light);
      }
    }
    return out;
  }

  /** Glide towards the wanted look: about 0.8 s for a colour or status change, 0.5 s into a party, faders almost at once. */
  private slew(id: string, dt: number, w: number, c: RGB, level: number, gain: number, party: number): Slew {
    const s = this.at.get(id);
    if (!s || dt > 5) { const n = { w, ...c, level, gain, party }; this.at.set(id, n); return n; }
    const go = (a: number, z: number, perSec: number) => { const m = perSec * dt; return Math.abs(z - a) <= m ? z : a + Math.sign(z - a) * m; };
    if (s.w === 0 && w > 0) { s.r = c.r; s.g = c.g; s.b = c.b; s.level = level; }   // coming in: crossfade from the scene, not from black
    s.w = go(s.w, w, 1.25);
    if (w > 0) { s.r = go(s.r, c.r, 320); s.g = go(s.g, c.g, 320); s.b = go(s.b, c.b, 320); s.level = go(s.level, level, 1.25); }
    s.gain = go(s.gain, gain, 8);
    s.party = go(s.party, party, 2);
    return s;
  }
}

/** Channel values for a party light with no colour channels, read from its channel ranges ("Clockwise", "Auto program"...). */
export function effectChannel(def: ChannelDef, fx: { on: boolean; spin: PartyState['spin'] }): number | undefined {
  if (!fx.on) return undefined;
  const find = (re: RegExp, not?: RegExp) => def.ranges?.find(r => re.test(r.label) && !(not && not.test(r.label)));
  const within = (r: { from: number; to: number }, k: number) => Math.round(r.from + (r.to - r.from) * k);
  const ccw = find(/counter|ccw|\bleft/i), cw = find(/clockwise|\bcw|\bright/i, /counter|ccw/i), sway = find(/bounce|sway|back and forth/i);
  if (ccw || cw) {
    if (fx.spin === 'sway') return sway ? within(sway, 0.4) : undefined;
    const s = fx.spin === 'auto' ? 0.4 : fx.spin;
    const r = s < 0 ? ccw ?? cw : cw ?? ccw;
    return within(r!, Math.abs(s));
  }
  if (def.type === 'intensity') return 255;
  const auto = find(/auto|program/i), on = find(/\bon\b|led/i, /auto|off/i);
  if (fx.spin === 'auto' && auto) return within(auto, 1);
  if (on) return on.to;
  if (def.type === 'program' && auto) return within(auto, 1);
  return undefined;
}

// ---------- cleaning up what comes from files and clients ----------

const TYPES: ReadonlySet<string> = new Set<BoardItemType>(['lanes', 'areas', 'fader', 'party', 'effects', 'palettes', 'tempo', 'hits', 'spinner', 'keys', 'looks', 'cues', 'map', 'color', 'calls', 'duel', 'guard', 'blackout', 'undo', 'parts', 'lights', 'lanelooks', 'label']);
const num = (v: unknown, d: number, a: number, z: number) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.max(a, Math.min(z, Number(v))) : d);
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

function cleanZone(v: any): ZoneState {
  const z: ZoneState = {};
  if (!v || typeof v !== 'object') return z;
  if (v.level !== undefined) z.level = num(v.level, 1, 0, 1);
  if (isHex(v.color)) z.color = v.color;
  if (v.parts && typeof v.parts === 'object') { z.parts = {}; for (const p of PARTS) if (v.parts[p] !== undefined) z.parts[p] = num(v.parts[p], 1, 0, 1); }
  if (LANE_STATUSES.some(s => s.id === v.status)) z.status = v.status;
  for (const k of ['startedAt', 'endsAt'] as const) if (Number.isFinite(v[k])) z[k] = Number(v[k]);
  return z;
}
const cleanZones = (v: any): Record<string, ZoneState> => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k]) => /^(lane|area):/.test(k)).map(([k, z]) => [k, cleanZone(z)]));
function cleanParty(v: any): PartyState {
  const d = emptyBoardLive().party;
  if (!v || typeof v !== 'object') return d;
  return {
    on: !!v.on, effect: PARTY_EFFECTS.some(e => e.id === v.effect) ? v.effect : d.effect, palette: typeof v.palette === 'string' ? v.palette : d.palette,
    energy: num(v.energy, d.energy, 0, 1), bpm: num(v.bpm, d.bpm, 40, 220), beat0: num(v.beat0, 0, 0, 1e15),
    parts: Object.fromEntries(Object.keys(d.parts).map(k => [k, v.parts?.[k] !== false])) as PartyState['parts'],
    spin: v.spin === 'sway' || v.spin === 'auto' ? v.spin : num(v.spin, d.spin as number, -1, 1),
  };
}

/** Board state from the last run: held buttons are let go. */
export function cleanBoardLive(v: any): BoardLive | undefined {
  if (!v || typeof v !== 'object') return undefined;
  return { zones: cleanZones(v.zones), party: cleanParty(v.party), hits: [], focus: list(v.focus).map(Number).filter(n => n > 0), guard: v.guard !== false, key: typeof v.key === 'string' ? v.key : undefined };
}

export function normalizeBoards(v: any): BoardsConfig | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const looks = defaultLaneLooks();
  for (const s of LANE_STATUSES) for (const p of PARTS) { const x = v.laneLooks?.[s.id]?.[p]; if (x) looks[s.id][p] = { color: isHex(x.color) ? x.color : looks[s.id][p].color, level: num(x.level, looks[s.id][p].level, 0, 1) }; }
  const palettes = list(v.palettes).filter(p => p && typeof p.id === 'string').map(p => ({ id: p.id, name: String(p.name ?? 'Colours').slice(0, 30), colors: list(p.colors).filter(isHex).slice(0, 8) })).filter(p => p.colors.length);
  return {
    layouts: list(v.layouts).filter(l => l && typeof l.id === 'string').map(l => ({
      id: l.id, name: String(l.name ?? 'Board').slice(0, 30),
      items: list(l.items).filter(i => i && TYPES.has(i.type)).slice(0, 80).map((i, k) => {
        const w = num(i.w, 4, 1, 24), h = num(i.h, 4, 1, 20), o = i.opt ?? {};
        const opt: BoardItem['opt'] = {};
        if (Array.isArray(o.lanes)) opt.lanes = o.lanes.map(Number).filter((n: number) => n > 0);
        if (typeof o.target === 'string') opt.target = o.target;
        if (o.count !== undefined) opt.count = Math.round(num(o.count, 8, 1, 24));
        if (o.from !== undefined) opt.from = Math.round(num(o.from, 0, 0, 47));
        if (typeof o.text === 'string') opt.text = o.text.slice(0, 80);
        if (o.size === 'compact' || o.size === 'full') opt.size = o.size;
        return { id: typeof i.id === 'string' ? i.id : 'i' + k, type: i.type, x: num(i.x, 0, 0, 24 - w), y: num(i.y, 0, 0, 20 - h), w, h, ...(Object.keys(opt).length ? { opt } : {}) };
      }),
    })),
    keys: list(v.keys).slice(0, 48).map(k => (k && typeof k.id === 'string' ? {
      id: k.id, name: String(k.name ?? 'Look').slice(0, 24), color: isHex(k.color) ? k.color : '#ffd9a0', zones: cleanZones(k.zones),
      scenes: list(k.scenes).filter(s => typeof s === 'string'), party: k.party ? (({ beat0: _b, ...p }) => p)(cleanParty(k.party)) : undefined,
    } : null)),
    laneLooks: looks, palettes: palettes.length ? palettes : DEFAULT_PALETTES,
    lastCall: num(v.lastCall, 10, 0, 60), guardMin: num(v.guardMin, 0.7, 0.3, 1), strobeHz: num(v.strobeHz, 5, 1, 12),
  };
}
