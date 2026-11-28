// "Beam softness" control (diffusion): Hard / Medium / Soft / Frost presets plus a slider.
// It is stored on each light in the patch. Lights with a real frost or zoom channel also get it
// sent to that channel; with `live` (the Program screen) it goes into the programmer as well,
// so it can be recorded into scenes.

import { DIFFUSION_PRESETS, clampDiffusion, diffusionChannel, diffusionPreset, diffusionToDmx, fixtureDiffusion, modeChannels, type PatchedFixture } from '@pidmx/core';
import { h } from '../ui.js';
import { client, registry, setShow, show } from './state.js';

export function softnessControl(ids: string[], opts: { live?: boolean } = {}): Node {
  const reg = registry();
  const fixtures = ids.map(id => show().fixtures.find(f => f.id === id)).filter((f): f is PatchedFixture => !!f);
  if (!fixtures.length) return h('span');
  const linked = fixtures.map(f => ({ f, ch: diffusionChannel(modeChannels(f, reg.get(f.profileId))) })).filter(x => x.ch);
  const cur = fixtureDiffusion(fixtures[0], reg.get(fixtures[0].profileId));
  const mixed = fixtures.some(f => fixtureDiffusion(f, reg.get(f.profileId)) !== cur);
  const out = h('output', { class: 'mono', style: 'min-width:96px;white-space:nowrap' }, mixed ? 'mixed' : `${cur} · ${diffusionPreset(cur).label}`);
  const btns: HTMLButtonElement[] = [];

  const sendLive = (v: number) => {
    if (!opts.live) return;
    for (const x of linked) client.fire({ op: 'programmer.set', fixtureIds: [x.f.id], values: { [x.ch!.name]: diffusionToDmx(v) } });
  };
  const commit = (v: number) => {
    const d = clampDiffusion(v), set = new Set(fixtures.map(f => f.id));
    setShow('fixtures', show().fixtures.map(f => (set.has(f.id) ? { ...f, diffusion: d } : f))).catch(() => {});
    sendLive(d);
  };
  const shown = (v: number) => { out.textContent = `${v} · ${diffusionPreset(v).label}`; btns.forEach((b, i) => b.classList.toggle('on', DIFFUSION_PRESETS[i].value === v)); };
  const slider = h('input', {
    class: 'grow', type: 'range', min: 0, max: 100, value: cur, 'aria-label': 'Beam softness',
    oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); shown(v); sendLive(v); },
    onchange: (e: Event) => commit(Number((e.target as HTMLInputElement).value)),
  }) as HTMLInputElement;
  for (const p of DIFFUSION_PRESETS) {
    btns.push(h('button', { class: 'chip' + (!mixed && cur === p.value ? ' on' : ''), title: p.hint, onclick: () => { slider.value = String(p.value); shown(p.value); commit(p.value); } }, p.label) as HTMLButtonElement);
  }
  const note = linked.length === fixtures.length
    ? `Sent to the light's ${linked[0].ch!.name} channel${opts.live ? ' (and recorded into scenes)' : ''}, and shown in 3D.`
    : linked.length
      ? `${linked.length} of these lights have a frost or zoom channel and get it for real. The others show it in 3D only: add a frost gel or diffuser to soften the real light.`
      : 'These lights have no frost or zoom channel, so this sets how they look in 3D. To soften the real light, add a frost gel or diffuser and set it to match.';
  return h('div', { class: 'col', style: 'gap:6px' },
    h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:70px' }, 'Softness'), slider, out),
    h('div', { class: 'row', style: 'gap:6px' }, h('span', { style: 'width:70px' }), btns),
    h('p', { class: 'muted', style: 'margin:0;font-size:12px' }, 'How harsh the edge of the beam is: Hard is a crisp spot, Frost is a soft, even wash. ', note));
}
