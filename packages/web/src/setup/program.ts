// Program tab: select lights, set them with attribute controls, record scenes, run scenes.

import { colorToChannelValues, rgbToHex, type Scene } from '@pidmx/core';
import { h, modal, uid } from '../ui.js';
import { field } from './patch.js';
import { client, refresh, registry, run, selection, setShow, show } from './state.js';
import { softnessControl } from './softness.js';

const QUICK = ['#ffffff', '#ffd9a0', '#ff1a10', '#ff7a00', '#ffe000', '#00ff40', '#00e0ff', '#1f4dff', '#7a00ff', '#ff00c8'];

export function programTab(): Node {
  const s = show();
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Select lights'),
          h('button', { onclick: () => { s.fixtures.forEach(f => selection.add(f.id)); refresh(); } }, 'All'),
          h('button', { onclick: () => { selection.clear(); refresh(); } }, 'None')),
        h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Groups:'), s.groups.map(g => {
          const on = g.fixtureIds.length > 0 && g.fixtureIds.every(id => selection.has(id));
          return h('span', { class: 'chip' + (on ? ' on' : ''), onclick: () => { g.fixtureIds.forEach(id => (on ? selection.delete(id) : selection.add(id))); refresh(); } },
            g.color ? h('span', { class: 'swatch', style: `background:${g.color}` }) : null, g.name);
        })),
        h('div', { class: 'row' }, s.fixtures.map(f => {
          const prog = client.live?.programmer[f.id];
          return h('span', { class: 'chip' + (selection.has(f.id) ? ' on' : ''), title: prog ? 'Has programmer values' : '', onclick: () => { selection.has(f.id) ? selection.delete(f.id) : selection.add(f.id); refresh(); } },
            f.name, prog ? h('span', { class: 'dot', style: 'background:var(--accent)' }) : null);
        }))),
      programmerCard()),
    h('div', { class: 'col' }, scenesCard()));
}

function selectedLayouts() {
  const reg = registry(), s = show();
  return [...selection].map(id => s.fixtures.find(f => f.id === id)).filter(Boolean).map(f => {
    const p = reg.get(f!.profileId), m = p?.modes.find(x => x.name === f!.mode);
    return { f: f!, chans: (m?.channels ?? []).filter((c): c is string => !!c).map(n => p!.channels[n] ?? { name: n, type: 'generic' as const }) };
  });
}

