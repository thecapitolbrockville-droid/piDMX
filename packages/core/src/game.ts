// Game-aware lighting: scoring and booking systems send events ("bullseye on lane 3"),
// and piDMX answers with a short light effect on that lane (a flash, a pulse, a rainbow)
// or by holding a colour while the lane is booked. Everything here is pure, so the
// engine, the tests and the setup screen all agree on what an event does.

import { hexToRgb, rgbToHex, type RGB } from './color.js';
import type { Show } from './types.js';

/** The events piDMX knows by name. Any other short word is accepted too, as a custom event. */
export const GAME_EVENTS = [
  { type: 'session_start', label: 'Lane booked / group starts', hint: 'A booking or lane session begins.' },
  { type: 'session_end', label: 'Lane session ends', hint: 'The group is done and the lane is free.' },
  { type: 'game_start', label: 'Game starts', hint: 'A new game begins on the lane.' },
  { type: 'player_up', label: 'Next player up', hint: 'It is the next thrower\'s turn.' },
  { type: 'throw', label: 'Any scored throw', hint: 'Every throw that lands. Use "Only when the score is at least" to pick big ones.' },
  { type: 'bullseye', label: 'Bullseye', hint: 'A throw in the bullseye.' },
  { type: 'killshot', label: 'Kill shot', hint: 'A called kill shot that hits.' },
  { type: 'miss', label: 'Miss', hint: 'A throw that scores 0.' },
  { type: 'drop', label: 'Drop', hint: 'The axe hit and fell out.' },
  { type: 'perfect_round', label: 'Perfect round', hint: 'Every throw in a round hit the bullseye.' },
  { type: 'game_end', label: 'Game ends', hint: 'The last throw of the game.' },
  { type: 'winner', label: 'Winner', hint: 'A game was won (sent with or after game end).' },
  { type: 'venue_open', label: 'Venue opens', hint: 'A whole-venue event with no lane.' },
  { type: 'venue_close', label: 'Venue closes', hint: 'A whole-venue event with no lane.' },
] as const;

export type GameEventType = (typeof GAME_EVENTS)[number]['type'] | (string & {});

export interface GameEvent {
  type: GameEventType;
  /** Lane number (1, 2, ...). Missing or 0 means the whole venue. */
  lane?: number;
  /** Points for the throw, when the scoring system sends them. */
  score?: number;
  /** Who threw (shown in the event log only). */
  player?: string;
  /** Which system sent it, for the log ("arena-master", "test panel", ...). */
  source?: string;
}

/** Which lights of a lane an effect uses. */
export type LanePart = 'target' | 'seating' | 'extra';
export const LANE_PARTS: { id: LanePart; label: string }[] = [
  { id: 'target', label: 'Target lights' },
  { id: 'seating', label: 'Seating' },
  { id: 'extra', label: 'UV / extra' },
];

export interface GameLane {
  lane: number;
  name: string;
  target: string[];
  seating: string[];
  extra: string[];
}

export type EffectKind = 'flash' | 'pulse' | 'strobe' | 'rainbow' | 'hold' | 'release' | 'scene' | 'chase';
export const EFFECT_KINDS: { id: EffectKind; label: string; hint: string }[] = [
  { id: 'flash', label: 'Flash', hint: 'Blinks a colour a few times, then the lights go back to what they were.' },
  { id: 'pulse', label: 'Pulse', hint: 'Fades up to a colour and back down, once or a few times.' },
  { id: 'strobe', label: 'Strobe', hint: 'Fast white (or colour) flicker.' },
  { id: 'rainbow', label: 'Rainbow', hint: 'Runs through every colour. Good for a winner.' },
  { id: 'hold', label: 'Hold a colour', hint: 'Stays on until a "Back to normal" rule (or Clear) ends it. Good for "lane is booked".' },
  { id: 'release', label: 'Back to normal', hint: 'Ends any held colour on those lights.' },
  { id: 'scene', label: 'Play a scene', hint: 'Turns on one of your scenes, for a few seconds or until turned off.' },
  { id: 'chase', label: 'Run a chase', hint: 'Runs one of your chases for a few seconds.' },
];

