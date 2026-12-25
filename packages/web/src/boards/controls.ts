// The controls you can put on a board. Each one draws itself and has an update() that runs many times
// a second to show what the lights are really doing.

import {
  cueStatus, GAME_EVENTS, LANE_STATUSES, obeyButton, partyLook, partyRate, PARTY_EFFECTS, PARTS, hexToRgb, rgbToHex, ProfileRegistry,
  type BoardItem, type BoardItemType, type BoardZone, type LanePart, type LaneStatus, type Palette, type PartyState,
} from '@pidmx/core';
import { h } from '../ui.js';
import { cls, colorRow, css, fader, glow, hold, key, sheet, SWATCHES, text } from './parts.js';
import { laneList, lanesName, type Ctx, type Lamp } from './link.js';

export interface Control { el: HTMLElement; update(): void }
type Make = (x: Ctx, it: BoardItem) => Control;

const pct = (v: number) => Math.round(v * 100) + '%';
export const PART_NAME: Record<LanePart, string> = { target: 'Targets', seating: 'Seating', extra: 'UV / white' };
const STATUS = Object.fromEntries(LANE_STATUSES.map(s => [s.id, s])) as Record<LaneStatus, (typeof LANE_STATUSES)[number]>;
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const mmss = (ms: number) => { const s = Math.max(0, Math.round(Math.abs(ms) / 1000)), hh = Math.floor(s / 3600); return (hh ? hh + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') : String(Math.floor(s / 60))) + ':' + String(s % 60).padStart(2, '0'); };
const head = (t: string, ...more: (Node | null)[]) => h('div', { class: 'hd' }, h('b', null, t), ...more);
const panel = (c: string, ...kids: (Node | string | null)[]) => h('div', { class: 'ctl ' + c }, ...kids);
/** Black on a light key, white on a dark one. */
const inkOn = (hex: string) => { const { r, g, b } = hexToRgb(hex); return r * 0.3 + g * 0.59 + b * 0.11 > 140 ? '#15120e' : '#fff'; };

// ---------- lanes ----------

const TARGET_SVG = '<svg viewBox="0 0 80 80" aria-hidden="true"><g class="wood"><rect width="80" height="80"/></g><path d="M16 0v80M32 0v80M48 0v80M64 0v80" stroke="#7d5930" stroke-width="1.2"/><g fill="none" stroke-width="2.6"><circle cx="40" cy="42" r="29" stroke="#26221d"/><circle cx="40" cy="42" r="20" stroke="#a8261a"/><circle cx="40" cy="42" r="11" stroke="#26221d"/></g><circle cx="40" cy="42" r="4.5" fill="#a8261a"/><circle cx="19" cy="12" r="3.4" fill="#2c6fa8"/><circle cx="61" cy="12" r="3.4" fill="#2c6fa8"/></svg>';
/** A look down the lane: the target, the table lights in front and the UV haze, lit by what the lights are doing. */
function laneWindow() {
  const el = h('div', { class: 'win' });
  el.innerHTML = `<i class="uv"></i><div class="tg">${TARGET_SVG}<i class="lit"></i></div><i class="seat"></i>`;
  return el;
}
function lightWindow(x: Ctx, z: BoardZone, win: HTMLElement) {
  glow(win, x.lamp(z.parts.target[0]), '--t'); glow(win, x.lamp(z.parts.seating[0]), '--s'); glow(win, x.lamp(z.parts.extra[0]), '--u');
}
const brightest = (ls: Lamp[]) => ls.reduce((a, b) => (b.level > a.level ? b : a), { hex: '#000000', level: 0 });

function laneText(x: Ctx, n: number): { a: string; b: string; st: string } {
  const z = x.board.zones[`lane:${n}`], st = x.status(n), now = x.now();
  if (!st) return { a: z?.color ? 'Custom colour' : 'House look', b: '', st: 'none' };
  if (st === 'playing' || st === 'last') return { a: STATUS[st].label, b: z.endsAt ? mmss(z.endsAt - now) : z.startedAt ? mmss(now - z.startedAt) : '', st };
  if (st === 'done') return { a: STATUS[st].label, b: '+' + mmss(now - z.endsAt!), st };
  return { a: STATUS[st].label, b: '', st };
}

/** Everything about one lane (or every linked lane) in one place. */
export function laneSheet(x: Ctx, n: number) {
  const lanes = x.gangLanes(n), zones = lanes.map(l => `lane:${l}`);
  const st = x.status(n), playing = st === 'playing' || st === 'last' || st === 'done';
  const act = (a: 'start' | 'ready' | 'clean' | 'dark' | 'release', minutes?: number) => { x.link.fire({ op: 'board.lane', lanes, act: a, minutes }); };
  let close = () => {};
  const done = (f: () => void, msg: string) => () => { f(); x.say(`${lanesName(lanes)}: ${msg}`); close(); };
  const cur = x.board.zones[`lane:${n}`];
  const partF = (p: LanePart) => { const f = fader(PART_NAME[p], v => x.link.fire({ op: 'board.zone', zones, set: { parts: { [p]: v } } }), { flat: true }); f.set(cur?.parts?.[p] ?? 1); return h('div', { class: 'frow' }, h('span', null, PART_NAME[p]), f.el); };
  close = sheet(lanesName(lanes), [
    h('h3', null, playing ? 'Session' : 'Start a session'),
    h('div', { class: 'keys' }, ...(playing
      ? [key('+15 min', () => { x.link.fire({ op: 'board.time', lanes, minutes: 15 }); x.say(`${lanesName(lanes)}: 15 minutes added`); }), key('−5 min', () => x.link.fire({ op: 'board.time', lanes, minutes: -5 })), key('No limit', done(() => act('start', 0), 'playing, no time limit')), key('End session', done(() => act('release'), 'session ended'), 'red')]
      : [30, 60, 90, 120].map(m => key(m + ' min', done(() => act('start', m), `playing for ${m} minutes`))).concat(key('No limit', done(() => act('start', 0), 'playing, no time limit'))))),
    h('h3', null, 'Lane is'),
    h('div', { class: 'keys' }, ...(['ready', 'clean', 'dark'] as const).map(s => key(STATUS[s].label, done(() => act(s), STATUS[s].label.toLowerCase()), st === s ? 'on' : '', STATUS[s].hint)), key('House look', done(() => act('release'), 'back to the house look'), st ? '' : 'on', 'Let go of this lane: it follows the look the rest of the room has.')),
    h('h3', null, 'Group colour'),
    colorRow(c => x.link.fire({ op: 'board.zone', zones, set: { color: c } }), { label: 'No colour', go: () => x.link.fire({ op: 'board.zone', zones, set: { color: null } }) }),
    h('p', { class: 'note' }, 'Colours the seating and UV lights. While the lane is playing the target stays close to white, so it is easy to throw at.'),
    h('h3', null, 'Balance'), ...PARTS.filter(p => x.lane(n)?.parts[p].length).map(partF),
  ]);
}

function startStop(x: Ctx, n: number) {
  const lanes = x.gangLanes(n), st = x.status(n);
  if (st === 'playing' || st === 'last' || st === 'done') { x.link.fire({ op: 'board.lane', lanes, act: 'release' }); x.say(`${lanesName(lanes)}: session ended`); }
  else { x.link.fire({ op: 'board.lane', lanes, act: 'start', minutes: x.minutes }); x.say(`${lanesName(lanes)}: playing${x.minutes ? `, ends ${clock(x.now() + x.minutes * 60_000)}` : ''}`); }
}

const lanes: Make = (x, it) => {
  const nums = (it.opt?.lanes?.length ? it.opt.lanes : x.lanes.map(z => z.lane!)).filter(n => x.lane(n));
  const compact = it.opt?.size === 'compact';
  const mins = h('select', { 'aria-label': 'Session length', onchange: (e: Event) => { x.minutes = Number((e.target as HTMLSelectElement).value); try { localStorage.setItem('pidmx-session-min', String(x.minutes)); } catch { /* private window */ } x.touch(); } },
    [30, 45, 60, 90, 120, 0].map(m => h('option', { value: String(m), selected: m === x.minutes }, m ? m + ' min' : 'No limit')));
  const link = key('Link all', () => { const ids = nums.map(n => `lane:${n}`), all = ids.every(i => x.sel.has(i)); for (const i of ids) all ? x.sel.delete(i) : x.sel.add(i); x.touch(); x.say(all ? 'Unlinked' : `${lanesName(nums)} linked: they move together`); }, 'small', 'Link these lanes so one fader or key moves them all');
  const strips = nums.map(n => {
    const z = x.lane(n)!, id = z.id, win = laneWindow();
    const a = h('b'), b = h('span', { class: 'num' });
    const capBtn = key(String(n), () => { x.select(id); x.say(x.sel.size ? `${lanesName([...x.sel].filter(s => s.startsWith('lane:')).map(s => Number(s.slice(5))))} linked` : 'Nothing linked'); }, 'lanecap', 'Link: linked lanes move together');
    const f = compact ? null : fader(`Lane ${n} level`, v => x.link.fire({ op: 'board.zone', zones: x.gang(id), set: { level: v } }));
    const go = compact ? null : key('Start', () => startStop(x, n), 'go');
    const open = h('button', { type: 'button', class: 'winbtn', title: `Lane ${n}: time, colour, balance`, 'aria-label': `Lane ${n} settings`, onclick: () => laneSheet(x, n) }, win, h('span', { class: 'lcd2' }, a, b));
    const el = h('div', { class: 'lane', 'data-lane': String(n) }, capBtn, open, f ? h('div', { class: 'fbox' }, f.el) : null, go);
    return { el, up: () => {
      lightWindow(x, z, win);
      const t = laneText(x, n); text(a, t.a); text(b, t.b); if (el.dataset.st !== t.st) el.dataset.st = t.st;
      cls(el, 'linked', x.sel.has(id)); cls(el, 'dimmed', x.board.focus.length > 0 && !x.board.focus.includes(n)); capBtn.setAttribute('aria-pressed', String(x.sel.has(id)));
      if (f) { f.set(x.board.zones[id]?.level ?? 1); f.meter(brightest(PARTS.map(p => x.lamp(z.parts[p][0])))); }
      if (go) { const on = t.st === 'playing' || t.st === 'last' || t.st === 'done'; text(go, on ? 'End' : 'Start'); cls(go, 'on', on); }
    } };
  });
  return { el: panel('lanes' + (compact ? ' compact' : it.w / nums.length < 2.2 ? ' tight' : ''), head(lanesName(nums), h('label', { class: 'mins' }, 'Start for ', mins), link), h('div', { class: 'strips', style: `--n:${nums.length}` }, ...strips.map(s => s.el))),
    update: () => { strips.forEach(s => s.up()); const want = String(x.minutes); if (mins.value !== want && document.activeElement !== mins) mins.value = want; cls(link, 'on', nums.every(n => x.sel.has(`lane:${n}`))); } };
};

// ---------- areas ----------

export function zoneSheet(x: Ctx, z: BoardZone) {
  const zones = x.gang(z.id), names = zones.map(i => x.zone(i)?.name).join(', ');
  sheet(names, [
    h('h3', null, 'Colour'),
    colorRow(c => x.link.fire({ op: 'board.zone', zones, set: { color: c } }), { label: 'House look', go: () => { x.link.fire({ op: 'board.release', zones }); x.say(`${names}: back to the house look`); } }),
    h('p', { class: 'note' }, 'House look lets go of these lights, so they follow the rest of the room.'),
  ]);
}
const areas: Make = (x) => {
  const rows = x.rig.filter(z => z.kind !== 'lane').map(z => {
    const lamp = h('button', { type: 'button', class: 'dome', title: 'Colour', 'aria-label': z.name + ' colour', onclick: () => (z.kind === 'effect' ? flip() : zoneSheet(x, z)) });
    const flip = () => { const on = !!x.board.zones[z.id]?.color; x.link.fire(on ? { op: 'board.release', zones: [z.id] } : { op: 'board.zone', zones: [z.id], set: { color: '#ffffff' } }); x.say(`${z.name}: ${on ? 'off' : 'on'}`); };
    const f = z.kind === 'effect' ? null : fader(z.name, v => x.link.fire({ op: 'board.zone', zones: x.gang(z.id), set: { level: v } }), { flat: true });
    const sw = z.kind === 'effect' ? key('On', flip) : null;
    const nm = h('button', { type: 'button', class: 'nm', title: 'Link', onclick: () => x.select(z.id) }, z.name);
    const el = h('div', { class: 'area' }, nm, lamp, f ? f.el : sw);
    return { el, up: () => { const l = x.lamp(z.parts.seating[0]); glow(lamp, l); cls(el, 'linked', x.sel.has(z.id)); f?.set(x.board.zones[z.id]?.level ?? 1); f?.meter(l); if (sw) { const on = !!x.board.zones[z.id]?.color; cls(sw, 'on', on); text(sw, on ? 'On' : x.board.party.on && x.board.party.parts.effects ? 'On with party' : 'Off'); } } };
  });
  return { el: panel('areas', head('Reception & walls'), h('div', { class: 'arows' }, ...rows.map(r => r.el))), update: () => rows.forEach(r => r.up()) };
};

// ---------- faders ----------

const fdrTarget = (x: Ctx, t: string): { name: string; get: () => number; set: (v: number) => void; lamp: () => Lamp; fmt?: (v: number) => string } => {
  const ln = x.lanes.map(z => z.id);
  if (t === 'energy') return { name: 'Energy', get: () => x.board.party.energy, set: v => x.link.fire({ op: 'board.party', set: { energy: v } }), lamp: () => ({ hex: x.cfg.palettes.find(p => p.id === x.board.party.palette)?.colors[0] ?? '#ff00c8', level: x.board.party.on ? x.board.party.energy : 0 }) };
  if ((PARTS as string[]).includes(t)) { const p = t as LanePart; return { name: PART_NAME[p], get: () => x.board.zones[ln[0]]?.parts?.[p] ?? 1, set: v => x.link.fire({ op: 'board.zone', zones: ln, set: { parts: { [p]: v } } }), lamp: () => brightest(x.lanes.map(z => x.lamp(z.parts[p][0]))) }; }
  const z = x.zone(t);
  if (z) return { name: z.kind === 'lane' ? `Lane ${z.lane}` : z.name, get: () => x.board.zones[t]?.level ?? 1, set: v => x.link.fire({ op: 'board.zone', zones: x.gang(t), set: { level: v } }), lamp: () => brightest(PARTS.flatMap(p => z.parts[p].map(i => x.lamp(i)))) };
  return { name: 'Master', get: () => x.link.live?.master ?? 1, set: v => x.link.fire({ op: 'master', value: v }), lamp: () => ({ hex: '#e9dfc8', level: x.link.live?.blackout ? 0 : x.link.live?.master ?? 1 }) };
};
export const faderTargets = (x: Ctx): [string, string][] => [['master', 'Master'], ['energy', 'Party energy'], ...PARTS.map(p => [p, 'All ' + PART_NAME[p].toLowerCase()] as [string, string]), ...x.rig.filter(z => z.kind !== 'effect').map(z => [z.id, z.name] as [string, string])];
const faderC: Make = (x, it) => {
  const t = fdrTarget(x, it.opt?.target ?? 'master'), out = h('span', { class: 'num' }), f = fader(t.name, t.set);
  return { el: panel('fader' + (it.opt?.target === 'master' || !it.opt?.target ? ' master' : ''), out, h('div', { class: 'fbox' }, f.el), h('b', null, t.name)), update: () => { const v = t.get(); f.set(v); f.meter(t.lamp()); text(out, String(Math.round(v * 100))); } };
};

// ---------- party ----------

const palOf = (x: Ctx): Palette => x.cfg.palettes.find(p => p.id === x.board.party.palette) ?? x.cfg.palettes[0];
export const PAUSED = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Steps since the party started, the same sum the engine does. */
function phase(x: Ctx) {
  const P = x.board.party, m = x.link.live?.music, now = x.now();
  const beats = m?.on && m.bpm > 0 ? m.beats + Math.min(1, ((now - m.lastBeat) / 60_000) * m.bpm) : Math.max(0, ((now - (P.beat0 || 1.7e12)) / 60_000) * P.bpm);
  return { beats, steps: beats * partyRate(P.energy) };
}
const party: Make = (x) => {
  const n = x.lanes.length || 8, cells = Array.from({ length: n }, () => h('i'));
  const sub = h('span', { class: 'sub' });
  const b = h('button', { type: 'button', class: 'party', onclick: () => { const on = !x.board.party.on; x.link.fire({ op: 'board.party', set: { on } }); x.say(on ? `Party lighting on: ${palOf(x).name}` : 'Party lighting off. Everything is back where it was'); } },
    h('span', { class: 'marq', style: `--n:${Math.ceil(n / 2)}` }, ...cells), h('span', { class: 'ttl' }, 'Party lighting'), sub);
  return { el: panel('partybox', b), update: () => {
    const P = x.board.party, pal = palOf(x), c = pal.colors.map(hexToRgb), ph = PAUSED ? 0 : phase(x).steps;
    cls(b, 'on', P.on); b.setAttribute('aria-pressed', String(P.on));
    css(b, '--p0', pal.colors[0]); css(b, '--p1', pal.colors[1] ?? pal.colors[0]);
    text(sub, P.on ? `${PARTY_EFFECTS.find(e => e.id === P.effect)!.label}, ${pal.name}` : 'Press to start');
    cells.forEach((el, i) => { const k = partyLook(P.effect, i, n, ph, c, P.energy); glow(el, { hex: rgbToHex(k.c), level: k.level * (P.on ? 1 : 0.35) }); });
  } };
};
const effects: Make = (x) => {
  const n = Math.min(8, x.lanes.length || 8);
  const ks = PARTY_EFFECTS.map(e => {
    const cells = Array.from({ length: n }, () => h('i'));
    const b = key([h('span', { class: 'prev' }, ...cells), h('span', null, e.label)], () => { x.link.fire({ op: 'board.party', set: { effect: e.id } }); x.say(`${e.label}: ${e.hint}`); }, 'fx', e.hint);
    return { b, cells, id: e.id };
  });
  return { el: panel('effects', head('Moves'), h('div', { class: 'grid2' }, ...ks.map(k => k.b))), update: () => {
    const P = x.board.party, c = palOf(x).colors.map(hexToRgb), ph = PAUSED ? 1 : phase(x).steps;
    for (const k of ks) { const on = P.effect === k.id; cls(k.b, 'on', on); k.b.setAttribute('aria-pressed', String(on)); k.cells.forEach((el, i) => { const v = partyLook(k.id, i, n, ph, c, Math.max(P.energy, 0.6)); glow(el, { hex: rgbToHex(v.c), level: v.level * (on ? 1 : 0.5) }); }); }
  } };
};
function paletteSheet(x: Ctx) {
  const name = h('input', { type: 'text', value: 'My colours', maxlength: '24', id: 'palName', 'aria-label': 'Name' });
  const cols = ['#ff00c8', '#ffe000', '#00e0ff'].map((c, i) => h('input', { type: 'color', value: c, 'aria-label': `Colour ${i + 1}` }));
  sheet('Add party colours', [h('label', { class: 'fld' }, 'Name', name), h('div', { class: 'frow' }, h('span', null, 'Colours'), ...cols)],
    [{ label: 'Save colours', c: 'go', go: () => { const p: Palette = { id: 'p-' + Date.now().toString(36), name: name.value.trim() || 'My colours', colors: cols.map(c => c.value) }; x.save({ palettes: [...x.cfg.palettes, p] }); x.link.fire({ op: 'board.party', set: { palette: p.id } }); x.say(`${p.name} added`); } }]);
}
const palettes: Make = (x) => {
  const ks = x.cfg.palettes.map(p => ({ p, b: key([h('span', { class: 'stripe', style: `background:linear-gradient(90deg,${p.colors.map((c, i) => `${c} ${(i / p.colors.length) * 100}% ${((i + 1) / p.colors.length) * 100}%`).join(',')})` }), h('span', null, p.name)], () => { x.link.fire({ op: 'board.party', set: { palette: p.id } }); x.say(`Party colours: ${p.name}`); }, 'pal') }));
  return { el: panel('palettes', head('Colours', x.setup ? key('Add', () => paletteSheet(x), 'small') : null), h('div', { class: 'col scrolly' }, ...ks.map(k => k.b))), update: () => ks.forEach(k => cls(k.b, 'on', x.board.party.palette === k.p.id)) };
};
const tempo: Make = (x) => {
  const bpm = h('span', { class: 'num big' }), beat = h('i', { class: 'beat' });
  const set = (d: number) => x.link.fire({ op: 'board.party', set: { bpm: Math.round(x.board.party.bpm * d) } });
  const tap = h('button', { type: 'button', class: 'key tap', onpointerdown: (e: Event) => { e.preventDefault(); x.link.fire({ op: 'board.tap' }); }, onkeydown: (e: KeyboardEvent) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); x.link.fire({ op: 'board.tap' }); } } }, beat, 'Tap the beat');
  const mus = x.music ? key('Follow music', () => x.link.fire({ op: 'music.set', on: !x.link.live?.music.on }), 'small', 'Use the beat from Music sync') : null;
  return { el: panel('tempo', head('Tempo', mus), h('div', { class: 'bpm' }, bpm, h('span', null, 'BPM')), h('div', { class: 'keys' }, key('Half', () => set(0.5), 'small'), key('−', () => x.link.fire({ op: 'board.party', set: { bpm: x.board.party.bpm - 1 } }), 'small', 'One slower'), key('+', () => x.link.fire({ op: 'board.party', set: { bpm: x.board.party.bpm + 1 } }), 'small', 'One faster'), key('Double', () => set(2), 'small')), tap),
    update: () => { const m = x.link.live?.music, on = !!m?.on && m.bpm > 0; text(bpm, String(Math.round(on ? m!.bpm : x.board.party.bpm))); css(beat, '--b', PAUSED ? '1' : (1 - (phase(x).beats % 1)).toFixed(2)); if (mus) cls(mus, 'on', !!m?.on); } };
};
const hits: Make = (x) => {
  const K = [['strobe', 'Strobe', 'Every light except a target in play'], ['white', 'White', 'Full white'], ['color', 'Colour', 'Everything in the first party colour'], ['uv', 'UV', 'Deep violet'], ['drop', 'Drop', 'Dark until you let go']] as const;
  const ks = K.map(([k, l, t]) => hold([h('span', null, l)], 'hit h-' + k, () => { x.link.fire({ op: 'board.hit', kind: k, down: true }); x.say(`${l}: ${t}`); }, () => x.link.fire({ op: 'board.hit', kind: k, down: false }), t));
  return { el: panel('hits', head('Hold for a hit'), h('div', { class: 'hitgrid' }, ...ks)), update: () => css(ks[2], '--c', palOf(x).colors[0]) };
};
const spinner: Make = (x) => {
  const fx = x.rig.find(z => z.kind === 'effect');
  const dial = h('div', { class: 'dial', role: 'slider', tabindex: '0', 'aria-label': 'Spin speed', 'aria-valuemin': '-100', 'aria-valuemax': '100' }, h('i'));
  const out = h('span', { class: 'num' });
  const send = (v: number) => x.link.fire({ op: 'board.party', set: { spin: Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100 } });
  const val = () => (typeof x.board.party.spin === 'number' ? x.board.party.spin : 0);
  let g: { x: number; y: number; v: number } | null = null;
  dial.addEventListener('pointerdown', e => { dial.setPointerCapture(e.pointerId); g = { x: e.clientX, y: e.clientY, v: val() }; });
  dial.addEventListener('pointermove', e => { if (g) send(g.v + (e.clientX - g.x - (e.clientY - g.y)) / 120); });
  for (const ev of ['pointerup', 'pointercancel']) dial.addEventListener(ev, () => { g = null; });
  dial.addEventListener('keydown', e => { const d = ({ ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); send(val() + d); } });
  const sway = key('Sway', () => x.link.fire({ op: 'board.party', set: { spin: 'sway' } }), 'small'), auto = key('Auto', () => x.link.fire({ op: 'board.party', set: { spin: 'auto' } }), 'small', 'The light\'s own program');
  return { el: panel('spinner', head(fx ? fx.name : 'Party light'), dial, out, h('div', { class: 'keys' }, sway, auto)), update: () => {
    const s = x.board.party.spin; css(dial, '--a', `${val() * 135}deg`); dial.setAttribute('aria-valuenow', String(Math.round(val() * 100))); cls(dial, 'idle', typeof s !== 'number'); cls(sway, 'on', s === 'sway'); cls(auto, 'on', s === 'auto');
    text(out, s === 'sway' ? 'Back and forth' : s === 'auto' ? 'Own program' : Math.abs(s) < 0.06 ? 'Slowest' : `${s < 0 ? 'Left' : 'Right'} ${Math.round(Math.abs(s) * 100)}`);
  } };
};
const PARTY_PARTS: [keyof PartyState['parts'], string][] = [['target', 'Targets'], ['seating', 'Seating'], ['extra', 'UV'], ['areas', 'Reception & walls'], ['effects', 'Party light']];
const partsC: Make = (x) => {
  const ks = PARTY_PARTS.map(([k, l]) => ({ k, b: key(l, () => { x.link.fire({ op: 'board.party', set: { parts: { [k]: !x.board.party.parts[k] } } }); }, 'tog') }));
  return { el: panel('partsc', head('Joins in'), h('div', { class: 'col' }, ...ks.map(k => k.b))), update: () => ks.forEach(k => { const on = x.board.party.parts[k.k]; cls(k.b, 'on', on); k.b.setAttribute('aria-pressed', String(on)); }) };
};

