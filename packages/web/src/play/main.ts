// Phone Play mode: runs the show, never sets it up (spec 6). One-handed, dark, big targets.

import '../style.css';
import { ANSWER_GROUPS, cueStatus, DAY_NAMES, formatTime, localParts, nextOccurrence, type Group, type LiveState, type PhoneFader, type PhonePad, type Show } from '@pidmx/core';
import { runBeatLights } from '../beat.js';
import { EngineClient } from '../client.js';
import { h, mount, toast } from '../ui.js';
import { masterStrip, strip, updateBoard } from '../board.js';

const client = new EngineClient('play');
const root = document.getElementById('app')!;
let page = 0;
/** built-in pages after the user's own: Modes and Music */
let special: 'modes' | 'music' | null = null;
let liveGroup: string | null = null;
const SWATCHES = ['#ffffff', '#ffd9a0', '#ff1a10', '#ff7a00', '#ffe000', '#00ff40', '#00e0ff', '#1f4dff', '#7a00ff', '#ff00c8', '#ff4f8b', '#5a00ff', '#00ffb0', '#a0ff00', '#ffb347', '#000000'];

client.on('toast', toast);
client.on('status', render);
client.on('show', render);
client.on('live', updateLive);
// "What is this light?" wizard: while it runs, the phone shows only its answer buttons and STOP (spec 4.4)
let wizKey = '';
client.on('wizard', () => {
  const w = client.wizard;
  const key = w ? `${w.phase}|${w.current}|${w.markers.length}` : '';
  if (key !== wizKey) { wizKey = key; render(); return; }
  const v = document.getElementById('wizVal'); if (v && w) v.textContent = String(w.value);
});

function render() {
  const show = client.show;
  if (client.needPin) return mount(root, pinScreen());
  if (client.wizard && client.connected) return mount(root, wizardScreen());
  if (!show) return mount(root, h('div', { class: 'play' }, h('header', null, h('b', null, 'piDMX')), h('main', null, h('p', { class: 'muted' }, client.connected ? 'Loading...' : 'Connecting to piDMX...'))));
  const pages = show.phone.pages;
  if (page > pages.length) page = 0;
  const hasModes = show.phone.showModes !== false && show.modes.length > 0;
  const hasMusic = show.phone.showMusic !== false;
  if ((special === 'modes' && !hasModes) || (special === 'music' && !hasMusic)) special = null;
  const board = !special && page === pages.length;   // the Board tab comes after the user's pages
  const pg = special || board ? undefined : pages[page];
  mount(root, h('div', { class: 'play' },
    h('header', null,
      h('b', { style: 'color:var(--accent)' }, 'piDMX'), h('span', { class: 'muted grow' }, show.name),
      h('a', { class: 'chip', href: './boards.html', style: 'text-decoration:none;color:inherit' }, 'Boards'),
      hasModes ? h('span', { id: 'modeChip', class: 'chip', onclick: () => { special = 'modes'; render(); } }, modeChipText(show)) : null,
      hasMusic ? h('span', { 'data-beatlight': '', title: 'Beat', style: 'width:12px;height:12px;border-radius:50%;background:var(--accent);opacity:.2' }) : null,
      h('span', { id: 'conn', class: 'dot ' + (client.connected ? 'ok' : 'bad'), title: client.connected ? 'Connected' : 'Offline' })),
    h('main', null,
      client.connected ? null : h('div', { class: 'offline' }, 'Reconnecting... the lights keep their last look.'),
      h('div', { class: 'pages' }, pages.map((p, i) => h('button', { class: !special && i === page ? 'on' : '', onclick: () => { page = i; special = null; render(); } }, p.name)),
        hasModes ? h('button', { class: special === 'modes' ? 'on' : '', onclick: () => { special = 'modes'; render(); } }, 'Modes') : null,
        hasMusic ? h('button', { class: special === 'music' ? 'on' : '', onclick: () => { special = 'music'; render(); } }, 'Music') : null,
        h('button', { class: board ? 'on' : '', onclick: () => { page = pages.length; special = null; render(); } }, 'Board')),
      special === 'modes' ? modesPage(show) : special === 'music' ? musicPage(show) : board ? boardPage(show) : [
        h('div', { class: 'pads' }, pg?.pads.map(p => padEl(show, p))),
        pg?.faders.length ? h('div', { class: 'faders' }, pg.faders.map(f => faderEl(show, f))) : null,
        liveControl(show)],
      h('button', { onclick: () => client.fire({ op: 'scenes.clear' }) }, 'All scenes off'),
    ),
    h('footer', null,
      h('button', { id: 'bo', class: 'blackout', onclick: () => client.fire({ op: 'blackout', on: !client.live?.blackout }) }, 'BLACKOUT'),
      h('button', {
        onpointerdown: (e: PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); client.fire({ op: 'flashAll', on: true }); },
        onpointerup: () => client.fire({ op: 'flashAll', on: false }), onpointercancel: () => client.fire({ op: 'flashAll', on: false }),
      }, 'FLASH ALL'),
      h('button', { onclick: () => client.fire({ op: 'overrides.clear' }) }, 'CLEAR LIVE'),
    )));
  updateLive();
}

