// The desk itself: the top rail (boards, readout, Record, Customize), the 3D window above the surface,
// the surface with its controls, and the editor for building your own board.

import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './boards.css';
import { defaultLayouts, normalizeBoards, type BoardItem, type BoardItemType, type BoardLayout } from '@pidmx/core';
import { h } from '../ui.js';
import { KINDS, faderTargets, laneSheet, type Control } from './controls.js';
import { Ctx, lanesName, type BoardLink } from './link.js';
import { cls, colorRow, css, key, sheet, text } from './parts.js';

export interface DeckOptions {
  /** May edit boards and record keys (the PC). Phones can only run them. */
  setup: boolean;
  music: boolean;
  /** Puts the 3D view into the window above the board. */
  viz?: (into: HTMLElement) => void;
  /** Extra keys on the right of the top rail. */
  extra?: Node[];
}
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const NARROW = 900;

/** Narrow screens: fill 12-column rows in order, stretching each row so no holes are left. */
function packRows(items: BoardItem[]): { w: number; h: string }[] {
  const out = items.map(i => ({ w: KINDS[i.type].flow[0], h: KINDS[i.type].flow[1] }));
  for (let a = 0; a < out.length;) {
    let b = a, sum = 0;
    while (b < out.length && sum + out[b].w <= 12) sum += out[b++].w;
    const row = out.slice(a, b);
    row[row.length - 1].w += 12 - sum;
    if (row.length > 1) { const tall = Math.max(...row.map(r => parseInt(r.h) || 0)); if (tall) row.forEach(r => { r.h = tall + 'px'; }); }
    a = b;
  }
  return out;
}

export class Deck {
  private x: Ctx;
  private cur = store.get('pidmx-board') ?? '';
  private controls: Control[] = [];
  private editing = false;
  private pick: string | null = null;
  private past: BoardLayout[][] = [];
  private tabs = h('div', { class: 'tabs2', role: 'tablist' });
  private lcd = h('div', { class: 'lcd', role: 'status' }, h('span'));
  private surf = h('div', { class: 'surface' });
  private tray = h('div', { class: 'tray' });
  private gang = h('div', { class: 'gang', hidden: true });
  private viz = h('div', { class: 'viz' });
  private grip = h('div', { class: 'grip', role: 'separator', tabindex: '0', 'aria-label': 'Resize the 3D view', 'aria-orientation': 'horizontal', title: 'Drag to resize the 3D view' }, h('i'));
  private right = h('div', { class: 'railr' });
  private el: HTMLElement;
  private vizOn = false; private vizMade = false;
  private narrow = innerWidth < NARROW;
  private timer = 0;

  constructor(root: HTMLElement, private link: BoardLink, private opt: DeckOptions) {
    this.x = new Ctx(link, opt.setup, opt.music);
    const m = Number(store.get('pidmx-session-min') ?? '60'); this.x.minutes = Number.isFinite(m) ? m : 60;
    this.x.say = msg => { const s = this.lcd.firstElementChild!; text(s, msg); s.classList.remove('new'); void (s as HTMLElement).offsetWidth; s.classList.add('new'); clearTimeout(this.timer); this.timer = window.setTimeout(() => this.idle(), 6000); };
    this.x.touch = () => { this.drawGang(); this.tick(); };
    this.el = h('div', { class: 'deck' }, h('div', { class: 'rail' }, h('span', { class: 'logo' }, 'piDMX'), this.tabs, this.lcd, this.right), this.viz, this.grip, h('div', { class: 'bed' }, this.surf, this.tray), this.gang);
    root.append(this.el);
    this.gripWire();
    this.setViz(!!opt.viz && (store.get('pidmx-3d') ?? (this.narrow ? '0' : '1')) === '1', false);
    link.on('show', () => this.load());
    link.on('live', () => {});
    link.on('status', () => { cls(this.el, 'offline', !link.connected); if (!link.connected) this.x.say('Reconnecting. The lights keep their last look'); else this.idle(); });
    link.on('toast', (t: string) => this.x.say(t));
    addEventListener('resize', () => { const n = innerWidth < NARROW; if (n !== this.narrow) { this.narrow = n; if (n) this.editing = false; this.draw(); } });
    addEventListener('keydown', e => this.keys(e));
    if (link.show) this.load();
    let last = 0;
    const loop = (t: number) => { requestAnimationFrame(loop); if (t - last < 48 || document.hidden) return; last = t; this.tick(); };
    requestAnimationFrame(loop);
  }

