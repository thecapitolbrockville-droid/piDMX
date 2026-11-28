import { describe, expect, it } from 'vitest';
import { cueBack, cueGo, cueGoto, cueRelease, cueStatus, cueTick, emptyLive, Mixer, normalizeShow, venueShow } from '../src/index.js';

// lane 1 seat (d001) is in House (warm), Lanes bright, Party and Blue night; d001 is its dimmer
const d1 = (s: ReturnType<typeof venueShow>, live: ReturnType<typeof emptyLive>, now: number) => new Mixer(s).compute(live, now).frames.get(1)![0];

describe('cue lists', () => {
  it('GO steps through the cues with crossfades, BACK goes back, and the end stops unless it loops', () => {
    const s = venueShow(), live = emptyLive();
    expect(cueGo(s, live, 'q-evening', 0)).toBe(true);
    expect(cueStatus(s, live, 'q-evening', 0)).toMatchObject({ index: 0, nextIndex: 1, running: true });
    expect(d1(s, live, 1500)).toBeGreaterThan(0);          // half way through the 3 s fade
    const full = d1(s, live, 5000);
    expect(d1(s, live, 1500)).toBeLessThan(full);
    cueGo(s, live, 'q-evening', 10_000);                    // Game time
    expect(cueStatus(s, live, 'q-evening', 10_000).current?.name).toBe('Game time');
    expect(cueBack(s, live, 'q-evening', 20_000)).toBe(true);
    expect(cueStatus(s, live, 'q-evening').index).toBe(0);
    cueGoto(s, live, 'q-evening', 5, 30_000);               // Lights out: no scene, everything fades
    expect(d1(s, live, 30_000 + 10_000)).toBe(0);
    expect(cueGo(s, live, 'q-evening', 50_000)).toBe(false); // no cue after the last one
    s.cueLists![0].loop = true;
    expect(cueGo(s, live, 'q-evening', 50_000)).toBe(true);
    expect(cueStatus(s, live, 'q-evening').index).toBe(0);
  });

  it('auto-follow presses GO by itself, and release fades out then stops', () => {
    const s = venueShow(), live = emptyLive();
    s.cueLists![0].cues[0].follow = 5;
    cueGo(s, live, 'q-evening', 0);
    expect(cueTick(s, live, 7000)).toBe(false);             // 3 s fade + 5 s follow = 8 s
    expect(cueTick(s, live, 8001)).toBe(true);
    expect(cueStatus(s, live, 'q-evening').index).toBe(1);
    cueRelease(s, live, 'q-evening', 20_000, 2);
    expect(d1(s, live, 21_000)).toBeGreaterThan(0);
    expect(d1(s, live, 22_000)).toBe(0);
    cueTick(s, live, 22_001);
    expect(live.cueLists).toEqual([]);
  });

  it('cleans up cue lists from show files', () => {
    const s = normalizeShow({ ...venueShow(), cueLists: [{ id: 'x', name: 'X', cues: [{ id: 'a', name: 'A', fade: '-3', follow: '' }, null] }] });
    expect(s.cueLists![0].cues).toEqual([{ id: 'a', name: 'A', fade: 0, follow: undefined }]);
    expect(normalizeShow({ ...venueShow(), cueLists: undefined }).cueLists).toEqual([]);
  });
});