/** Board: the control board's group faders and flash buttons, simplified for one hand. */
function boardPage(show: Show) {
  return h('div', { class: 'col' },
    h('p', { class: 'muted', style: 'margin:0;font-size:13px' }, 'Each fader brings that group up on top of the scenes. Hold Flash for full.'),
    h('div', { class: 'strips' }, masterStrip(client), show.groups.map(g => strip(client, show, 'group', g.id, { compact: true }))),
    h('button', { onclick: () => client.fire({ op: 'console.clear' }) }, 'Release board'));
}

function cueEl(show: Show, id: string) {
  const l = show.cueLists?.find(x => x.id === id);
  if (!l) return null;
  return h('div', { class: 'cuepad', 'data-cuelist': l.id, style: `--padc:${l.color ?? '#ffb347'}` },
    h('div', { class: 'row' }, h('b', { class: 'grow' }, l.name), h('span', { class: 'muted', 'data-q': 'follow' })),
    h('div', { class: 'muted', style: 'font-size:12px' }, 'Now'), h('div', { class: 'cue-now', 'data-q': 'now' }),
    h('div', { class: 'cue-bar' }, h('i', { 'data-q': 'bar' })),
    h('div', { class: 'muted', style: 'font-size:12px' }, 'Next'), h('div', { 'data-q': 'next' }),
    h('div', { class: 'row' },
      h('button', { onclick: () => client.fire({ op: 'cue.back', id: l.id }) }, 'BACK'),
      h('button', { class: 'go grow', 'data-q': 'go', onclick: () => client.fire({ op: 'cue.go', id: l.id }) }, 'GO')));
}

function updateCues() {
  const show = client.show; if (!show) return;
  root.querySelectorAll<HTMLElement>('[data-cuelist]').forEach(box => {
    const st = cueStatus(show, client.live, box.dataset.cuelist!, client.engineNow());
    const set = (k: string, t: string) => { const el = box.querySelector<HTMLElement>(`[data-q=${k}]`); if (el && el.textContent !== t) el.textContent = t; };
    set('now', st.current ? `${st.index + 1}. ${st.current.name}` : 'Not running');
    set('next', st.next ? `${st.nextIndex + 1}. ${st.next.name}` : 'End of the list');
    set('follow', st.followIn !== undefined ? `auto GO in ${Math.ceil(st.followIn)} s` : '');
    const bar = box.querySelector<HTMLElement>('[data-q=bar]'); if (bar) bar.style.width = `${Math.round(st.progress * 100)}%`;
    const go = box.querySelector<HTMLButtonElement>('[data-q=go]'); if (go) go.disabled = !st.next;
  });
}
setInterval(updateCues, 250);

