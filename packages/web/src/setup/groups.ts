// Groups, chases and the phone layout (the phone shows only what is set up here).

import type { Chase, Group, PhoneLayout, PhonePage } from '@pidmx/core';
import { h, modal, uid } from '../ui.js';
import { field } from './patch.js';
import { client, refresh, run, selection, setShow, show } from './state.js';
import { softnessControl } from './softness.js';

let openGroup: string | null = null;

export function groupsTab(): Node {
  const s = show();
  const g = s.groups.find(x => x.id === openGroup);
  return h('div', { class: 'split' },
    h('div', { class: 'card col' },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Groups (${s.groups.length})`),
        h('button', { class: 'primary', onclick: () => newGroup() }, '+ New group'),
        h('button', { disabled: !selection.size, onclick: () => newGroup([...selection]) }, `From selection (${selection.size})`)),
      h('table', null, h('tbody', null, s.groups.map((x, i) => h('tr', { class: x.id === openGroup ? 'sel' : '', style: 'cursor:pointer', onclick: () => { openGroup = x.id; refresh(); } },
        h('td', null, h('span', { class: 'swatch', style: `background:${x.color ?? '#555'}` })), h('td', null, x.name), h('td', { class: 'muted' }, `${x.fixtureIds.length} lights`),
        h('td', null, h('button', { disabled: i === 0, onclick: (e: Event) => { e.stopPropagation(); move(s.groups, i, -1); } }, '↑'), h('button', { disabled: i === s.groups.length - 1, onclick: (e: Event) => { e.stopPropagation(); move(s.groups, i, 1); } }, '↓'))))))),
    g ? groupEditor(g) : h('p', { class: 'muted' }, 'Groups are named sets of lights, like "Lane lights" or "Seating". They show on the phone as faders and live colour controls.'));
}

function move(list: Group[], i: number, d: number) {
  const next = [...list]; [next[i], next[i + d]] = [next[i + d], next[i]];
  setShow('groups', next);
}

function newGroup(ids: string[] = []) {
  const s = show();
  const g: Group = { id: uid('g-'), name: `Group ${s.groups.length + 1}`, fixtureIds: ids, color: '#5cc8ff' };
  openGroup = g.id;
  setShow('groups', [...s.groups, g]);
}

function groupEditor(g: Group) {
  const s = show();
  const save = (patch: Partial<Group>) => setShow('groups', s.groups.map(x => (x.id === g.id ? { ...x, ...patch } : x)));
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('input', { class: 'grow', value: g.name, onchange: (e: Event) => save({ name: (e.target as HTMLInputElement).value }) }),
      h('input', { type: 'color', value: g.color ?? '#5cc8ff', onchange: (e: Event) => save({ color: (e.target as HTMLInputElement).value }) })),
    h('div', { class: 'row' }, s.fixtures.map(f => {
      const on = g.fixtureIds.includes(f.id);
      return h('span', { class: 'chip' + (on ? ' on' : ''), onclick: () => save({ fixtureIds: on ? g.fixtureIds.filter(x => x !== f.id) : [...g.fixtureIds, f.id] }) }, f.name);
    })),
    g.fixtureIds.length ? h('div', { class: 'col' }, h('h3', { style: 'margin:4px 0' }, 'Beam softness for this group'), softnessControl(g.fixtureIds)) : null,
    h('div', { class: 'row end' },
      h('button', { onclick: () => { selection.clear(); g.fixtureIds.forEach(id => selection.add(id)); refresh(); } }, 'Select in programmer'),
      h('button', { class: 'danger', onclick: () => { if (confirm(`Delete group ${g.name}?`)) { openGroup = null; setShow('groups', s.groups.filter(x => x.id !== g.id)); } } }, 'Delete')));
}

// ---------- chases ----------

export function chasesTab(): Node {
  const s = show(), live = client.live;
  return h('div', { class: 'col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Chases (${s.chases.length})`),
      h('button', { class: 'primary', onclick: () => setShow('chases', [...s.chases, { id: uid('c-'), name: `Chase ${s.chases.length + 1}`, direction: 'forward', steps: [], color: '#ffb347' }]) }, '+ New chase')),
    h('p', { class: 'muted' }, 'A chase plays scenes one after another in a loop. Set a BPM for a fixed speed, or set Steps to "every beat" (or every 4 beats) to follow the music when music sync is on.'),
    s.chases.map(c => chaseCard(c, !!live?.chases.some(x => x.id === c.id))));
}

