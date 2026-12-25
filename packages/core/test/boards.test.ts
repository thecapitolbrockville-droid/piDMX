import { describe, expect, it } from 'vitest';
import { BoardDesk, boardReduce, cleanBoardLive, defaultBoards, effectChannel, emptyBoardLive, emptyLive, guardedLanes, KINTA_PROFILE, laneStatus, Mixer, normalizeShow, venueShow, type BoardCommand, type LiveState, type Show } from '../src/index.js';

const T = 1_800_000_000_000;
function desk(show: Show = venueShow()) {
  const live: LiveState = { ...emptyLive(), board: emptyBoardLive() };
  const mixer = new Mixer(show);
  const events: string[] = [];
  let scenes: string[] = [];
  const d = new BoardDesk({ show, live, rig: () => mixer.rig, activeScenes: () => scenes, setScenes: ids => { scenes = ids; }, event: (t, l) => events.push(`${t}:${l}`), saveBoards: c => { show.boards = c; } });
  const go = (c: BoardCommand, at = T) => d.apply(c, at);
  // lane N target = base + 8 : dimmer, r, g, b (1-based)
  const read = (now: number, lane: number, part: 'seat' | 'lane' | 'uv') => { const a = 1 + 32 * (lane - 1) + { seat: 0, lane: 8, uv: 16 }[part]; return [...mixer.compute(live, now).frames.get(1)!.slice(a - 1, a + 3)]; };
  return { show, live, mixer, events, go, read, setScenes: (s: string[]) => { scenes = s; }, scenes: () => scenes };
}