function padEl(show: Show, p: PhonePad) {
  if (p.cueListId) return cueEl(show, p.cueListId);
  if (p.chaseId) {
    const c = show.chases.find(x => x.id === p.chaseId);
    if (!c) return null;
    let pressT = 0;
    return h('button', {
      class: 'pad', 'data-chase': c.id, style: `--padc:${c.color ?? '#ffb347'}`,
      onpointerdown: () => { pressT = Date.now(); },
      onclick: () => client.fire({ op: 'chase.toggle', id: c.id }),
      oncontextmenu: (e: Event) => { e.preventDefault(); client.fire({ op: 'chase.tap', id: c.id }); toast('Tap'); },
    }, h('i', { class: 'bar' }), c.name, h('div', { class: 'muted', style: 'font-size:12px;font-weight:400' }, 'chase'));
  }
  const s = show.scenes.find(x => x.id === p.sceneId);
  if (!s) return null;
  const common = { class: 'pad', 'data-scene': s.id, style: `--padc:${s.color ?? '#ffb347'}` };
  const label = [h('i', { class: 'bar' }), s.name, s.mode === 'flash' ? h('div', { class: 'muted', style: 'font-size:12px;font-weight:400' }, 'hold') : null];
  if (s.mode === 'flash') {
    return h('button', {
      ...common,
      onpointerdown: (e: PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); client.fire({ op: 'scene.flash', id: s.id, down: true }); },
      onpointerup: () => client.fire({ op: 'scene.flash', id: s.id, down: false }),
      onpointercancel: () => client.fire({ op: 'scene.flash', id: s.id, down: false }),
      oncontextmenu: (e: Event) => e.preventDefault(),
    }, ...label);
  }
  return h('button', { ...common, onclick: () => client.fire({ op: 'scene.toggle', id: s.id }) }, ...label);
}

function faderEl(show: Show, f: PhoneFader) {
  const g = f.groupId ? show.groups.find(x => x.id === f.groupId) : undefined;
  if (!f.master && !g) return null;
  const key = f.master ? 'master' : 'g:' + g!.id;
  const fill = h('div', { class: 'fill', style: g?.color ? `background:${g.color}` : '' });
  const out = h('output', null, '');
  const track = h('div', { class: 'track', 'data-fader': key }, fill);
  const setFrom = (e: PointerEvent) => {
    const r = track.getBoundingClientRect();
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    fill.style.height = v * 100 + '%'; out.textContent = Math.round(v * 100) + '%';
    if (f.master) client.fire({ op: 'master', value: v }); else client.fire({ op: 'group.level', id: g!.id, value: v });
  };
  let dragging = false;
  track.addEventListener('pointerdown', e => { dragging = true; track.setPointerCapture(e.pointerId); track.dataset.drag = '1'; setFrom(e); });
  track.addEventListener('pointermove', e => { if (dragging) setFrom(e); });
  const end = () => { dragging = false; delete track.dataset.drag; };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
  return h('div', { class: 'fader' }, out, track, h('label', null, f.master ? 'Master' : g!.name));
}

function liveControl(show: Show) {
  const groups = show.phone.liveGroups.map(id => show.groups.find(g => g.id === id)).filter((g): g is Group => !!g);
  if (!groups.length) return null;
  const sel = liveGroup && groups.some(g => g.id === liveGroup) ? liveGroup : null;
  const ov = sel ? client.live?.groupOverrides[sel] : undefined;
  return h('div', { class: 'card col' },
    h('h3', null, 'Live colour'),
    h('select', { onchange: (e: Event) => { liveGroup = (e.target as HTMLSelectElement).value || null; render(); } },
      h('option', { value: '' }, 'Pick lights...'), groups.map(g => h('option', { value: g.id, selected: g.id === sel }, g.name))),
    sel ? [
      h('div', { class: 'swatches' }, SWATCHES.map(c => h('button', { style: `background:${c}`, 'aria-label': c, onclick: () => client.fire({ op: 'group.override', id: sel, value: { color: c } }) }))),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Level'),
        h('input', { class: 'grow', type: 'range', min: 0, max: 100, value: Math.round((ov?.intensity ?? 1) * 100), oninput: (e: Event) => client.fire({ op: 'group.override', id: sel, value: { intensity: Number((e.target as HTMLInputElement).value) / 100 } }) })),
      h('div', { class: 'row' },
        h('button', { class: ov?.strobe ? 'on' : '', onclick: () => client.fire({ op: 'group.override', id: sel, value: { strobe: ov?.strobe ? 0 : 8 } }) }, ov?.strobe ? 'Strobe on' : 'Strobe'),
        h('button', { onclick: () => client.fire({ op: 'group.override', id: sel, value: null }) }, 'Clear these')),
    ] : null);
}

