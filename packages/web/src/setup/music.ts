// Music tab (PC): music sync source, live beat readout, tap tempo, and settings.

import type { Chase, MusicSettings, MusicSource } from '@pidmx/core';
import { BrowserListener } from '../beat.js';
import { h, toast } from '../ui.js';
import { field } from './patch.js';
import { client, run, setShow, show } from './state.js';

const listener = new BrowserListener();
let devices: { id: string; name: string }[] | null = null;

const SOURCES: { id: MusicSource; label: string; help: string }[] = [
  { id: 'tap', label: 'Tap tempo only', help: 'You tap the beat (here or on the phone). Good when it is too loud or too quiet for a microphone.' },
  { id: 'mic', label: 'Sound input on the piDMX computer', help: 'A USB microphone or a line-in from the music player, plugged into the Pi (or the PC running the engine). Most reliable.' },
  { id: 'browser', label: "This browser's microphone", help: 'Listens with this computer\'s microphone. Only works when piDMX is opened on the same computer (localhost).' },
];

export function musicTab(): Node {
  const s = show(), m = client.live?.music;
  const set = (patch: Partial<MusicSettings>) => setShow('music', { ...s.music, ...patch });
  const src = m?.source ?? 'tap';
  if (src !== 'browser' && listener.active) listener.stop();
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Music sync'),
          h('button', { 'data-music': 'onbtn', class: m?.on ? 'primary' : '', onclick: () => client.fire({ op: 'music.set', on: !client.live?.music.on }) }, m?.on ? 'On' : 'Off')),
        h('p', { class: 'muted' }, 'When music sync is on, chases set to "on the beat" step with the music, and Pulse makes lights bump on every beat. Tempo is shown as BPM (beats per minute): most dance music is 115 to 130.'),
        h('div', { class: 'row', style: 'gap:16px;align-items:flex-end' },
          h('div', { 'data-beatlight': '', style: 'width:54px;height:54px;border-radius:50%;background:var(--accent);opacity:.2;box-shadow:0 0 24px var(--accent)' }),
          h('div', null, h('div', { class: 'muted' }, 'Tempo'), h('div', { class: 'bigval', 'data-music': 'bpm' }, m?.bpm ? m.bpm.toFixed(0) : '--'), h('div', { class: 'muted' }, 'BPM')),
          h('div', { class: 'grow col', style: 'gap:4px' },
            h('div', { class: 'muted' }, 'Sound level'), meter('level'),
            h('div', { class: 'muted' }, 'How sure (steady beat)'), meter('conf'))),
        h('div', { class: 'muted', 'data-music': 'status' }, statusText()),
        h('div', { class: 'row' },
          h('button', { class: 'primary', style: 'min-width:110px;min-height:44px', onpointerdown: () => client.fire({ op: 'music.tap' }) }, 'TAP'),
          h('button', { title: 'The next beat is beat 1: use it on the first beat of a bar', onclick: () => client.fire({ op: 'music.resync' }) }, 'This is beat 1'),
          h('button', { onclick: () => client.fire({ op: 'music.scale', factor: 0.5 }) }, 'Half'),
          h('button', { onclick: () => client.fire({ op: 'music.scale', factor: 2 }) }, 'Double'),
          h('label', { class: 'row' }, 'Set BPM', h('input', { type: 'number', min: 30, max: 300, style: 'width:70px', onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (v) client.fire({ op: 'music.set', bpm: v }); } }))),
        h('div', { class: 'row' },
          h('button', { 'data-music': 'pulse', class: m?.pulse ? 'on' : '', onclick: () => client.fire({ op: 'music.set', pulse: !client.live?.music.pulse }) }, m?.pulse ? 'Pulse on the beat: on' : 'Pulse on the beat: off'))),
      h('div', { class: 'card col' },
        h('h3', null, 'Where the beat comes from'),
        SOURCES.map(x => h('label', { class: 'row', style: 'align-items:flex-start' },
          h('input', { type: 'radio', name: 'msrc', checked: src === x.id, onchange: () => pickSource(x.id) }),
          h('span', { class: 'grow' }, h('b', null, x.label), h('br'), h('span', { class: 'muted' }, x.help)))),
        src === 'browser' ? h('div', { class: 'row' },
          h('button', { class: listener.active ? 'on' : 'primary', onclick: () => toggleBrowser() }, listener.active ? 'Stop listening' : 'Start listening'),
          BrowserListener.available() ? null : h('span', { class: 'warn' }, 'Not available here: open piDMX on localhost.')) : null),
      chasesCard()),
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('h3', null, 'Settings'),
        field('Sound input', h('div', { class: 'row' },
          h('select', { onchange: (e: Event) => set({ device: (e.target as HTMLSelectElement).value }) },
            [...(devices ?? []), ...((devices ?? []).some(d => d.id === s.music.device) ? [] : [{ id: s.music.device, name: s.music.device === 'default' ? 'Default input' : s.music.device }])]
              .map(d => h('option', { value: d.id, selected: d.id === s.music.device }, d.name))),
          h('button', { onclick: () => findInputs() }, 'Find inputs'))),
        field('Sensitivity', h('div', { class: 'row' }, h('span', { class: 'muted' }, 'fewer'),
          h('input', { class: 'grow', type: 'range', min: 0, max: 100, value: Math.round(s.music.sensitivity * 100), onchange: (e: Event) => set({ sensitivity: Number((e.target as HTMLInputElement).value) / 100 }) }), h('span', { class: 'muted' }, 'more hits'))),
        field('Tempo range', h('div', { class: 'row' },
          h('input', { type: 'number', min: 40, max: 200, style: 'width:70px', value: s.music.minBpm, onchange: (e: Event) => set({ minBpm: Number((e.target as HTMLInputElement).value) }) }), 'to',
          h('input', { type: 'number', min: 60, max: 300, style: 'width:70px', value: s.music.maxBpm, onchange: (e: Event) => set({ maxBpm: Number((e.target as HTMLInputElement).value) }) }), 'BPM')),
        field('When music stops', h('select', { onchange: (e: Event) => set({ whenSilent: (e.target as HTMLSelectElement).value as MusicSettings['whenSilent'] }) },
          h('option', { value: 'hold', selected: s.music.whenSilent === 'hold' }, 'Hold the current step'),
          h('option', { value: 'freewheel', selected: s.music.whenSilent === 'freewheel' }, 'Keep going at the last tempo'))),
        field('Lights early / late', h('div', { class: 'row' },
          h('input', { class: 'grow', type: 'range', min: -200, max: 200, step: 10, value: s.music.offset, oninput: (e: Event) => { (e.target as HTMLElement).nextElementSibling!.textContent = offsetText(Number((e.target as HTMLInputElement).value)); }, onchange: (e: Event) => set({ offset: Number((e.target as HTMLInputElement).value) }) }),
          h('span', { class: 'mono', style: 'width:110px' }, offsetText(s.music.offset)))),
        h('p', { class: 'muted' }, 'If the lights look a little behind the music, move "early" to the right a bit.')),
      h('div', { class: 'card col' },
        h('h3', null, 'Pulse on the beat'),
        h('p', { class: 'muted' }, 'Lights jump to full on each beat and fall back in between. Pick which groups pulse (none picked = every light).'),
        h('div', { class: 'row' }, s.groups.map(g => { const on = s.music.pulseGroups.includes(g.id); return h('span', { class: 'chip' + (on ? ' on' : ''), onclick: () => set({ pulseGroups: on ? s.music.pulseGroups.filter(x => x !== g.id) : [...s.music.pulseGroups, g.id] }) }, g.name); })),
        field('How deep', h('input', { type: 'range', min: 0, max: 100, value: Math.round(s.music.pulseDepth * 100), onchange: (e: Event) => set({ pulseDepth: Number((e.target as HTMLInputElement).value) / 100 }) })),
        field('Fall-back time', h('div', { class: 'row' }, h('span', { class: 'muted' }, 'snappy'),
          h('input', { class: 'grow', type: 'range', min: 40, max: 800, step: 10, value: s.music.pulseDecay, onchange: (e: Event) => set({ pulseDecay: Number((e.target as HTMLInputElement).value) }) }), h('span', { class: 'muted' }, 'smooth'))))));
}