// ---------- memory keys, looks, cues ----------

export function recordSheet(x: Ctx, slot: number) {
  const cur = x.cfg.keys[slot];
  const name = h('input', { type: 'text', value: cur?.name ?? '', maxlength: '24', placeholder: 'Birthday, League, Closing...', id: 'keyName', 'aria-label': 'Name' });
  let color: string | undefined = cur?.color;
  const sws = SWATCHES.map(([n, c]) => h('button', { type: 'button', class: 'sw' + (c === color ? ' on' : ''), title: n, 'aria-label': n, style: `--c:${c}`, onclick: (e: Event) => { color = c; sws.forEach(s => cls(s, 'on', s === e.currentTarget)); } }));
  const off = () => { x.rec = false; x.touch(); };
  const acts: { label: string; c?: string; go?: () => unknown }[] = [{ label: cur ? 'Record over it' : 'Record', c: 'red', go: () => { const nm = name.value.trim() || `Key ${slot + 1}`; x.link.cmd({ op: 'board.record', slot, name: nm, color }).then(() => x.say(`Recorded on key ${slot + 1}: ${nm}`), e => x.say((e as Error).message)); off(); } }];
  if (cur) acts.push({ label: 'Rename only', go: () => { x.save({ keys: x.cfg.keys.map((k, i) => (i === slot && k ? { ...k, name: name.value.trim() || k.name, color: color ?? k.color } : k)) }); off(); } }, { label: 'Clear key', go: () => { x.save({ keys: x.cfg.keys.map((k, i) => (i === slot ? null : k)) }); x.say(`Key ${slot + 1} cleared`); off(); } });
  sheet(`Key ${slot + 1}`, [h('p', { class: 'note' }, 'Stores what the board is doing now: lane and room colours, levels, the party setup if it is on, and the house look. Sessions and clocks are never stored, so a key can\'t end a game.'), h('label', { class: 'fld' }, 'Name', name), h('h3', null, 'Key colour'), h('div', { class: 'swrow' }, ...sws)], acts);
  setTimeout(() => name.focus(), 50);
}
const keys: Make = (x, it) => {
  const from = it.opt?.from ?? 0, n = it.opt?.count ?? 8;
  const ks = Array.from({ length: n }, (_, i) => { const slot = from + i, k = x.cfg.keys[slot] ?? null;
    const b = key(k ? k.name : 'Empty', () => { if (x.rec) return recordSheet(x, slot); if (!k) { x.say(x.setup ? 'Empty key. Press Record, then this key, to store a look' : 'Empty key'); return; } x.link.fire({ op: 'board.recall', id: k.id }); x.say(k.name); }, 'mem' + (k ? '' : ' empty'));
    if (k) { css(b, '--c', k.color); css(b, '--ink', inkOn(k.color)); }
    return { b, k }; });
  const rec = x.setup ? key('Record', () => { x.rec = !x.rec; x.touch(); x.say(x.rec ? 'Record armed: press the key to store this look on' : 'Record off'); }, 'small rec', 'Then press a key to store the look on it') : null;
  return { el: panel('keysc', head('Memory keys', rec), h('div', { class: 'grid2 memgrid scrolly' }, ...ks.map(k => k.b))), update: () => { ks.forEach(({ b, k }) => { cls(b, 'on', !!k && x.board.key === k.id); cls(b, 'armed', x.rec); }); if (rec) cls(rec, 'on', x.rec); } };
};
const looks: Make = (x) => {
  const ks = x.show.scenes.filter(s => s.mode !== 'flash').map(s => { const b = key(s.name, () => { x.link.fire({ op: 'scene.toggle', id: s.id }); x.say(`House look: ${s.name}`); }, 'lookk'); css(b, '--c', s.color ?? '#ffd9a0'); css(b, '--ink', inkOn(s.color ?? '#ffd9a0')); return { b, id: s.id }; });
  return { el: panel('looks', head('House look'), h('div', { class: 'grid2 scrolly' }, ...ks.map(k => k.b))), update: () => { const on = new Set(x.link.live?.scenes.filter(s => s.off === undefined).map(s => s.id)); ks.forEach(k => { cls(k.b, 'on', on.has(k.id)); k.b.setAttribute('aria-pressed', String(on.has(k.id))); }); } };
};
const cues: Make = (x) => {
  const l = x.show.cueLists?.[0]; if (!l) return { el: panel('cuesc', head('Cue list'), h('p', { class: 'note' }, 'No cue lists in this show yet.')), update: () => {} };
  const a = h('b'), b = h('span'), bar = h('i');
  return { el: panel('cuesc', head(l.name), h('div', { class: 'lcd2 wide' }, a, b, h('span', { class: 'bar' }, bar)), h('div', { class: 'keys' }, key('Back', () => x.link.fire({ op: 'cue.back', id: l.id })), key('Go', () => x.link.fire({ op: 'cue.go', id: l.id }), 'go on'))),
    update: () => { const s = cueStatus(x.show, x.link.live, l.id, x.now()); text(a, s.current ? s.current.name : 'Not running'); text(b, s.next ? 'Next: ' + s.next.name : 'End of the list'); css(bar, 'width', pct(s.progress)); } };
};

