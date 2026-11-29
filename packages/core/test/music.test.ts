import { describe, expect, it } from 'vitest';
import {
  BeatClock, BeatDetector, emptyLive, eventsAt, lastOccurrence, localParts, Mixer, nextOccurrence, normalizeShow, pulseFactor, venueShow, weekPlan,
  type ScheduleSettings,
} from '../src/index.js';

const SR = 11025;

/** Synthesize a simple dance track: a kick drum on every beat, hi-hats on the off-beat, noise. */
function track(bpm: number, seconds: number, seed = 1) {
  const n = Math.floor(SR * seconds);
  const x = new Float32Array(n);
  let r = seed;
  const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648 - 0.5; };
  const period = (60 / bpm) * SR;
  for (let i = 0; i < n; i++) {
    const inBeat = i % period;
    const kick = inBeat < 0.12 * SR ? Math.sin(2 * Math.PI * 55 * (inBeat / SR)) * Math.exp(-inBeat / (0.04 * SR)) * 0.8 : 0;
    const off = (i + period / 2) % period;
    const hat = off < 0.03 * SR ? rnd() * 0.3 * Math.exp(-off / (0.008 * SR)) : 0;
    x[i] = kick + hat + rnd() * 0.02;
  }
  return x;
}

function run(det: BeatDetector, x: Float32Array, chunk = 512) {
  const onsets: number[] = [];
  for (let i = 0; i < x.length; i += chunk) {
    const part = x.subarray(i, Math.min(x.length, i + chunk));
    const end = ((i + part.length - 1) / SR) * 1000;
    onsets.push(...det.push(part, end).onsets);
  }
  return onsets;
}

describe('beat detector', () => {
  for (const bpm of [92, 120, 128, 140]) {
    it(`finds ${bpm} BPM in a synthetic track`, () => {
      const det = new BeatDetector(SR);
      const onsets = run(det, track(bpm, 12));
      expect(Math.abs(det.bpm - bpm)).toBeLessThan(bpm * 0.03);
      expect(det.confidence).toBeGreaterThan(0.2);
      // the hits land on the kicks (within 30 ms)
      const P = 60_000 / bpm;
      const late = onsets.filter(t => t > 4000).map(t => { const e = t % P; return Math.min(e, P - e); });
      expect(late.length).toBeGreaterThan(10);
      expect(late.filter(e => e < 30).length / late.length).toBeGreaterThan(0.8);
    });
  }
  it('says silent when there is no sound', () => {
    const det = new BeatDetector(SR);
    run(det, new Float32Array(SR * 4));
    expect(det.silent).toBe(true);
    expect(det.bpm).toBe(0);
  });
  it('accepts 16-bit samples', () => {
    const det = new BeatDetector(SR);
    const f = track(120, 10);
    const i16 = Int16Array.from(f, v => Math.round(v * 32767));
    for (let i = 0; i < i16.length; i += 400) det.push(i16.subarray(i, i + 400), ((i + 399) / SR) * 1000, true);
    expect(Math.abs(det.bpm - 120)).toBeLessThan(4);
  });
});

describe('beat clock', () => {
  it('tap tempo sets the BPM and fires on the beat', () => {
    const c = new BeatClock();
    for (const t of [1000, 1500, 2000, 2500]) c.tap(t);
    expect(Math.round(c.bpm)).toBe(120);
    const beats = [...c.tick(2500), ...c.tick(2999), ...c.tick(3000), ...c.tick(3600)];
    expect(beats).toEqual([2500, 3000, 3500]);
  });
  it('locks on to hits that are a little off', () => {
    const c = new BeatClock();
    c.setTempo(120, 0);
    // real beats are 40 ms later than the clock thinks
    for (let k = 1; k < 30; k++) { c.tick(k * 500); c.hit(k * 500 + 40); }
    const next = c.next % 500;
    expect(Math.abs(next - 40)).toBeLessThan(5);
  });
  it('holds or freewheels when the music stops', () => {
    const hold = new BeatClock({ whenSilent: 'hold' });
    hold.setTempo(120, 0); hold.silent = true;
    expect(hold.tick(3000)).toEqual([]);
    const fw = new BeatClock({ whenSilent: 'freewheel' });
    fw.setTempo(120, 0); fw.silent = true;
    expect(fw.tick(1600).length).toBe(3);
  });
  it('fires early by the offset', () => {
    const c = new BeatClock({ offset: 50 });
    c.setTempo(120, 0);
    expect(c.tick(449)).toEqual([]);
    expect(c.tick(450)).toEqual([450]);
  });
  it('pulse is full on the beat and dips after', () => {
    expect(pulseFactor(1000, 1000, 0.6, 200)).toBe(1);
    expect(pulseFactor(2000, 1000, 0.6, 200)).toBeCloseTo(0.4, 2);
  });
});

