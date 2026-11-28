// Plan away from the venue: check a show file against the venue's current setup before loading it,
// and load it so that it "just works" (keep the venue's real outputs, optionally its addresses).

import { checkPatch, pad3 } from './patch.js';
import { ProfileRegistry } from './profiles.js';
import type { PatchedFixture, Show, UniverseConfig } from './types.js';

export type CheckLevel = 'error' | 'warn' | 'info' | 'ok';

export interface ShowCheckItem { level: CheckLevel; message: string; fixtureId?: string }

export interface ShowCheck {
  /** One plain sentence for the top of the dialog. */
  summary: string;
  items: ShowCheckItem[];
  counts: { matched: number; moved: number; changedMode: number; newLights: number; venueOnly: number; brokenScenes: number; errors: number; warnings: number };
  /** The file was programmed with no lights connected (every output was the simulator). */
  plannedOffline: boolean;
  /** At least one light is at a different address or mode here than in the file. */
  patchDiffers: boolean;
}

export interface ShowImportOptions {
  /** Keep this venue's outputs (USB-DMX, Art-Net...) and phone PIN instead of the file's. Default true. */
  keepOutputs?: boolean;
  /** Keep this venue's addresses and modes for lights the file also has, and keep venue lights the file does not know. */
  keepPatch?: boolean;
}

/** Information stamped into a show file when it is downloaded. */
export interface ShowExportInfo {
  at: string;
  host?: string;
  engineVersion?: string;
  /** Every output was the simulator (planned with no lights connected). */
  offline?: boolean;
}

const addr = (f: PatchedFixture) => `d${pad3(f.address)}${f.universe !== 1 ? ` (universe ${f.universe})` : ''}`;
const onlySim = (us: UniverseConfig[]) => us.every(u => u.outputs.every(o => o.type === 'sim' || o.type === 'none'));
const outputLabel = (us: UniverseConfig[]) => [...new Set(us.flatMap(u => u.outputs.map(o => ({ sim: 'simulator', none: 'no output', enttec: 'USB-DMX', artnet: 'Art-Net', sacn: 'sACN' }[o.type]))))].join(' + ') || 'no output';

/** Find each incoming light at the venue: by id first, then by name. */
export function matchFixtures(incoming: Show, venue: Show): Map<string, PatchedFixture> {
  const out = new Map<string, PatchedFixture>();
  const taken = new Set<string>();
  for (const f of incoming.fixtures) {
    const v = venue.fixtures.find(x => x.id === f.id);
    if (v) { out.set(f.id, v); taken.add(v.id); }
  }
  for (const f of incoming.fixtures) {
    if (out.has(f.id)) continue;
    const v = venue.fixtures.find(x => !taken.has(x.id) && x.name.trim().toLowerCase() === f.name.trim().toLowerCase());
    if (v) { out.set(f.id, v); taken.add(v.id); }
  }
  return out;
}

