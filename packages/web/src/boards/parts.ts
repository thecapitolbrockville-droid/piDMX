// The physical bits every control is made from: faders, keys, lamps, dialogs.

import { h } from '../ui.js';
import type { Lamp } from './link.js';

/** Set a style variable only when it changed (the lamps update many times a second). */
const seen = new WeakMap<HTMLElement | SVGElement, Record<string, string>>();
export function css(el: HTMLElement | SVGElement, name: string, val: string) {
  let m = seen.get(el); if (!m) seen.set(el, m = {});
  if (m[name] === val) return;
  m[name] = val; el.style.setProperty(name, val);
}
export function text(el: Element, val: string) { if (el.textContent !== val) el.textContent = val; }
export function cls(el: Element, name: string, on: boolean) { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); }

/** Lamps read brighter than their DMX number, so a light at 40% still looks on. */
export function glow(el: HTMLElement | SVGElement, l: Lamp, name = '--glow') { css(el, name, l.hex); css(el, name + '-a', l.level <= 0.004 ? '0' : Math.pow(l.level, 0.55).toFixed(2)); }

export interface Fader { el: HTMLElement; set(v: number): void; meter(l: Lamp): void }

/**
 * A fader. Grabbing the cap never makes it jump; tapping the slot sends it there.
 * Arrow keys nudge it, Home / End go to the ends.
 */
export function fader(label: string, onValue: (v: number) => void, opts: { flat?: boolean; format?: (v: number) => string } = {}): Fader {
  const fmt = opts.format ?? ((v: number) => String(Math.round(v * 100)));
  const cap = h('i', { class: 'cap' }), led = h('i', { class: 'led' });
  const el = h('div', { class: 'fdr' + (opts.flat ? ' flat' : ''), role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-orientation': opts.flat ? 'horizontal' : 'vertical' }, h('i', { class: 'slot' }, led), cap);
  let v = 0, held = false, grabV = 0, grabP = 0, quietUntil = 0;
  const show = (x: number) => { v = x; css(el, '--v', x.toFixed(3)); el.setAttribute('aria-valuenow', String(Math.round(x * 100))); el.setAttribute('aria-valuetext', fmt(x)); };
  const pos = (e: PointerEvent) => { const r = el.getBoundingClientRect(), pad = 14; return opts.flat ? (e.clientX - r.left - pad) / (r.width - pad * 2) : 1 - (e.clientY - r.top - pad) / (r.height - pad * 2); };
  const send = (x: number) => { x = Math.max(0, Math.min(1, x)); if (Math.abs(x - v) < 0.002 && x !== 0 && x !== 1) return; show(x); quietUntil = Date.now() + 400; onValue(x); };
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId); held = true; cls(el, 'held', true);
    const onCap = e.target === cap || Math.abs(pos(e) - v) < 0.07;
    grabP = pos(e); grabV = onCap ? v : Math.max(0, Math.min(1, grabP));
    if (!onCap) send(grabV);
  });
  el.addEventListener('pointermove', e => { if (held) send(grabV + pos(e) - grabP); });
  const end = () => { held = false; cls(el, 'held', false); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  el.addEventListener('keydown', e => {
    const d = ({ ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05, PageUp: 0.2, PageDown: -0.2, Home: -1, End: 1 } as Record<string, number>)[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); send(v + d); }
  });
  show(0);
  return { el, set: x => { if (!held && Date.now() > quietUntil && Math.abs(x - v) > 0.001) show(x); }, meter: l => glow(led, l) };
}

/** A key that acts on press. `cap` is what it says; the lamp behind it is --glow. */
export function key(label: string | Node | (string | Node)[], onPress: (e: MouseEvent) => void, c = '', title?: string): HTMLButtonElement {
  return h('button', { type: 'button', class: 'key ' + c, title, onclick: onPress }, ...(Array.isArray(label) ? label : [label]));
}

/** A momentary key: on while held, off on release even if the finger slides away. Space / Enter work too. */
export function hold(label: (string | Node)[], c: string, down: () => void, up: () => void, title?: string): HTMLButtonElement {
  let on = false;
  const b = h('button', { type: 'button', class: 'key hold ' + c, title }, ...label);
  const go = () => { if (!on) { on = true; cls(b, 'down', true); down(); } };
  const stop = () => { if (on) { on = false; cls(b, 'down', false); up(); } };
  b.addEventListener('pointerdown', e => { if (e.button) return; b.setPointerCapture(e.pointerId); go(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(ev, stop);
  b.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); go(); } });
  b.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop(); });
  b.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('pagehide', stop);
  return b;
}

/** A dialog sheet. Closes on Esc, on the backdrop, or when an action returns. */
export function sheet(title: string, body: Node[], actions: { label: string; c?: string; go?: () => unknown }[] = []): () => void {
  const d = h('dialog', { class: 'sheet', 'aria-label': title }) as HTMLDialogElement;
  const close = () => { d.close(); d.remove(); };
  d.append(h('div', { class: 'sheet-in' }, h('h2', null, title), ...body,
    h('div', { class: 'sheet-act' }, ...actions.map(a => key(a.label, () => { if (a.go?.() !== false) close(); }, a.c)), key('Close', close))));
  d.addEventListener('click', e => { if (e.target === d) close(); });
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  (document.querySelector('.deck') ?? document.body).append(d);
  d.showModal();
  return close;
}

export const SWATCHES: [string, string][] = [
  ['Warm white', '#ffd9a0'], ['White', '#ffffff'], ['Red', '#ff1a10'], ['Orange', '#ff7a00'], ['Yellow', '#ffe000'], ['Green', '#00ff40'],
  ['Aqua', '#00e0ff'], ['Blue', '#1f4dff'], ['Violet', '#7a00ff'], ['Magenta', '#ff00c8'], ['Pink', '#ff4f8b'], ['UV', '#3a00ff'],
];
/** Swatches plus a free colour picker. */
export function colorRow(onPick: (hex: string) => void, reset?: { label: string; go: () => void }): HTMLElement {
  return h('div', { class: 'swrow' }, ...SWATCHES.map(([n, c]) => h('button', { type: 'button', class: 'sw', title: n, 'aria-label': n, style: `--c:${c}`, onclick: () => onPick(c) })),
    h('label', { class: 'sw any', title: 'Any colour' }, h('input', { type: 'color', 'aria-label': 'Any colour', value: '#ff8040', oninput: (e: Event) => onPick((e.target as HTMLInputElement).value) })),
    reset ? key(reset.label, reset.go, 'small') : null);
}
