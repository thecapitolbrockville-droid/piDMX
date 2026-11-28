// Cue lists tab: plan a sequence of looks (doors open, game time, party, closing...) and run it with GO.

import { cueStatus, type Cue, type CueList, type Scene } from '@pidmx/core';
import { h, uid } from '../ui.js';
import { client, refresh, run, setShow, show } from './state.js';

let openId: string | null = null;

const lists = () => show().cueLists ?? [];
const saveLists = (next: CueList[]) => setShow('cueLists', next);

export function cuesTab(): Node {
  const all = lists();
  if (!all.some(l => l.id === openId)) openId = all[0]?.id ?? null;
  const list = all.find(l => l.id === openId);
  return h('div', { class: 'col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Cue lists'),
      all.map(l => h('button', { class: l.id === openId ? 'on' : '', onclick: () => { openId = l.id; refresh(); } }, l.name)),
      h('button', { class: 'primary', onclick: () => { const l: CueList = { id: uid('q-'), name: `Cue list ${all.length + 1}`, cues: [], color: '#ffb347' }; openId = l.id; saveLists([...all, l]); } }, '+ New cue list')),
    h('p', { class: 'muted' }, 'A cue list is a planned sequence of looks, run with one GO button, like a theatre lighting desk. Each GO fades from the look that is on to the next cue. ',
      'Give a cue an auto-follow time and piDMX presses GO by itself, so a list can run on its own. Press Space here for GO.'),
    list ? editor(list) : h('div', { class: 'card muted' }, 'No cue lists yet. Press "+ New cue list".'));
}