  private get layouts() { return this.x.cfg.layouts; }
  private get layout(): BoardLayout { return this.layouts.find(l => l.id === this.cur) ?? this.layouts[0]; }

  private load() {
    const s = this.link.show; if (!s) return;
    this.x.load(s);
    if (!this.layouts.some(l => l.id === this.cur)) this.cur = (this.narrow && this.layouts.find(l => l.id === 'b-pocket')?.id) || this.layouts[0]?.id || '';
    // keep the finger on whatever is held: only redraw when what's drawn has changed
    const k = JSON.stringify([s.boards?.layouts, s.boards?.keys, s.boards?.palettes, s.scenes.map(v => [v.id, v.name, v.color, v.mode]), s.fixtures, s.game, s.cueLists?.[0]?.id, s.profiles.length]);
    if (k !== this.drawn) { const first = !this.drawn; this.drawn = k; if (first) { const t = this.x.lanes[0]?.parts.target[0]; if (t) this.x.fsel.add(t); } this.draw(); if (first) this.idle(); }
  }
  private drawn = '';

  private idle() {
    const n = this.x.lanes.filter(z => ['playing', 'last', 'done'].includes(this.x.status(z.lane!) ?? '')).length;
    text(this.lcd.firstElementChild!, n ? `${n} of ${this.x.lanes.length} lanes in play` : `${this.link.show?.name ?? 'Board'} ready`);
  }

  // ---------- drawing ----------

  private draw() {
    if (!this.link.show || !this.layouts.length) return;
    this.el.dataset.board = this.layout.id;
    cls(this.el, 'editing', this.editing); cls(this.el, 'narrow', this.narrow);
    this.tabs.replaceChildren(...this.layouts.map(l => { const b = h('button', { type: 'button', role: 'tab', class: l.id === this.layout.id ? 'on' : '', 'aria-selected': String(l.id === this.layout.id), onclick: () => this.go(l.id) }, l.name); return b; }),
      ...(this.opt.setup && !this.narrow ? [h('button', { type: 'button', class: 'add', title: 'New board', 'aria-label': 'New board', onclick: () => this.newBoard() }, '+')] : []));
    this.right.replaceChildren(
      ...(this.opt.viz ? [key('3D view', () => this.setViz(!this.vizOn), 'small' + (this.vizOn ? ' on' : ''))] : []),
      ...(this.opt.setup && !this.narrow ? [key(this.editing ? 'Done' : 'Customize', () => { this.editing = !this.editing; this.pick = null; this.draw(); this.x.say(this.editing ? 'Drag controls to move them, pull a corner to resize' : 'Board saved'); }, 'small' + (this.editing ? ' on' : ''), 'Move, resize, add and remove controls')] : []),
      ...(this.opt.extra ?? []));
    const L = this.layout, items = this.narrow ? [...L.items].sort((a, b) => a.y - b.y || a.x - b.x) : L.items;
    this.controls = [];
    const flow = this.narrow ? packRows(items) : null;
    this.surf.replaceChildren(...items.map((it, n) => {
      const c = KINDS[it.type].make(this.x, it); this.controls.push(c);
      const cell = h('div', { class: 'cell c-' + it.type, 'data-item': it.id }, c.el);
      if (flow) { cell.style.gridColumn = `span ${flow[n].w}`; cell.style.height = flow[n].h; }
      else this.place(cell, it);
      if (this.editing) this.editWire(cell, it);
      return cell;
    }));
    if (!items.length) this.surf.append(h('p', { class: 'blank' }, 'An empty board. Pick controls from the tray to add them.'));
    this.drawTray(); this.drawGang(); this.tick();
  }
  private place(cell: HTMLElement, it: BoardItem) { cell.style.gridArea = `${it.y * 2 + 1} / ${it.x * 2 + 1} / span ${Math.round(it.h * 2)} / span ${Math.round(it.w * 2)}`; }
  private go(id: string) { this.cur = id; store.set('pidmx-board', id); this.pick = null; this.x.rec = false; this.draw(); this.el.querySelector('.bed')!.scrollTop = 0; }

