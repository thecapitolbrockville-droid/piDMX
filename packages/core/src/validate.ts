// Light validation of shows coming from files or clients, so a bad file can never crash the engine.

import { defaultMusic, defaultSchedule, emptyShow } from './venue.js';
import { parseTime, validTimeZone } from './schedule.js';
import { clampDiffusion } from './diffusion.js';
import { defaultGameConfig, normalizeGame } from './game.js';
import { normalizeBoards } from './boards.js';
import type { Show } from './types.js';

const arr = <T>(v: unknown, fallback: T[] = []): T[] => (Array.isArray(v) ? (v as T[]) : fallback);

export function normalizeShow(input: unknown): Show {
  if (!input || typeof input !== 'object') throw new Error('Show file is empty or not JSON.');
  const o = input as Partial<Show>;
  if (o.format !== 'pidmx-show') throw new Error('This is not a piDMX show file.');
  const base = emptyShow(String(o.name ?? 'Show'));
  const show: Show = {
    ...base,
    name: String(o.name ?? base.name),
    profiles: arr<any>(o.profiles).filter(p => p && typeof p === 'object' && typeof (p as any).id === 'string' && Array.isArray((p as any).modes)),
    universes: arr(o.universes, base.universes),
    fixtures: arr(o.fixtures).filter(f => f && typeof (f as any).id === 'string').map((f: any) => ({
      ...f, universe: Math.max(1, Math.round(Number(f.universe) || 1)), address: Math.max(1, Math.min(512, Math.round(Number(f.address) || 1))),
      diffusion: f.diffusion === undefined || f.diffusion === null ? undefined : clampDiffusion(f.diffusion),
    })),
    groups: arr(o.groups).map((g: any) => ({ ...g, fixtureIds: arr(g.fixtureIds) })),
    scenes: arr(o.scenes).map((s: any) => ({
      mode: 'toggle', ...s, values: arr(s.values).filter((v: any) => v && typeof v.fixtureId === 'string' && typeof v.channel === 'string')
        .map((v: any) => ({ ...v, value: Math.max(0, Math.min(255, Math.round(Number(v.value) || 0))) })),
      fadeIn: Math.max(0, Number(s.fadeIn) || 0), fadeOut: Math.max(0, Number(s.fadeOut) || 0),
    })),
    chases: arr(o.chases).map((c: any) => ({ direction: 'forward', ...c, steps: arr(c.steps),
      ...(c.sync === 'beat' ? { sync: 'beat', beatsPerStep: Math.max(1, Math.min(32, Math.round(Number(c.beatsPerStep) || 1))) } : { sync: undefined, beatsPerStep: undefined }) })),
    cueLists: arr(o.cueLists).filter((l: any) => l && typeof l.id === 'string').map((l: any) => ({
      ...l, name: String(l.name ?? 'Cue list'),
      cues: arr(l.cues).filter((c: any) => c && typeof c.id === 'string').map((c: any) => ({
        ...c, name: String(c.name ?? ''), fade: Math.max(0, Number(c.fade) || 0),
        follow: c.follow === undefined || c.follow === null || c.follow === '' ? undefined : Math.max(0, Number(c.follow) || 0),
      })),
    })),
    phone: o.phone && typeof o.phone === 'object' ? { ...(o.phone as any), pages: arr((o.phone as any).pages, base.phone.pages), liveGroups: arr((o.phone as any).liveGroups), pin: (o.phone as any).pin || undefined } : base.phone,
    stage: o.stage,
    game: normalizeGame((o as any).game),
    exportInfo: o.exportInfo && typeof o.exportInfo === 'object' ? { ...(o.exportInfo as any), at: String((o.exportInfo as any).at ?? '') } : undefined,
    settings: { ...base.settings, ...(o.settings ?? {}) },
    modes: arr<any>((o as any).modes).filter(m => m && typeof m.id === 'string').map(m => ({
      id: m.id, name: String(m.name ?? 'Mode'), color: m.color, scenes: arr<string>(m.scenes).filter(x => typeof x === 'string'), chases: arr<string>(m.chases).filter(x => typeof x === 'string'),
      clearOthers: m.clearOthers !== false, master: m.master === undefined || m.master === null ? undefined : clamp(Number(m.master) || 0, 0, 1),
      music: m.music === 'on' || m.music === 'off' ? m.music : 'leave', blackout: !!m.blackout,
    })),
    schedule: normalizeSchedule((o as any).schedule),
    music: normalizeMusic((o as any).music),
    boards: normalizeBoards((o as any).boards),
  };
  show.settings.fps = Math.max(10, Math.min(44, Number(show.settings.fps) || 40));
  if (!show.universes.length) show.universes = base.universes;
  // shows saved before game lighting existed: find the lanes in the patch and start with the suggested rules
  if (!(o as any).game) show.game = defaultGameConfig(show);
  return show;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function normalizeSchedule(v: any) {
  const base = defaultSchedule();
  if (!v || typeof v !== 'object') return base;
  return {
    enabled: !!v.enabled,
    timezone: typeof v.timezone === 'string' && validTimeZone(v.timezone) ? v.timezone : base.timezone,
    events: arr<any>(v.events).filter(e => e && typeof e.id === 'string' && typeof e.modeId === 'string').map(e => ({
      id: e.id, modeId: e.modeId, enabled: e.enabled !== false,
      days: [...new Set(arr<number>(e.days).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
      time: parseTime(String(e.time ?? '')) >= 0 ? String(e.time).trim().padStart(5, '0') : '12:00',
    })),
    skipDates: arr<string>(v.skipDates).filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)),
  };
}

function normalizeMusic(v: any) {
  const base = defaultMusic();
  if (!v || typeof v !== 'object') return base;
  const num = (x: unknown, d: number, a: number, b: number) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? clamp(Number(x), a, b) : d);
  const minBpm = num(v.minBpm, base.minBpm, 40, 200), maxBpm = num(v.maxBpm, base.maxBpm, 60, 300);
  return {
    // device names only: never a command line (it is passed as one argument, with no shell)
    device: typeof v.device === 'string' && /^[\w:,.()\- ]{1,120}$/.test(v.device) ? v.device : base.device,
    sensitivity: num(v.sensitivity, base.sensitivity, 0, 1),
    minBpm: Math.min(minBpm, maxBpm - 20), maxBpm,
    whenSilent: v.whenSilent === 'freewheel' ? 'freewheel' as const : 'hold' as const,
    offset: num(v.offset, 0, -300, 300),
    pulseGroups: arr<string>(v.pulseGroups).filter(x => typeof x === 'string'),
    pulseDepth: num(v.pulseDepth, base.pulseDepth, 0, 1),
    pulseDecay: num(v.pulseDecay, base.pulseDecay, 30, 2000),
  };
}