function editor(l: CueList): Node {
  const s = show();
  const save = (patch: Partial<CueList>) => saveLists(lists().map(x => (x.id === l.id ? { ...x, ...patch } : x)));
  const setCue = (i: number, patch: Partial<Cue>) => save({ cues: l.cues.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const move = (i: number, d: number) => { const cues = [...l.cues]; [cues[i], cues[i + d]] = [cues[i + d], cues[i]]; save({ cues }); };
  const num = (v: string) => (v.trim() === '' ? undefined : Math.max(0, Number(v) || 0));
  const st = cueStatus(s, client.live, l.id);
  return h('div', { style: 'display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap' },
    h('div', { class: 'card col', style: 'flex:1 1 640px;min-width:0;overflow-x:auto' },
      h('div', { class: 'row' },
        h('input', { class: 'grow', value: l.name, onchange: (e: Event) => save({ name: (e.target as HTMLInputElement).value }) }),
        h('input', { type: 'color', value: l.color ?? '#ffb347', onchange: (e: Event) => save({ color: (e.target as HTMLInputElement).value }) }),
        h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!l.loop, onchange: (e: Event) => save({ loop: (e.target as HTMLInputElement).checked }) }), 'Loop back to cue 1'),
        h('button', { class: 'danger', onclick: () => { if (confirm(`Delete ${l.name}?`)) { client.fire({ op: 'cue.release', id: l.id }); saveLists(lists().filter(x => x.id !== l.id)); } } }, 'Delete')),
      h('table', { class: 'cues' },
        h('thead', null, h('tr', null, ['#', 'Name', 'Look', 'Fade (s)', 'Auto GO (s)', 'Note', '', ''].map(t => h('th', null, t)))),
        h('tbody', null, l.cues.map((c, i) => h('tr', { 'data-cue': String(i), class: i === st.index ? 'sel' : '' },
          h('td', { class: 'mono' }, String(i + 1)),
          h('td', null, h('input', { value: c.name, style: 'width:130px', onchange: (e: Event) => setCue(i, { name: (e.target as HTMLInputElement).value }) })),
          h('td', null, h('select', { onchange: (e: Event) => setCue(i, { sceneId: (e.target as HTMLSelectElement).value || undefined }) },
            h('option', { value: '', selected: !c.sceneId }, '(fade to black)'),
            s.scenes.map((sc: Scene) => h('option', { value: sc.id, selected: sc.id === c.sceneId }, sc.name)))),
          h('td', null, h('input', { type: 'number', min: 0, step: 0.5, style: 'width:70px', value: c.fade, onchange: (e: Event) => setCue(i, { fade: num((e.target as HTMLInputElement).value) ?? 0 }) })),
          h('td', null, h('input', { type: 'number', min: 0, step: 1, style: 'width:90px', placeholder: 'wait', value: c.follow ?? '', onchange: (e: Event) => setCue(i, { follow: num((e.target as HTMLInputElement).value) }) })),
          h('td', null, h('input', { value: c.note ?? '', placeholder: 'reminder', style: 'width:130px', onchange: (e: Event) => setCue(i, { note: (e.target as HTMLInputElement).value || undefined }) })),
          h('td', null, h('button', { title: 'Jump to this cue now', onclick: () => client.fire({ op: 'cue.goto', id: l.id, index: i }) }, '▶')),
          h('td', { style: 'white-space:nowrap' },
            h('button', { disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
            h('button', { disabled: i === l.cues.length - 1, onclick: () => move(i, 1) }, '↓'),
            h('button', { onclick: () => save({ cues: l.cues.filter((_, j) => j !== i) }) }, 'Remove')))))),
      h('div', { class: 'row' },
        h('button', { disabled: !s.scenes.length, onclick: () => save({ cues: [...l.cues, { id: uid('cue-'), name: `Cue ${l.cues.length + 1}`, sceneId: s.scenes[0]?.id, fade: s.settings.defaultFade }] }) }, '+ Cue'),
        h('button', { title: 'Save what is in the programmer as a new scene and add it as the next cue', onclick: () => recordCue(l) }, '+ Cue from programmer'))),
    h('div', { class: 'card col cue-run', style: 'flex:0 1 320px;position:sticky;top:0' },
      h('div', { class: 'muted' }, 'Now'),
      h('div', { class: 'cue-now', 'data-q': 'now' }, st.current ? `${st.index + 1}. ${st.current.name}` : 'Not running'),
      h('div', { class: 'cue-bar' }, h('i', { 'data-q': 'bar', style: `width:${Math.round(st.progress * 100)}%` })),
      h('div', { class: 'muted', 'data-q': 'note' }, st.current?.note ?? ''),
      h('div', { class: 'muted' }, 'Next'),
      h('div', { class: 'cue-next', 'data-q': 'next' }, st.next ? `${st.nextIndex + 1}. ${st.next.name}` : 'End of the list'),
      h('div', { class: 'muted', 'data-q': 'follow' }, ''),
      h('button', { class: 'go', 'data-q': 'go', disabled: !st.next, onclick: () => go(l.id) }, 'GO'),
      h('div', { class: 'row' },
        h('button', { class: 'grow', onclick: () => client.fire({ op: 'cue.back', id: l.id }) }, 'BACK'),
        h('button', { class: 'grow', onclick: () => client.fire({ op: 'cue.release', id: l.id }) }, 'Release')),
      h('p', { class: 'muted', style: 'font-size:12px' }, 'Release fades this list out. Scenes from the Program screen and the phone still layer on top, as usual.')));
}

const go = (id: string) => run(client.cmd({ op: 'cue.go', id }));

async function recordCue(l: CueList) {
  const name = prompt('Name for the new cue', `Cue ${l.cues.length + 1}`);
  if (!name) return;
  const scene = await run(client.cmd({ op: 'programmer.record', name, mode: 'toggle', color: l.color })) as Scene | undefined;
  if (!scene) return;
  const cur = lists().find(x => x.id === l.id) ?? l;
  await saveLists(lists().map(x => (x.id === l.id ? { ...cur, cues: [...cur.cues, { id: uid('cue-'), name, sceneId: scene.id, fade: show().settings.defaultFade }] } : x)));
}

/** Called on every live update and a few times a second while the tab is open (fade bar, auto-GO countdown). */
export function updateCuesLive(root: HTMLElement) {
  const l = lists().find(x => x.id === openId);
  const box = root.querySelector('.cue-run');
  if (!l || !box) return;
  const st = cueStatus(show(), client.live, l.id, client.engineNow());
  const set = (k: string, t: string) => { const el = box.querySelector<HTMLElement>(`[data-q=${k}]`); if (el && el.textContent !== t) el.textContent = t; };
  set('now', st.current ? `${st.index + 1}. ${st.current.name}` : 'Not running');
  set('note', st.current?.note ?? '');
  set('next', st.next ? `${st.nextIndex + 1}. ${st.next.name}` : 'End of the list');
  set('follow', st.followIn !== undefined ? `Auto GO in ${Math.ceil(st.followIn)} s` : '');
  const bar = box.querySelector<HTMLElement>('[data-q=bar]'); if (bar) bar.style.width = `${Math.round(st.progress * 100)}%`;
  const gb = box.querySelector<HTMLButtonElement>('[data-q=go]'); if (gb) gb.disabled = !st.next;
  root.querySelectorAll<HTMLElement>('tr[data-cue]').forEach(tr => tr.classList.toggle('sel', Number(tr.dataset.cue) === st.index));
}

/** Space = GO while the Cue lists tab is open and you're not typing. */
export function cueKey(e: KeyboardEvent): boolean {
  if (e.code !== 'Space' || !openId) return false;
  const t = e.target as HTMLElement;
  if (t && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName)) return false;
  e.preventDefault();
  go(openId);
  return true;
}
