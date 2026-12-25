// Boards in the piDMX app: the desk, connected to the engine. PCs can edit boards and record keys; phones run them.

import { EngineClient } from '../client.js';
import { h } from '../ui.js';
import { Deck } from './deck.js';

const phone = matchMedia('(max-width: 700px), (pointer: coarse) and (max-width: 950px)').matches || new URLSearchParams(location.search).has('play');
const client = new EngineClient(phone ? 'play' : 'setup', { dmx: true, fps: 20 });
const root = document.getElementById('app')!;
new Deck(root, client, {
  setup: !phone, music: true,
  viz: phone ? undefined : into => into.append(h('iframe', { src: './stage.html?embed', title: '3D view' })),
  extra: [h('a', { href: phone ? './play.html' : './index.html', class: 'key small', style: 'display:grid;place-items:center' }, phone ? 'Remote' : 'Setup')],
});

// phones may need the show's PIN
let asking = false;
client.on('status', () => {
  if (!client.needPin || asking) return;
  asking = true;
  const pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'PIN', style: 'font-size:24px;text-align:center;padding:10px' });
  const d = h('dialog', { class: 'sheet' }, h('form', { class: 'sheet-in', onsubmit: (e: Event) => { e.preventDefault(); asking = false; d.close(); d.remove(); client.setPin(pin.value); } }, h('h2', null, 'Enter the PIN'), pin, h('button', { class: 'key go' }, 'Unlock'))) as HTMLDialogElement;
  document.querySelector('.deck')!.append(d); d.showModal();
});
