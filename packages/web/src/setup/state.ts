import { ProfileRegistry, type Show, type ShowKey } from '@pidmx/core';
import { EngineClient } from '../client.js';
import { toast } from '../ui.js';

export const client = new EngineClient('setup', { dmx: true, fps: 20 });
client.on('toast', toast);

/** Fixtures selected in the programmer. */
export const selection = new Set<string>();

let reg: ProfileRegistry | null = null;
let regFor: Show | null = null;
export function registry(): ProfileRegistry {
  if (!reg || regFor !== client.show) { reg = new ProfileRegistry(client.show?.profiles ?? []); regFor = client.show; }
  return reg;
}

export function show(): Show { return client.show!; }

/** Change one top-level part of the show; the engine validates, saves and broadcasts it. */
export async function setShow<K extends ShowKey>(key: K, value: Show[K]) {
  try { return await client.cmd({ op: 'show.set', key, value }); }
  catch (e) { toast((e as Error).message); throw e; }
}

export async function run<T>(p: Promise<T>, ok?: string): Promise<T | undefined> {
  try { const r = await p; if (ok) toast(ok); return r; } catch (e) { toast((e as Error).message); return undefined; }
}

type Rerender = () => void;
let rerender: Rerender = () => {};
export const setRerender = (f: Rerender) => { rerender = f; };
export const refresh = () => rerender();