function updateLive() {
  const live: LiveState | null = client.live;
  if (!live) return;
  root.querySelectorAll<HTMLElement>('[data-scene]').forEach(el => el.classList.toggle('active', live.scenes.some(s => s.id === el.dataset.scene && s.off === undefined)));
  root.querySelectorAll<HTMLElement>('[data-chase]').forEach(el => el.classList.toggle('active', live.chases.some(c => c.id === el.dataset.chase)));
  document.getElementById('bo')?.classList.toggle('on', live.blackout);
  root.querySelectorAll<HTMLElement>('[data-fader]').forEach(track => {
    if (track.dataset.drag) return;
    const k = track.dataset.fader!;
    const v = k === 'master' ? live.master : live.groupLevels[k.slice(2)] ?? 1;
    (track.firstChild as HTMLElement).style.height = v * 100 + '%';
    (track.previousSibling as HTMLElement).textContent = Math.round(v * 100) + '%';
  });
  const mc = document.getElementById('modeChip'); if (mc && client.show) mc.textContent = modeChipText(client.show);
  root.querySelectorAll<HTMLElement>('[data-mode]').forEach(el => el.classList.toggle('active', live.mode?.id === el.dataset.mode));
  const ms = document.getElementById('modeStatus'); if (ms && client.show) ms.replaceChildren(...modeStatus(client.show));
  const hb = document.getElementById('holdBtn'); if (hb) { hb.classList.toggle('on', live.scheduleHold); hb.textContent = live.scheduleHold ? 'Holding this mode' : 'Hold this mode'; }
  const mu = live.music;
  const bpm = document.getElementById('mBpm'); if (bpm) bpm.textContent = mu.bpm ? mu.bpm.toFixed(0) : '--';
  const mon = document.getElementById('mOn'); if (mon) { mon.classList.toggle('on', mu.on); mon.textContent = mu.on ? 'Music sync ON' : 'Music sync OFF'; }
  const mp = document.getElementById('mPulse'); if (mp) { mp.classList.toggle('on', mu.pulse); mp.textContent = mu.pulse ? 'Pulse ON' : 'Pulse'; }
  const mst = document.getElementById('mStatus'); if (mst) mst.textContent = musicStatus();
  updateCues();
  updateBoard(root, client.show, live);
  const dot = document.getElementById('conn');
  if (dot) dot.className = 'dot ' + (client.connected ? 'ok' : 'bad');
}

// ---------- Modes page ----------

const engineNow = () => Date.now() + client.clockOffset;

function modeChipText(show: Show) {
  const m = show.modes.find(x => x.id === client.live?.mode?.id);
  return m ? m.name : 'Mode';
}