  private tick() { if (!this.link.live || !this.link.show) return; for (const c of this.controls) c.update(); }

  /** The bar that appears while lanes are linked. */
  private drawGang() {
    const x = this.x, ids = [...x.sel], ln = ids.filter(i => i.startsWith('lane:')).map(i => Number(i.slice(5)));
    this.gang.hidden = !ids.length || this.editing;
    if (!ids.length) return;
    const other = ids.filter(i => !i.startsWith('lane:')).map(i => x.zone(i)?.name);
    this.gang.replaceChildren(h('b', null, 'Linked: ' + [ln.length ? lanesName(ln) : '', ...other].filter(Boolean).join(', ')),
      colorRow(c => x.link.fire({ op: 'board.zone', zones: [...x.sel], set: { color: c } })),
      ...(ln.length ? [key(x.minutes ? `Start ${x.minutes} min` : 'Start', () => { x.link.fire({ op: 'board.lane', lanes: ln, act: 'start', minutes: x.minutes }); x.say(`${lanesName(ln)}: playing`); }, 'go'), key('Spotlight', () => { const same = x.board.focus.length === ln.length && ln.every(n => x.board.focus.includes(n)); x.link.fire({ op: 'board.focus', lanes: same ? [] : ln }); x.say(same ? 'Spotlight off' : `${lanesName(ln)} spotlit, the rest dim`); }, '', 'Dim everything except these lanes'), key('More', () => laneSheet(x, ln[0]))] : []),
      key('House look', () => { x.link.fire({ op: 'board.release', zones: ids }); x.say('Back to the house look'); }), key('Unlink', () => { x.sel.clear(); x.touch(); }));
  }

  // ---------- 3D window ----------

  private setViz(on: boolean, save = true) {
    this.vizOn = on; cls(this.el, 'has3d', on); if (save) store.set('pidmx-3d', on ? '1' : '0');
    if (on && !this.vizMade) { this.vizMade = true; this.opt.viz!(this.viz); }
    requestAnimationFrame(() => dispatchEvent(new Event('resize')));
    const b = [...this.right.children].find(c => c.textContent === '3D view'); if (b) cls(b, 'on', on);
  }
  private gripWire() {
    const set = (px: number) => { const f = Math.max(0.14, Math.min(0.7, px / innerHeight)); css(this.el, '--viz', (f * 100).toFixed(1) + 'vh'); store.set('pidmx-3d-h', f.toFixed(3)); dispatchEvent(new Event('resize')); };
    const f = Number(store.get('pidmx-3d-h')); if (f > 0) css(this.el, '--viz', (f * 100).toFixed(1) + 'vh');
    let on = false; const g = this.grip;
    g.addEventListener('pointerdown', e => { on = true; g.setPointerCapture(e.pointerId); }); g.addEventListener('pointermove', e => { if (on) set(e.clientY - this.viz.getBoundingClientRect().top); });
    g.addEventListener('pointerup', () => { on = false; }); g.addEventListener('pointercancel', () => { on = false; });
    g.addEventListener('keydown', e => { const d = e.key === 'ArrowDown' ? 24 : e.key === 'ArrowUp' ? -24 : 0; if (d) { e.preventDefault(); e.stopPropagation(); set(this.viz.clientHeight + d); } });
  }

  // ---------- keyboard ----------