// ---------- room map ----------

/** The room from above. Tap to link lanes and areas; when programming, tap single lights. */
const map: Make = (x) => {
  const L = x.lanes, half = Math.ceil(L.length / 2), ns = 'http://www.w3.org/2000/svg';
  const W = 200, H = Math.max(80, half * 26 + 24), rh = (H - 24) / Math.max(1, half);
  const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.setAttribute('role', 'group'); s.setAttribute('aria-label', 'Room from above');
  const add = (tag: string, a: Record<string, string | number>, parent: Element = s) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); parent.append(e); return e as SVGElement; };
  add('rect', { x: 1, y: 1, width: W - 2, height: H - 2, rx: 2, class: 'floor' });
  const ups: (() => void)[] = [];
  const dot = (f: string, z: BoardZone, cx: number, cy: number, r: number, what: string) => {
    const g = add('g', { class: 'mdot', tabindex: 0, role: 'button', 'aria-label': `${z.name} ${what}` });
    add('circle', { cx, cy, r: r * 2.4, class: 'halo' }, g); add('circle', { cx, cy, r, class: 'core' }, g); add('circle', { cx, cy, r: r + 4, class: 'hitarea' }, g);
    const act = (e: Event) => { e.stopPropagation(); if (x.fsel.has(f)) x.fsel.delete(f); else x.fsel.add(f); x.touch(); x.say(`${z.name}, ${what}${x.fsel.has(f) ? ' picked' : ' unpicked'}`); };
    if (programming) { g.addEventListener('click', act); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(e); } }); } else g.removeAttribute('tabindex');
    ups.push(() => { glow(g, x.lamp(f)); cls(g, 'picked', x.fsel.has(f)); });
  };
  const programming = x.setup && document.querySelector('.deck')?.getAttribute('data-board') === 'b-program';
  L.forEach((z, i) => {
    const left = i < half, row = left ? half - 1 - i : i - half, y = 20 + row * rh, x0 = left ? 6 : W - 76;
    const g = add('g', { class: 'mlane', role: 'button', tabindex: 0, 'aria-label': z.name });
    add('rect', { x: x0, y: y + 1, width: 70, height: rh - 2, class: 'bay' }, g);
    const t = add('text', { x: left ? x0 + 62 : x0 + 8, y: y + rh / 2 + 3, 'text-anchor': 'middle' }, g); t.textContent = String(z.lane);
    const pick = () => { if (programming) { const ids = PARTS.flatMap(p => z.parts[p]), all = ids.every(f => x.fsel.has(f)); ids.forEach(f => (all ? x.fsel.delete(f) : x.fsel.add(f))); x.touch(); } else x.select(z.id); };
    g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    ups.push(() => { cls(g, 'picked', x.sel.has(z.id)); const st = x.status(z.lane!) ?? 'none'; if (g.dataset.st !== st) g.dataset.st = st; });
    const px: Record<LanePart, number> = { target: left ? x0 + 7 : x0 + 63, extra: left ? x0 + 22 : x0 + 48, seating: left ? x0 + 44 : x0 + 26 };
    for (const p of PARTS) z.parts[p].forEach((f, k) => dot(f, z, px[p], y + rh / 2 + k * 5, p === 'target' ? 4.6 : 3.6, PART_NAME[p].toLowerCase()));
  });
  const rest = x.rig.filter(z => z.kind !== 'lane');
  rest.forEach((z, i) => { const y = 26 + (i + 0.5) * ((H - 32) / rest.length); const f = z.parts.seating[0]; dot(f, z, W / 2, y - 3, 5, ''); const t = add('text', { x: W / 2, y: y + 11, 'text-anchor': 'middle', class: 'an' }); t.textContent = z.name.replace(/ \(.*/, ''); });
  add('text', { x: W / 2, y: 12, 'text-anchor': 'middle', class: 'an' }).textContent = 'Back wall';
  const act = programming ? h('div', { class: 'keys' }, ...([['target', 'Targets'], ['seating', 'Seating'], ['extra', 'UV']] as [LanePart, string][]).map(([p, l]) => key(l, () => { const ids = L.flatMap(z => z.parts[p]), all = ids.every(f => x.fsel.has(f)); ids.forEach(f => (all ? x.fsel.delete(f) : x.fsel.add(f))); x.touch(); }, 'small')), key('None', () => { x.fsel.clear(); x.touch(); }, 'small')) : null;
  return { el: panel('map', head(programming ? 'Pick lights' : 'Room'), h('div', { class: 'mapbox' }, s as unknown as Node), act), update: () => ups.forEach(u => u()) };
};

