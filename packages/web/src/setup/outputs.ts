// Outputs (USB-DMX / Art-Net / sACN / simulated), the live DMX monitor, and show file tools.

import { obeyButton, pad3, type OutputConfig, type UniverseConfig } from '@pidmx/core';
import { download, h, modal, pickFile, toast } from '../ui.js';
import { field } from './patch.js';
import { client, refresh, run, setShow, show } from './state.js';

let monU = 1;

export function outputsTab(): Node {
  const s = show(), info = client.info;
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Outputs'), h('span', { class: 'muted' }, info ? `engine ${info.version} on ${info.host} · ${info.fps} frames/s` : '')),
        h('p', { class: 'muted' }, 'Where the DMX goes. "Simulated" needs no hardware: the 3D view and monitor show what the lights would get. You can send one universe to several outputs at once.'),
        s.universes.map(u => universeCard(u)),
        h('div', null, h('button', { onclick: () => setShow('universes', [...s.universes, { id: Math.max(0, ...s.universes.map(x => x.id)) + 1, name: `Universe ${s.universes.length + 1}`, outputs: [{ type: 'sim' }], enabled: true }]) }, '+ Universe'))),
      h('div', { class: 'card col' }, h('h3', null, 'Status'), h('div', { id: 'outStatus' }, statusRows())),
      walkCard()),
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'DMX monitor'),
          h('select', { onchange: (e: Event) => { monU = Number((e.target as HTMLSelectElement).value); refresh(); } }, s.universes.map(u => h('option', { value: u.id, selected: u.id === monU }, u.name))),
          h('button', { onclick: () => client.fire({ op: 'raw.clear' }) }, 'Clear test values')),
        h('p', { class: 'muted' }, 'The exact values going out, live. Click a channel to test it with a raw value.'),
        h('div', { class: 'dmxmon', id: 'dmxmon' }, Array.from({ length: 512 }, (_, i) => h('div', { title: `d${pad3(i + 1)}`, onclick: () => rawTest(i + 1) }, h('i'), h('b', null, String(i + 1)), h('span', null, '0')))))));
}

function universeCard(u: UniverseConfig) {
  const s = show(), ports = client.info?.serialPorts ?? [];
  const save = (patch: Partial<UniverseConfig>) => setShow('universes', s.universes.map(x => (x.id === u.id ? { ...x, ...patch } : x)));
  const setOut = (i: number, o: OutputConfig) => save({ outputs: u.outputs.map((x, j) => (j === i ? o : x)) });
  return h('div', { class: 'card col', style: 'background:var(--panel2)' },
    h('div', { class: 'row' }, h('b', null, `U${u.id}`), h('input', { class: 'grow', value: u.name, onchange: (e: Event) => save({ name: (e.target as HTMLInputElement).value }) }),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: u.enabled, onchange: (e: Event) => save({ enabled: (e.target as HTMLInputElement).checked }) }), 'On')),
    u.outputs.map((o, i) => h('div', { class: 'row' },
      h('select', { onchange: (e: Event) => setOut(i, defaults((e.target as HTMLSelectElement).value as OutputConfig['type'], u.id)) },
        [['sim', 'Simulated'], ['enttec', 'USB-DMX (ENTTEC Pro style)'], ['artnet', 'Art-Net'], ['sacn', 'sACN (E1.31)'], ['none', 'Off']].map(([v, l]) => h('option', { value: v, selected: o.type === v }, l))),
      o.type === 'enttec' ? h('select', { onchange: (e: Event) => setOut(i, { type: 'enttec', port: (e.target as HTMLSelectElement).value }) },
        h('option', { value: 'auto', selected: o.port === 'auto' }, 'Find it automatically'),
        ports.map(p => h('option', { value: p.path, selected: o.port === p.path }, `${p.path} ${p.manufacturer ?? ''}`)),
        o.port !== 'auto' && !ports.some(p => p.path === o.port) ? h('option', { value: o.port, selected: true }, o.port) : null) : null,
      o.type === 'artnet' ? [h('input', { value: o.host, placeholder: 'IP of the node, or 255.255.255.255', onchange: (e: Event) => setOut(i, { ...o, host: (e.target as HTMLInputElement).value }) }),
        h('label', { class: 'row' }, 'Universe', h('input', { type: 'number', min: 0, max: 32767, style: 'width:80px', value: o.portAddress, onchange: (e: Event) => setOut(i, { ...o, portAddress: Number((e.target as HTMLInputElement).value) }) }))] : null,
      o.type === 'sacn' ? h('label', { class: 'row' }, 'sACN universe', h('input', { type: 'number', min: 1, max: 63999, style: 'width:90px', value: o.universe, onchange: (e: Event) => setOut(i, { ...o, universe: Number((e.target as HTMLInputElement).value) }) })) : null,
      h('button', { onclick: () => save({ outputs: u.outputs.filter((_, j) => j !== i) }) }, '×'))),
    h('div', { class: 'row' }, h('button', { onclick: () => save({ outputs: [...u.outputs, { type: 'artnet', host: '255.255.255.255', portAddress: u.id - 1 }] }) }, '+ Output'),
      s.universes.length > 1 ? h('button', { class: 'danger', onclick: () => setShow('universes', s.universes.filter(x => x.id !== u.id)) }, 'Remove universe') : null));
}