function chaseCard(c: Chase, running: boolean) {
  const s = show();
  const save = (patch: Partial<Chase>) => setShow('chases', s.chases.map(x => (x.id === c.id ? { ...x, ...patch } : x)));
  const steps = c.steps;
  return h('div', { class: 'card col' },
    h('div', { class: 'row' },
      h('input', { value: c.name, onchange: (e: Event) => save({ name: (e.target as HTMLInputElement).value }) }),
      h('input', { type: 'color', value: c.color ?? '#ffb347', onchange: (e: Event) => save({ color: (e.target as HTMLInputElement).value }) }),
      h('select', { onchange: (e: Event) => save({ direction: (e.target as HTMLSelectElement).value as Chase['direction'] }) }, ['forward', 'reverse', 'bounce', 'random'].map(d => h('option', { value: d, selected: c.direction === d }, d))),
      h('label', { class: 'row', title: 'On the beat: steps follow music sync (Music sync tab)' }, 'Steps',
        h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; save(v === 'time' ? { sync: 'time' } : { sync: 'beat', beatsPerStep: Number(v) }); } },
          h('option', { value: 'time', selected: c.sync !== 'beat' }, 'on time'),
          [1, 2, 4, 8, 16].map(n => h('option', { value: n, selected: c.sync === 'beat' && (c.beatsPerStep ?? 1) === n }, n === 1 ? 'every beat' : `every ${n} beats`)))),
      h('label', { class: 'row', title: c.sync === 'beat' ? 'Used when music sync is off' : '' }, 'BPM', h('input', { type: 'number', min: 0, max: 300, style: 'width:70px', value: c.bpm ?? '', placeholder: 'off', onchange: (e: Event) => save({ bpm: Number((e.target as HTMLInputElement).value) || undefined }) })),
      h('span', { class: 'grow' }),
      h('button', { class: running ? 'on' : '', onclick: () => client.fire({ op: 'chase.toggle', id: c.id }) }, running ? 'Stop' : 'Run'),
      h('button', { onclick: () => client.fire({ op: 'chase.tap', id: c.id }) }, 'Tap'),
      h('button', { class: 'danger', onclick: () => { if (confirm(`Delete ${c.name}?`)) setShow('chases', s.chases.filter(x => x.id !== c.id)); } }, 'Delete')),
    h('table', null, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Scene'), h('th', null, 'Hold (s)'), h('th', null, 'Fade (s)'), h('th', null, ''))),
      h('tbody', null, steps.map((st, i) => h('tr', null, h('td', null, String(i + 1)),
        h('td', null, h('select', { onchange: (e: Event) => save({ steps: steps.map((x, j) => (j === i ? { ...x, sceneId: (e.target as HTMLSelectElement).value } : x)) }) }, s.scenes.map(sc => h('option', { value: sc.id, selected: sc.id === st.sceneId }, sc.name)))),
        h('td', null, h('input', { type: 'number', min: 0.05, step: 0.1, style: 'width:80px', value: st.hold, onchange: (e: Event) => save({ steps: steps.map((x, j) => (j === i ? { ...x, hold: Number((e.target as HTMLInputElement).value) } : x)) }) })),
        h('td', null, h('input', { type: 'number', min: 0, step: 0.1, style: 'width:80px', value: st.fade, onchange: (e: Event) => save({ steps: steps.map((x, j) => (j === i ? { ...x, fade: Number((e.target as HTMLInputElement).value) } : x)) }) })),
        h('td', null, h('button', { onclick: () => save({ steps: steps.filter((_, j) => j !== i) }) }, 'Remove')))))),
    h('div', null, h('button', { disabled: !s.scenes.length, onclick: () => save({ steps: [...steps, { sceneId: s.scenes[0].id, hold: 2, fade: 0.5 }] }) }, '+ Step')));
}

// ---------- phone layout ----------