export interface GameEffect {
  kind: EffectKind;
  color?: string;
  /** Second colour: shown between flashes instead of dark. */
  color2?: string;
  /** seconds (0 = until released, for hold / scene / chase) */
  duration: number;
  /** flashes or pulses in that time */
  count?: number;
  /** 0-1 */
  level?: number;
  /** seconds of fade in, for hold */
  fade?: number;
  sceneId?: string;
  chaseId?: string;
}

export interface GameRule {
  id: string;
  enabled: boolean;
  event: GameEventType;
  /** 'all' or a list of lane numbers */
  lanes: 'all' | number[];
  /** Lane lights to use, or a group for venue-wide effects. */
  parts: LanePart[];
  groupId?: string;
  /** Only when the event's score is at least this. */
  minScore?: number;
  effect: GameEffect;
}

export interface GameConfig {
  /** Master switch: when off, events are logged but do nothing. */
  enabled: boolean;
  /** Optional key that integrations must send. Empty = anyone on the network may send events. */
  key?: string;
  lanes: GameLane[];
  rules: GameRule[];
}

/** An effect playing right now (kept in the live state, so a reboot keeps a booked lane lit). */
export interface ActiveEffect {
  id: string;
  kind: 'flash' | 'pulse' | 'strobe' | 'rainbow' | 'hold';
  fixtureIds: string[];
  color: string;
  color2?: string;
  /** ms epoch */
  start: number;
  /** ms (0 = until released) */
  duration: number;
  count: number;
  level: number;
  fade: number;
  /** For hold: "lane:3" etc., so a release finds it. */
  lane?: number;
  seq: number;
}

export function emptyGameConfig(): GameConfig {
  return { enabled: true, lanes: [], rules: [] };
}

const rid = () => 'gr-' + Math.random().toString(36).slice(2, 9);

/** Find each lane's lights from the patch: ids like lane3-lane / lane3-seat / lane3-uv, or names like "Lane 3 RGB Seating". */
export function lanesFromPatch(show: Pick<Show, 'fixtures'>): GameLane[] {
  const byLane = new Map<number, GameLane>();
  for (const f of show.fixtures) {
    const m = /^lane\s*(\d+)/i.exec(f.id) ?? /\blane\s*(\d+)\b/i.exec(f.name);
    if (!m) continue;
    const n = Number(m[1]);
    if (!n) continue;
    const lane = byLane.get(n) ?? { lane: n, name: `Lane ${n}`, target: [], seating: [], extra: [] };
    const text = (f.id + ' ' + f.name).toLowerCase();
    if (/seat/.test(text)) lane.seating.push(f.id);
    else if (/\buv\b|-uv\b|white|extra/.test(text)) lane.extra.push(f.id);
    else lane.target.push(f.id);
    byLane.set(n, lane);
  }
  return [...byLane.values()].sort((a, b) => a.lane - b.lane);
}

