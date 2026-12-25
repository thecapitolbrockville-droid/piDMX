// Live link between the 3D Stage Builder and the engine (spec 7A.2).
// The 3D view never talks to the lights: it receives the final mixed DMX values from the engine
// (after scenes, faders, blackout) and turns them back into colour and brightness per fixture,
// so it shows exactly what the real lights are getting.

import { channelValuesToLook, clampDiffusion, liveDiffusion, ProfileRegistry, rgbToHex, type ChannelType, type PatchedFixture, type Show } from '@pidmx/core';
import { EngineClient } from '../client.js';
import { setModelShow } from './model-hook.js';

interface StageFixture { id: string; name: string; kind: string; universe: number; address: number; channels: number; color: string; intensity: number; diffusion?: number; diffusionLink?: string | null }
interface StageApi {
  readonly S: { fixtures: StageFixture[]; name?: string; room: { depth: number } };
  camera: { position: { set(x: number, y: number, z: number): void } }; orbit: { target: { set(x: number, y: number, z: number): void }; update(): void };
  placeFix(f: StageFixture): void; placeAll(): void; dirty(): void; toast(msg: string): void;
  layoutJSON(): string; loadLayoutText(txt: string): boolean; loadMyVenue?(): Promise<void>; rebuildFixtures?(): void;
}
const st = (window as unknown as { __pidmxStage: StageApi }).__pidmxStage;
const client = new EngineClient('setup', { dmx: true, fps: 30 });

let live = true;
let reg: ProfileRegistry | null = null;
const originals = new Map<string, { color: string; intensity: number }>();
const lastKey = new Map<string, string>();
let autoLoaded = false;
/** Shown above a board (`?embed`): just the room, no editing tools. */
const embedded = new URLSearchParams(location.search).has('embed');

// types for a layout fixture that has no matching fixture in the patch, by channel count
const GENERIC: Record<number, ChannelType[]> = {
  1: ['intensity'], 3: ['red', 'green', 'blue'], 4: ['intensity', 'red', 'green', 'blue'],
  7: ['intensity', 'red', 'green', 'blue', 'strobe', 'program', 'speed'], 8: ['intensity', 'red', 'green', 'blue', 'strobe', 'program', 'speed', 'sound'],
};

const patchedFor = (show: Show | null, f: StageFixture): PatchedFixture | undefined =>
  show?.fixtures.find(x => x.universe === (f.universe || 1) && x.address === f.address);

function channelTypes(show: Show | null, f: StageFixture): ChannelType[] {
  const pf = patchedFor(show, f);
  if (pf && reg) {
    const p = reg.get(pf.profileId), m = p?.modes.find(x => x.name === pf.mode);
    if (p && m) return m.channels.map(c => (c ? p.channels[c]?.type ?? 'generic' : 'unused'));
  }
  return GENERIC[f.channels] ?? ['intensity', 'red', 'green', 'blue'];
}

let lastS: unknown = null;
function applyFrames() {
  if (!live) return;
  if (st.S !== lastS) { lastS = st.S; lastKey.clear(); originals.clear(); }   // a different layout was opened
  let changed = false;
  for (const f of st.S.fixtures) {
    if (!f.address) continue;
    const frame = client.frames.get(f.universe || 1);
    if (!frame) continue;
    if (!originals.has(f.id)) originals.set(f.id, { color: f.color, intensity: f.intensity });
    const types = channelTypes(client.show, f);
    const values = types.map((type, i) => ({ type, value: frame[f.address - 1 + i] ?? 0 }));
    // beam softness: from the light's frost/zoom channel when it has one, else its setting in the patch
    const pf = patchedFor(client.show, f);
    const dif = pf && reg ? liveDiffusion(pf, reg.get(pf.profileId), frame) : null;
    const key = values.map(v => v.value).join(',') + '|' + (dif ? dif.value : '');
    if (lastKey.get(f.id) === key) continue;
    lastKey.set(f.id, key);
    const look = channelValuesToLook(values);
    f.color = rgbToHex(look.color);
    f.intensity = Math.round(look.intensity * 100);
    if (dif) { f.diffusion = dif.value; f.diffusionLink = dif.linked; }
    st.placeFix(f);
    changed = true;
  }
  if (changed) st.dirty();
}

function setLive(on: boolean) {
  live = on;
  lastKey.clear();
  if (!on) {
    for (const f of st.S.fixtures) { const o = originals.get(f.id); if (o) { f.color = o.color; f.intensity = o.intensity; } }
    originals.clear();
    st.placeAll(); st.dirty();
  } else applyFrames();
  render();
}

/** The layout with the user's own colours, not the live ones. */
function cleanLayout(): unknown {
  const L = JSON.parse(st.layoutJSON()) as { fixtures: StageFixture[] };
  for (const f of L.fixtures) { const o = originals.get(f.id); if (o) { f.color = o.color; f.intensity = o.intensity; } }
  return L;
}