let phonePage = 0;
export function phoneTab(): Node {
  const s = show();
  const layout = s.phone;
  const save = (next: PhoneLayout) => setShow('phone', next);
  if (phonePage >= layout.pages.length) phonePage = 0;
  const pg = layout.pages[phonePage];
  const savePage = (patch: Partial<PhonePage>) => save({ ...layout, pages: layout.pages.map((p, i) => (i === phonePage ? { ...p, ...patch } : p)) });
  const url = `${location.protocol}//${location.host}/play`;
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('h2', null, 'Phone screen'),
        h('p', { class: 'muted' }, 'The phone only runs the show. Everything on it is laid out here. Open ', h('a', { href: './play.html', target: '_blank' }, url), ' on the phone, then "Add to Home Screen".'),
        h('div', { class: 'row' }, layout.pages.map((p, i) => h('button', { class: i === phonePage ? 'on' : '', onclick: () => { phonePage = i; refresh(); } }, p.name)),
          h('button', { onclick: () => { save({ ...layout, pages: [...layout.pages, { name: `Page ${layout.pages.length + 1}`, pads: [], faders: [{ master: true }] }] }); phonePage = layout.pages.length; } }, '+ Page'))),
      pg ? h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('input', { class: 'grow', value: pg.name, onchange: (e: Event) => savePage({ name: (e.target as HTMLInputElement).value }) }),
          h('button', { class: 'danger', disabled: layout.pages.length < 2, onclick: () => save({ ...layout, pages: layout.pages.filter((_, i) => i !== phonePage) }) }, 'Delete page')),
        h('h3', null, 'Buttons'),
        pg.pads.map((p, i) => h('div', { class: 'row' },
          h('span', { class: 'grow' }, p.cueListId ? `GO: ${s.cueLists?.find(x => x.id === p.cueListId)?.name ?? '(missing cue list)'}` : p.sceneId ? s.scenes.find(x => x.id === p.sceneId)?.name ?? '(missing scene)' : `Chase: ${s.chases.find(x => x.id === p.chaseId)?.name ?? '(missing)'}`),
          h('button', { disabled: i === 0, onclick: () => { const pads = [...pg.pads]; [pads[i - 1], pads[i]] = [pads[i], pads[i - 1]]; savePage({ pads }); } }, '↑'),
          h('button', { disabled: i === pg.pads.length - 1, onclick: () => { const pads = [...pg.pads]; [pads[i + 1], pads[i]] = [pads[i], pads[i + 1]]; savePage({ pads }); } }, '↓'),
          h('button', { onclick: () => savePage({ pads: pg.pads.filter((_, j) => j !== i) }) }, 'Remove'))),
        h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (!v) return; savePage({ pads: [...pg.pads, v.startsWith('q:') ? { cueListId: v.slice(2) } : v.startsWith('c:') ? { chaseId: v.slice(2) } : { sceneId: v.slice(2) }] }); } },
          h('option', { value: '' }, '+ Add a button...'), s.scenes.map(x => h('option', { value: 's:' + x.id }, x.name)), s.chases.map(x => h('option', { value: 'c:' + x.id }, 'Chase: ' + x.name)),
          (s.cueLists ?? []).map(x => h('option', { value: 'q:' + x.id }, 'GO button: ' + x.name))),
        h('h3', null, 'Faders'),
        h('div', { class: 'row' },
          h('span', { class: 'chip' + (pg.faders.some(f => f.master) ? ' on' : ''), onclick: () => savePage({ faders: pg.faders.some(f => f.master) ? pg.faders.filter(f => !f.master) : [{ master: true }, ...pg.faders] }) }, 'Master'),
          s.groups.map(g => { const on = pg.faders.some(f => f.groupId === g.id); return h('span', { class: 'chip' + (on ? ' on' : ''), onclick: () => savePage({ faders: on ? pg.faders.filter(f => f.groupId !== g.id) : [...pg.faders, { groupId: g.id }] }) }, g.name); }))) : null),
    h('div', { class: 'col' },
      h('div', { class: 'card col' }, h('h3', null, 'Live colour on the phone: which groups'),
        h('div', { class: 'row' }, s.groups.map(g => { const on = layout.liveGroups.includes(g.id); return h('span', { class: 'chip' + (on ? ' on' : ''), onclick: () => save({ ...layout, liveGroups: on ? layout.liveGroups.filter(x => x !== g.id) : [...layout.liveGroups, g.id] }) }, g.name); }))),
      h('div', { class: 'card col' }, h('h3', null, 'Built-in phone pages'),
        h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: layout.showModes !== false, onchange: (e: Event) => save({ ...layout, showModes: (e.target as HTMLInputElement).checked }) }), 'Modes (Open, Party, Closed... and the schedule)'),
        h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: layout.showMusic !== false, onchange: (e: Event) => save({ ...layout, showMusic: (e.target as HTMLInputElement).checked }) }), 'Music (beat, tap tempo, chases on the beat)')),
      h('div', { class: 'card col' }, h('h3', null, 'Phone PIN'),
        h('p', { class: 'muted' }, 'Optional. With a PIN, guests on the Wi-Fi cannot fire scenes.'),
        h('div', { class: 'row' }, h('input', { type: 'text', inputmode: 'numeric', placeholder: 'No PIN', id: 'pinIn' }),
          h('button', { onclick: () => { const v = (document.getElementById('pinIn') as HTMLInputElement).value.trim(); run(save({ ...layout, pin: v || undefined }), v ? 'PIN set' : 'PIN removed'); } }, 'Set PIN'))),
      h('iframe', { src: './play.html', style: 'width:390px;max-width:100%;height:720px;border:1px solid var(--line);border-radius:18px;background:#000', title: 'Phone preview' })));
}

export { modal, field };
