import { describe, expect, it } from 'vitest';
import { checkPatch, emptyLive, fromOfl, Mixer, nextFreeAddress, obeyButton, ProfileRegistry, venueShow, WizardSession, normalizeShow, channelValuesToLook } from '../src/index.js';

const frame = (m: Mixer, live = emptyLive(), now = 1e6) => m.compute(live, now).frames.get(1)!;

describe('venue patch', () => {
  it('matches Curt\'s sheet with no accidental overlaps', () => {
    const s = venueShow();
    const reg = new ProfileRegistry(s.profiles);
    expect(s.fixtures).toHaveLength(28);
    expect(s.fixtures.find(f => f.id === 'lane5-seat')!.address).toBe(129);
    expect(s.fixtures.find(f => f.id === 'lane5-lane')!.address).toBe(137);
    expect(s.fixtures.find(f => f.id === 'lane5-uv')!.address).toBe(145);
    expect(checkPatch(reg, s.fixtures).filter(i => i.kind !== 'shared')).toEqual([]);
    expect(obeyButton(129)).toBe('5A ch 1');
    expect(obeyButton(353)).toBe('12A ch 1');
  });
  it('finds overlaps and the next free gap', () => {
    const s = venueShow(); const reg = new ProfileRegistry(s.profiles);
    const bad = [...s.fixtures, { id: 'x', name: 'X', profileId: 'generic-rgb', mode: '8ch', universe: 1, address: 3 }];
    expect(checkPatch(reg, bad).some(i => i.kind === 'overlap' && i.fixtureId === 'x')).toBe(true);
    expect(nextFreeAddress(reg, s.fixtures, 1, 4)).toBe(5);
    expect(nextFreeAddress(reg, s.fixtures, 1, 20)).toBe(245);   // the gap after lane 8 (d245-d288)
  });
});

describe('mixer', () => {
  const s = venueShow();
  it('outputs a scene on the right channels', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.scenes.push({ id: 's-blue', on: 0, seq: 1 });
    const f = frame(m, live);
    expect([...f.slice(0, 4)]).toEqual([230, 31, 77, 255]);   // lane 1 seating: dimmer, R, G, B
    expect([...f.slice(288, 292)]).toEqual([230, 31, 77, 255]); // ceiling d289
  });
  it('fades in over the fade time', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.scenes.push({ id: 's-blue', on: 1e6 - 1000, seq: 1 });   // 1 s into a 2 s fade
    const f = frame(m, live);
    expect(f[0]).toBe(115);     // HTP dimmer at half
    expect(f[3]).toBe(128);     // LTP blue halfway from 0
  });
  it('applies master and group faders to intensity only, then blackout', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.scenes.push({ id: 's-blue', on: 0, seq: 1 });
    live.master = 0.5;
    live.groupLevels['g-seating'] = 0.5;
    let f = frame(m, live);
    expect(f[0]).toBe(58);      // 230 * .5 * .5
    expect(f[3]).toBe(255);     // colour untouched
    expect(f[8]).toBe(115);     // lane light: master only
    live.blackout = true;
    f = frame(m, live);
    expect(f[0]).toBe(0); expect(f[3]).toBe(0);
  });
  it('lets the latest scene win colour (LTP) and the highest win intensity (HTP)', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.scenes.push({ id: 's-house', on: 0, seq: 1 }, { id: 's-red', on: 0, seq: 2 });
    const f = frame(m, live);
    expect(f[1]).toBe(255); expect(f[3]).toBe(16);   // red wins colour
    expect(f[0]).toBe(230);                           // max(217, 230)
  });
  it('phone live colour override and engine strobe', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.groupOverrides['g-lane-lights'] = { color: '#00ff00', intensity: 1, strobe: 10 };
    const on = frame(m, live, 1_000_000);       // phase 0: on
    const off = frame(m, live, 1_000_050);      // phase .5: off
    expect([...on.slice(8, 12)]).toEqual([255, 0, 255, 0]);
    expect(off[8]).toBe(0);
  });
  it('programmer overrides scenes, raw test overrides everything', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.scenes.push({ id: 's-blue', on: 0, seq: 1 });
    live.programmer['lane1-seat'] = { Red: 200 };
    m.rawOverrides.set(1, new Map([[2, 99]]));
    const f = frame(m, live);
    expect(f[1]).toBe(200); expect(f[2]).toBe(99);
  });
  it('runs a chase step by step', () => {
    const m = new Mixer(s);
    const live = emptyLive();
    live.chases.push({ id: 'c-rainbow', started: 0, seq: 1, speed: 1 });
    expect(frame(m, live, 1500)[1]).toBe(255);   // step 1 red, after its 1 s fade
    expect(frame(m, live, 5500)[3]).toBe(255);   // step 3 blue
  });
});