function programmerCard() {
  const sel = selectedLayouts();
  const live = client.live;
  if (!sel.length) return h('div', { class: 'card muted' }, 'Pick one or more lights (or a group) to set their colour and level.');
  const ids = sel.map(x => x.f.id);
  const firstVals = live?.programmer[ids[0]] ?? {};
  const setVals = (perFixture: (chans: typeof sel[number]['chans']) => Record<string, number>) => {
    for (const x of sel) {
      const values = perFixture(x.chans);
      if (Object.keys(values).length) client.fire({ op: 'programmer.set', fixtureIds: [x.f.id], values });
    }
  };
  const setIntensity = (v: number) => setVals(chans => {
    const dim = chans.filter(c => c.type === 'intensity');
    if (dim.length) return Object.fromEntries(dim.map(c => [c.name, v]));
    return {};   // no dimmer channel (3ch RGB): use a darker colour instead
  });
  const setColor = (hex: string) => setVals(chans => {
    const vals = colorToChannelValues(hex, chans);
    for (const c of chans) if (c.type === 'intensity' && firstVals[c.name] === undefined) vals[c.name] = 255;
    return vals;
  });
  // channels common to every selected light (by name) for the raw sliders
  const common = sel[0].chans.filter(c => sel.every(x => x.chans.some(k => k.name === c.name)));
  const curColor = rgbToHex({ r: firstVals.Red ?? 255, g: firstVals.Green ?? 255, b: firstVals.Blue ?? 255 });
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Programmer: ${sel.length} light${sel.length > 1 ? 's' : ''}`),
      h('button', { onclick: () => client.fire({ op: 'highlight', fixtureIds: client.live?.highlight.length ? [] : ids }) }, client.live?.highlight.length ? 'Stop highlight' : 'Highlight'),
      h('button', { onclick: () => client.fire({ op: 'programmer.clear', fixtureIds: ids }) }, 'Clear these'),
      h('button', { onclick: () => client.fire({ op: 'programmer.clear' }) }, 'Clear all')),
    h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:70px' }, 'Level'),
      h('input', { class: 'grow', type: 'range', min: 0, max: 255, value: firstVals.Dimmer ?? 255, oninput: (e: Event) => setIntensity(Number((e.target as HTMLInputElement).value)) })),
    h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:70px' }, 'Colour'),
      h('input', { type: 'color', value: curColor, oninput: (e: Event) => setColor((e.target as HTMLInputElement).value) }),
      QUICK.map(c => h('button', { style: `background:${c};width:28px;height:28px;padding:0`, 'aria-label': c, onclick: () => setColor(c) }))),
    softnessControl(ids, { live: true }),
    h('details', { open: sel.length === 1 }, h('summary', { class: 'muted' }, `Channel sliders (${common.length})`),
      common.map(c => {
        const v = firstVals[c.name] ?? c.default ?? 0;
        const out = h('output', { class: 'mono' }, String(v));
        const rangeName = (val: number) => c.ranges?.find(r => val >= r.from && val <= r.to)?.label ?? '';
        const lbl = h('span', { class: 'muted', style: 'font-size:11px' }, rangeName(v));
        return h('div', null, h('div', { class: 'chan' }, h('span', null, c.name, ' ', h('span', { class: 'tag' }, c.type)),
          h('input', { type: 'range', min: 0, max: 255, value: v, disabled: !!c.locked, oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); out.textContent = String(n); lbl.textContent = rangeName(n); client.fire({ op: 'programmer.set', fixtureIds: ids, values: { [c.name]: n } }); } }), out), c.ranges ? lbl : null);
      })),
    h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: () => recordDialog() }, 'Record as scene...')));
}

function recordDialog(existing?: Scene) {
  const s = show();
  const name = h('input', { value: existing?.name ?? `Scene ${s.scenes.length + 1}` });
  const color = h('input', { type: 'color', value: existing?.color ?? '#ffb347' });
  const fadeIn = h('input', { type: 'number', min: 0, step: 0.1, value: existing?.fadeIn ?? s.settings.defaultFade });
  const fadeOut = h('input', { type: 'number', min: 0, step: 0.1, value: existing?.fadeOut ?? s.settings.defaultFade });
  const mode = h('select', null, [['toggle', 'Toggle (on / off)'], ['exclusive', 'Exclusive (turns off others in its bank)'], ['flash', 'Flash (on while held)']].map(([v, l]) => h('option', { value: v, selected: (existing?.mode ?? 'toggle') === v }, l)));
  const bank = h('input', { value: existing?.bank ?? '', placeholder: 'e.g. look' });
  const target = h('select', null, h('option', { value: '' }, 'New scene'), s.scenes.map(x => h('option', { value: x.id, selected: x.id === existing?.id }, `Update "${x.name}" (merge)`)));
  modal('Record scene', h('div', null, field('Save to', target), field('Name', name), field('Button colour', color), field('Fade in (s)', fadeIn), field('Fade out (s)', fadeOut), field('Mode', mode), field('Bank', bank),
    h('p', { class: 'muted' }, 'A scene stores only the lights and channels you set in the programmer, so scenes can layer.')), [{
    label: 'Record', primary: true, onClick: async () => {
      await run(client.cmd({ op: 'programmer.record', sceneId: target.value || undefined, merge: true, name: name.value, color: color.value, fadeIn: Number(fadeIn.value), fadeOut: Number(fadeOut.value), mode: mode.value as Scene['mode'], bank: bank.value || undefined }), 'Scene recorded');
    },
  }]);
}

function scenesCard() {
  const s = show(), live = client.live;
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Scenes (${s.scenes.length})`),
      h('button', { onclick: () => client.fire({ op: 'scenes.clear' }) }, 'All off')),
    h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:70px' }, 'Master'),
      h('input', { class: 'grow', type: 'range', min: 0, max: 100, value: Math.round((live?.master ?? 1) * 100), 'data-live': 'master', oninput: (e: Event) => client.fire({ op: 'master', value: Number((e.target as HTMLInputElement).value) / 100 }) }),
      h('button', { 'data-live': 'blackout', class: live?.blackout ? 'stop' : '', onclick: () => client.fire({ op: 'blackout', on: !client.live?.blackout }) }, 'Blackout')),
    h('div', { class: 'scene-grid' }, s.scenes.map(sc => h('div', { class: 'col', style: 'gap:2px' },
      h('button', {
        class: 'pad', 'data-scene': sc.id, style: `--padc:${sc.color ?? '#ffb347'}`,
        onpointerdown: sc.mode === 'flash' ? () => client.fire({ op: 'scene.flash', id: sc.id, down: true }) : undefined,
        onpointerup: sc.mode === 'flash' ? () => client.fire({ op: 'scene.flash', id: sc.id, down: false }) : undefined,
        onclick: sc.mode === 'flash' ? undefined : () => client.fire({ op: 'scene.toggle', id: sc.id }),
      }, h('i', { class: 'bar' }), sc.name, h('div', { class: 'muted', style: 'font-size:11px' }, `${sc.mode}${sc.bank ? ' · ' + sc.bank : ''} · ${sc.fadeIn}s/${sc.fadeOut}s · ${new Set(sc.values.map(v => v.fixtureId)).size} lights`)),
      h('div', { class: 'row', style: 'gap:4px' },
        h('button', { style: 'padding:2px 8px;font-size:12px', onclick: () => loadIntoProgrammer(sc) }, 'Edit'),
        h('button', { style: 'padding:2px 8px;font-size:12px', onclick: () => sceneSettings(sc) }, 'Settings'))))),
    h('p', { class: 'muted' }, 'Edit loads a scene into the programmer: change it, then Record and pick "Update".'));
}