const color: Make = (x) => {
  const tgt = () => (x.sel.size ? [...x.sel] : x.lanes.map(z => z.id)), nm = h('span', { class: 'sub' });
  return { el: panel('colorc', head('Colour', nm), colorRow(c => x.link.fire({ op: 'board.zone', zones: tgt(), set: { color: c } }), { label: 'House look', go: () => x.link.fire({ op: 'board.release', zones: tgt() }) })), update: () => text(nm, x.sel.size ? 'Linked: ' + [...x.sel].map(i => x.zone(i)?.short).join(', ') : 'All lanes') };
};

// ---------- games ----------

const calls: Make = (x) => {
  const pick = new Set<number>([x.lanes[0]?.lane ?? 1]);
  const caps = x.lanes.map(z => key(String(z.lane), () => { if (pick.has(z.lane!) && pick.size > 1) pick.delete(z.lane!); else pick.add(z.lane!); }, 'lanecap'));
  const all = key('All', () => { const full = pick.size === x.lanes.length; pick.clear(); (full ? x.lanes.slice(0, 1) : x.lanes).forEach(z => pick.add(z.lane!)); }, 'small');
  const want = ['bullseye', 'killshot', 'perfect_round', 'winner', 'game_start'];
  const rules = new Set(x.show.game.rules.filter(r => r.enabled).map(r => r.event));
  const evs = want.filter(e => rules.has(e)).map(e => { const g = GAME_EVENTS.find(v => v.type === e)!; const r = x.show.game.rules.find(v => v.event === e && v.enabled)!; const b = key(g.label, () => { for (const n of pick) x.link.fire({ op: 'board.event', type: e, lane: n }); x.say(`${g.label}, ${lanesName([...pick])}`); }, 'call', g.hint); css(b, '--c', e === 'winner' ? '#ffe000' : r.effect.color ?? '#ffffff'); return b; });
  const cd = key('3-2-1 throw', () => { x.link.fire({ op: 'board.countdown' }); x.say('Red, orange, yellow, green: throw'); }, 'call', 'Counts down in lights on the spotlit lanes, or every lane'); css(cd, '--c', '#00ff40');
  return { el: panel('calls', head('Call it', all), h('div', { class: 'caps' }, ...caps), h('div', { class: 'grid2' }, ...evs, cd)), update: () => { x.lanes.forEach((z, i) => cls(caps[i], 'on', pick.has(z.lane!))); cls(all, 'on', pick.size === x.lanes.length); } };
};
const duel: Make = (x) => {
  const ns = x.lanes.map(z => z.lane!); let a = ns[0], b = ns[1] ?? ns[0], ca = '#ff1a10', cb = '#1f4dff', round: { a: number; b: number } = { a: 0, b: 0 };
  const on = () => x.board.focus.length === 2 && x.board.focus.includes(a) && x.board.focus.includes(b);
  const side = (which: 'a' | 'b') => {
    const win = laneWindow(), num = h('b', { class: 'num big' }), score = h('span', { class: 'num' });
    const step = (d: number) => { if (on()) return x.say('End the face-off before changing lanes'); const other = which === 'a' ? b : a; let i = ns.indexOf(which === 'a' ? a : b); do i = (i + d + ns.length) % ns.length; while (ns[i] === other && ns.length > 1); which === 'a' ? (a = ns[i]) : (b = ns[i]); round = { a: 0, b: 0 }; };
    const w = key('Wins round', () => { const n = which === 'a' ? a : b; round[which]++; x.link.fire({ op: 'board.event', type: 'winner', lane: n }); x.say(`Lane ${n} wins the round`); }, 'call');
    const el = h('div', { class: 'corner' }, h('div', { class: 'keys' }, key('‹', () => step(-1), 'small', 'Previous lane'), num, key('›', () => step(1), 'small', 'Next lane')), win, score, w);
    return { el, w, up: () => { const n = which === 'a' ? a : b; text(num, String(n)); css(el, '--c', which === 'a' ? ca : cb); css(w, '--c', which === 'a' ? ca : cb); text(score, String(round[which])); lightWindow(x, x.lane(n)!, win); w.disabled = !on(); } };
  };
  const A = side('a'), B = side('b');
  const swap = key('Colours', () => { [ca, cb] = ca === '#ff1a10' ? ['#ff00c8', '#00e0ff'] : ca === '#ff00c8' ? ['#ff7a00', '#7a00ff'] : ['#ff1a10', '#1f4dff']; if (on()) x.link.fire({ op: 'board.duel', a, b, colorA: ca, colorB: cb }); }, 'small', 'Change the two colours');
  const go = key('Face off', () => {
    if (on()) { x.link.fire({ op: 'board.focus', lanes: [] }); x.link.fire({ op: 'board.zone', zones: [`lane:${a}`, `lane:${b}`], set: { color: null } }); x.say('Face-off over'); round = { a: 0, b: 0 }; }
    else { x.link.fire({ op: 'board.duel', a, b, colorA: ca, colorB: cb }); x.say(`Lane ${a} against lane ${b}. The other lanes dim`); }
  }, 'go');
  return { el: panel('duel', head('Face-off', swap), h('div', { class: 'ring' }, A.el, h('div', { class: 'vs' }, go), B.el)), update: () => { A.up(); B.up(); const o = on(); text(go, o ? 'End' : 'Face off'); cls(go, 'on', o); } };
};