function defaults(t: OutputConfig['type'], u: number): OutputConfig {
  switch (t) {
    case 'enttec': return { type: 'enttec', port: 'auto' };
    case 'artnet': return { type: 'artnet', host: '255.255.255.255', portAddress: u - 1 };
    case 'sacn': return { type: 'sacn', universe: u };
    case 'none': return { type: 'none' };
    default: return { type: 'sim' };
  }
}

// ---------- "Check every light": light each patched fixture in turn (first day with the interface) ----------
let walk: { i: number; timer?: number; auto: boolean } | null = null;
const walkList = () => [...show().fixtures].sort((a, b) => a.universe - b.universe || a.address - b.address);
function walkGo(i: number) {
  const list = walkList();
  if (!walk || !list.length) return;
  walk.i = (i + list.length) % list.length;
  client.fire({ op: 'highlight', fixtureIds: [list[walk.i].id] });
  clearTimeout(walk.timer);
  if (walk.auto) walk.timer = window.setTimeout(() => walkGo(walk!.i + 1), 2500);
  refresh();
}
function walkStop() { if (walk) clearTimeout(walk.timer); walk = null; client.fire({ op: 'highlight', fixtureIds: [] }); refresh(); }
function walkCard() {
  const list = walkList();
  if (!walk) return h('div', { class: 'card col' }, h('h3', null, 'Check every light'),
    h('p', { class: 'muted' }, 'Lights each patched fixture at full white, one at a time, and shows which one should be on. If the wrong light comes on, its address on the light (or in the Patch) is wrong.'),
    h('div', { class: 'row' }, h('button', { class: 'primary', disabled: !list.length, onclick: () => { walk = { i: 0, auto: false }; walkGo(0); } }, 'Start, step by step'),
      h('button', { disabled: !list.length, onclick: () => { walk = { i: 0, auto: true }; walkGo(0); } }, 'Start, automatic')));
  const f = list[walk.i];
  return h('div', { class: 'card col', style: 'border-color:var(--accent)' }, h('h3', null, `Checking light ${walk.i + 1} of ${list.length}`),
    h('div', { class: 'bigval', style: 'font-size:28px' }, f.name),
    h('p', { class: 'mono', style: 'color:var(--measure)' }, `d${pad3(f.address)}${f.universe > 1 ? ` universe ${f.universe}` : ''} · Obey 70 button ${obeyButton(f.address)}`),
    h('div', { class: 'row' }, h('button', { onclick: () => walkGo(walk!.i - 1) }, 'Back'), h('button', { class: 'primary', onclick: () => walkGo(walk!.i + 1) }, 'Next'),
      h('button', { onclick: () => { walk!.auto = !walk!.auto; walkGo(walk!.i); } }, walk.auto ? 'Pause' : 'Automatic'), h('button', { class: 'danger', onclick: walkStop }, 'Stop')));
}