  private keys(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName ?? '')) return;
    if (this.editing) return this.editKeys(e);
    if (/^[1-9]$/.test(e.key) && this.x.lane(Number(e.key))) { this.x.select(`lane:${e.key}`); return; }
    if (e.key === 'Escape') { this.x.sel.clear(); this.x.rec = false; this.x.touch(); }
    if (e.key === 'p') { const on = !this.x.board.party.on; this.link.fire({ op: 'board.party', set: { on } }); this.x.say(on ? 'Party lighting on' : 'Party lighting off'); }
    if (e.key === 't') this.link.fire({ op: 'board.tap' });
    if (e.key === 'z') this.link.cmd({ op: 'board.undo' }).then(() => this.x.say('Undone'), err => this.x.say((err as Error).message));
  }

  // ---------- editor ----------

  private commit(next: BoardLayout[]) { this.past.push(JSON.parse(JSON.stringify(this.layouts))); if (this.past.length > 50) this.past.shift(); this.put(next); }
  private put(next: BoardLayout[]) { this.x.save({ layouts: next }).catch(e => this.x.say((e as Error).message)); this.draw(); }
  private edit(fn: (items: BoardItem[]) => BoardItem[]) { const L = this.layout; this.commit(this.layouts.map(l => (l.id === L.id ? { ...l, items: fn(l.items.map(i => ({ ...i }))) } : l))); }
  private change(id: string, p: Partial<BoardItem>) { this.edit(items => items.map(i => (i.id === id ? { ...i, ...p } : i))); }

  private fits(it: { x: number; y: number; w: number; h: number }, skip: string) { return !this.layout.items.some(o => o.id !== skip && it.x < o.x + o.w && o.x < it.x + it.w && it.y < o.y + o.h && o.y < it.y + it.h); }

  private editWire(cell: HTMLElement, it: BoardItem) {
    const k = KINDS[it.type]; cls(cell, 'picked', this.pick === it.id);
    const cover = h('div', { class: 'cover', tabindex: '0', role: 'button', 'aria-label': `${k.name}: move with the arrow keys` }, h('span', null, k.name)), grab = h('i', { class: 'corner2', title: 'Resize' });
    cover.append(grab); cell.append(cover);
    let st: { px: number; py: number; it: BoardItem; size: boolean } | null = null, next = it;
    const snap = (v: number) => Math.round(v * 2) / 2;
    cover.addEventListener('pointerdown', e => { e.preventDefault(); cover.setPointerCapture(e.pointerId); st = { px: e.clientX, py: e.clientY, it: { ...it }, size: e.target === grab }; next = it; this.pick = it.id; this.surf.querySelectorAll('.cell').forEach(c => cls(c, 'picked', c === cell)); this.drawTray(); });
    cover.addEventListener('pointermove', e => {
      if (!st) return; const r = this.surf.getBoundingClientRect(), dx = snap((e.clientX - st.px) / (r.width / 24)), dy = snap((e.clientY - st.py) / (r.height / 20));
      const n = { ...st.it };
      if (st.size) { n.w = Math.max(k.min[0], Math.min(24 - n.x, n.w + dx)); n.h = Math.max(k.min[1], Math.min(20 - n.y, n.h + dy)); }
      else { n.x = Math.max(0, Math.min(24 - n.w, n.x + dx)); n.y = Math.max(0, Math.min(20 - n.h, n.y + dy)); }
      this.place(cell, n); next = n; cls(cell, 'clash', !this.fits(n, it.id)); cls(cell, 'moving', true);
    });
    const end = () => {
      if (!st) return; st = null; cls(cell, 'moving', false);
      if (next.x === it.x && next.y === it.y && next.w === it.w && next.h === it.h) return;
      if (!this.fits(next, it.id)) { this.place(cell, it); cls(cell, 'clash', false); this.x.say('No room there: it would cover another control'); return; }
      this.change(it.id, { x: next.x, y: next.y, w: next.w, h: next.h });
    };
    cover.addEventListener('pointerup', end); cover.addEventListener('pointercancel', () => { st = null; this.place(cell, it); });
    cover.addEventListener('focus', () => { if (this.pick !== it.id) { this.pick = it.id; this.surf.querySelectorAll('.cell').forEach(c => cls(c, 'picked', c === cell)); this.drawTray(); } });
  }
  private editKeys(e: KeyboardEvent) {
    const it = this.layout.items.find(i => i.id === this.pick);
    if (e.key === 'z') return this.undoEdit();
    if (!it) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return this.remove(it.id); }
    const d = ({ ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] } as Record<string, [number, number]>)[e.key];
    if (!d) return; e.preventDefault();
    const n = { ...it }; if (e.shiftKey) { n.w += d[0]; n.h += d[1]; } else { n.x += d[0]; n.y += d[1]; }
    const m = KINDS[it.type].min;
    if (n.x < 0 || n.y < 0 || n.w < m[0] || n.h < m[1] || n.x + n.w > 24 || n.y + n.h > 20 || !this.fits(n, it.id)) return this.x.say('No room that way');
    this.change(it.id, n); this.surf.querySelector<HTMLElement>(`[data-item="${it.id}"] .cover`)?.focus();
  }
  private remove(id: string) { this.pick = null; this.edit(items => items.filter(i => i.id !== id)); this.x.say('Removed. Undo brings it back'); }
  private undoEdit() { const p = this.past.pop(); if (!p) return this.x.say('Nothing to undo'); if (!p.some(l => l.id === this.cur)) this.cur = p[0].id; this.put(p); this.x.say('Undone'); }

  private add(type: BoardItemType) {
    const k = KINDS[type];
    // the first free spot at full size, then smaller
    for (const s of [1, 0.75, 0.55, 0]) {
      const w = Math.max(k.min[0], Math.round(k.w * s * 2) / 2), ht = Math.max(k.min[1], Math.round(k.h * s * 2) / 2);
      for (let y = 0; y <= 20 - ht; y += 0.5) for (let x = 0; x <= 24 - w; x += 0.5) if (this.fits({ x, y, w, h: ht }, '')) {
        const id = 'i' + Date.now().toString(36), it: BoardItem = { id, type, x, y, w, h: ht };
        if (type === 'fader') it.opt = { target: 'master' };
        if (type === 'label') it.opt = { text: 'My board' };
        this.pick = id; this.edit(items => [...items, it]); this.x.say(`${k.name} added`); return;
      }
    }
    this.x.say(`No room for ${k.name}. Make something smaller or remove it first`);
  }

  private drawTray() {
    this.tray.hidden = !this.editing; if (!this.editing) return;
    const it = this.layout.items.find(i => i.id === this.pick), kids: Node[] = [];
    if (it) {
      const k = KINDS[it.type], opt = (o: BoardItem['opt']) => this.change(it.id, { opt: { ...it.opt, ...o } });
      kids.push(h('h2', null, k.name), h('p', { class: 'note' }, k.hint));
      if (it.type === 'fader') kids.push(h('label', { class: 'fld' }, 'Controls', h('select', { onchange: (e: Event) => opt({ target: (e.target as HTMLSelectElement).value }) }, faderTargets(this.x).map(([v, l]) => h('option', { value: v, selected: v === (it.opt?.target ?? 'master') }, l)))));
      if (it.type === 'lanes') {
        const cur = it.opt?.lanes?.length ? it.opt.lanes : this.x.lanes.map(z => z.lane!);
        kids.push(h('div', { class: 'fld' }, 'Lanes', h('div', { class: 'caps' }, ...this.x.lanes.map(z => key(String(z.lane), () => { const n = cur.includes(z.lane!) ? cur.filter(v => v !== z.lane) : [...cur, z.lane!].sort((a, b) => a - b); if (n.length) opt({ lanes: n }); }, 'lanecap' + (cur.includes(z.lane!) ? ' on' : ''))))),
          h('label', { class: 'fld' }, 'Style', h('select', { onchange: (e: Event) => opt({ size: (e.target as HTMLSelectElement).value as 'full' }) }, h('option', { value: 'full', selected: it.opt?.size !== 'compact' }, 'Full strips with faders'), h('option', { value: 'compact', selected: it.opt?.size === 'compact' }, 'Small tiles'))));
      }
      if (it.type === 'keys') kids.push(h('label', { class: 'fld' }, 'How many', h('select', { onchange: (e: Event) => opt({ count: Number((e.target as HTMLSelectElement).value) }) }, [2, 4, 6, 8, 12, 16, 24].map(n => h('option', { value: String(n), selected: n === (it.opt?.count ?? 8) }, String(n))))),
        h('label', { class: 'fld' }, 'First key', h('select', { onchange: (e: Event) => opt({ from: Number((e.target as HTMLSelectElement).value) }) }, [0, 4, 8, 12, 16, 24, 32].map(n => h('option', { value: String(n), selected: n === (it.opt?.from ?? 0) }, String(n + 1))))));
      if (it.type === 'label') kids.push(h('label', { class: 'fld' }, 'Text', h('input', { type: 'text', value: it.opt?.text ?? '', maxlength: '80', onchange: (e: Event) => opt({ text: (e.target as HTMLInputElement).value }) })));
      kids.push(h('div', { class: 'keys' }, key('Remove', () => this.remove(it.id), 'red'), key('Back to the tray', () => { this.pick = null; this.draw(); })), h('p', { class: 'note' }, 'Arrow keys move it. Shift and arrows resize it. Delete removes it.'));
    } else {
      kids.push(h('h2', null, 'Add a control'), h('div', { class: 'bits' }, ...(Object.keys(KINDS) as BoardItemType[]).map(t => h('button', { type: 'button', class: 'bit', onclick: () => this.add(t) }, h('b', null, KINDS[t].name), h('span', null, KINDS[t].hint)))));
    }
    const L = this.layout, factory = defaultLayouts(this.x.rig).find(l => l.id === L.id);
    kids.push(h('h2', null, 'This board'), h('label', { class: 'fld' }, 'Name', h('input', { type: 'text', value: L.name, maxlength: '30', onchange: (e: Event) => this.commit(this.layouts.map(l => (l.id === L.id ? { ...l, name: (e.target as HTMLInputElement).value.trim() || l.name } : l))) })),
      h('div', { class: 'keys' }, key('Undo', () => this.undoEdit()), key('Duplicate', () => { const id = 'b-' + Date.now().toString(36); this.cur = id; this.commit([...this.layouts, { ...JSON.parse(JSON.stringify(L)), id, name: L.name + ' copy' }]); }),
        factory ? key('Original layout', () => this.commit(this.layouts.map(l => (l.id === L.id ? factory : l))), '', 'Put this board back the way it came') : null,
        key('Delete board', () => { if (this.layouts.length < 2) return this.x.say('This is the only board'); const n = this.layouts.filter(l => l.id !== L.id); this.cur = n[0].id; this.commit(n); this.x.say(`${L.name} deleted. Undo brings it back`); }, 'red'), key('Copy to / from a file', () => this.transfer())));
    this.tray.replaceChildren(...kids);
  }

  private newBoard() {
    const name = h('input', { type: 'text', maxlength: '30', placeholder: 'Birthday parties', id: 'boardName', 'aria-label': 'Name' });
    const from = h('select', { id: 'boardFrom', 'aria-label': 'Start from' }, h('option', { value: '' }, 'An empty board'), ...this.layouts.map(l => h('option', { value: l.id }, 'A copy of ' + l.name)));
    sheet('New board', [h('label', { class: 'fld' }, 'Name', name), h('label', { class: 'fld' }, 'Start from', from)], [{ label: 'Make it', c: 'go', go: () => { const id = 'b-' + Date.now().toString(36), src = this.layouts.find(l => l.id === from.value); this.cur = id; this.editing = true; this.pick = null; store.set('pidmx-board', id); this.commit([...this.layouts, { id, name: name.value.trim() || 'My board', items: src ? JSON.parse(JSON.stringify(src.items)) : [] }]); } }]);
    setTimeout(() => name.focus(), 50);
  }

  /** Boards, keys, colours and lane looks as text: move them between this page, the PC and the Pi. */
  private transfer() {
    const ta = h('textarea', { rows: '8', spellcheck: 'false', id: 'boardFile', 'aria-label': 'Board file' }); ta.value = JSON.stringify({ format: 'pidmx-boards', ...this.x.cfg });
    sheet('Move your boards', [h('p', { class: 'note' }, 'This is every board, memory key, party colour and lane state as text. Copy it and paste it into this same box in piDMX on another computer, then press Use this.'), ta],
      [{ label: 'Copy', go: () => { ta.select(); navigator.clipboard?.writeText(ta.value).then(() => this.x.say('Copied'), () => { document.execCommand('copy'); }); return false; } },
        { label: 'Use this', c: 'go', go: () => { try { const c = normalizeBoards(JSON.parse(ta.value)); if (!c?.layouts.length) throw new Error(); this.past.push(this.layouts); this.x.save(c); this.cur = c.layouts[0].id; this.draw(); this.x.say('Boards loaded'); } catch { this.x.say('That text is not a piDMX board file'); return false; } } }]);
  }
}
