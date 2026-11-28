// The control board (Console): fader strips for lights and groups, used by the setup Console tab and the phone's Board page.
// A strip's fader brings its lights up on top of whatever scenes are running (like an Obey 70 channel fader),
// in the strip's colour. Flash = full while held. Solo = only this light or group shows.

import { cueStatus, obeyButton, type LiveState, type Show } from '@pidmx/core';
import type { EngineClient } from './client.js';
import { h } from './ui.js';

type Kind = 'fixture' | 'group';
const keyOf = (kind: Kind, id: string) => (kind === 'group' ? 'g:' : 'f:') + id;

/** A vertical touch fader. `key` is used by updateBoard to show the engine's value. */
export function faderTrack(key: string, color: string, onValue: (v: number) => void): HTMLElement {
  const fill = h('div', { class: 'fill', style: `background:${color}` });
  const track = h('div', { class: 'track', 'data-bf': key }, fill);
  const setFrom = (e: PointerEvent) => {
    const r = track.getBoundingClientRect();
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    fill.style.height = v * 100 + '%';
    const out = track.parentElement?.querySelector('output'); if (out) out.textContent = Math.round(v * 100) + '%';
    onValue(v);
  };
  let dragging = false;
  track.addEventListener('pointerdown', e => { dragging = true; track.setPointerCapture(e.pointerId); track.dataset.drag = '1'; setFrom(e); });
  track.addEventListener('pointermove', e => { if (dragging) setFrom(e); });
  const end = () => { dragging = false; delete track.dataset.drag; };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
  // mouse wheel / arrow keys for fine moves on the PC
  track.tabIndex = 0;
  const nudge = (d: number) => { const cur = parseFloat(fill.style.height || '0') / 100; const v = Math.max(0, Math.min(1, Math.round((cur + d) * 100) / 100)); fill.style.height = v * 100 + '%'; onValue(v); };
  track.addEventListener('wheel', e => { e.preventDefault(); nudge(e.deltaY < 0 ? 0.05 : -0.05); }, { passive: false });
  track.addEventListener('keydown', e => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(0.05); } if (e.key === 'ArrowDown') { e.preventDefault(); nudge(-0.05); } if (e.key === 'Home') nudge(1); if (e.key === 'End') nudge(-1); });
  return track;
}

/** Momentary button: fires down on press and up on release, even if the finger slides off. */
export function holdButton(label: string, cls: string, onDown: () => void, onUp: () => void): HTMLElement {
  let held = false;
  const up = () => { if (held) { held = false; onUp(); } };
  return h('button', {
    class: cls,
    onpointerdown: (e: PointerEvent) => { held = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); onDown(); },
    onpointerup: up, onpointercancel: up, onlostpointercapture: up, oncontextmenu: (e: Event) => e.preventDefault(),
  }, label);
}

export function strip(client: EngineClient, show: Show, kind: Kind, id: string, opts: { compact?: boolean } = {}): HTMLElement | null {
  const g = kind === 'group' ? show.groups.find(x => x.id === id) : undefined;
  const f = kind === 'fixture' ? show.fixtures.find(x => x.id === id) : undefined;
  if (!g && !f) return null;
  const key = keyOf(kind, id);
  const con = client.live?.console;
  const cur = (kind === 'group' ? con?.groups[id] : con?.fixtures[id]);
  const color = cur?.color ?? '#ffffff';
  const name = g ? g.name : f!.name;
  const picker = opts.compact ? null : h('input', {
    type: 'color', value: color, title: 'Colour while this fader is up', 'data-bc': key,
    oninput: (e: Event) => client.fire({ op: 'console.color', kind, id, color: (e.target as HTMLInputElement).value }),
  });
  return h('div', { class: 'fader strip', 'data-strip': key, title: name },
    h('output', null, Math.round((cur?.level ?? 0) * 100) + '%'),
    faderTrack(key, color, v => client.fire({ op: 'console.level', kind, id, value: v })),
    h('label', null, name, f ? h('small', { class: 'muted' }, `d${String(f.address).padStart(3, '0')} · ${obeyButton(f.address)}`) : null),
    picker,
    holdButton('Flash', 'flash', () => client.fire({ op: 'console.flash', kind, id, down: true }), () => client.fire({ op: 'console.flash', kind, id, down: false })),
    opts.compact ? null : h('button', { class: 'solo', 'data-solo': key, onclick: () => client.fire({ op: 'console.solo', kind, id }) }, 'Solo'));
}