export function checkIncomingShow(incoming: Show, venue: Show, opts: ShowImportOptions = {}): ShowCheck {
  const keepOutputs = opts.keepOutputs ?? true;
  const items: ShowCheckItem[] = [];
  const reg = new ProfileRegistry([...venue.profiles, ...incoming.profiles]);
  const incReg = new ProfileRegistry(incoming.profiles);
  const counts = { matched: 0, moved: 0, changedMode: 0, newLights: 0, venueOnly: 0, brokenScenes: 0, errors: 0, warnings: 0 };

  // 1. the file's own patch
  for (const i of checkPatch(incReg, incoming.fixtures)) {
    if (i.kind === 'shared') continue;
    items.push({ level: i.kind === 'unknown-profile' ? 'error' : 'warn', message: `In the file: ${i.message}`, fixtureId: i.fixtureId });
  }

  // 2. the file's patch against the lights hanging here
  const match = matchFixtures(incoming, venue);
  for (const f of incoming.fixtures) {
    const v = match.get(f.id);
    if (!v) {
      counts.newLights++;
      if (venue.fixtures.length) items.push({ level: 'info', message: `${f.name}: new light, not set up here yet. Set it to ${addr(f)}, mode ${f.mode}.`, fixtureId: f.id });
      continue;
    }
    const moved = v.universe !== f.universe || v.address !== f.address;
    const mode = v.profileId !== f.profileId || v.mode !== f.mode;
    if (moved) counts.moved++;
    if (mode) counts.changedMode++;
    if (!moved && !mode) { counts.matched++; continue; }
    const pv = reg.get(v.profileId), pf = reg.get(f.profileId);
    const parts: string[] = [];
    if (moved) parts.push(`the file has it at ${addr(f)}, here it is at ${addr(v)}`);
    if (mode) parts.push(`the file uses ${pf ? `${pf.model} ` : ''}${f.mode}, here it is ${pv ? `${pv.model} ` : ''}${v.mode}`);
    items.push({ level: 'warn', message: `${f.name}: ${parts.join('; ')}.`, fixtureId: f.id });
  }
  const matchedVenue = new Set([...match.values()].map(v => v.id));
  const venueOnly = venue.fixtures.filter(v => !matchedVenue.has(v.id));
  counts.venueOnly = venueOnly.length;
  if (venueOnly.length && incoming.fixtures.length) {
    const names = venueOnly.slice(0, 4).map(v => v.name).join(', ') + (venueOnly.length > 4 ? ` and ${venueOnly.length - 4} more` : '');
    items.push({ level: 'info', message: `${venueOnly.length} light${venueOnly.length > 1 ? 's' : ''} here ${venueOnly.length > 1 ? 'are' : 'is'} not in the file (${names}).` });
  }

  // 3. scenes that point at lights or channels the file does not have
  const fixtureChannels = new Map(incoming.fixtures.map(f => [f.id, new Set((incReg.mode(f.profileId, f.mode)?.channels ?? []).filter(Boolean) as string[])]));
  for (const s of incoming.scenes) {
    const missing = s.values.filter(v => !fixtureChannels.get(v.fixtureId)?.has(v.channel));
    if (missing.length) {
      counts.brokenScenes++;
      items.push({ level: 'warn', message: `Scene "${s.name}": ${missing.length} of ${s.values.length} settings point at lights or channels that are not in the patch; those are skipped.` });
    }
  }
  const sceneIds = new Set(incoming.scenes.map(s => s.id));
  for (const c of incoming.chases) {
    const gone = c.steps.filter(st => !sceneIds.has(st.sceneId)).length;
    if (gone) items.push({ level: 'warn', message: `Chase "${c.name}": ${gone} step${gone > 1 ? 's use' : ' uses'} a scene that is missing.` });
  }

  // 4. outputs: a show planned at home normally has only the simulator
  const plannedOffline = onlySim(incoming.universes);
  const venueOffline = onlySim(venue.universes);
  if (keepOutputs) {
    if (!venueOffline) items.push({ level: 'ok', message: `This venue's outputs (${outputLabel(venue.universes)}) are kept, so the real lights keep working.` });
    else if (plannedOffline) items.push({ level: 'info', message: 'Neither the file nor this engine has real outputs set up yet (both use the simulator). Set the USB-DMX in Outputs when it arrives.' });
    const used = new Set(incoming.fixtures.map(f => f.universe));
    for (const u of used) if (!venue.universes.some(x => x.id === u)) items.push({ level: 'warn', message: `The file uses universe ${u}, which has no output here yet. It will use the file's setting (${outputLabel(incoming.universes.filter(x => x.id === u))}).` });
  } else if (plannedOffline && !venueOffline) {
    items.push({ level: 'error', message: `The file was planned with no lights connected. Loading its outputs would switch this venue from ${outputLabel(venue.universes)} to the simulator, and the real lights would stop. Tick "Keep this venue's outputs".` });
  }

  counts.errors = items.filter(i => i.level === 'error').length;
  counts.warnings = items.filter(i => i.level === 'warn').length;
  const patchDiffers = counts.moved + counts.changedMode > 0;
  const lights = `${incoming.fixtures.length} light${incoming.fixtures.length === 1 ? '' : 's'}, ${incoming.scenes.length} scene${incoming.scenes.length === 1 ? '' : 's'}`;
  let summary: string;
  if (counts.errors) summary = `"${incoming.name}" (${lights}) has ${counts.errors} problem${counts.errors > 1 ? 's' : ''} to fix before it will work here.`;
  else if (patchDiffers) summary = `"${incoming.name}" (${lights}): ${counts.moved + counts.changedMode} light${counts.moved + counts.changedMode > 1 ? 's are' : ' is'} set differently here than in the file. Keep this venue's addresses, or re-address the lights to match.`;
  else if (counts.warnings) summary = `"${incoming.name}" (${lights}) matches this venue, with ${counts.warnings} thing${counts.warnings > 1 ? 's' : ''} to look at.`;
  else summary = `"${incoming.name}" (${lights}) matches this venue. It will just work.`;
  if (!items.length) items.push({ level: 'ok', message: 'Every light is at the same address and mode as in the file.' });
  return { summary, items, counts, plannedOffline, patchDiffers };
}

/** The show to load, after applying the import options. */
export function mergeIncomingShow(incoming: Show, venue: Show, opts: ShowImportOptions = {}): Show {
  const keepOutputs = opts.keepOutputs ?? true;
  const out: Show = structuredClone(incoming);
  if (keepOutputs) {
    const ids = new Set(venue.universes.map(u => u.id));
    out.universes = [...structuredClone(venue.universes), ...out.universes.filter(u => !ids.has(u.id))];
    if (!out.phone.pin && venue.phone.pin) out.phone.pin = venue.phone.pin;
  }
  if (opts.keepPatch) {
    const match = matchFixtures(incoming, venue);
    out.fixtures = out.fixtures.map(f => {
      const v = match.get(f.id);
      return v ? { ...f, universe: v.universe, address: v.address, profileId: v.profileId, mode: v.mode, linkedTo: v.linkedTo ?? f.linkedTo } : f;
    });
    const matched = new Set([...match.values()].map(v => v.id));
    const ids = new Set(out.fixtures.map(f => f.id));
    for (const v of venue.fixtures) if (!matched.has(v.id) && !ids.has(v.id)) out.fixtures.push(structuredClone(v));
  }
  // profiles the venue lights need (wizard-learned lights, imports) come along
  const have = new Set(out.profiles.map(p => p.id));
  const needed = new Set(out.fixtures.map(f => f.profileId));
  for (const p of venue.profiles) if (!have.has(p.id) && needed.has(p.id)) out.profiles.push(structuredClone(p));
  return out;
}
