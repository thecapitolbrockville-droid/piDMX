// Fixture library: built-in, Open Fixture Library imports, custom and wizard-learned profiles,
// plus the profile editor (channels, ranges, modes / channel order) and OFL-style export.

import { cloneProfile, fromOfl, toOflJson, type ChannelDef, type ChannelType, type FixtureProfile, type Range } from '@pidmx/core';
import { download, h, modal, pickFile, toast, uid } from '../ui.js';
import { field } from './patch.js';
import { client, refresh, registry, run, setShow, show } from './state.js';

const TYPES: ChannelType[] = ['intensity', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow', 'cto', 'pan', 'tilt', 'panTiltSpeed', 'strobe', 'shutter',
  'colorMacro', 'colorWheel', 'program', 'speed', 'sound', 'gobo', 'goboRotation', 'focus', 'zoom', 'prism', 'iris', 'frost', 'fog', 'fan', 'control', 'generic', 'unused'];
const SOURCE_LABEL: Record<FixtureProfile['source'], string> = { builtin: 'built-in', ofl: 'Open Fixture Library', custom: 'custom', wizard: 'learned by wizard' };

let openId: string | null = null;
let filter = '';

export function fixturesTab(): Node {
  const reg = registry();
  const all = reg.all().filter(p => !filter || `${p.manufacturer} ${p.model}`.toLowerCase().includes(filter.toLowerCase()));
  const open = openId ? reg.get(openId) : undefined;
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      libraryPanel(),
      h('div', { class: 'card col' },
        h('h2', null, 'My fixture profiles'),
        h('div', { class: 'row' }, h('input', { class: 'grow', placeholder: 'Search', value: filter, oninput: (e: Event) => { filter = (e.target as HTMLInputElement).value; refresh(); } })),
        h('div', { class: 'row' },
          h('button', { onclick: oflDialog }, 'Import online or from a file...'),
          h('button', { onclick: newProfile }, '+ New custom profile'),
          h('a', { href: '#wizard', onclick: () => setTimeout(refresh) }, h('button', null, 'What is this light? (wizard)')))),
      h('div', { class: 'card fixlist' }, h('table', null, h('tbody', null, all.map(p => h('tr', { class: p.id === openId ? 'sel' : '', style: 'cursor:pointer', onclick: () => { openId = p.id; refresh(); } },
        h('td', null, p.manufacturer, ' ', h('b', null, p.model)), h('td', null, h('span', { class: 'tag' }, SOURCE_LABEL[p.source])),
        h('td', { class: 'muted' }, p.modes.map(m => m.name).join(', ')), h('td', { class: 'muted' }, `${show().fixtures.filter(f => f.profileId === p.id).length} used`))))))),
    open ? editor(open) : h('p', { class: 'muted' }, 'Pick a profile to see or edit its channels. Built-in profiles can be copied to fix their channel order.'));
}

function saveProfile(p: FixtureProfile) {
  const s = show();
  return setShow('profiles', [...s.profiles.filter(x => x.id !== p.id), p]);
}

function newProfile() {
  const p: FixtureProfile = { id: uid('custom-'), manufacturer: 'Generic', model: 'My light', source: 'custom', channels: { Dimmer: { name: 'Dimmer', type: 'intensity', default: 0 } }, modes: [{ name: '1ch', channels: ['Dimmer'] }], physical: { shape: 'par', beamAngle: 25 } };
  openId = p.id;
  saveProfile(p);
}

// ---------- offline Open Fixture Library search ----------

interface LibHit { id: string; manufacturer: string; name: string; categories: string[]; modes: { name: string; channels: number }[] }
interface LibInfo { available: boolean; fixtures: number; manufacturers: number; date?: string }
const libInput = h('input', { class: 'grow', type: 'search', placeholder: 'Search by maker, model, type or channels, e.g. "chauvet par" or "7ch"' });
const libResults = h('div', { class: 'col', style: 'max-height:46vh;overflow:auto;gap:0' });
const libStatus = h('p', { class: 'muted', style: 'margin:0' }, 'Searching works offline: the whole library is stored on the engine.');
let libT: number | undefined;
let libSeq = 0;
libInput.addEventListener('input', () => { clearTimeout(libT); libT = window.setTimeout(searchLibrary, 200); });

const oflId = (key: string) => 'ofl-' + key.toLowerCase().replace(/[^a-z0-9]+/g, '-');

