import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fromOfl } from '../src/index.js';

describe('offline Open Fixture Library snapshot', () => {
  it('every fixture converts into a usable profile', () => {
    const dir = new URL('../../engine/library/', import.meta.url);
    const file = fs.readdirSync(dir).find(f => f.startsWith('ofl-snapshot'))!;
    const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(file, dir))).toString('utf8'));
    const failures: string[] = [];
    let ok = 0;
    for (const [key, raw] of Object.entries<any>(snap.fixtures)) {
      try {
        const json = raw.redirectTo ? snap.fixtures[raw.redirectTo] : raw;   // "same light, different brand" entries point at another fixture
        const p = fromOfl(json, { key, manufacturer: snap.manufacturers[key.split('/')[0]]?.name });
        if (!p.modes.length || p.modes.some(m => !m.channels.length)) throw new Error('empty mode');
        for (const m of p.modes) for (const c of m.channels) if (c && !p.channels[c]) throw new Error('missing channel ' + c);
        ok++;
      } catch (e) { failures.push(`${key}: ${(e as Error).message}`); }
    }
    expect(failures).toEqual([]);
    expect(ok).toBe(666);
  });
});