function loadIntoProgrammer(sc: Scene) {
  client.fire({ op: 'programmer.clear' });
  selection.clear();
  const by = new Map<string, Record<string, number>>();
  for (const v of sc.values) { const m = by.get(v.fixtureId) ?? {}; m[v.channel] = v.value; by.set(v.fixtureId, m); }
  for (const [id, values] of by) { selection.add(id); client.fire({ op: 'programmer.set', fixtureIds: [id], values }); }
  setTimeout(refresh, 150);
}

function sceneSettings(sc: Scene) {
  const s = show();
  const name = h('input', { value: sc.name });
  const color = h('input', { type: 'color', value: sc.color ?? '#ffb347' });
  const fadeIn = h('input', { type: 'number', min: 0, step: 0.1, value: sc.fadeIn });
  const fadeOut = h('input', { type: 'number', min: 0, step: 0.1, value: sc.fadeOut });
  const mode = h('select', null, ['toggle', 'exclusive', 'flash'].map(v => h('option', { value: v, selected: sc.mode === v }, v)));
  const bank = h('input', { value: sc.bank ?? '' });
  modal(`Scene: ${sc.name}`, h('div', null, field('Name', name), field('Button colour', color), field('Fade in (s)', fadeIn), field('Fade out (s)', fadeOut), field('Mode', mode), field('Bank', bank)), [
    { label: 'Delete', danger: true, onClick: async () => { if (!confirm(`Delete ${sc.name}?`)) return false; await setShow('scenes', s.scenes.filter(x => x.id !== sc.id)); } },
    { label: 'Duplicate', onClick: async () => { await setShow('scenes', [...s.scenes, { ...structuredClone(sc), id: uid('s-'), name: sc.name + ' copy' }]); } },
    { label: 'Save', primary: true, onClick: async () => {
      await setShow('scenes', s.scenes.map(x => (x.id === sc.id ? { ...x, name: name.value, color: color.value, fadeIn: Number(fadeIn.value), fadeOut: Number(fadeOut.value), mode: mode.value as Scene['mode'], bank: bank.value || undefined } : x)));
    } },
  ]);
}

export function updateProgramLive(root: HTMLElement) {
  const live = client.live; if (!live) return;
  root.querySelectorAll<HTMLElement>('[data-scene]').forEach(el => el.classList.toggle('active', live.scenes.some(s => s.id === el.dataset.scene && s.off === undefined)));
  const bo = root.querySelector<HTMLElement>('[data-live=blackout]'); if (bo) bo.className = live.blackout ? 'stop' : '';
  const m = root.querySelector<HTMLInputElement>('[data-live=master]'); if (m && document.activeElement !== m) m.value = String(Math.round(live.master * 100));
}