async function searchLibrary() {
  const q = libInput.value.trim();
  const seq = ++libSeq;
  if (!q) { libResults.replaceChildren(); return; }
  const r = await run(client.cmd<{ info: LibInfo; results: LibHit[] }>({ op: 'library.search', query: q }));
  if (!r || seq !== libSeq) return;
  if (!r.info.available) { libStatus.textContent = 'The offline library is not installed on this engine. Use "Import online or from a file".'; return; }
  libStatus.textContent = `${r.results.length >= 60 ? 'First 60' : r.results.length} matches in ${r.info.fixtures} lights from ${r.info.manufacturers} makers (Open Fixture Library, ${r.info.date}).`;
  const have = new Set(registry().all().map(p => p.id));
  libResults.replaceChildren(...r.results.map(e => {
    const imported = have.has(oflId(e.id));
    return h('div', { class: 'row', style: 'padding:6px 0;border-bottom:1px solid var(--line)' },
      h('div', { class: 'grow' }, h('div', null, e.manufacturer, ' ', h('b', null, e.name)),
        h('div', { class: 'muted', style: 'font-size:12px' }, `${e.modes.map(m => `${m.channels}ch`).join(', ')} · ${e.categories.join(', ')}`)),
      imported ? h('button', { onclick: () => { openId = oflId(e.id); refresh(); } }, 'Open')
        : h('button', { class: 'primary', onclick: async () => {
          const p = await run(client.cmd<FixtureProfile>({ op: 'ofl.fetch', key: e.id }));
          if (p) { openId = p.id; refresh(); searchLibrary(); toast(`Added ${p.manufacturer} ${p.model}. Patch it from the Patch tab.`); }
        } }, 'Add'));
  }));
}

function libraryPanel() {
  return h('div', { class: 'card col' },
    h('h2', null, 'Find a light (Open Fixture Library)'),
    h('div', { class: 'row' }, libInput), libStatus, libResults,
    h('p', { class: 'muted', style: 'font-size:12px;margin:0' }, 'Fixture data from the Open Fixture Library, MIT licence (',
      h('a', { href: '/api/library/license', target: '_blank' }, 'licence'), '). Not listed? Use the wizard to learn the light.'));
}

function oflDialog() {
  const key = h('input', { placeholder: 'e.g. chauvet-dj/slimpar-64', style: 'width:100%' });
  modal('Import from Open Fixture Library', h('div', { class: 'col' },
    h('p', { class: 'muted' }, 'Find your light on ', h('a', { href: 'https://open-fixture-library.org', target: '_blank', rel: 'noopener' }, 'open-fixture-library.org'),
      '. Copy the end of its web address (manufacturer/fixture), or download its JSON file and choose it below.'),
    field('Fixture key', key)), [
    { label: 'Choose a .json file...', onClick: async () => {
      const f = await pickFile('.json,application/json'); if (!f) return false;
      try {
        const p = fromOfl(JSON.parse(await f.text()), { key: f.name.replace(/\.json$/i, '') });
        openId = p.id; await saveProfile(p); toast(`Imported ${p.model}`);
      } catch (e) { toast((e as Error).message); return false; }
    } },
    { label: 'Download and import', primary: true, onClick: async () => {
      const p = await run(client.cmd<FixtureProfile>({ op: 'ofl.fetch', key: key.value }));
      if (!p) return false;
      openId = p.id; toast(`Imported ${p.manufacturer} ${p.model}`);
    } },
  ]);
}

