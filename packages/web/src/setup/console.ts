// Console tab: the digital control board (an Obey 70, but with every light, group, colour, scene, chase and cue list on one screen).

import { boardPads, holdButton, masterStrip, strip, updateBoard } from '../board.js';
import { h, modal } from '../ui.js';
import { field } from './patch.js';
import { client, run, show } from './state.js';

export function consoleTab(): Node {
  const s = show(), live = client.live;
  return h('div', { class: 'col board' },
    h('div', { class: 'card row', style: 'align-items:stretch;flex-wrap:wrap' },
      masterStrip(client),
      h('div', { class: 'col grow', style: 'justify-content:flex-start;gap:14px;min-width:260px' },
        h('div', null, h('h2', { style: 'margin:0 0 4px' }, 'Control board'),
          h('p', { class: 'muted', style: 'margin:0' }, 'Faders bring lights up on top of the running scenes, in the colour under each fader. ',
            'Flash is full while you hold it. Solo shows only that light or group. Drag, scroll the mouse wheel, or use the arrow keys on a fader.')),
        h('div', { class: 'row', style: 'flex-wrap:wrap' },
          h('button', { 'data-live': 'blackout', class: live?.blackout ? 'stop' : '', onclick: () => client.fire({ op: 'blackout', on: !client.live?.blackout }) }, 'Blackout'),
          holdButton('Flash all', '', () => client.fire({ op: 'flashAll', on: true }), () => client.fire({ op: 'flashAll', on: false })),
          h('button', { onclick: () => client.fire({ op: 'console.clear' }), title: 'Put every board fader to 0 and clear solo' }, 'Release board'),
          h('button', { onclick: () => client.fire({ op: 'scenes.clear' }) }, 'All scenes off'),
          h('button', { onclick: () => client.fire({ op: 'console.solo' }), title: 'Turn solo off' }, 'Solo off'),
          h('span', { class: 'grow' }),
          h('button', { class: 'primary', onclick: saveDialog }, 'Save board as scene...')))),
    h('div', { class: 'card col' }, h('h3', { style: 'margin:0' }, 'Scenes, chases and cue lists'),
      h('div', { class: 'scene-grid' }, boardPads(client, s))),
    h('div', { class: 'card col' }, h('h3', { style: 'margin:0' }, `Groups (${s.groups.length})`),
      h('div', { class: 'strips' }, s.groups.map(g => strip(client, s, 'group', g.id)))),
    h('div', { class: 'card col' }, h('h3', { style: 'margin:0' }, `Lights (${s.fixtures.length}), in address order`),
      h('div', { class: 'strips' }, [...s.fixtures].sort((a, b) => a.universe - b.universe || a.address - b.address).map(f => strip(client, s, 'fixture', f.id)))));
}

function saveDialog() {
  const name = h('input', { value: `Board look ${show().scenes.length + 1}` });
  const color = h('input', { type: 'color', value: '#ffb347' });
  modal('Save board as scene', h('div', null, field('Name', name), field('Button colour', color),
    h('p', { class: 'muted' }, 'Saves what the board faders are showing (not the running scenes) as a new scene. It goes on the Program screen and can be added to the phone and to cue lists.')), [
    { label: 'Save', primary: true, onClick: async () => { await run(client.cmd({ op: 'console.record', name: name.value, color: color.value }), 'Scene saved'); } },
  ]);
}

export function updateConsoleLive(root: HTMLElement) {
  updateBoard(root, client.show, client.live);
  const bo = root.querySelector<HTMLElement>('.board [data-live=blackout]'); if (bo) bo.className = client.live?.blackout ? 'stop' : '';
}