/** The starting rules for an axe venue. */
export function defaultGameRules(): GameRule[] {
  const r = (event: GameEventType, parts: LanePart[], effect: GameEffect, extra: Partial<GameRule> = {}): GameRule =>
    ({ id: rid(), enabled: true, event, lanes: 'all', parts, effect, ...extra });
  return [
    r('session_start', ['target', 'seating'], { kind: 'hold', color: '#fff1d6', duration: 0, level: 1, fade: 2 }),
    r('session_end', ['target', 'seating', 'extra'], { kind: 'release', duration: 0 }),
    r('game_start', ['target'], { kind: 'pulse', color: '#ffffff', duration: 1.6, count: 2, level: 1 }),
    r('bullseye', ['target', 'seating'], { kind: 'flash', color: '#00ff40', duration: 1.5, count: 3, level: 1 }),
    r('killshot', ['target', 'seating', 'extra'], { kind: 'flash', color: '#ff1a10', color2: '#ffffff', duration: 2.4, count: 6, level: 1 }),
    r('perfect_round', ['target', 'seating', 'extra'], { kind: 'strobe', color: '#ffffff', duration: 2, count: 20, level: 1 }),
    r('winner', ['target', 'seating', 'extra'], { kind: 'rainbow', duration: 5, count: 2, level: 1 }),
    r('drop', ['target'], { kind: 'pulse', color: '#ff3020', duration: 0.8, count: 1, level: 0.5 }, { enabled: false }),
    r('miss', ['target'], { kind: 'pulse', color: '#3050ff', duration: 0.6, count: 1, level: 0.4 }, { enabled: false }),
  ];
}

export function defaultGameConfig(show: Pick<Show, 'fixtures'>): GameConfig {
  return { enabled: true, lanes: lanesFromPatch(show), rules: defaultGameRules() };
}

/** Clean up a game config from a file or client so it can never crash the engine. */
export function normalizeGame(input: unknown): GameConfig {
  const o = (input && typeof input === 'object' ? input : {}) as Partial<GameConfig>;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const kinds = new Set(EFFECT_KINDS.map(k => k.id));
  const parts = new Set(LANE_PARTS.map(p => p.id));
  return {
    enabled: o.enabled !== false,
    key: typeof o.key === 'string' && o.key.trim() ? o.key.trim() : undefined,
    lanes: (Array.isArray(o.lanes) ? o.lanes : []).filter((l: any) => l && Number(l.lane) > 0).map((l: any) => ({
      lane: Math.round(Number(l.lane)), name: String(l.name ?? `Lane ${l.lane}`), target: ids(l.target), seating: ids(l.seating), extra: ids(l.extra),
    })),
    rules: (Array.isArray(o.rules) ? o.rules : []).filter((r: any) => r && typeof r.event === 'string' && r.effect && kinds.has(r.effect.kind)).map((r: any) => ({
      id: typeof r.id === 'string' ? r.id : rid(),
      enabled: r.enabled !== false,
      event: String(r.event).trim().toLowerCase(),
      lanes: Array.isArray(r.lanes) ? r.lanes.map(Number).filter((n: number) => n > 0) : 'all',
      parts: Array.isArray(r.parts) ? r.parts.filter((p: string) => parts.has(p as LanePart)) : ['target'],
      groupId: typeof r.groupId === 'string' && r.groupId ? r.groupId : undefined,
      minScore: Number.isFinite(Number(r.minScore)) && r.minScore !== null && r.minScore !== '' ? Number(r.minScore) : undefined,
      effect: {
        ...r.effect,
        duration: Math.max(0, Math.min(600, Number(r.effect.duration) || 0)),
        count: r.effect.count === undefined ? undefined : Math.max(1, Math.min(200, Math.round(Number(r.effect.count) || 1))),
        level: r.effect.level === undefined ? undefined : Math.max(0, Math.min(1, Number(r.effect.level))),
        fade: r.effect.fade === undefined ? undefined : Math.max(0, Number(r.effect.fade) || 0),
      },
    })),
  };
}

/** Accept the loose shapes integrations send: {type|event, lane|lane_number, score, ...}. */
export function parseGameEvent(input: unknown, source?: string): GameEvent {
  if (!input || typeof input !== 'object') throw new Error('An event needs at least a "type", e.g. {"type":"bullseye","lane":3}.');
  const o = input as Record<string, unknown>;
  const type = String(o.type ?? o.event ?? o.event_type ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!/^[a-z0-9_.]{1,40}$/.test(type)) throw new Error('An event needs a "type" made of letters, numbers and _ (like "bullseye").');
  const laneRaw = o.lane ?? o.lane_number ?? o.laneNumber;
  const lane = laneRaw === undefined || laneRaw === null || laneRaw === '' ? undefined : Math.round(Number(laneRaw));
  if (lane !== undefined && (!Number.isFinite(lane) || lane < 0 || lane > 999)) throw new Error('"lane" must be a lane number like 3.');
  const score = o.score === undefined || o.score === null || o.score === '' ? undefined : Number(o.score);
  return {
    type,
    lane: lane || undefined,
    score: Number.isFinite(score) ? score : undefined,
    player: typeof o.player === 'string' ? o.player.slice(0, 60) : undefined,
    source: (typeof o.source === 'string' ? o.source : source)?.slice(0, 40),
  };
}