function statusRows() {
  const outs = client.info?.outputs ?? [];
  if (!outs.length) return h('p', { class: 'muted' }, 'No outputs running.');
  return h('table', null, h('tbody', null, outs.map(o => h('tr', null, h('td', null, h('span', { class: 'dot ' + (o.ok ? 'ok' : 'bad') })), h('td', null, `U${o.universe}`), h('td', null, o.label), h('td', { class: o.ok ? 'muted' : 'warn' }, o.message), h('td', { class: 'mono muted' }, String(o.framesSent))))));
}

function rawTest(ch: number) {
  const cur = client.frames.get(monU)?.[ch - 1] ?? 0;
  const out = h('output', { class: 'bigval' }, String(cur));
  modal(`Test channel ${ch} (universe ${monU})`, h('div', { class: 'col' },
    h('p', { class: 'muted' }, 'This overrides the channel until you press "Clear test values".'), out,
    h('input', { type: 'range', min: 0, max: 255, value: cur, oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = String(v); client.fire({ op: 'raw.set', universe: monU, channel: ch, value: v }); } })));
}

export function updateMonitor(root: HTMLElement) {
  const mon = root.querySelector('#dmxmon');
  const f = client.frames.get(monU);
  if (!mon || !f) return;
  const cells = mon.children;
  for (let i = 0; i < 512; i++) {
    const c = cells[i] as HTMLElement;
    const v = f[i];
    if (c.dataset.v === String(v)) continue;
    c.dataset.v = String(v);
    (c.firstChild as HTMLElement).style.height = (v / 255) * 100 + '%';
    (c.lastChild as HTMLElement).textContent = String(v);
  }
}
export function updateStatus(root: HTMLElement) {
  const st = root.querySelector('#outStatus'); if (st) st.replaceChildren(statusRows());
}

// ---------- show file ----------

export function showTab(): Node {
  const s = show();
  return h('div', { class: 'col', style: 'max-width:720px' },
    h('div', { class: 'card col' }, h('h2', null, 'Show'),
      field('Name', h('input', { value: s.name, onchange: (e: Event) => setShow('name', (e.target as HTMLInputElement).value) })),
      field('DMX frames/s', h('input', { type: 'number', min: 10, max: 44, value: s.settings.fps, onchange: (e: Event) => setShow('settings', { ...s.settings, fps: Number((e.target as HTMLInputElement).value) }) })),
      field('Default fade (s)', h('input', { type: 'number', min: 0, step: 0.1, value: s.settings.defaultFade, onchange: (e: Event) => setShow('settings', { ...s.settings, defaultFade: Number((e.target as HTMLInputElement).value) }) })),
      h('p', { class: 'muted' }, 'Everything saves on the engine automatically (and survives a power cut). The last 20 versions are kept as backups.')),
    h('div', { class: 'card col' }, h('h3', null, 'Move a show between the Pi and a PC'),
      h('div', { class: 'row' },
        h('button', { onclick: () => download(`${s.name.replace(/[^\w -]/g, '')}.pidmx.json`, JSON.stringify(s, null, 1)) }, 'Download show file'),
        h('button', { onclick: async () => {
          const f = await pickFile('.json,application/json'); if (!f) return;
          if (!confirm(`Replace the current show with ${f.name}?`)) return;
          try { await run(client.cmd({ op: 'show.replace', show: JSON.parse(await f.text()) }), 'Show loaded'); } catch (e) { toast((e as Error).message); }
        } }, 'Open show file...'))),
    h('div', { class: 'card col' }, h('h3', null, 'Start over'),
      h('div', { class: 'row' },
        h('button', { onclick: () => { if (confirm('Replace the show with the axe venue starting show (Curt\'s patch)?')) run(client.cmd({ op: 'show.reset', template: 'venue' }), 'Loaded the venue show'); } }, 'Axe venue starting show'),
        h('button', { class: 'danger', onclick: () => { if (confirm('Start an empty show? Download the current one first if you want to keep it.')) run(client.cmd({ op: 'show.reset', template: 'empty' }), 'Empty show'); } }, 'Empty show'))));
}