describe('fixture library', () => {
  it('imports an Open Fixture Library file', () => {
    const p = fromOfl({
      name: 'SlimPAR 56', categories: ['Color Changer'], physical: { lens: { degreesMinMax: [40, 40] } },
      availableChannels: {
        Red: { capability: { type: 'ColorIntensity', color: 'Red' } }, Green: { capability: { type: 'ColorIntensity', color: 'Green' } },
        Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } },
        Strobe: { capabilities: [{ dmxRange: [0, 9], type: 'ShutterStrobe', shutterEffect: 'Open' }, { dmxRange: [10, 255], type: 'ShutterStrobe', shutterEffect: 'Strobe' }] },
        Dimmer: { capability: { type: 'Intensity' }, fineChannelAliases: ['Dimmer fine'] },
      },
      modes: [{ name: '3-channel', shortName: '3ch', channels: ['Red', 'Green', 'Blue'] }, { name: '7-channel', channels: ['Red', 'Green', 'Blue', null, 'Strobe', 'Dimmer', 'Dimmer fine'] }],
    }, { key: 'chauvet-dj/slimpar-56' });
    expect(p.id).toBe('ofl-chauvet-dj-slimpar-56');
    expect(p.manufacturer).toBe('Chauvet Dj');
    expect(p.modes[0].name).toBe('3ch');
    expect(p.channels.Strobe.type).toBe('strobe');
    expect(p.channels.Strobe.ranges).toHaveLength(2);
    expect(p.channels['Dimmer fine'].fineOf).toBe('Dimmer');
    expect(p.physical?.beamAngle).toBe(40);
  });
  it('validates show files', () => {
    expect(() => normalizeShow({ hello: 1 })).toThrow();
    const s = normalizeShow({ ...venueShow(), fixtures: [{ id: 'a', name: 'A', profileId: 'generic-rgb', mode: '4ch', universe: 1, address: 9999 }] });
    expect(s.fixtures[0].address).toBe(512);
  });
  it('turns channel values back into a colour', () => {
    const l = channelValuesToLook([{ type: 'intensity', value: 128 }, { type: 'red', value: 255 }, { type: 'green', value: 0 }, { type: 'blue', value: 0 }]);
    expect(l.color).toEqual({ r: 255, g: 0, b: 0 });
    expect(l.intensity).toBeCloseTo(0.5, 1);
  });
});

describe('"What is this light?" wizard', () => {
  it('learns a D,R,G,B,Strobe light and saves a profile', () => {
    let t = 0;
    const w = new WizardSession({ universe: 1, channels: 5 }, t);
    // channel 1 looks dead at first (no colour yet): it is held open while the next ones are tested
    w.answer('nothing', undefined, t);
    expect(w.values(t)[0]).toBe(255);
    w.answer('red', undefined, t);
    w.answer('green', undefined, t);
    w.answer('blue', undefined, t);
    w.answer('strobe', undefined, t);
    expect(w.s.phase).toBe('ranges');
    t += 1500 * 2; w.markChange('Strobe slow to fast', t);
    w.finishRanges(t);
    // now it re-tests channel 1 with the colours open
    expect(w.s.current).toBe(0);
    expect(w.values(t).slice(1, 4)).toEqual([255, 255, 255]);
    w.answer('dimmer', undefined, t);
    expect(w.s.phase).toBe('summary');
    const p = w.toProfile({ id: 'x', model: 'Test par' });
    expect(p.modes[0].channels).toEqual(['Dimmer', 'Red', 'Green', 'Blue', 'Strobe']);
    expect(p.channels.Strobe.ranges).toEqual([{ from: 0, to: 39, label: 'Off' }, { from: 40, to: 255, label: 'Strobe slow to fast' }]);
    expect(p.source).toBe('wizard');
  });
  it('locks a reset channel and stops after 4 dead channels when the count is unknown', () => {
    const w = new WizardSession({ universe: 1 }, 0);
    w.answer('dimmer', undefined, 0);
    w.answer('reset', undefined, 0);
    expect(w.s.phase).toBe('recover');
    expect(w.values(0).every(v => v === 0)).toBe(true);
    w.lightIsBack(0);
    for (let i = 0; i < 4; i++) w.answer('nothing', undefined, 0);
    // the dead channels are re-tested once with the light open, then it asks to confirm
    while (w.s.phase === 'channel') w.answer('nothing', undefined, 0);
    expect(w.s.phase).toBe('confirmFootprint');
    expect(w.s.suggestedFootprint).toBe(2);
    w.confirmFootprint(2);
    const p = w.toProfile({ id: 'y', model: 'Mystery' });
    expect(p.channels['Control / reset'].locked).toBe(true);
  });
});

describe('real Open Fixture Library file', () => {
  it('Chauvet SlimPAR T12 BT (from the OFL repository)', async () => {
    const fs = await import('node:fs');
    const json = JSON.parse(fs.readFileSync(new URL('./fixtures/chauvet-dj_slimpar-t12-bt.json', import.meta.url), 'utf8'));
    const p = fromOfl(json, { key: 'chauvet-dj/slimpar-t12-bt' });
    expect(p.modes.map(m => m.channels.length)).toEqual([3, 7]);
    expect(p.channels.Strobe.type).toBe('strobe');
    expect(p.channels['Auto Program'].type).toBe('program');
    expect(p.channels.Dimmer.type).toBe('intensity');
  });
});