async function saveToShow() {
  try { await client.cmd({ op: 'show.set', key: 'stage', value: cleanLayout() }); st.toast('Layout saved into the show on the engine'); }
  catch (e) { st.toast((e as Error).message); }
}

function loadFromShow() {
  const stage = client.show?.stage;
  if (!stage) { st.toast('The show has no 3D layout yet. Press "Save to show" to store this one.'); return; }
  originals.clear(); lastKey.clear();
  st.loadLayoutText(JSON.stringify(stage));
  applyFrames();
}

/** Look down the room from the front, close enough to fill a wide, short window. */
function frameRoom() {
  const d = st.S.room.depth;
  st.camera.position.set(0, d * 0.72, d * 1.32); st.orbit.target.set(0, 0, 0); st.orbit.update(); st.dirty();
}

if (embedded) {
  document.documentElement.classList.add('viewer');
  const css = document.createElement('style'); css.textContent = 'html.viewer body>#app>header{display:none!important}'; document.head.append(css);
  dispatchEvent(new Event('resize'));
}

// ---------- small panel in the builder's top bar ----------
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:13px';
document.querySelector('header')?.insertBefore(bar, document.querySelector('header .spacer')?.nextSibling ?? null);

function render() {
  const ok = client.connected;
  bar.innerHTML = '';
  const dot = document.createElement('span');
  dot.title = ok ? 'Connected to the piDMX engine' : 'Not connected to the engine';
  dot.style.cssText = `width:8px;height:8px;border-radius:50%;background:${ok ? '#6fd49a' : '#ff6b5a'}`;
  const lbl = document.createElement('label');
  lbl.style.cssText = 'display:flex;gap:4px;align-items:center;cursor:pointer';
  const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = live; cb.onchange = () => setLive(cb.checked);
  lbl.append(cb, document.createTextNode('Live from engine'));
  const mk = (t: string, fn: () => void, title: string) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = t; b.title = title; b.onclick = fn; return b; };
  const plan = document.createElement('span');
  plan.hidden = !client.info?.planning;
  plan.textContent = 'PLANNING: no lights connected';
  plan.title = 'Planning mode is on (Setup > Show file): the show plays here in 3D only. Download the show file and open it at the venue.';
  plan.style.cssText = 'font:600 11px var(--mono);color:var(--accent);border:1px solid var(--accent);border-radius:3px;padding:2px 6px';
  bar.append(dot, plan, lbl,
    mk('Load from show', loadFromShow, 'Open the 3D layout stored in the show on the engine'),
    mk('Save to show', saveToShow, 'Store this 3D layout in the show, so it travels with the show file'),
    mk('Setup', () => window.open('./index.html', 'pidmxsetup'), 'Open the setup screen'));
}

client.on('status', render);
let wasPlanning = false;
client.on('info', () => { if (!!client.info?.planning !== wasPlanning) { wasPlanning = !!client.info?.planning; render(); } });
let modelKey = '';
client.on('show', (s: Show) => {
  reg = new ProfileRegistry(s.profiles);
  // fixture models depend on the patch and the profiles: rebuild them when those change
  setModelShow(s);
  const mk = JSON.stringify([s.fixtures.map(f => [f.universe, f.address, f.profileId, f.mode]), s.profiles.map(p => [p.id, p.physical])]);
  if (mk !== modelKey) { modelKey = mk; st.rebuildFixtures?.(); }
  lastKey.clear();
  // the first time, open the layout stored in the show (it travels with the show between Pi and PC)
  if (!autoLoaded && s.stage) loadFromShow();
  else if (!autoLoaded && /axe/i.test(s.name) && st.loadMyVenue) {
    // first run with the venue show: open Curt's measured floor plan and store it in the show
    void st.loadMyVenue().then(() => { if (embedded) frameRoom(); });
    setTimeout(saveToShow, 2500);
  }
  if (embedded && !autoLoaded) frameRoom();
  autoLoaded = true;
  applyFrames();
});
// the 3D panel's "Beam softness" edits the lights in the show, so it reaches the real light (frost/zoom) and every screen
(window as unknown as { __pidmxSetDiffusion: (list: StageFixture[], v: number) => void }).__pidmxSetDiffusion = (list, v) => {
  const show = client.show;
  if (!show) return;
  const ids = new Set(list.map(f => patchedFor(show, f)?.id).filter(Boolean));
  if (!ids.size) return;
  const fixtures = show.fixtures.map(x => (ids.has(x.id) ? { ...x, diffusion: clampDiffusion(v) } : x));
  client.cmd({ op: 'show.set', key: 'fixtures', value: fixtures }).catch(e => st.toast((e as Error).message));
};

let pending = false;
client.on('dmx', () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; applyFrames(); }); });
render();
// safety net: picks up layouts opened from a file or the builder's own buttons
setInterval(applyFrames, 500);