function meter(kind: 'level' | 'conf') {
  return h('div', { style: 'height:10px;background:var(--bg);border:1px solid var(--line);border-radius:5px;overflow:hidden' },
    h('div', { 'data-music': kind, style: `height:100%;width:0;background:${kind === 'level' ? 'var(--ok)' : 'var(--measure)'}` }));
}

const offsetText = (v: number) => (v === 0 ? 'on time' : v > 0 ? `${v} ms early` : `${-v} ms late`);

function statusText() {
  const m = client.live?.music;
  if (!m) return '';
  if (!m.on) return 'Music sync is off.';
  if (m.source === 'tap') return m.bpm ? 'Following your taps.' : 'Tap the beat a few times to set the tempo.';
  if (m.status) return m.status;
  return m.source === 'browser' ? 'Press Start listening.' : 'Starting the sound input...';
}

async function pickSource(source: MusicSource) {
  if (source !== 'browser' && listener.active) listener.stop();
  await run(client.cmd({ op: 'music.set', source, on: true }));
}

async function toggleBrowser() {
  if (listener.active) { listener.stop(); }
  else {
    try { await listener.start(client, show().music); toast('Listening with this computer\'s microphone'); }
    catch (e) { toast((e as Error).message); }
  }
  rerenderSelf();
}