// ---------- safety and transport ----------

const guard: Make = (x) => {
  const st = h('span', { class: 'sub' });
  const b = h('button', { type: 'button', class: 'guard', title: 'Keeps the target bright and steady on every lane in play, through party effects, strobe and the master fader. Blackout still turns everything off.', onclick: () => {
    if (x.board.guard && x.guarded().length) return void sheet('Turn the target guard off?', [h('p', null, `${lanesName(x.guarded())} ${x.guarded().length === 1 ? 'has a group' : 'have groups'} throwing. With the guard off, party effects and strobe can darken their targets.`)], [{ label: 'Turn it off', c: 'red', go: () => { x.link.fire({ op: 'board.guard', on: false }); x.say('Target guard off'); } }]);
    x.link.fire({ op: 'board.guard', on: !x.board.guard }); x.say(x.board.guard ? 'Target guard off' : 'Target guard on: targets in play stay lit');
  } }, h('span', { class: 'sw3' }, h('i')), h('b', null, 'Target guard'), st);
  return { el: panel('guardc', b), update: () => { const on = x.board.guard, g = x.guarded(); cls(b, 'on', on); b.setAttribute('aria-pressed', String(on)); text(st, !on ? 'Off' : g.length ? `Holding ${g.length === 1 ? 'lane' : 'lanes'} ${laneList(g)}` : 'On'); } };
};
const blackout: Make = (x) => {
  const st = h('span', { class: 'sub' }); let t = 0;
  const busy = () => x.lanes.some(z => { const s = x.status(z.lane!); return s === 'playing' || s === 'last' || s === 'done'; });
  const fire = (on: boolean) => { x.link.fire({ op: 'blackout', on }); x.say(on ? 'Blackout. Press again to bring the lights back' : 'Lights back'); };
  const b = hold([h('b', null, 'Blackout'), st], 'black', () => { if (x.link.live?.blackout) return fire(false); if (!busy()) return fire(true); cls(b, 'arming', true); x.say('Groups are throwing: keep holding for a full blackout'); t = window.setTimeout(() => { cls(b, 'arming', false); fire(true); }, 1000); }, () => { clearTimeout(t); cls(b, 'arming', false); }, 'Everything off. While groups are throwing you have to hold it for a second.');
  return { el: panel('blackc', b), update: () => { const on = !!x.link.live?.blackout; cls(b, 'on', on); text(st, on ? 'Press for lights' : busy() ? 'Hold 1 second' : ''); } };
};
const undo: Make = (x) => ({ el: panel('undoc', key('Undo', () => x.link.cmd({ op: 'board.undo' }).then(() => x.say('Undone'), e => x.say((e as Error).message)), '', 'Take back the last thing you did on the board'), key('Release all', () => { x.link.fire({ op: 'board.release' }); x.link.fire({ op: 'board.party', set: { on: false } }); x.sel.clear(); x.touch(); x.say('Everything follows the house look. Sessions keep running'); }, '', 'Back to the house look. Sessions keep running.')), update: () => {} });

