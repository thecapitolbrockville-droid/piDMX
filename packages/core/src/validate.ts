// Light validation of shows coming from files or clients, so a bad file can never crash the engine.

import { emptyShow } from './venue.js';
import { clampDiffusion } from './diffusion.js';
import { defaultGameConfig, normalizeGame } from './game.js';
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
    chases: arr(o.chases).map((c: any) => ({ direction: 'forward', ...c, steps: arr(c.steps) })),
    cueLists: arr(o.cueLists).filter((l: any) => l && typeof l.id === 'string').map((l: any) => ({
      ...l, name: String(l.name ?? 'Cue list'),
      cues: arr(l.cues).filter((c: any) => c && typeof c.id === 'string').map((c: any) => ({
        ...c, name: String(c.name ?? ''), fade: Math.max(0, Number(c.fade) || 0),
        follow: c.follow === undefined || c.follow === null || c.follow === '' ? undefined : Math.max(0, Number(c.follow) || 0),
      })),
    })),
    phone: o.phone && typeof o.phone === 'object' ? { pages: arr((o.phone as any).pages, base.phone.pages), liveGroups: arr((o.phone as any).liveGroups), pin: (o.phone as any).pin || undefined } : base.phone,
    stage: o.stage,
    game: normalizeGame((o as any).game),
    exportInfo: o.exportInfo && typeof o.exportInfo === 'object' ? { ...(o.exportInfo as any), at: String((o.exportInfo as any).at ?? '') } : undefined,
    settings: { ...base.settings, ...(o.settings ?? {}) },
  };
  show.settings.fps = Math.max(10, Math.min(44, Number(show.settings.fps) || 40));
  if (!show.universes.length) show.universes = base.universes;
  // shows saved before game lighting existed: find the lanes in the patch and start with the suggested rules
  if (!(o as any).game) show.game = defaultGameConfig(show);
  return show;
}