export function masterStrip(client: EngineClient): HTMLElement {
  return h('div', { class: 'fader strip master' },
    h('output', null, Math.round((client.live?.master ?? 1) * 100) + '%'),
    faderTrack('master', 'var(--accent)', v => client.fire({ op: 'master', value: v })),
    h('label', null, 'Grand master'));
}

/** Scene, chase and cue-list GO buttons for the board. */
export function boardPads(client: EngineClient, show: Show): Node[] {
  const scenes = show.scenes.map(sc => sc.mode === 'flash'
    ? holdButton(sc.name, 'pad', () => client.fire({ op: 'scene.flash', id: sc.id, down: true }), () => client.fire({ op: 'scene.flash', id: sc.id, down: false }))
    : h('button', { class: 'pad', onclick: () => client.fire({ op: 'scene.toggle', id: sc.id }) }, h('i', { class: 'bar' }), sc.name));
  show.scenes.forEach((sc, i) => { const el = scenes[i] as HTMLElement; el.dataset.scene = sc.id; el.style.setProperty('--padc', sc.color ?? '#ffb347'); if (sc.mode === 'flash') el.prepend(h('i', { class: 'bar' })); });
  const chases = show.chases.map(c => h('button', { class: 'pad', 'data-chase': c.id, style: `--padc:${c.color ?? '#ffb347'}`, onclick: () => client.fire({ op: 'chase.toggle', id: c.id }) },
    h('i', { class: 'bar' }), c.name, h('div', { class: 'muted', style: 'font-size:11px' }, 'chase')));
  const cues = (show.cueLists ?? []).map(l => h('button', { class: 'pad gopad', 'data-golist': l.id, style: `--padc:${l.color ?? '#2fa35a'}`, onclick: () => client.fire({ op: 'cue.go', id: l.id }) },
    h('i', { class: 'bar' }), `GO ${l.name}`, h('div', { class: 'muted', 'data-gonext': l.id, style: 'font-size:11px' }, '')));
  return [...scenes, ...chases, ...cues];
}

/** Show the engine's state on every strip and pad (skips a fader while it is being dragged). */
export function updateBoard(root: HTMLElement, show: Show | null, live: LiveState | null) {
  if (!live || !show) return;
  const con = live.console;
  root.querySelectorAll<HTMLElement>('[data-bf]').forEach(track => {
    if (track.dataset.drag) return;
    const k = track.dataset.bf!;
    const fdr = k === 'master' ? { level: live.master } : k.startsWith('g:') ? con?.groups[k.slice(2)] : con?.fixtures[k.slice(2)];
    const v = fdr?.level ?? 0;
    const fill = track.firstChild as HTMLElement;
    fill.style.height = v * 100 + '%';
    if (k !== 'master') fill.style.background = (fdr as { color?: string } | undefined)?.color ?? '#ffffff';
    const out = track.parentElement?.querySelector('output'); if (out) out.textContent = Math.round(v * 100) + '%';
  });
  root.querySelectorAll<HTMLInputElement>('[data-bc]').forEach(inp => {
    if (document.activeElement === inp) return;
    const k = inp.dataset.bc!; const c = (k.startsWith('g:') ? con?.groups[k.slice(2)] : con?.fixtures[k.slice(2)])?.color ?? '#ffffff';
    if (inp.value !== c) inp.value = c;
  });
  root.querySelectorAll<HTMLElement>('[data-solo]').forEach(b => b.classList.toggle('on', con?.solo === b.dataset.solo));
  root.querySelectorAll<HTMLElement>('[data-strip]').forEach(s => s.classList.toggle('dim', !!con?.solo && con.solo !== s.dataset.strip));
  root.querySelectorAll<HTMLElement>('[data-scene]').forEach(el => el.classList.toggle('active', live.scenes.some(s => s.id === el.dataset.scene && s.off === undefined)));
  root.querySelectorAll<HTMLElement>('[data-chase]').forEach(el => el.classList.toggle('active', live.chases.some(c => c.id === el.dataset.chase)));
  root.querySelectorAll<HTMLElement>('[data-gonext]').forEach(el => {
    const st = cueStatus(show, live, el.dataset.gonext!);
    const t = st.current ? `now ${st.index + 1}. ${st.current.name}` + (st.next ? ` · next ${st.next.name}` : ' · end') : st.next ? `next ${st.next.name}` : '';
    if (el.textContent !== t) el.textContent = t;
    el.parentElement?.classList.toggle('active', st.running);
  });
}
