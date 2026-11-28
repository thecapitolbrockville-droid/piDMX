// Gives the Stage Builder a 3D model for each fixture. Loaded before the builder starts.
// The model is chosen from the patched fixture's profile (type, size, channels) when the engine
// has told us the show, else from the fixture's own name and kind in the layout.

import { ProfileRegistry, type Show } from '@pidmx/core';
import { chooseModel, fixtureModel } from './models.js';

interface StageFixture { kind: string; name: string; universe?: number; address?: number; attachedTo?: string | null; hang?: string; model?: string }

let show: Show | null = null;
let reg: ProfileRegistry | null = null;
export function setModelShow(s: Show) { show = s; reg = new ProfileRegistry(s.profiles); }

export function modelFor(f: StageFixture) {
  const pf = show?.fixtures.find(x => x.universe === (f.universe || 1) && x.address === f.address);
  const p = pf && reg?.get(pf.profileId);
  const mode = p?.modes.find(m => m.name === pf!.mode);
  const spec = f.model && f.model !== 'auto' ? { kind: f.model as any } : chooseModel({
    shape: p?.physical?.shape,
    dimensions: p?.physical?.dimensions,
    channelTypes: mode ? mode.channels.map(c => (c ? p!.channels[c]?.type ?? 'generic' : 'unused')) : undefined,
    names: [f.name, pf?.name ?? '', p ? `${p.manufacturer} ${p.model}` : ''],
    builderKind: f.kind,
  });
  const down = f.attachedTo ? true : f.hang !== 'upright';
  return fixtureModel({ ...spec, down });
}

(window as unknown as { __pidmxModelFor: typeof modelFor }).__pidmxModelFor = modelFor;
