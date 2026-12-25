// What a board needs from whatever runs the lights: the piDMX engine over the network (main.ts),
// or a small engine inside the page (demo.ts).

import {
  channelValuesToLook, defaultBoards, guardedLanes, laneStatus, boardRig, emptyBoardLive, ProfileRegistry, rgbToHex,
  type BoardLive, type BoardsConfig, type BoardZone, type ChannelType, type Command, type LiveState, type Show,
} from '@pidmx/core';

export interface BoardLink {
  show: Show | null;
  live: LiveState | null;
  frames: Map<number, Uint8Array>;
  connected: boolean;
  engineNow(): number;
  cmd<T = unknown>(c: Command): Promise<T>;
  fire(c: Command): void;
  on(ev: 'show' | 'live' | 'status' | 'toast', fn: (arg?: any) => void): unknown;
}

export interface Lamp { hex: string; level: number }

/** Everything the controls share: the show, what is selected, and what each light is doing right now. */
export class Ctx {
  /** Selected zones ("lane:3", "area:ceiling"). Selected zones move together. */
  sel = new Set<string>();
  /** Selected lights, for programming. */
  fsel = new Set<string>();
  /** Record is armed: the next key press stores the look. */
  rec = false;
  /** How long a session lasts when Start is pressed (0 = no limit). */
  minutes = 60;
  rig: BoardZone[] = [];
  cfg!: BoardsConfig;
  private lights = new Map<string, { u: number; at: { i: number; type: ChannelType }[] }>();
  /** How many real lights answer to each DMX address, from the 3D layout. */
  heads = new Map<string, number>();
  say: (msg: string) => void = () => {};
  /** Selection or record state changed: redraw the lamps. */
  touch: () => void = () => {};

  constructor(readonly link: BoardLink, readonly setup: boolean, readonly music: boolean) {}

  load(show: Show) {
    const reg = new ProfileRegistry(show.profiles);
    this.rig = boardRig(show, reg.all());
    this.cfg = show.boards?.layouts.length ? show.boards : { ...defaultBoards(this.rig), ...(show.boards ? { ...show.boards, layouts: defaultBoards(this.rig).layouts } : {}) };
    this.lights.clear(); this.heads.clear();
    for (const f of show.fixtures) {
      const p = reg.get(f.profileId), m = p?.modes.find(x => x.name === f.mode);
      if (p && m) this.lights.set(f.id, { u: f.universe, at: m.channels.flatMap((c, i) => (c ? [{ i: f.address - 1 + i, type: p.channels[c]?.type ?? 'generic' as ChannelType }] : [])) });
    }
    const stage = show.stage as { fixtures?: { address?: number; universe?: number }[] } | undefined;
    for (const f of stage?.fixtures ?? []) if (f.address) { const k = `${f.universe || 1}:${f.address}`; this.heads.set(k, (this.heads.get(k) ?? 0) + 1); }
    const ids = new Set(this.rig.map(z => z.id));
    for (const s of [...this.sel]) if (!ids.has(s)) this.sel.delete(s);
  }

  get show() { return this.link.show!; }
  get board(): BoardLive { return this.link.live?.board ?? EMPTY; }
  now() { return this.link.engineNow(); }
  zone(id: string) { return this.rig.find(z => z.id === id); }
  lane(n: number) { return this.zone(`lane:${n}`); }
  get lanes() { return this.rig.filter(z => z.kind === 'lane'); }
  status(n: number) { return laneStatus(this.board.zones[`lane:${n}`], this.now(), this.cfg.lastCall); }
  guarded() { return guardedLanes(this.board, this.now(), this.cfg); }

  /** The light's real output, read back from the DMX the engine is sending. */
  lamp(fixtureId: string | undefined): Lamp {
    const l = fixtureId ? this.lights.get(fixtureId) : undefined, f = l && this.link.frames.get(l.u);
    if (!l || !f) return { hex: '#000000', level: 0 };
    const vals = l.at.map(a => ({ type: a.type, value: f[a.i] ?? 0 }));
    if (!vals.some(v => v.type === 'red' || v.type === 'intensity' || v.type === 'white')) { const on = (vals[0]?.value ?? 0) > 14; return { hex: '#ffffff', level: on ? 1 : 0 }; }
    const k = channelValuesToLook(vals);
    return { hex: rgbToHex(k.color), level: k.intensity };
  }

  /** The zones a control on `id` should move: every selected zone if this one is selected, else just it. */
  gang(id: string): string[] { return this.sel.has(id) ? [...this.sel] : [id]; }
  gangLanes(n: number): number[] { return this.gang(`lane:${n}`).filter(z => z.startsWith('lane:')).map(z => Number(z.slice(5))); }
  select(id: string, on = !this.sel.has(id)) { on ? this.sel.add(id) : this.sel.delete(id); this.touch(); }

  save(patch: Partial<BoardsConfig>) {
    this.cfg = { ...this.cfg, ...patch };
    return this.link.cmd({ op: 'show.set', key: 'boards', value: this.cfg });
  }
}
const EMPTY = emptyBoardLive();

/** "1-4, 6" */
export function laneList(ns: number[]): string {
  const s = [...ns].sort((a, b) => a - b), out: string[] = [];
  for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(j > i ? `${s[i]}-${s[j]}` : String(s[i])); i = j; }
  return out.join(', ');
}
export const lanesName = (ns: number[]) => (ns.length === 1 ? 'Lane ' : 'Lanes ') + laneList(ns);