function modeStatus(show: Show): Node[] {
  const live = client.live, sch = show.schedule;
  const cur = show.modes.find(x => x.id === live?.mode?.id);
  const out: Node[] = [h('div', { style: 'font-size:18px' }, 'Now: ', h('b', { style: `color:${cur?.color ?? 'inherit'}` }, cur?.name ?? 'no mode'),
    live?.mode ? h('span', { class: 'muted', style: 'font-size:13px' }, live.mode.by === 'manual' ? ' (picked by hand)' : ' (schedule)') : null)];
  if (!sch.enabled) out.push(h('div', { class: 'muted' }, 'No schedule running.'));
  else if (live?.scheduleHold) out.push(h('div', { class: 'warn' }, 'Holding: the schedule will not change anything.'));
  else {
    const now = engineNow();
    const nx = nextOccurrence(sch, show.modes, now);
    const p = localParts(now, sch.timezone);
    if (nx) out.push(h('div', { class: 'muted' }, `Next: ${show.modes.find(m => m.id === nx.event.modeId)?.name} at ${formatTime(nx.minutes)}${nx.day === p.day && nx.at - now < 86_400_000 ? '' : ' ' + DAY_NAMES[nx.day]}`));
  }
  return out;
}

function modesPage(show: Show) {
  const sch = show.schedule, live = client.live;
  return [
    h('div', { id: 'modeStatus', class: 'card col', style: 'gap:4px' }, modeStatus(show)),
    h('div', { class: 'pads' }, show.modes.map(m => h('button', {
      class: 'pad' + (live?.mode?.id === m.id ? ' active' : ''), 'data-mode': m.id, style: `--padc:${m.color ?? '#ffb347'};min-height:96px;font-size:20px`,
      onclick: () => client.fire({ op: 'mode.apply', id: m.id }),
    }, h('i', { class: 'bar' }), m.name))),
    sch.enabled ? h('div', { class: 'row' },
      h('button', { id: 'holdBtn', class: 'grow' + (live?.scheduleHold ? ' on' : ''), style: 'min-height:48px', onclick: () => client.fire({ op: 'schedule.hold', on: !client.live?.scheduleHold }) }, live?.scheduleHold ? 'Holding this mode' : 'Hold this mode'),
      h('button', { class: 'grow', style: 'min-height:48px', onclick: () => client.fire({ op: 'schedule.resume' }) }, 'Back to schedule')) : null,
    h('p', { class: 'muted' }, sch.enabled ? 'A mode you pick stays until the next scheduled time. Hold keeps it until you press Back to schedule.' : 'Times are set on the PC (Modes & schedule).'),
  ];
}

// ---------- Music page ----------

function musicStatus() {
  const m = client.live?.music; if (!m) return '';
  if (!m.on) return 'Off: chases use their own timing.';
  if (m.source === 'tap') return m.bpm ? 'Following your taps.' : 'Tap the beat 4 times.';
  return m.status || (m.source === 'mic' ? 'Listening on the piDMX computer...' : 'Listening on the PC...');
}

function musicPage(show: Show) {
  const m = client.live?.music;
  const beatChases = show.chases.filter(c => c.sync === 'beat');
  return [
    h('div', { class: 'card row', style: 'gap:16px' },
      h('div', { 'data-beatlight': '', style: 'width:56px;height:56px;border-radius:50%;background:var(--accent);opacity:.2;box-shadow:0 0 24px var(--accent)' }),
      h('div', { class: 'grow' }, h('div', { id: 'mBpm', style: 'font:600 40px var(--mono);color:var(--accent)' }, m?.bpm ? m.bpm.toFixed(0) : '--'), h('div', { class: 'muted' }, 'BPM')),
      h('button', { id: 'mOn', class: m?.on ? 'on' : '', style: 'min-height:52px', onclick: () => client.fire({ op: 'music.set', on: !client.live?.music.on }) }, m?.on ? 'Music sync ON' : 'Music sync OFF')),
    h('div', { id: 'mStatus', class: 'muted' }, musicStatus()),
    h('button', { class: 'primary', style: 'min-height:110px;font-size:28px;font-weight:700', onpointerdown: (e: PointerEvent) => { e.preventDefault(); client.fire({ op: 'music.tap' }); } }, 'TAP'),
    h('div', { class: 'row' },
      h('button', { class: 'grow', style: 'min-height:48px', onclick: () => client.fire({ op: 'music.resync' }) }, 'Beat 1 now'),
      h('button', { style: 'min-height:48px', onclick: () => client.fire({ op: 'music.scale', factor: 0.5 }) }, 'Half'),
      h('button', { style: 'min-height:48px', onclick: () => client.fire({ op: 'music.scale', factor: 2 }) }, 'Double'),
      h('button', { id: 'mPulse', class: m?.pulse ? 'on' : '', style: 'min-height:48px', onclick: () => client.fire({ op: 'music.set', pulse: !client.live?.music.pulse }) }, m?.pulse ? 'Pulse ON' : 'Pulse')),
    beatChases.length ? h('h3', { style: 'margin:0' }, 'Chases on the beat') : null,
    beatChases.length ? h('div', { class: 'pads' }, beatChases.map(c => h('button', { class: 'pad', 'data-chase': c.id, style: `--padc:${c.color ?? '#ffb347'}`, onclick: () => client.fire({ op: 'chase.toggle', id: c.id }) }, h('i', { class: 'bar' }), c.name))) : null,
  ];
}