// ---------- programming ----------

const lights: Make = (x) => {
  const reg = new ProfileRegistry(x.show.profiles), box = h('div', { class: 'col scrolly' }), nm = h('span', { class: 'sub' }); let drawn = '';
  const COLS: Record<string, string> = { red: '#ff3a2a', green: '#3ddc5a', blue: '#4a7bff', white: '#ffffff', intensity: '#e9dfc8', uv: '#8a5cff' };
  let fs: { f: ReturnType<typeof fader>; get: () => number }[] = [];
  const draw = () => {
    const ids = [...x.fsel].filter(i => x.show.fixtures.some(f => f.id === i)); fs = [];
    const list = ids.map(i => x.show.fixtures.find(f => f.id === i)!);
    text(nm, list.length ? (list.length === 1 ? list[0].name : list.length + ' lights') : '');
    if (!x.setup) return box.replaceChildren(h('p', { class: 'note' }, 'Programming is done on the PC.'));
    if (!list.length) return box.replaceChildren(h('p', { class: 'note' }, 'Pick lights on the map, then set them here.'), h('ol', { class: 'steps' }, ...['Pick one light, a lane, or a whole row of lights.', 'Set the colour, then fine-tune any channel.', 'Save it as a house look, or press Record and a memory key.'].map(t => h('li', null, t))));
    const chans = new Map<string, { type: string; ids: string[]; names: Set<string> }>();
    for (const f of list) { const p = reg.get(f.profileId), m = p?.modes.find(v => v.name === f.mode); m?.channels.forEach(c => { if (!c || p!.channels[c]?.locked) return; const t = p!.channels[c]?.type ?? 'generic', k = t === 'generic' || t === 'program' || t === 'goboRotation' ? c : t; const e = chans.get(k) ?? { type: t, ids: [], names: new Set<string>() }; e.ids.push(f.id); e.names.add(c); chans.set(k, e); }); }
    const frameVal = (fid: string, name: string) => { const f = x.show.fixtures.find(v => v.id === fid)!, m = reg.get(f.profileId)!.modes.find(v => v.name === f.mode)!; return x.link.frames.get(f.universe)?.[f.address - 1 + m.channels.indexOf(name)] ?? 0; };
    const setCol = (c: string) => { const { r, g, b } = hexToRgb(c); x.link.fire({ op: 'programmer.set', fixtureIds: ids, values: { Dimmer: 255, Red: r, Green: g, Blue: b } }); };
    const rows = [...chans].map(([k, e]) => { const name = [...e.names][0], out = h('span', { class: 'num' }), f = fader(name, v => { x.link.fire({ op: 'programmer.set', fixtureIds: e.ids, values: Object.fromEntries([...e.names].map(q => [q, Math.round(v * 255)])) }); text(out, String(Math.round(v * 255))); }, { flat: true, format: v => String(Math.round(v * 255)) }); css(f.el, '--cc', COLS[e.type] ?? '#9b978c'); fs.push({ f, get: () => { const v = frameVal(e.ids[0], name); text(out, String(v)); return v / 255; } }); return h('div', { class: 'frow ch' }, h('span', null, name), f.el, out); });
    const addr = list.slice(0, 6).map(f => { const n = x.heads.get(`${f.universe}:${f.address}`) ?? 1; return h('span', { class: 'ad' }, h('b', null, 'd' + String(f.address).padStart(3, '0')), ` ${obeyButton(f.address)}`, n > 1 ? h('em', null, `${n} lights share this address, so they always match`) : null); });
    box.replaceChildren(h('div', { class: 'addrs' }, ...addr, list.length > 6 ? h('span', { class: 'ad' }, `and ${list.length - 6} more`) : ''), colorRow(setCol), ...rows, h('div', { class: 'keys' }, key('Save as house look', () => {
      const name = h('input', { type: 'text', maxlength: '30', placeholder: 'Name', id: 'lookName', 'aria-label': 'Name' });
      sheet('Save as a house look', [h('p', { class: 'note' }, 'Saves only the lights you set here. It appears in House look on every board and on the phone.'), h('label', { class: 'fld' }, 'Name', name)], [{ label: 'Save', c: 'go', go: () => { x.link.cmd({ op: 'programmer.record', name: name.value.trim() || 'New look', mode: 'exclusive', bank: 'look', color: rgbToHex(hexToRgb(x.lamp(ids[0]).hex)) }).then(() => { x.link.fire({ op: 'programmer.clear' }); x.say(`Saved: ${name.value.trim() || 'New look'}`); }, e => x.say((e as Error).message)); } }]); setTimeout(() => name.focus(), 50);
    }, 'go'), key('Let go', () => { x.link.fire({ op: 'programmer.clear' }); x.say('Lights released'); }, '', 'Stop holding these lights')));
  };
  return { el: panel('lights', head('Set lights', nm), box), update: () => { const k = [...x.fsel].join(); if (k !== drawn || !box.firstChild) { drawn = k; draw(); } for (const f of fs) f.f.set(f.get()); } };
};
const lanelooks: Make = (x) => {
  let st: LaneStatus = 'playing'; const box = h('div', { class: 'col' }), tabs = LANE_STATUSES.filter(s => s.id !== 'dark').map(s => ({ id: s.id, b: key(s.label, () => { st = s.id; draw(); x.say(s.hint); }, 'small') }));
  let t = 0; const save = () => { clearTimeout(t); t = window.setTimeout(() => x.save({ laneLooks: x.cfg.laneLooks }), 350); };
  const draw = () => {
    tabs.forEach(k => cls(k.b, 'on', k.id === st)); const L = x.cfg.laneLooks[st];
    box.replaceChildren(...PARTS.map(p => { const out = h('span', { class: 'num' }, pct(L[p].level)); const f = fader(PART_NAME[p], v => { L[p].level = v; text(out, pct(v)); save(); }, { flat: true }); f.set(L[p].level); f.meter({ hex: L[p].color, level: 1 }); return h('div', { class: 'frow' }, h('span', null, PART_NAME[p]), h('input', { type: 'color', value: L[p].color, 'aria-label': `${PART_NAME[p]} colour`, disabled: !x.setup, oninput: (e: Event) => { L[p].color = (e.target as HTMLInputElement).value; f.meter({ hex: L[p].color, level: 1 }); save(); } }), f.el, out); }));
  };
  draw();
  const lc = h('select', { 'aria-label': 'Last call', disabled: !x.setup, onchange: (e: Event) => x.save({ lastCall: Number((e.target as HTMLSelectElement).value) }) }, [0, 5, 10, 15, 20].map(m => h('option', { value: String(m), selected: m === x.cfg.lastCall }, m ? `${m} min before the end` : 'Off')));
  return { el: panel('lanelooks', head('What each lane state looks like'), h('div', { class: 'keys' }, ...tabs.map(k => k.b)), box, h('label', { class: 'mins' }, 'Last call comes on ', lc)), update: () => {} };
};