describe('board rig', () => {
  it('finds lanes, areas and the party light in the venue show', () => {
    const { mixer } = desk();
    expect(mixer.rig.filter(z => z.kind === 'lane')).toHaveLength(8);
    expect(mixer.rig.filter(z => z.kind === 'area').map(z => z.id)).toEqual(['area:ceiling', 'area:wall-desk', 'area:wall-lights']);
    expect(mixer.rig.filter(z => z.kind === 'effect').map(z => z.id)).toEqual(['area:party']);
  });
  it('every starting board fits the surface with no overlaps', () => {
    for (const l of defaultBoards(desk().mixer.rig).layouts) for (const a of l.items) {
      expect(a.x + a.w).toBeLessThanOrEqual(24); expect(a.y + a.h).toBeLessThanOrEqual(20);
      for (const b of l.items) if (a !== b) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${l.name}: ${a.type} over ${b.type}`).toBe(false);
    }
  });
});

describe('lane sessions', () => {
  it('Start lights the target, then moves to last call and time\'s up by the clock', () => {
    const d = desk();
    d.go({ op: 'board.lane', lanes: [3], act: 'start', minutes: 60 });
    const z = d.live.board!.zones['lane:3'];
    expect(laneStatus(z, T, 10)).toBe('playing');
    expect(laneStatus(z, T + 51 * 60_000, 10)).toBe('last');
    expect(laneStatus(z, T + 60 * 60_000, 10)).toBe('done');
    d.go({ op: 'board.time', lanes: [3], minutes: 15 });
    expect(laneStatus(z, T + 60 * 60_000, 10)).toBe('playing');
    expect(laneStatus(z, T + 66 * 60_000, 10)).toBe('last');
    expect(d.read(T, 3, 'lane')).toEqual([255, 255, 255, 255]);
    expect(d.read(T, 2, 'lane')).toEqual([0, 0, 0, 0]);
  });
  it('a lane the board is not using keeps the scene, and its fader still dims it', () => {
    const d = desk();
    d.live.scenes = [{ id: 's-blue', on: T - 9e6, seq: 1 }];
    const before = d.read(T, 1, 'lane');
    d.go({ op: 'board.zone', zones: ['lane:1'], set: { level: 0.5 } });
    const after = d.read(T + 9000, 1, 'lane');
    expect(after[0]).toBeCloseTo(before[0] / 2, -1);
    expect(after.slice(1)).toEqual(before.slice(1));
  });
});

describe('target guard', () => {
  const party = (d: ReturnType<typeof desk>) => { d.go({ op: 'board.lane', lanes: [2], act: 'start' }); d.go({ op: 'board.party', set: { on: true, energy: 1 } }); };
  it('keeps a target in play lit through party, strobe, drop and a master at zero', () => {
    const d = desk(); party(d);
    expect(guardedLanes(d.live.board, T, { lastCall: 10 })).toEqual([2]);
    const lowest = (from: number) => { let lo = 255; for (let t = 0; t < 4000; t += 25) lo = Math.min(lo, d.read(from + t, 2, 'lane')[0]); return lo; };
    expect(lowest(T + 1000)).toBeGreaterThanOrEqual(178);
    d.go({ op: 'board.hit', kind: 'strobe', down: true }); expect(lowest(T + 6000)).toBeGreaterThanOrEqual(178);
    d.go({ op: 'board.hit', kind: 'strobe', down: false }); d.go({ op: 'board.hit', kind: 'drop', down: true }); expect(lowest(T + 11000)).toBeGreaterThanOrEqual(178);
    d.live.master = 0; expect(lowest(T + 16000)).toBeGreaterThanOrEqual(178);
    expect(d.read(T + 20000, 5, 'lane')[0]).toBe(0);
  });
  it('stays on after time is up, until staff clear the lane', () => {
    const d = desk();
    d.go({ op: 'board.lane', lanes: [2], act: 'start', minutes: 5 });
    d.live.master = 0;
    expect(d.read(T + 6 * 60_000, 2, 'lane')[0]).toBeGreaterThanOrEqual(178);
    d.go({ op: 'board.lane', lanes: [2], act: 'release' }, T + 6 * 60_000);
    expect(d.read(T + 7 * 60_000, 2, 'lane')[0]).toBe(0);
  });
  it('blackout still wins, and turning the guard off lets the party have the target', () => {
    const d = desk(); party(d);
    d.go({ op: 'board.guard', on: false });
    let lo = 255; for (let t = 1000; t < 5000; t += 25) lo = Math.min(lo, d.read(T + t, 2, 'lane')[0]);
    expect(lo).toBeLessThan(60);
    d.go({ op: 'board.guard', on: true }); d.live.blackout = true;
    expect(d.read(T + 6000, 2, 'lane')).toEqual([0, 0, 0, 0]);
  });
});

describe('party', () => {
  it('off puts every light back exactly as it was', () => {
    const d = desk();
    d.live.scenes = [{ id: 's-house', on: T - 9e6, seq: 1 }];
    const frame = (t: number) => [...d.mixer.compute(d.live, t).frames.get(1)!];
    const before = frame(T);
    d.go({ op: 'board.party', set: { on: true } }); for (let t = 0; t < 3000; t += 25) frame(T + t);
    expect(frame(T + 3000)).not.toEqual(before);
    d.go({ op: 'board.party', set: { on: false } }); for (let t = 3000; t < 6000; t += 25) frame(T + t);
    expect(frame(T + 6000)).toEqual(before);
  });
  it('three or more taps set the tempo', () => {
    const b = emptyBoardLive(), rig = desk().mixer.rig;
    for (let i = 0; i < 4; i++) boardReduce(b, { op: 'board.tap' }, T + i * 500, rig);
    expect(b.party.bpm).toBe(120);
  });
  it('spins the Kinta by its channel ranges', () => {
    const { Mode, Rotation } = KINTA_PROFILE.channels;
    expect(effectChannel(Mode, { on: true, spin: 0.5 })).toBe(100);
    expect(effectChannel(Mode, { on: true, spin: 'auto' })).toBe(255);
    expect(effectChannel(Rotation, { on: true, spin: 1 })).toBe(170);
    expect(effectChannel(Rotation, { on: true, spin: -1 })).toBe(85);
    expect(effectChannel(Rotation, { on: true, spin: 'sway' })).toBeGreaterThan(170);
    expect(effectChannel(Mode, { on: false, spin: 1 })).toBeUndefined();
  });
});

describe('keys and undo', () => {
  it('records a look and recalls it without ending a running session', () => {
    const d = desk();
    d.go({ op: 'board.zone', zones: ['lane:1', 'lane:2'], set: { color: '#ff0000' } });
    d.setScenes(['s-blue']);
    d.go({ op: 'board.record', slot: 5, name: 'Red pair' });
    const k = d.show.boards!.keys[5]!;
    expect(k).toMatchObject({ name: 'Red pair', color: '#ff0000', scenes: ['s-blue'] });
    d.go({ op: 'board.release' }); d.setScenes([]);
    d.go({ op: 'board.lane', lanes: [2], act: 'start', minutes: 30 });
    d.go({ op: 'board.recall', id: k.id });
    expect(d.scenes()).toEqual(['s-blue']);
    expect(d.live.board!.zones['lane:1'].color).toBe('#ff0000');
    expect(d.live.board!.zones['lane:2']).toMatchObject({ status: 'playing', color: '#ff0000', endsAt: T + 30 * 60_000 });
    d.go({ op: 'board.undo' }, T + 1);
    expect(d.live.board!.zones['lane:1']).toBeUndefined();
    expect(d.scenes()).toEqual([]);
  });
  it('a fader drag is one undo step', () => {
    const d = desk();
    for (let i = 0; i <= 20; i++) d.go({ op: 'board.zone', zones: ['lane:1'], set: { level: i / 20 } }, T + i * 30);
    d.go({ op: 'board.undo' }, T + 2000);
    expect(d.live.board!.zones['lane:1']).toBeUndefined();
    expect(() => d.go({ op: 'board.undo' }, T + 2001)).toThrow('Nothing to undo');
  });
});

describe('bad input', () => {
  it('never crashes on a damaged file', () => {
    const s = normalizeShow({ ...venueShow(), boards: { layouts: [{ id: 'x', items: [{ type: 'nope' }, { type: 'fader', x: 99, w: -4 }, null] }, 7], keys: [null, { id: 'k', zones: { 'lane:1': { color: 'javascript:' } } }], palettes: 'no' } });
    expect(s.boards!.layouts[0].items).toHaveLength(1);
    expect(s.boards!.keys[1]!.zones['lane:1']).toEqual({});
    expect(s.boards!.palettes.length).toBeGreaterThan(3);
    expect(cleanBoardLive({ zones: 4, party: null, hits: ['strobe'] })!.hits).toEqual([]);
    expect(normalizeShow(venueShow()).boards).toBeUndefined();
  });
});
