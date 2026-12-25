import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SETUP_ONLY } from '@pidmx/core';
import { Engine } from '../src/engine.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pidmx-test-'));
const engine = (dataDir = dir()) => new Engine({ dataDir, workerUrl: new URL('file:///none'), libraryDir: dataDir, audioWorkerUrl: null });

describe('custom boards on the engine', () => {
  it('records a key into the show, and a running session survives a restart', async () => {
    const d = dir(), e = engine(d);
    await e.apply({ op: 'scene.on', id: 's-blue' });
    await e.apply({ op: 'board.lane', lanes: [4], act: 'start', minutes: 60 });
    await e.apply({ op: 'board.zone', zones: ['lane:1'], set: { color: '#ff0000' } });
    await e.apply({ op: 'board.record', slot: 6, name: 'Test' });
    expect(e.show.boards!.keys[6]).toMatchObject({ name: 'Test', scenes: ['s-blue'] });
    await e.apply({ op: 'board.hit', kind: 'strobe', down: true });
    e.flushSaves();
    const again = engine(d);
    expect(again.live.board!.zones['lane:4'].status).toBe('playing');
    expect(again.live.board!.hits).toEqual([]);
    expect(again.show.boards!.keys[6]!.name).toBe('Test');
  });
  it('scoring events start and end the lane, and board buttons fire the game rules', async () => {
    const e = engine();
    await e.apply({ op: 'board.guard', on: true });
    e.gameEvent({ type: 'session_start', lane: 2 });
    expect(e.live.board!.zones['lane:2'].status).toBe('playing');
    await e.apply({ op: 'board.event', type: 'bullseye', lane: 2 });
    expect(e.live.effects.some(f => f.kind === 'flash' && f.lane === 2)).toBe(true);
    e.gameEvent({ type: 'session_end', lane: 2 });
    expect(e.live.board!.zones['lane:2']).toBeUndefined();
  });
  it('phones can run a board but not record on it', () => {
    expect(SETUP_ONLY.has('board.record')).toBe(true);
    expect(SETUP_ONLY.has('board.lane')).toBe(false);
  });
});
