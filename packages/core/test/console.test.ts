import { describe, expect, it } from 'vitest';
import { emptyLive, Mixer, venueShow } from '../src/index.js';

// lane 1 seat = d001-d004 (Dimmer, Red, Green, Blue); lane 2 seat = d033
describe('control board (console)', () => {
  const s = venueShow();
  const m = new Mixer(s);
  const out = (live: ReturnType<typeof emptyLive>) => m.compute(live, 1e6).frames.get(1)!;

  it('a light fader brings it up in its colour, a group fader brings up every light in the group', () => {
    const live = emptyLive();
    live.console = { fixtures: { 'lane1-seat': { level: 0.5, color: '#ff0000' } }, groups: {}, flash: [] };
    expect([...out(live).slice(0, 4)]).toEqual([128, 255, 0, 0]);
    live.console.groups['g-seating'] = { level: 1, color: '#0000ff' };
    const f = out(live);
    expect([...f.slice(0, 4)]).toEqual([255, 0, 0, 255]);     // the higher fader wins, with its colour
    expect([...f.slice(32, 36)]).toEqual([255, 0, 0, 255]);   // lane 2 seat, from the group
  });

  it('flash is full while held, solo darkens everything else, and the master still scales it', () => {
    const live = emptyLive();
    live.console = { fixtures: {}, groups: {}, flash: ['f:lane1-seat'] };
    expect(out(live)[0]).toBe(255);
    live.master = 0.5;
    expect(out(live)[0]).toBe(128);
    live.master = 1;
    live.scenes.push({ id: 's-house', on: 0, seq: 1 });
    live.console.solo = 'f:lane1-seat';
    const f = out(live);
    expect(f[0]).toBe(255);
    expect(f[32]).toBe(0);                                    // lane 2 seat is in House but not soloed
  });

  it('turns the board into scene values', () => {
    const live = emptyLive();
    live.console = { fixtures: { 'lane1-seat': { level: 1, color: '#00ff00' } }, groups: {}, flash: [] };
    expect(m.consoleValues(live, m.layout('lane1-seat')!)).toEqual({ Dimmer: 255, Red: 0, Green: 255, Blue: 0 });
  });
});