/** What to do for one event: the rules that match it, each with the lights it uses. */
export function matchRules(cfg: GameConfig, ev: GameEvent, groups: Show['groups'] = []): { rule: GameRule; lane?: number; fixtureIds: string[] }[] {
  if (!cfg.enabled) return [];
  const out: { rule: GameRule; lane?: number; fixtureIds: string[] }[] = [];
  for (const rule of cfg.rules) {
    if (!rule.enabled || (rule.event !== ev.type && rule.event !== '*')) continue;
    if (rule.minScore !== undefined && (ev.score === undefined || ev.score < rule.minScore)) continue;
    if (rule.groupId) {
      if (ev.lane && rule.lanes !== 'all' && !rule.lanes.includes(ev.lane)) continue;
      const g = groups.find(x => x.id === rule.groupId);
      out.push({ rule, lane: ev.lane, fixtureIds: g ? [...g.fixtureIds] : [] });
      continue;
    }
    // a lane event uses that lane; a venue-wide event uses every lane the rule covers
    const lanes = ev.lane ? cfg.lanes.filter(l => l.lane === ev.lane) : cfg.lanes;
    for (const l of lanes) {
      if (rule.lanes !== 'all' && !rule.lanes.includes(l.lane)) continue;
      const ids = [...new Set(rule.parts.flatMap(p => l[p] ?? []))];
      out.push({ rule, lane: l.lane, fixtureIds: ids });
    }
  }
  return out;
}

/** How long a one-shot effect lasts by default, when the rule says 0. */
const DEFAULT_SECONDS: Record<string, number> = { flash: 1.5, pulse: 1.2, strobe: 2, rainbow: 4 };

/** Turn a matched rule into the effect to play. hold/release/scene/chase are handled by the engine. */
export function makeEffect(rule: GameRule, fixtureIds: string[], lane: number | undefined, now: number, seq: number): ActiveEffect | null {
  const e = rule.effect;
  if (e.kind === 'release' || e.kind === 'scene' || e.kind === 'chase' || !fixtureIds.length) return null;
  const seconds = e.kind === 'hold' ? e.duration : (e.duration || DEFAULT_SECONDS[e.kind] || 1.5);
  return {
    id: 'fx-' + seq, kind: e.kind, fixtureIds, color: e.color || '#ffffff', color2: e.color2, start: now, duration: Math.round(seconds * 1000),
    count: Math.max(1, e.count ?? (e.kind === 'strobe' ? Math.round(seconds * 10) : e.kind === 'rainbow' ? 1 : 3)),
    level: e.level ?? 1, fade: Math.round((e.fade ?? 0) * 1000), lane, seq,
  };
}