function editor(p: FixtureProfile): Node {
  const editable = p.source !== 'builtin';
  const save = (next: FixtureProfile) => saveProfile(next);
  const chans = Object.values(p.channels);
  const copy = () => { const c = cloneProfile(p, uid('custom-'), `${p.model} (my copy)`); openId = c.id; save(c); };
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `${p.manufacturer} ${p.model}`), h('span', { class: 'tag' }, SOURCE_LABEL[p.source])),
    p.notes ? h('p', { class: 'muted' }, p.notes) : null,
    editable ? [
      field('Manufacturer', h('input', { value: p.manufacturer, onchange: (e: Event) => save({ ...p, manufacturer: (e.target as HTMLInputElement).value }) })),
      field('Model', h('input', { value: p.model, onchange: (e: Event) => save({ ...p, model: (e.target as HTMLInputElement).value }) })),
      field('3D shape', h('select', { onchange: (e: Event) => save({ ...p, physical: { ...p.physical, shape: (e.target as HTMLSelectElement).value as any } }) },
        ['par', 'wash', 'spot', 'bar', 'strobe', 'scanner', 'fogger', 'dimmer', 'other'].map(s => h('option', { value: s, selected: p.physical?.shape === s }, s)))),
      field('Beam angle (°)', h('input', { type: 'number', min: 1, max: 120, value: p.physical?.beamAngle ?? 25, onchange: (e: Event) => save({ ...p, physical: { ...p.physical, beamAngle: Number((e.target as HTMLInputElement).value) } }) })),
    ] : h('p', { class: 'muted' }, 'Built-in profiles are read-only. ', h('button', { onclick: copy }, 'Make my own copy'), ' to change the channel order.'),
    h('h3', null, 'Modes (channel order)'),
    p.modes.map((m, mi) => h('div', { class: 'card col', style: 'background:var(--panel2)' },
      h('div', { class: 'row' }, editable ? h('input', { value: m.name, style: 'width:90px', onchange: (e: Event) => save({ ...p, modes: p.modes.map((x, j) => (j === mi ? { ...x, name: (e.target as HTMLInputElement).value } : x)) }) }) : h('b', null, m.name),
        h('span', { class: 'muted grow' }, `${m.channels.length} channels`),
        editable && p.modes.length > 1 ? h('button', { class: 'danger', onclick: () => save({ ...p, modes: p.modes.filter((_, j) => j !== mi) }) }, 'Delete mode') : null),
      m.channels.map((c, ci) => h('div', { class: 'row' }, h('span', { class: 'mono muted', style: 'width:26px' }, String(ci + 1)),
        editable ? h('select', { class: 'grow', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; setModeCh(p, mi, ci, v || null); } },
          h('option', { value: '' }, '(unused)'), chans.map(k => h('option', { value: k.name, selected: k.name === c }, k.name))) : h('span', { class: 'grow' }, c ?? '(unused)'),
        editable ? [
          h('button', { disabled: ci === 0, onclick: () => swap(p, mi, ci, ci - 1) }, '↑'),
          h('button', { disabled: ci === m.channels.length - 1, onclick: () => swap(p, mi, ci, ci + 1) }, '↓'),
          h('button', { onclick: () => save({ ...p, modes: p.modes.map((x, j) => (j === mi ? { ...x, channels: x.channels.filter((_, k) => k !== ci) } : x)) }) }, '×'),
        ] : null)),
      editable ? h('div', null, h('button', { onclick: () => save({ ...p, modes: p.modes.map((x, j) => (j === mi ? { ...x, channels: [...x.channels, chans[0]?.name ?? null] } : x)) }) }, '+ Channel slot')) : null)),
    editable ? h('div', null, h('button', { onclick: () => save({ ...p, modes: [...p.modes, { name: 'new', channels: [...(p.modes[0]?.channels ?? [])] }] }) }, '+ Mode')) : null,
    h('h3', null, 'Channels'),
    h('table', null, h('thead', null, h('tr', null, h('th', null, 'Name'), h('th', null, 'Type'), h('th', null, 'Default'), h('th', null, 'Ranges'), h('th', null, ''))),
      h('tbody', null, chans.map(c => h('tr', null,
        h('td', null, editable ? h('input', { value: c.name, style: 'width:120px', onchange: (e: Event) => renameCh(p, c.name, (e.target as HTMLInputElement).value) }) : c.name),
        h('td', null, editable ? h('select', { onchange: (e: Event) => setCh(p, c.name, { type: (e.target as HTMLSelectElement).value as ChannelType }) }, TYPES.map(t => h('option', { value: t, selected: t === c.type }, t))) : c.type, c.locked ? h('span', { class: 'tag' }, 'locked') : null),
        h('td', null, editable ? h('input', { type: 'number', min: 0, max: 255, style: 'width:64px', value: c.default ?? 0, onchange: (e: Event) => setCh(p, c.name, { default: Number((e.target as HTMLInputElement).value) }) }) : String(c.default ?? 0)),
        h('td', { class: 'muted' }, c.ranges?.length ? `${c.ranges.length} ranges` : '-', editable ? h('button', { style: 'margin-left:6px', onclick: () => rangesDialog(p, c) }, 'Edit') : null),
        h('td', null, editable ? h('button', { onclick: () => removeCh(p, c.name) }, '×') : null))))),
    editable ? h('div', null, h('button', { onclick: () => { let n = 'Channel'; let i = 1; while (p.channels[`${n} ${i}`]) i++; n = `${n} ${i}`; save({ ...p, channels: { ...p.channels, [n]: { name: n, type: 'generic', default: 0 } } }); } }, '+ Channel')) : null,
    h('div', { class: 'row end' },
      h('button', { onclick: () => download(`${p.model.replace(/[^\w-]+/g, '-')}.json`, JSON.stringify(toOflJson(p), null, 2)) }, 'Export (OFL JSON)'),
      p.source === 'builtin' ? null : h('button', { onclick: copy }, 'Duplicate'),
      editable ? h('button', { class: 'danger', onclick: () => {
        if (show().fixtures.some(f => f.profileId === p.id)) { toast('Lights in the patch still use this profile.'); return; }
        if (confirm(`Delete profile ${p.model}?`)) { openId = null; setShow('profiles', show().profiles.filter(x => x.id !== p.id)); }
      } }, 'Delete') : null));
}