function wizardScreen() {
  const w = client.wizard!;
  const btn = (label: string, op: () => void, cls = '') => h('button', { class: cls, style: 'min-height:56px;font-size:16px', onclick: op }, label);
  let body: Node[] = [];
  if (w.phase === 'channel') body = [
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Value'), h('b', { id: 'wizVal', style: 'font:600 32px var(--mono);color:var(--accent)' }, String(w.value)), h('span', { class: 'grow' }), btn('Replay', () => client.fire({ op: 'wizard.replay' }))),
    ...ANSWER_GROUPS.map(g => h('div', { class: 'col', style: 'gap:6px' }, h('h3', { style: 'margin:0' }, g.group),
      h('div', { class: 'pads' }, g.answers.filter(a => a.a !== 'other').map(a => h('button', { class: 'pad', style: 'min-height:56px;font-size:15px', onclick: () => client.fire({ op: 'wizard.answer', answer: a.a }) }, a.label))))),
  ];
  else if (w.phase === 'ranges') body = [
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Value'), h('b', { id: 'wizVal', style: 'font:600 32px var(--mono);color:var(--accent)' }, String(w.value))),
    btn('Changed!', () => client.fire({ op: 'wizard.mark', label: '' }), 'primary'),
    h('p', { class: 'muted' }, 'Name each change on the PC afterwards.'),
    btn('Done with this channel', () => client.fire({ op: 'wizard.finishRanges' })),
  ];
  else if (w.phase === 'recover') body = [btn('Light is back', () => client.fire({ op: 'wizard.lightBack' }), 'primary')];
  else if (w.phase === 'stopped') body = [btn('Carry on', () => client.fire({ op: 'wizard.resume' }), 'primary')];
  else body = [h('p', { class: 'muted' }, 'Finish on the PC.')];
  return h('div', { class: 'play' },
    h('header', null, h('b', { style: 'color:var(--accent)' }, 'piDMX'), h('span', { class: 'muted grow' }, 'What is this light?')),
    h('main', null, h('p', { style: 'font-size:18px;margin:0' }, w.prompt), ...body),
    h('footer', { style: 'grid-template-columns:1fr' }, h('button', { class: 'stop', style: 'min-height:60px;font-size:18px', onclick: () => client.fire({ op: 'wizard.stop' }) }, 'STOP')));
}

function pinScreen() {
  const input = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: 'PIN', style: 'font-size:24px;text-align:center' });
  return h('div', { class: 'play' }, h('header', null, h('b', null, 'piDMX')),
    h('main', { style: 'justify-content:center' }, h('h2', null, 'Enter the PIN'), input,
      h('button', { class: 'primary', style: 'min-height:52px', onclick: () => client.setPin(input.value) }, 'Unlock')));
}

render();
runBeatLights(client);
// keep "Next: ..." current
setInterval(() => { const ms = document.getElementById('modeStatus'); if (ms && client.show) ms.replaceChildren(...modeStatus(client.show)); }, 30_000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