/** The colour and level an effect shows at this moment. null = finished (or between flashes with no second colour: dark). */
export function effectLook(fx: ActiveEffect, now: number): { color: RGB; level: number } | 'done' {
  const t = now - fx.start;
  if (t < 0) return { color: hexToRgb(fx.color), level: 0 };
  if (fx.duration > 0 && t >= fx.duration) return 'done';
  const p = fx.duration > 0 ? t / fx.duration : 0;
  switch (fx.kind) {
    case 'hold': return { color: hexToRgb(fx.color), level: fx.level * (fx.fade > 0 ? Math.min(1, t / fx.fade) : 1) };
    case 'flash':
    case 'strobe': {
      const cycle = (p * fx.count) % 1;
      const on = cycle < (fx.kind === 'strobe' ? 0.3 : 0.55);
      if (on) return { color: hexToRgb(fx.color), level: fx.level };
      return fx.color2 ? { color: hexToRgb(fx.color2), level: fx.level } : { color: hexToRgb(fx.color), level: 0 };
    }
    case 'pulse': {
      const cycle = (p * fx.count) % 1;
      return { color: hexToRgb(fx.color), level: fx.level * Math.sin(Math.PI * cycle) };
    }
    case 'rainbow': {
      const hue = (p * fx.count) % 1;
      return { color: hsv(hue), level: fx.level };
    }
  }
}

function hsv(h: number): RGB {
  const i = Math.floor(h * 6), f = h * 6 - i, q = 1 - f;
  const [r, g, b] = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6];
  return { r: r * 255, g: g * 255, b: b * 255 };
}

const NAMED: [string, string][] = [
  ['white', '#ffffff'], ['warm white', '#fff1d6'], ['red', '#ff0000'], ['orange', '#ff8000'], ['amber', '#ffb347'], ['yellow', '#ffff00'],
  ['green', '#00ff40'], ['cyan', '#00e0ff'], ['blue', '#1f4dff'], ['purple', '#7a00ff'], ['pink', '#ff00c8'], ['magenta', '#ff00ff'],
];
/** A plain colour name for a hex colour ("green" rather than #00ff40). */
export function colorName(hex: string | undefined): string {
  if (!hex) return '';
  const c = hexToRgb(hex);
  let best = '', d = Infinity;
  for (const [name, h] of NAMED) {
    const n = hexToRgb(h);
    const dist = (c.r - n.r) ** 2 + (c.g - n.g) ** 2 + (c.b - n.b) ** 2;
    if (dist < d) { d = dist; best = name; }
  }
  const peak = Math.max(c.r, c.g, c.b);
  return peak < 90 ? 'dim ' + best : best;
}

/** Plain-language summary of a rule, for the setup screen and the event log. */
export function describeRule(rule: GameRule, groups: Show['groups'] = [], scenes: Show['scenes'] = [], chases: Show['chases'] = []): string {
  const ev = GAME_EVENTS.find(e => e.type === rule.event)?.label ?? rule.event;
  const where = rule.groupId ? (groups.find(g => g.id === rule.groupId)?.name ?? 'a group') :
    `${rule.parts.map(p => LANE_PARTS.find(x => x.id === p)?.label.toLowerCase()).join(' + ') || 'no lights'} on ${rule.lanes === 'all' ? 'that lane' : 'lane ' + rule.lanes.join(', ')}`;
  const e = rule.effect;
  const secs = e.duration ? ` for ${e.duration}s` : '';
  const what = e.kind === 'scene' ? `play "${scenes.find(s => s.id === e.sceneId)?.name ?? '?'}"${secs || ' until turned off'}` :
    e.kind === 'chase' ? `run "${chases.find(c => c.id === e.chaseId)?.name ?? '?'}"${secs || ' until stopped'}` :
    e.kind === 'release' ? 'go back to normal' :
    e.kind === 'hold' ? `hold ${colorName(e.color)}${e.fade ? ` (fade in ${e.fade}s)` : ''}${secs || ' until released'}` :
    `${e.kind} ${e.kind === 'rainbow' ? '' : colorName(e.color) + (e.color2 ? ' / ' + colorName(e.color2) : '') + ' '}${e.count && e.kind !== 'rainbow' && e.kind !== 'strobe' ? `x${e.count} ` : ''}${secs}`.replace(/\s+/g, ' ').trim();
  return `${ev}${rule.minScore !== undefined ? ` (score ${rule.minScore}+)` : ''}: ${what} on ${where}.`;
}

export { rgbToHex };
