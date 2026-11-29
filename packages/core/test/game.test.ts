import { describe, expect, it } from 'vitest';
import {
  defaultGameRules, effectLook, emptyLive, lanesFromPatch, makeEffect, matchRules, Mixer, normalizeShow, parseGameEvent, venueShow,
  type ActiveEffect, type GameRule,
} from '../src/index.js';

const frame = (m: Mixer, live = emptyLive(), now = 1e6) => m.compute(live, now).frames.get(1)!;

describe('game lanes', () => {
  it('finds Curt\'s 8 lanes and their three lights in the patch', () => {
    const lanes = lanesFromPatch(venueShow());
    expect(lanes.map(l => l.lane)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(lanes[2]).toMatchObject({ lane: 3, target: ['lane3-lane'], seating: ['lane3-seat'], extra: ['lane3-uv'] });
  });
  it('gives shows saved before game lighting the lanes and suggested rules', () => {
    const old: any = venueShow(); delete old.game;
    const s = normalizeShow(JSON.parse(JSON.stringify(old)));
    expect(s.game.lanes).toHaveLength(8);
    expect(s.game.rules.some(r => r.event === 'bullseye')).toBe(true);
  });
  it('keeps an empty config that was saved on purpose', () => {
    const s = normalizeShow({ ...venueShow(), game: { enabled: false, lanes: [], rules: [] } });
    expect(s.game).toEqual({ enabled: false, key: undefined, lanes: [], rules: [] });
  });
});

describe('game events', () => {
  it('accepts the loose shapes integrations send', () => {
    expect(parseGameEvent({ event_type: 'Bull-Eye', lane_number: '3', score: '6' })).toMatchObject({ type: 'bull_eye', lane: 3, score: 6 });
    expect(parseGameEvent({ type: 'venue_open' }).lane).toBeUndefined();
    expect(() => parseGameEvent({ lane: 3 })).toThrow(/type/);
    expect(() => parseGameEvent({ type: 'x', lane: 'abc' })).toThrow(/lane/);
  });
  it('matches a bullseye to that lane only', () => {
    const s = venueShow();
    const m = matchRules(s.game, { type: 'bullseye', lane: 5 }, s.groups);
    expect(m).toHaveLength(1);
    expect(m[0].fixtureIds.sort()).toEqual(['lane5-lane', 'lane5-seat']);
  });
  it('sends a venue-wide event to every lane, and respects lane lists and minimum scores', () => {
    const s = venueShow();
    const r: GameRule = { id: 'r', enabled: true, event: 'throw', lanes: [2, 4], parts: ['target'], minScore: 5, effect: { kind: 'flash', duration: 1 } };
    const cfg = { ...s.game, rules: [r] };
    expect(matchRules(cfg, { type: 'throw', score: 9 }).map(x => x.lane)).toEqual([2, 4]);
    expect(matchRules(cfg, { type: 'throw', lane: 2, score: 4 })).toHaveLength(0);
    expect(matchRules(cfg, { type: 'throw', lane: 2, score: 5 })).toHaveLength(1);
    expect(matchRules(cfg, { type: 'throw', lane: 3, score: 6 })).toHaveLength(0);
    expect(matchRules({ ...cfg, enabled: false }, { type: 'throw', lane: 2, score: 6 })).toHaveLength(0);
  });
  it('can target a group instead of lane lights', () => {
    const s = venueShow();
    const r: GameRule = { id: 'r', enabled: true, event: 'venue_open', lanes: 'all', parts: [], groupId: 'g-reception', effect: { kind: 'hold', duration: 0 } };
    const m = matchRules({ ...s.game, rules: [r] }, { type: 'venue_open' }, s.groups);
    expect(m).toHaveLength(1);
    expect(m[0].fixtureIds).toEqual(['ceiling', 'wall-desk']);
  });
});

describe('game effects', () => {
  const fx = (p: Partial<ActiveEffect>): ActiveEffect => ({ id: 'f', kind: 'flash', fixtureIds: ['lane1-lane'], color: '#00ff40', start: 0, duration: 1500, count: 3, level: 1, fade: 0, seq: 1, ...p });
  it('blinks a flash on and off, then ends', () => {
    const f = fx({});
    expect(effectLook(f, 100)).toMatchObject({ level: 1 });
    expect(effectLook(f, 400)).toMatchObject({ level: 0 });     // 0.8 of the first blink: dark
    expect(effectLook(f, 1500)).toBe('done');
  });
  it('shows the second colour between flashes when set', () => {
    const look = effectLook(fx({ color2: '#ffffff' }), 400);
    expect(look).toMatchObject({ level: 1, color: { r: 255, g: 255, b: 255 } });
  });
  it('fades a hold in and keeps it until released', () => {
    const f = fx({ kind: 'hold', duration: 0, fade: 2000 });
    expect(effectLook(f, 1000)).toMatchObject({ level: 0.5 });
    expect(effectLook(f, 1e9)).toMatchObject({ level: 1 });
  });
  it('drives the lane light over the running scene, then hands it back', () => {
    const s = venueShow();
    const m = new Mixer(s);
    const live = emptyLive();
    live.scenes.push({ id: 's-blue', on: 0, seq: 1 });
    const rule = defaultGameRules().find(r => r.event === 'bullseye')!;
    live.effects.push(makeEffect(rule, ['lane1-lane'], 1, 1e6, 2)!);
    const during = frame(m, live, 1e6 + 100);
    expect([...during.slice(8, 12)]).toEqual([255, 0, 255, 64]);     // lane 1 target: full green
    expect([...during.slice(0, 4)]).toEqual([230, 31, 77, 255]);      // seating not in this effect: still blue
    const after = m.compute(live, 1e6 + 2000);
    expect(after.finishedFx).toEqual(['fx-2']);
  });
  it('lets blackout and the grand master win over effects', () => {
    const m = new Mixer(venueShow());
    const live = emptyLive();
    live.effects.push({ id: 'h', kind: 'hold', fixtureIds: ['lane1-lane'], color: '#ffffff', start: 0, duration: 0, count: 1, level: 1, fade: 0, seq: 1 });
    live.master = 0.5;
    expect(frame(m, live)[8]).toBe(128);
    live.blackout = true;
    expect(frame(m, live)[8]).toBe(0);
  });
});