function setModeCh(p: FixtureProfile, mi: number, ci: number, v: string | null) {
  saveProfile({ ...p, modes: p.modes.map((m, j) => (j === mi ? { ...m, channels: m.channels.map((c, k) => (k === ci ? v : c)) } : m)) });
}
function swap(p: FixtureProfile, mi: number, a: number, b: number) {
  saveProfile({ ...p, modes: p.modes.map((m, j) => { if (j !== mi) return m; const ch = [...m.channels]; [ch[a], ch[b]] = [ch[b], ch[a]]; return { ...m, channels: ch }; }) });
}
function setCh(p: FixtureProfile, name: string, patch: Partial<ChannelDef>) {
  saveProfile({ ...p, channels: { ...p.channels, [name]: { ...p.channels[name], ...patch } } });
}
function renameCh(p: FixtureProfile, from: string, to: string) {
  to = to.trim(); if (!to || to === from || p.channels[to]) return;
  const channels: Record<string, ChannelDef> = {};
  for (const [k, v] of Object.entries(p.channels)) channels[k === from ? to : k] = k === from ? { ...v, name: to } : v.fineOf === from ? { ...v, fineOf: to } : v;
  // scenes keep working: they are stored by channel name, so rename there too
  const s = show();
  const affected = new Set(s.fixtures.filter(f => f.profileId === p.id).map(f => f.id));
  saveProfile({ ...p, channels, modes: p.modes.map(m => ({ ...m, channels: m.channels.map(c => (c === from ? to : c)) })) }).then(() => {
    if (affected.size) setShow('scenes', s.scenes.map(sc => ({ ...sc, values: sc.values.map(v => (affected.has(v.fixtureId) && v.channel === from ? { ...v, channel: to } : v)) })));
  });
}
function removeCh(p: FixtureProfile, name: string) {
  const channels = { ...p.channels }; delete channels[name];
  saveProfile({ ...p, channels, modes: p.modes.map(m => ({ ...m, channels: m.channels.map(c => (c === name ? null : c)) })) });
}

function rangesDialog(p: FixtureProfile, c: ChannelDef) {
  let ranges: Range[] = structuredClone(c.ranges ?? []);
  const list = h('div', { class: 'col' });
  const draw = () => list.replaceChildren(...ranges.map((r, i) => h('div', { class: 'row' },
    h('input', { type: 'number', min: 0, max: 255, style: 'width:64px', value: r.from, onchange: (e: Event) => { r.from = Number((e.target as HTMLInputElement).value); } }),
    h('span', null, 'to'),
    h('input', { type: 'number', min: 0, max: 255, style: 'width:64px', value: r.to, onchange: (e: Event) => { r.to = Number((e.target as HTMLInputElement).value); } }),
    h('input', { class: 'grow', value: r.label, onchange: (e: Event) => { r.label = (e.target as HTMLInputElement).value; } }),
    h('button', { onclick: () => { ranges.splice(i, 1); draw(); } }, '×'))),
    h('div', null, h('button', { onclick: () => { const last = ranges[ranges.length - 1]; ranges.push({ from: last ? Math.min(255, last.to + 1) : 0, to: 255, label: 'New range' }); draw(); } }, '+ Range')));
  draw();
  modal(`Ranges: ${c.name}`, h('div', null, h('p', { class: 'muted' }, 'Split the channel into named ranges, e.g. "0 to 9 Off, 10 to 255 Strobe slow to fast".'), list), [
    { label: 'Save', primary: true, onClick: () => { ranges.sort((a, b) => a.from - b.from); setCh(p, c.name, { ranges: ranges.length ? ranges : undefined }); } },
  ]);
}
