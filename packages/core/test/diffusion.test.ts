import { describe, expect, it } from 'vitest';
import { defaultDiffusion, diffusionPreset, emptyLive, emptyShow, liveDiffusion, Mixer, normalizeShow, ProfileRegistry, venueShow, type FixtureProfile } from '../src/index.js';

const frostWash: FixtureProfile = {
  id: 'test-frost-wash', manufacturer: 'Test', model: 'Frost Wash', source: 'custom', physical: { shape: 'wash' },
  channels: { Dimmer: { name: 'Dimmer', type: 'intensity' }, Red: { name: 'Red', type: 'red' }, Green: { name: 'Green', type: 'green' }, Blue: { name: 'Blue', type: 'blue' }, Frost: { name: 'Frost', type: 'frost', default: 0 } },
  modes: [{ name: '5ch', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Frost'] }],
};

describe('beam softness (diffusion)', () => {
  it('names the nearest preset and guesses a sensible default per light type', () => {
    expect(diffusionPreset(62).label).toBe('Soft');
    expect(diffusionPreset(0).label).toBe('Hard');
    expect(defaultDiffusion(frostWash)).toBe(60);
    expect(defaultDiffusion({ ...frostWash, model: 'Moving Spot', physical: { shape: 'spot' } })).toBe(10);
  });

  it('drives a real frost channel: the setting becomes its resting DMX value, and the 3D reads it back', () => {
    const s = emptyShow();
    s.profiles = [frostWash];
    s.fixtures = [{ id: 'w', name: 'Wash', profileId: frostWash.id, mode: '5ch', universe: 1, address: 10, diffusion: 65 }];
    const frame = new Mixer(s).compute(emptyLive(), 1e6).frames.get(1)!;
    expect(frame[13]).toBe(166);   // d14 = Frost, 65% of 255
    const reg = new ProfileRegistry(s.profiles);
    expect(liveDiffusion(s.fixtures[0], reg.get(frostWash.id), frame)).toEqual({ value: 65, linked: 'Frost' });
    // a scene or the programmer moving the frost channel changes what the 3D shows
    const live = emptyLive(); live.programmer.w = { Frost: 255 };
    expect(liveDiffusion(s.fixtures[0], reg.get(frostWash.id), new Mixer(s).compute(live, 1e6).frames.get(1)!).value).toBe(100);
  });

  it('is a 3D-only setting for lights with no frost or zoom channel, and survives a show file round trip', () => {
    const s = venueShow();
    s.fixtures[0].diffusion = 100;
    const reg = new ProfileRegistry(s.profiles);
    const before = new Mixer(venueShow()).compute(emptyLive(), 1e6).frames.get(1)!;
    expect(new Mixer(s).compute(emptyLive(), 1e6).frames.get(1)!).toEqual(before);   // no DMX change
    expect(liveDiffusion(s.fixtures[0], reg.get(s.fixtures[0].profileId), before)).toEqual({ value: 100, linked: null });
    const back = normalizeShow(JSON.parse(JSON.stringify({ ...s, fixtures: [{ ...s.fixtures[0], diffusion: 180 }] })));
    expect(back.fixtures[0].diffusion).toBe(100);
  });
});
