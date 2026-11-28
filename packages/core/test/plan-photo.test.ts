import { describe, expect, it } from 'vitest';
import {
  checkIncomingShow, extractPalette, hexToRgb, lightColor, mergeIncomingShow, photoAssignments, photoSceneValues,
  ProfileRegistry, spreadPattern, stagePositions, venueShow, type PhotoPixels,
} from '../src/index.js';

/** A test photo: vertical stripes of the given colours, left to right. */
function stripes(colors: string[], widths?: number[], W = 120, H = 40): PhotoPixels {
  const data = new Uint8ClampedArray(W * H * 4);
  const ws = widths ?? colors.map(() => 1);
  const tot = ws.reduce((a, b) => a + b, 0);
  for (let x = 0; x < W; x++) {
    let acc = 0, ci = 0;
    for (; ci < ws.length; ci++) { acc += ws[ci]; if (x / W < acc / tot) break; }
    const { r, g, b } = hexToRgb(colors[Math.min(ci, colors.length - 1)]);
    for (let y = 0; y < H; y++) { const i = (y * W + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  }
  return { width: W, height: H, data };
}

describe('photo to scene', () => {
  it('finds the main colours, biggest first, with where they sit', () => {
    const p = extractPalette(stripes(['#ff0000', '#0000ff', '#00ff00'], [3, 2, 1]), 3);
    expect(p).toHaveLength(3);
    expect(p.map(c => c.hex)).toEqual(['#ff0000', '#0000ff', '#00ff00']);
    expect(p[0].weight).toBeCloseTo(0.5, 1);
    expect(p[0].cx).toBeLessThan(0.3);
    expect(p[2].cx).toBeGreaterThan(0.8);
  });
  it('ignores black when there is colour', () => {
    const p = extractPalette(stripes(['#000000', '#ff00c8'], [5, 1]), 2);
    expect(p[0].hex).toBe('#ff00c8');
    expect(p.every(c => c.hex !== '#000000')).toBe(true);
  });
  it('turns dark photo colours into light colours', () => {
    expect(lightColor('#402010', 'vivid')).toEqual({ hex: expect.stringMatching(/^#ff/), level: 1 });
    const photo = lightColor('#402010', 'photo');
    expect(photo.level).toBeCloseTo(0.25, 1);
    expect(lightColor('#808080', 'vivid').hex).toBe('#ffffff');
  });
  it('spreads colours in proportion and interleaved', () => {
    const pal = [{ hex: '#f00', weight: 0.5, cx: 0, cy: 0 }, { hex: '#00f', weight: 0.25, cx: 0, cy: 0 }, { hex: '#0f0', weight: 0.25, cx: 0, cy: 0 }];
    const pat = spreadPattern(pal as any, 8);
    expect(pat).toHaveLength(8);
    expect(pat.filter(i => i === 0)).toHaveLength(4);
    expect(pat.slice(0, 3)).toEqual([0, 1, 2]);
  });
  it('makes scene values for every chosen light, by group', () => {
    const s = venueShow();
    const reg = new ProfileRegistry(s.profiles);
    const pal = extractPalette(stripes(['#ff0000', '#0000ff']), 2);
    const ids = [...s.groups.find(g => g.id === 'g-seating')!.fixtureIds, ...s.groups.find(g => g.id === 'g-lane-lights')!.fixtureIds];
    const a = photoAssignments(s, pal, ids, { mapping: 'groups', brightness: 'vivid', groupIds: ['g-seating', 'g-lane-lights'] });
    expect(a).toHaveLength(16);
    expect(a.find(x => x.fixtureId === 'lane3-seat')!.paletteIndex).toBe(0);
    expect(a.find(x => x.fixtureId === 'lane3-lane')!.paletteIndex).toBe(1);
    const vals = photoSceneValues(reg, s, a);
    const seat = Object.fromEntries(vals.filter(v => v.fixtureId === 'lane1-seat').map(v => [v.channel, v.value]));
    expect(seat).toMatchObject({ Red: 255, Green: 0, Blue: 0 });
  });
  it('maps the photo across the room using the 3D layout', () => {
    const s = venueShow();
    // two lights: one on the left of the room, one on the right
    s.stage = { room: { width: 20, depth: 10 }, objects: [{ id: 't', pos: { x: 5, z: 0 }, rotY: 0 }], fixtures: [
      { universe: 1, address: 1, pos: { x: -8, y: 3, z: 0 } },
      { universe: 1, address: 129, attachedTo: 't', along: 3, pos: { x: 0, y: 0, z: 0 } },
    ] };
    const pos = stagePositions(s.stage, s.fixtures);
    expect(pos.get('lane1-seat')!.u).toBeCloseTo(0.1, 2);
    expect(pos.get('lane5-seat')!.u).toBeCloseTo(0.9, 2);
    const img = stripes(['#ff0000', '#00ff00', '#0000ff']);
    const pal = extractPalette(img, 3);
    const a = photoAssignments(s, pal, ['lane1-seat', 'lane5-seat'], { mapping: 'position', brightness: 'vivid' }, img);
    expect(a.find(x => x.fixtureId === 'lane1-seat')!.hex).toBe('#ff0000');
    expect(a.find(x => x.fixtureId === 'lane5-seat')!.hex).toBe('#0000ff');
    const flipped = photoAssignments(s, pal, ['lane1-seat'], { mapping: 'position', brightness: 'vivid', flipX: true }, img);
    expect(flipped[0].hex).toBe('#0000ff');
  });
});

describe('plan away from the venue', () => {
  const venueWithUsb = () => { const v = venueShow(); v.universes = [{ id: 1, name: 'U1', outputs: [{ type: 'enttec', port: 'auto' }], enabled: true }]; v.phone.pin = '4321'; return v; };
  it('a show planned at home on the same patch just works', () => {
    const home = venueShow();
    home.name = 'Friday party';
    const c = checkIncomingShow(home, venueWithUsb());
    expect(c.counts.errors).toBe(0);
    expect(c.patchDiffers).toBe(false);
    expect(c.plannedOffline).toBe(true);
    expect(c.counts.matched).toBe(28);
    expect(c.summary).toMatch(/just work/);
    expect(c.items.some(i => i.level === 'ok' && /USB-DMX/.test(i.message))).toBe(true);
  });
  it('keeps the venue\'s USB-DMX output and PIN', () => {
    const merged = mergeIncomingShow(venueShow(), venueWithUsb());
    expect(merged.universes[0].outputs[0].type).toBe('enttec');
    expect(merged.phone.pin).toBe('4321');
    const replaced = mergeIncomingShow(venueShow(), venueWithUsb(), { keepOutputs: false });
    expect(replaced.universes[0].outputs[0].type).toBe('sim');
    expect(checkIncomingShow(venueShow(), venueWithUsb(), { keepOutputs: false }).counts.errors).toBe(1);
  });
  it('flags lights that were re-addressed at the venue, and can keep the venue\'s addresses', () => {
    const home = venueShow();
    const venue = venueWithUsb();
    venue.fixtures.find(f => f.id === 'lane2-seat')!.address = 250;
    const c = checkIncomingShow(home, venue);
    expect(c.patchDiffers).toBe(true);
    expect(c.counts.moved).toBe(1);
    expect(c.items.find(i => i.fixtureId === 'lane2-seat')!.message).toMatch(/d033.*d250/);
    const merged = mergeIncomingShow(home, venue, { keepPatch: true });
    expect(merged.fixtures.find(f => f.id === 'lane2-seat')!.address).toBe(250);
    // scenes still point at the same light, so they follow it to its new address
    expect(merged.scenes.find(s => s.id === 's-red')!.values.some(v => v.fixtureId === 'lane2-seat')).toBe(true);
  });
  it('flags new lights, overlaps and scenes with missing lights', () => {
    const home = venueShow();
    home.fixtures.push({ id: 'new-par', name: 'Stage par', profileId: 'generic-rgb', mode: '4ch', universe: 1, address: 3 });
    home.scenes[0].values.push({ fixtureId: 'gone', channel: 'Red', value: 255 });
    const c = checkIncomingShow(home, venueWithUsb());
    expect(c.counts.newLights).toBe(1);
    expect(c.items.some(i => i.level === 'warn' && /overlaps/.test(i.message))).toBe(true);
    expect(c.counts.brokenScenes).toBe(1);
  });
});