const label: Make = (_x, it) => ({ el: panel('labelc', h('b', null, it.opt?.text || 'Label')), update: () => {} });

// ---------- catalogue ----------

export interface Kind { name: string; hint: string; make: Make; w: number; h: number; min: [number, number]; flow: [span: number, height: string] }
/** flow = how it sits on a phone or a narrow window: columns out of 12, and its height. */
export const KINDS: Record<BoardItemType, Kind> = {
  lanes: { name: 'Lanes', hint: 'Lane strips: live view, session clock, fader, Start', make: lanes, w: 16, h: 12, min: [3, 5], flow: [12, 'auto'] },
  areas: { name: 'Reception & walls', hint: 'A fader and colour for every light that isn\'t on a lane', make: areas, w: 6, h: 10, min: [4, 5], flow: [12, 'auto'] },
  fader: { name: 'Fader', hint: 'One fader: master, party energy, a lane, all targets...', make: faderC, w: 2, h: 10, min: [1.5, 5], flow: [3, '230px'] },
  party: { name: 'Party lighting', hint: 'The big button', make: party, w: 5, h: 8, min: [3, 4], flow: [12, '170px'] },
  effects: { name: 'Party moves', hint: 'Chase, wave, sparkle... each key previews itself', make: effects, w: 7, h: 9, min: [4, 6], flow: [12, '270px'] },
  palettes: { name: 'Party colours', hint: 'Colour sets for the party', make: palettes, w: 4, h: 10, min: [3, 5], flow: [9, '230px'] },
  parts: { name: 'Joins in', hint: 'Which lights the party uses', make: partsC, w: 3, h: 8, min: [2.5, 5], flow: [12, '215px'] },
  tempo: { name: 'Tempo', hint: 'Tap the beat', make: tempo, w: 5, h: 8, min: [4, 6], flow: [12, '230px'] },
  hits: { name: 'Hold buttons', hint: 'Strobe, white, UV and drop while you hold them', make: hits, w: 7, h: 7, min: [4, 4], flow: [12, '190px'] },
  spinner: { name: 'Party light spin', hint: 'Direction and speed of the party light', make: spinner, w: 4, h: 8, min: [3, 6], flow: [6, '260px'] },
  keys: { name: 'Memory keys', hint: 'Record any look onto a key', make: keys, w: 6, h: 7, min: [3, 3], flow: [12, 'auto'] },
  looks: { name: 'House look', hint: 'Your saved looks for the whole room', make: looks, w: 6, h: 6, min: [3, 3], flow: [12, 'auto'] },
  cues: { name: 'Cue list', hint: 'GO and BACK through a planned evening', make: cues, w: 5, h: 5, min: [4, 4], flow: [12, '170px'] },
  map: { name: 'Room map', hint: 'The room from above, live. Tap lanes to link them', make: map, w: 7, h: 9, min: [4, 5], flow: [12, 'auto'] },
  color: { name: 'Colour', hint: 'Colours the linked lanes, or all of them', make: color, w: 5, h: 5, min: [3, 3], flow: [12, 'auto'] },
  calls: { name: 'Call it', hint: 'Bullseye, kill shot, winner, countdown', make: calls, w: 7, h: 8, min: [5, 6], flow: [12, '270px'] },
  duel: { name: 'Face-off', hint: 'Two lanes against each other, the rest dim', make: duel, w: 8, h: 9, min: [6, 7], flow: [12, '290px'] },
  guard: { name: 'Target guard', hint: 'Keeps targets lit on lanes in play', make: guard, w: 3, h: 5, min: [2.5, 3], flow: [6, '130px'] },
  blackout: { name: 'Blackout', hint: 'Everything off', make: blackout, w: 3, h: 4, min: [1.5, 2.5], flow: [6, '130px'] },
  undo: { name: 'Undo & release', hint: 'Step back, or let go of everything', make: undo, w: 3, h: 4, min: [2, 2.5], flow: [6, '130px'] },
  lights: { name: 'Set lights', hint: 'Channel faders for the lights picked on the map', make: lights, w: 7, h: 14, min: [5, 9], flow: [12, 'auto'] },
  lanelooks: { name: 'Lane states', hint: 'What Playing, Last call and the rest look like', make: lanelooks, w: 8, h: 8, min: [6, 7], flow: [12, 'auto'] },
  label: { name: 'Label', hint: 'A name plate', make: label, w: 4, h: 1.5, min: [1, 1], flow: [12, 'auto'] },
};