describe('beat-synced chases', () => {
  it('step on the beat count, not the clock, while music sync is on', () => {
    const show = venueShow();
    const m = new Mixer(show);
    const chase = show.chases.find(c => c.id === 'c-beat')!;
    expect(chase.sync).toBe('beat');
    const live = emptyLive();
    live.music.on = true;
    live.chases = [{ id: 'c-beat', started: 0, seq: 1, speed: 1, beats: 0, beatStep: 1, beatAt: 1000 }];
    const step1 = m.compute(live, 5000).frames.get(1)!;
    // step 1 is "Blue night": lane 1's lane light is blue
    const lay = m.layout('lane1-lane')!;
    const blue = lay.channels.find(c => c.def.type === 'blue')!.index;
    const red = lay.channels.find(c => c.def.type === 'red')!.index;
    expect(step1![blue]).toBeGreaterThan(150);
    expect(step1![red]).toBeLessThan(60);
    live.chases[0].beatStep = 2;     // "Red"
    const step2 = m.compute(live, 5000).frames.get(1)!;
    expect(step2[red]).toBeGreaterThan(150);
  });
});

describe('schedule', () => {
  const show = venueShow();
  const sch: ScheduleSettings = { ...show.schedule, enabled: true, timezone: 'America/Toronto' };
  // Friday 27 Nov 2026, 20:00 in Toronto = 2026-11-28T01:00Z
  const fri8pm = Date.parse('2026-11-28T01:00:00Z');

  it('reads local time in the show time zone, not the computer one', () => {
    const p = localParts(fri8pm, 'America/Toronto');
    expect(p).toEqual({ date: '2026-11-27', day: 5, minutes: 20 * 60 });
  });
  it('fires Party at 8 PM on Friday', () => {
    const evs = eventsAt(sch, show.modes, localParts(fri8pm, sch.timezone));
    expect(evs.map(e => e.modeId)).toEqual(['m-party']);
    expect(eventsAt(sch, show.modes, localParts(fri8pm + 60_000, sch.timezone))).toEqual([]);
  });
  it('skips closed dates', () => {
    expect(eventsAt({ ...sch, skipDates: ['2026-11-27'] }, show.modes, localParts(fri8pm, sch.timezone))).toEqual([]);
  });
  it('knows what should be on now and what is next', () => {
    const at3pm = fri8pm - 5 * 3600_000;
    expect(lastOccurrence(sch, show.modes, at3pm)!.event.modeId).toBe('m-open');
    const nx = nextOccurrence(sch, show.modes, at3pm)!;
    expect(nx.event.modeId).toBe('m-party');
    expect(Math.abs(nx.at - fri8pm)).toBeLessThan(60_000);
    // 2 AM Saturday: last event was Closed at 23:30 Friday
    expect(lastOccurrence(sch, show.modes, fri8pm + 6 * 3600_000)!.event.modeId).toBe('m-closed');
  });
  it('builds a week plan', () => {
    const w = weekPlan(sch, show.modes);
    expect(w[5].map(s => s.modeId)).toEqual(['m-closed', 'm-open', 'm-party', 'm-closed']);
    expect(w[1].map(s => s.modeId)).toEqual(['m-closed', 'm-open', 'm-closed']);
  });
  it('old show files get default modes, schedule and music settings', () => {
    const old: any = { ...venueShow() };
    delete old.modes; delete old.schedule; delete old.music;
    const n = normalizeShow(old);
    expect(n.modes).toEqual([]);
    expect(n.schedule.enabled).toBe(false);
    expect(n.music.device).toBe('default');
  });
  it('refuses a device name that looks like a command', () => {
    const n = normalizeShow({ ...venueShow(), music: { device: 'default; rm -rf /' } });
    expect(n.music.device).toBe('default');
  });
});
