// Patch tab: fixtures, addresses, the 512-cell map, overlap checks, patch sheet.

import { addressLabel, checkPatch, fixtureFootprint, nextFreeAddress, obeyButton, pad3, usageMap, type PatchedFixture } from '@pidmx/core';
import { h, modal, toast, uid } from '../ui.js';
import { client, refresh, registry, run, setShow, show } from './state.js';

const PALETTE = ['#ffb347', '#5cc8ff', '#6fd49a', '#ff6b5a', '#c070ff', '#ffd9a0', '#00e0ff', '#ff4f8b', '#a0ff00', '#9b7bff'];
const colorFor = (i: number) => PALETTE[i % PALETTE.length];
let editing: string | null = null;

export function patchTab(): Node {
  const s = show(), reg = registry();
  const issues = checkPatch(reg, s.fixtures);
  const bad = new Set(issues.filter(i => i.kind !== 'shared').map(i => i.fixtureId));
  const universes = [...new Set([...s.universes.map(u => u.id), ...s.fixtures.map(f => f.universe)])].sort((a, b) => a - b);
  const idx = new Map(s.fixtures.map((f, i) => [f.id, i]));
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Fixtures (${s.fixtures.length})`),
        h('button', { class: 'primary', onclick: addDialog }, '+ Add fixtures'),
        h('button', { onclick: printSheet }, 'Patch sheet')),
      issues.filter(i => i.kind !== 'shared').length ? h('div', { class: 'card' }, h('b', { class: 'warn' }, 'Patch problems'),
        issues.filter(i => i.kind !== 'shared').map(i => h('div', { class: 'row' }, h('span', { class: 'grow warn' }, i.message),
          i.kind === 'overlap' || i.kind === 'past-512' ? h('button', { onclick: () => moveToFree(i.fixtureId) }, 'Move to next free address') : null))) : null,
      h('div', { class: 'card fixlist' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Name'), h('th', null, 'Type / mode'), h('th', null, 'Address'), h('th', null, 'Obey'), h('th', null, ''))),
        h('tbody', null, s.fixtures.map(f => fixtureRow(f, idx.get(f.id)!, bad.has(f.id)))))),
      issues.some(i => i.kind === 'shared') ? h('p', { class: 'muted' }, 'Fixtures on the same address with the same type are treated as one look on purpose.') : null),
    h('div', { class: 'col' },
      ...universes.map(u => h('div', { class: 'card' }, h('h3', null, `Universe ${u} address map`), addressMap(u, idx, bad))),
      editing ? editCard(editing) : h('p', { class: 'muted' }, 'Click a fixture or a cell in the map to edit it.')));
}

function fixtureRow(f: PatchedFixture, i: number, bad: boolean) {
  const reg = registry(), p = reg.get(f.profileId), fp = fixtureFootprint(reg, f);
  return h('tr', { class: editing === f.id ? 'sel' : '', style: 'cursor:pointer', onclick: () => { editing = f.id; refresh(); } },
    h('td', null, h('span', { class: 'swatch', style: `background:${colorFor(i)}` })),
    h('td', null, f.name, bad ? h('span', { class: 'warn' }, ' (!)') : null),
    h('td', { class: 'muted' }, p ? `${p.model} ${f.mode}` : h('span', { class: 'warn' }, 'missing profile')),
    h('td', { class: 'mono' }, `${f.universe > 1 ? f.universe + '.' : ''}d${pad3(f.address)}`, h('span', { class: 'muted' }, fp > 1 ? `-${pad3(f.address + fp - 1)}` : '')),
    h('td', { class: 'mono muted' }, obeyButton(f.address)),
    h('td', null, h('button', { title: 'Flash this light so you can find it', onclick: (e: Event) => { e.stopPropagation(); identify(f.id); } }, 'Find')));
}

let idT: number | undefined;
function identify(id: string) {
  client.fire({ op: 'highlight', fixtureIds: [id] });
  clearTimeout(idT);
  idT = window.setTimeout(() => client.fire({ op: 'highlight', fixtureIds: [] }), 2500);
}

function addressMap(u: number, idx: Map<string, number>, bad: Set<string>) {
  const reg = registry(), s = show();
  const map = usageMap(reg, s.fixtures, u);
  const starts = new Set(s.fixtures.filter(f => f.universe === u).map(f => f.address));
  return h('div', { class: 'addrmap' }, map.map((id, c) => h('div', {
    class: (starts.has(c + 1) ? 'start ' : '') + (id && bad.has(id) ? 'conflict' : ''),
    style: id ? `background:${colorFor(idx.get(id)!)}` : '',
    title: `d${pad3(c + 1)}` + (id ? ` ${s.fixtures.find(f => f.id === id)?.name}` : ' free'),
    onclick: () => { if (id) { editing = id; refresh(); } },
  }, (c + 1) % 16 === 1 ? String(c + 1) : '')));
}

function editCard(id: string) {
  const s = show(), reg = registry();
  const f = s.fixtures.find(x => x.id === id);
  if (!f) return h('span');
  const p = reg.get(f.profileId);
  const save = (patch: Partial<PatchedFixture>) => setShow('fixtures', s.fixtures.map(x => (x.id === id ? { ...x, ...patch } : x))).then(r => {
    const iss = (r as { kind: string; fixtureId: string; message: string }[] | undefined)?.filter(i => i.fixtureId === id && i.kind === 'overlap');
    if (iss?.length) toast(iss[0].message);
  });
  return h('div', { class: 'card' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, f.name), h('button', { onclick: () => identify(f.id) }, 'Find'), h('button', { onclick: () => { editing = null; refresh(); } }, 'Close')),
    field('Name', h('input', { value: f.name, onchange: (e: Event) => save({ name: (e.target as HTMLInputElement).value }) })),
    field('Fixture type', h('select', { onchange: (e: Event) => { const np = reg.get((e.target as HTMLSelectElement).value)!; save({ profileId: np.id, mode: np.modes[0].name }); } },
      reg.all().map(x => h('option', { value: x.id, selected: x.id === f.profileId }, `${x.manufacturer} ${x.model}`)))),
    field('Mode', h('select', { onchange: (e: Event) => save({ mode: (e.target as HTMLSelectElement).value }) },
      (p?.modes ?? []).map(m => h('option', { value: m.name, selected: m.name === f.mode }, `${m.name} (${m.channels.length} channels)`)))),
    field('Universe', h('input', { type: 'number', min: 1, max: 16, value: f.universe, onchange: (e: Event) => save({ universe: Number((e.target as HTMLInputElement).value) }) })),
    field('Start address', h('div', { class: 'row' }, h('input', { type: 'number', min: 1, max: 512, value: f.address, style: 'width:90px', onchange: (e: Event) => save({ address: Number((e.target as HTMLInputElement).value) }) }),
      h('button', { onclick: () => moveToFree(f.id) }, 'Next free'))),
    field('Link to', h('select', { onchange: (e: Event) => save({ linkedTo: (e.target as HTMLSelectElement).value || undefined }) },
      h('option', { value: '' }, 'Not linked'), s.fixtures.filter(x => x.id !== f.id).map(x => h('option', { value: x.id, selected: x.id === f.linkedTo }, x.name)))),
    field('Notes', h('input', { value: f.notes ?? '', onchange: (e: Event) => save({ notes: (e.target as HTMLInputElement).value }) })),
    h('p', { class: 'mono', style: 'color:var(--measure)' }, addressLabel(f) + ` (Obey 70 button ${obeyButton(f.address)})`),
    p ? h('p', { class: 'muted' }, 'Channels: ' + (p.modes.find(m => m.name === f.mode)?.channels ?? []).map((c, i) => `${i + 1} ${c ?? 'unused'}`).join(' · ')) : null,
    h('div', { class: 'row end' }, h('button', { class: 'danger', onclick: () => { if (confirm(`Remove ${f.name} from the patch?`)) { editing = null; setShow('fixtures', s.fixtures.filter(x => x.id !== id)); } } }, 'Remove')));
}

export const field = (label: string, input: Node) => h('label', { class: 'field' }, h('span', null, label), input);

function moveToFree(id: string) {
  const s = show(), reg = registry();
  const f = s.fixtures.find(x => x.id === id)!;
  const fp = fixtureFootprint(reg, f);
  let a = nextFreeAddress(reg, s.fixtures, f.universe, fp, 1, id);
  let u = f.universe;
  if (a === null) { u = f.universe + 1; a = nextFreeAddress(reg, s.fixtures, u, fp, 1, id) ?? 1; toast(`Universe ${f.universe} is full; moved to universe ${u}`); }
  setShow('fixtures', s.fixtures.map(x => (x.id === id ? { ...x, universe: u, address: a! } : x)));
}

function addDialog() {
  const reg = registry(), s = show();
  const prof = h('select', null, reg.all().map(p => h('option', { value: p.id }, `${p.manufacturer} ${p.model}`)));
  const mode = h('select');
  const fillModes = () => { const p = reg.get(prof.value)!; mode.replaceChildren(...p.modes.map(m => h('option', { value: m.name }, `${m.name} (${m.channels.length} ch)`))); };
  prof.onchange = fillModes; fillModes();
  const qty = h('input', { type: 'number', min: 1, max: 128, value: 1 });
  const name = h('input', { placeholder: 'e.g. Par' });
  const uni = h('input', { type: 'number', min: 1, max: 16, value: 1 });
  const addr = h('input', { type: 'number', min: 1, max: 512, placeholder: 'Auto' });
  modal('Add fixtures', h('div', null,
    field('Fixture type', prof), field('Mode', mode), field('How many', qty), field('Name', name), field('Universe', uni), field('Start address', addr),
    h('p', { class: 'muted' }, 'Leave the start address empty to use the next free gap. Lights are laid out back to back.')), [{
    label: 'Add', primary: true, onClick: async () => {
      const p = reg.get(prof.value)!, m = p.modes.find(x => x.name === mode.value)!;
      const list = [...s.fixtures];
      const n = Math.max(1, Number(qty.value) || 1);
      let u = Number(uni.value) || 1;
      let next = addr.value ? Number(addr.value) : null;
      const base = name.value.trim() || p.model;
      const existing = list.filter(f => f.name.startsWith(base)).length;
      for (let i = 0; i < n; i++) {
        let a = next ?? nextFreeAddress(reg, list, u, m.channels.length);
        if (a === null || a + m.channels.length - 1 > 512) { u++; a = nextFreeAddress(reg, list, u, m.channels.length) ?? 1; }
        list.push({ id: uid('f-'), name: `${base} ${existing + i + 1}`, profileId: p.id, mode: m.name, universe: u, address: a });
        next = a + m.channels.length;
      }
      await run(setShow('fixtures', list), `Added ${n} fixture${n > 1 ? 's' : ''}`);
    },
  }]);
}

function printSheet() {
  const s = show(), reg = registry();
  const w = window.open('', '_blank');
  if (!w) return;
  const rows = [...s.fixtures].sort((a, b) => a.universe - b.universe || a.address - b.address).map(f => {
    const p = reg.get(f.profileId);
    return `<tr><td>${esc(f.name)}</td><td>${esc(p ? p.manufacturer + ' ' + p.model : f.profileId)}</td><td>${esc(f.mode)}</td><td>${f.universe}</td><td><b>d${pad3(f.address)}</b></td><td>${obeyButton(f.address)}</td><td>${esc(f.notes ?? '')}</td></tr>`;
  }).join('');
  w.document.write(`<!doctype html><title>Patch sheet - ${esc(s.name)}</title><style>body{font:13px system-ui;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;text-align:left}</style>
<h2>${esc(s.name)}: patch sheet</h2><p>Set each light to the address and mode shown.</p><table><tr><th>Fixture</th><th>Type</th><th>Mode</th><th>Universe</th><th>Address</th><th>Obey 70</th><th>Notes</th></tr>${rows}</table><script>print()<\/script>`);
  w.document.close();
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
