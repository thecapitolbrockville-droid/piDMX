import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine.js';

function engine() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pidmx-test-'));
  return new Engine({ dataDir, workerUrl: new URL('file:///none'), libraryDir: dataDir, audioWorkerUrl: null });
}
const on = (e: Engine) => e.live.scenes.filter(s => s.off === undefined).map(s => s.id);

describe('modes', () => {
  it('Open turns on its scene and clears the rest; Party starts the beat chase and music sync', async () => {
    const e = engine();
    await e.apply({ op: 'scene.on', id: 's-red' });
    await e.apply({ op: 'mode.apply', id: 'm-open' });
    expect(on(e)).toEqual(['s-lanes-white']);
    expect(e.live.mode?.by).toBe('manual');
    await e.apply({ op: 'mode.apply', id: 'm-party' });
    expect(on(e)).toEqual([]);
    expect(e.live.chases.map(c => c.id)).toEqual(['c-beat']);
    expect(e.live.music.on).toBe(true);
    await e.apply({ op: 'mode.apply', id: 'm-closed' });
    expect(e.live.chases).toEqual([]);
    expect(e.live.music.on).toBe(false);
  });
});

describe('schedule in the engine', () => {
  // Friday 27 Nov 2026 in Toronto
  const at = (hhmm: string) => Date.parse(`2026-11-27T${hhmm}:00-05:00`);

  it('fires on the minute, and a restart catches up to the right mode', async () => {
    const e = engine();
    e.show.schedule.enabled = true;
    e.scheduleTick(at('19:59'));          // first tick after start: catch up to Open (11:00)
    expect(e.live.mode?.id).toBe('m-open');
    expect(e.live.mode?.by).toBe('startup');
    e.scheduleTick(at('20:00'));
    expect(e.live.mode).toMatchObject({ id: 'm-party', by: 'schedule' });
  });

  it('a mode picked on the phone stays until the next scheduled change; Hold ignores the schedule', async () => {
    const e = engine();
    e.show.schedule.enabled = true;
    e.scheduleTick(at('18:00'));
    e.applyMode('m-closed', 'manual', at('18:30'));
    e.scheduleTick(at('18:31'));
    expect(e.live.mode?.id).toBe('m-closed');
    e.scheduleTick(at('20:00'));
    expect(e.live.mode?.id).toBe('m-party');
    await e.apply({ op: 'schedule.hold', on: true });
    e.scheduleTick(at('23:30'));
    expect(e.live.mode?.id).toBe('m-party');
  });

  it('turning the schedule on switches to the mode for right now', async () => {
    const e = engine();
    await e.apply({ op: 'show.set', key: 'schedule', value: { ...e.show.schedule, enabled: true } });
    expect(e.live.mode?.by).toBe('schedule');
  });
});

describe('music sync in the engine', () => {
  it('tap tempo steps a beat chase every 4 beats', async () => {
    const e = engine();
    await e.apply({ op: 'mode.apply', id: 'm-party' });
    const m = (e as any).music;
    for (const t of [0, 500, 1000, 1500]) m.tap(t);
    expect(e.live.music.bpm).toBe(120);
    for (let t = 1500; t <= 3600; t += 25) (e as any).onBeats(m.tick(t));
    // beats at 1500, 2000, 2500, 3000, 3500 = 5 beats -> one step
    expect(e.live.chases[0].beatStep).toBe(1);
    expect(e.live.music.beats).toBe(5);
  });
  it('a browser feed is ignored unless the browser is the chosen source', async () => {
    const e = engine();
    await e.apply({ op: 'music.set', on: true, source: 'mic' });
    await e.apply({ op: 'music.feed', bpm: 128, confidence: 0.9 });
    expect(e.live.music.bpm).toBe(0);
    await e.apply({ op: 'music.set', source: 'browser' });
    await e.apply({ op: 'music.feed', bpm: 128, confidence: 0.9, level: 0.5 });
    expect(e.live.music.bpm).toBe(128);
    expect(e.live.music.listening).toBe(true);
  });
});