async function findInputs() {
  const list = await run(client.cmd<{ id: string; name: string }[]>({ op: 'music.devices' }));
  devices = list ?? [];
  toast(devices.length ? `Found ${devices.length} sound input${devices.length > 1 ? 's' : ''}` : 'No sound inputs found on the piDMX computer. Is the USB mic or sound card plugged in?');
  rerenderSelf();
}

let rerender: () => void = () => {};
export const setMusicRerender = (f: () => void) => { rerender = f; };
const rerenderSelf = () => rerender();

function chasesCard() {
  const s = show();
  const save = (c: Chase, patch: Partial<Chase>) => setShow('chases', s.chases.map(x => (x.id === c.id ? { ...x, ...patch } : x)));
  return h('div', { class: 'card col' },
    h('h3', null, 'Chases on the beat'),
    s.chases.length ? h('table', null, h('tbody', null, s.chases.map(c => h('tr', null,
      h('td', null, h('span', { class: 'swatch', style: `background:${c.color ?? '#ffb347'}` }), ' ', c.name),
      h('td', null, h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; save(c, v === 'time' ? { sync: 'time' } : { sync: 'beat', beatsPerStep: Number(v) }); } },
        h('option', { value: 'time', selected: c.sync !== 'beat' }, 'Own timing'),
        [1, 2, 4, 8, 16].map(n => h('option', { value: n, selected: c.sync === 'beat' && (c.beatsPerStep ?? 1) === n }, n === 1 ? 'Every beat' : n === 4 ? 'Every 4 beats (1 bar)' : `Every ${n} beats`)))),
      h('td', null, h('button', { 'data-chase-run': c.id, class: client.live?.chases.some(x => x.id === c.id) ? 'on' : '', onclick: () => client.fire({ op: 'chase.toggle', id: c.id }) }, 'Run'))))))
      : h('p', { class: 'muted' }, 'Make a chase in the Chases tab first.'),
    h('p', { class: 'muted' }, 'A chase on the beat moves to its next scene every 1, 2, 4... beats. When music sync is off it uses its own timing.'));
}

export function updateMusicLive(root: HTMLElement) {
  const m = client.live?.music; if (!m) return;
  const q = (k: string) => root.querySelector<HTMLElement>(`[data-music=${k}]`);
  const bpm = q('bpm'); if (bpm) bpm.textContent = m.bpm ? m.bpm.toFixed(0) : '--';
  const lv = q('level'); if (lv) lv.style.width = Math.round(m.level * 100) + '%';
  const cf = q('conf'); if (cf) cf.style.width = Math.round((m.source === 'tap' ? (m.bpm ? 1 : 0) : m.confidence) * 100) + '%';
  const st = q('status'); if (st) st.textContent = statusText();
  const on = q('onbtn'); if (on) { on.className = m.on ? 'primary' : ''; on.textContent = m.on ? 'On' : 'Off'; }
  const p = q('pulse'); if (p) { p.className = m.pulse ? 'on' : ''; p.textContent = m.pulse ? 'Pulse on the beat: on' : 'Pulse on the beat: off'; }
  root.querySelectorAll<HTMLElement>('[data-chase-run]').forEach(el => el.classList.toggle('on', !!client.live?.chases.some(c => c.id === el.dataset.chaseRun)));
}
