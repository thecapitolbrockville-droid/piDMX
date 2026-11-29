// Modes & schedule tab (PC): define Open / Closed / Party modes and when they switch on.

import {
  DAY_NAMES, describeDays, formatTime, lastOccurrence, localParts, nextOccurrence, parseTime, validTimeZone, weekPlan,
  type LightMode, type ScheduleEvent, type ScheduleSettings,
} from '@pidmx/core';
import { h, uid } from '../ui.js';
import { client, run, setShow, show } from './state.js';

const ZONES = ['America/Toronto', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Edmonton', 'America/Vancouver', 'America/Los_Angeles', 'America/Halifax', 'America/St_Johns', 'America/Winnipeg', 'America/Regina', 'Europe/London', 'UTC'];

const engineNow = () => Date.now() + client.clockOffset;

export function scheduleTab(): Node {
  return h('div', { class: 'split' }, h('div', { class: 'col' }, modesCard()), h('div', { class: 'col' }, scheduleCard(), weekCard(), skipCard()));
}

// ---------- modes ----------

function modesCard() {
  const s = show();
  const saveAll = (modes: LightMode[]) => setShow('modes', modes);
  return h('div', { class: 'col' },
    h('div', { class: 'card col' },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Modes (${s.modes.length})`),
        h('button', { class: 'primary', onclick: () => saveAll([...s.modes, { id: uid('m-'), name: `Mode ${s.modes.length + 1}`, color: '#5cc8ff', scenes: [], chases: [], clearOthers: true, music: 'leave' }]) }, '+ New mode'),
        h('button', { title: 'Makes a mode from the scenes and chases that are on right now', onclick: () => fromNow() }, 'From what is on now')),
      h('p', { class: 'muted' }, 'A mode is a look for the whole venue, like Open, Party or Closed. Switch modes from the phone, or let the schedule do it.')),
    s.modes.map(m => modeEditor(m)));
}

function fromNow() {
  const s = show(), live = client.live;
  const scenes = (live?.scenes ?? []).filter(x => x.off === undefined).map(x => x.id);
  const chases = (live?.chases ?? []).map(x => x.id);
  setShow('modes', [...s.modes, { id: uid('m-'), name: `Mode ${s.modes.length + 1}`, color: '#5cc8ff', scenes, chases, clearOthers: true, master: live?.master, music: live?.music.on ? 'on' : 'off' }]);
}

function modeEditor(m: LightMode) {
  const s = show();
  const save = (patch: Partial<LightMode>) => setShow('modes', s.modes.map(x => (x.id === m.id ? { ...x, ...patch } : x)));
  const isCur = client.live?.mode?.id === m.id;
  const chip = (on: boolean, label: string, toggle: () => void, color?: string) =>
    h('span', { class: 'chip' + (on ? ' on' : ''), onclick: toggle }, color ? h('span', { class: 'swatch', style: `background:${color}` }) : null, label);
  return h('div', { class: 'card col', 'data-mode': m.id, style: isCur ? 'border-color:var(--accent)' : '' },
    h('div', { class: 'row' },
      h('input', { type: 'color', value: m.color ?? '#5cc8ff', onchange: (e: Event) => save({ color: (e.target as HTMLInputElement).value }) }),
      h('input', { class: 'grow', value: m.name, onchange: (e: Event) => save({ name: (e.target as HTMLInputElement).value }) }),
      h('button', { class: 'primary', onclick: () => run(client.cmd({ op: 'mode.apply', id: m.id }), `Switched to ${m.name}`) }, 'Switch to it now'),
      h('button', { class: 'danger', onclick: () => { if (confirm(`Delete mode ${m.name}? Schedule entries for it are removed too.`)) { setShow('modes', s.modes.filter(x => x.id !== m.id)); setShow('schedule', { ...s.schedule, events: s.schedule.events.filter(e => e.modeId !== m.id) }); } } }, 'Delete')),
    h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:70px' }, 'Scenes'),
      s.scenes.filter(x => x.mode !== 'flash').map(sc => chip(m.scenes.includes(sc.id), sc.name, () => save({ scenes: m.scenes.includes(sc.id) ? m.scenes.filter(x => x !== sc.id) : [...m.scenes, sc.id] }), sc.color))),
    h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:70px' }, 'Chases'),
      s.chases.length ? s.chases.map(c => chip(m.chases.includes(c.id), c.name + (c.sync === 'beat' ? ' (beat)' : ''), () => save({ chases: m.chases.includes(c.id) ? m.chases.filter(x => x !== c.id) : [...m.chases, c.id] }), c.color)) : h('span', { class: 'muted' }, 'none yet')),
    h('div', { class: 'row' },
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: m.clearOthers, onchange: (e: Event) => save({ clearOthers: (e.target as HTMLInputElement).checked }) }), 'Turn everything else off first'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!m.blackout, onchange: (e: Event) => save({ blackout: (e.target as HTMLInputElement).checked }) }), 'Blackout')),
    h('div', { class: 'row' },
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: m.master !== undefined, onchange: (e: Event) => save({ master: (e.target as HTMLInputElement).checked ? 1 : undefined }) }), 'Set master to'),
      m.master !== undefined ? [h('input', { type: 'range', min: 0, max: 100, value: Math.round(m.master * 100), onchange: (e: Event) => save({ master: Number((e.target as HTMLInputElement).value) / 100 }) }), h('span', { class: 'mono' }, Math.round(m.master * 100) + '%')] : null,
      h('span', { class: 'grow' }),
      h('span', { class: 'muted' }, 'Music sync'),
      h('select', { onchange: (e: Event) => save({ music: (e.target as HTMLSelectElement).value as LightMode['music'] }) },
        [['leave', 'Leave as is'], ['on', 'Turn on'], ['off', 'Turn off']].map(([v, l]) => h('option', { value: v, selected: (m.music ?? 'leave') === v }, l)))));
}

// ---------- schedule ----------

function scheduleCard() {
  const s = show(), sch = s.schedule;
  const save = (patch: Partial<ScheduleSettings>) => setShow('schedule', { ...sch, ...patch });
  const saveEv = (id: string, patch: Partial<ScheduleEvent>) => save({ events: sch.events.map(e => (e.id === id ? { ...e, ...patch } : e)) });
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tzIn = h('input', { list: 'tzlist', value: sch.timezone, style: 'width:200px', onchange: () => { if (validTimeZone(tzIn.value)) save({ timezone: tzIn.value }); else { tzIn.value = sch.timezone; alert('That is not a time zone name. Try America/Toronto.'); } } });
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Schedule'),
      h('button', { class: sch.enabled ? 'primary' : '', onclick: () => save({ enabled: !sch.enabled }) }, sch.enabled ? 'Schedule is ON' : 'Schedule is OFF')),
    h('p', { class: 'muted' }, 'At each time below, piDMX switches the venue to that mode by itself. Anyone can still change things on the phone: the next scheduled time takes over again, unless Hold is on.'),
    h('div', { 'data-sched': 'now', class: 'col', style: 'gap:2px' }, nowLines()),
    h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Time zone'), tzIn,
      h('datalist', { id: 'tzlist' }, [...new Set([browserTz, ...ZONES])].map(z => h('option', { value: z }))),
      browserTz !== sch.timezone ? h('button', { onclick: () => save({ timezone: browserTz }) }, `Use ${browserTz}`) : null),
    s.modes.length ? null : h('p', { class: 'warn' }, 'Make a mode first (left).'),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'On'), h('th', null, 'Time'), h('th', null, 'Days'), h('th', null, 'Switch to'), h('th', null, ''))),
      h('tbody', null, [...sch.events].sort((a, b) => parseTime(a.time) - parseTime(b.time)).map(e => h('tr', { style: e.enabled ? '' : 'opacity:.5' },
        h('td', null, h('input', { type: 'checkbox', checked: e.enabled, onchange: (ev: Event) => saveEv(e.id, { enabled: (ev.target as HTMLInputElement).checked }) })),
        h('td', null, h('input', { type: 'time', value: e.time, onchange: (ev: Event) => { const v = (ev.target as HTMLInputElement).value; if (parseTime(v) >= 0) saveEv(e.id, { time: v }); } })),
        h('td', null, h('div', { class: 'row', style: 'gap:3px;flex-wrap:nowrap' }, DAY_NAMES.map((d, i) => h('span', {
          class: 'chip' + (e.days.includes(i) ? ' on' : ''), style: 'padding:2px 6px;font-size:12px', title: d,
          onclick: () => saveEv(e.id, { days: e.days.includes(i) ? e.days.filter(x => x !== i) : [...e.days, i].sort() }),
        }, d.slice(0, 2)))), h('div', { class: 'muted', style: 'font-size:11px' }, e.days.length ? describeDays(e.days) : 'No days picked')),
        h('td', null, h('select', { onchange: (ev: Event) => saveEv(e.id, { modeId: (ev.target as HTMLSelectElement).value }) },
          s.modes.map(m => h('option', { value: m.id, selected: m.id === e.modeId }, m.name)))),
        h('td', null, h('button', { onclick: () => save({ events: sch.events.filter(x => x.id !== e.id) }) }, 'Remove')))))),
    h('div', { class: 'row' },
      h('button', { disabled: !s.modes.length, onclick: () => save({ events: [...sch.events, { id: uid('e-'), modeId: s.modes[0].id, days: [0, 1, 2, 3, 4, 5, 6], time: '12:00', enabled: true }] }) }, '+ Add a time'),
      h('span', { class: 'grow' }),
      h('button', { 'data-sched': 'hold', class: client.live?.scheduleHold ? 'on' : '', onclick: () => client.fire({ op: 'schedule.hold', on: !client.live?.scheduleHold }) }, client.live?.scheduleHold ? 'Hold is on' : 'Hold'),
      h('button', { disabled: !sch.enabled, onclick: () => run(client.cmd({ op: 'schedule.resume' }), 'Back on schedule') }, 'Back to schedule')));
}

function nowLines(): Node[] {
  const s = show(), sch = s.schedule, now = engineNow();
  const p = localParts(now, sch.timezone);
  const cur = client.live?.mode, curMode = cur ? s.modes.find(m => m.id === cur.id) : undefined;
  const nx = sch.enabled && !client.live?.scheduleHold ? nextOccurrence(sch, s.modes, now) : null;
  const nxMode = nx ? s.modes.find(m => m.id === nx.event.modeId) : undefined;
  const sys = client.info?.systemTimeZone;
  const lines: Node[] = [
    h('div', null, h('span', { class: 'muted' }, 'piDMX clock: '), h('b', null, `${DAY_NAMES[p.day]} ${formatTime(p.minutes)}`), h('span', { class: 'muted' }, ` (${sch.timezone})`),
      sys && sys !== sch.timezone ? h('span', { class: 'muted' }, ` · the computer itself is set to ${sys}, that's fine`) : null),
    h('div', null, h('span', { class: 'muted' }, 'Now: '), curMode ? h('b', { style: `color:${curMode.color ?? 'inherit'}` }, curMode.name) : h('span', null, 'no mode yet'),
      cur ? h('span', { class: 'muted' }, ` · ${cur.by === 'manual' ? 'picked by hand' : cur.by === 'startup' ? 'set at start-up' : 'by the schedule'} at ${formatTime(localParts(cur.since, sch.timezone).minutes)}`) : null),
  ];
  if (!sch.enabled) lines.push(h('div', { class: 'muted' }, 'The schedule is off: nothing switches by itself.'));
  else if (client.live?.scheduleHold) lines.push(h('div', { class: 'warn' }, 'Hold is on: the schedule is waiting until you press Back to schedule.'));
  else if (nx) lines.push(h('div', null, h('span', { class: 'muted' }, 'Next: '), h('b', null, nxMode?.name ?? '?'), ` at ${formatTime(nx.minutes)} ${nx.day === p.day && nx.at - now < 86_400_000 ? 'today' : DAY_NAMES[nx.day]}`));
  const last = sch.enabled ? lastOccurrence(sch, s.modes, now) : null;
  if (last && cur?.id !== last.event.modeId && !client.live?.scheduleHold) lines.push(h('div', { class: 'muted' }, `The schedule says ${s.modes.find(m => m.id === last.event.modeId)?.name} right now (since ${formatTime(last.minutes)}).`));
  return lines;
}

function weekCard() {
  const s = show(), sch = s.schedule;
  const week = weekPlan(sch, s.modes);
  const color = (id: string) => s.modes.find(m => m.id === id)?.color ?? '#555';
  const p = localParts(engineNow(), sch.timezone);
  return h('div', { class: 'card col' },
    h('h3', null, 'The week at a glance'),
    h('div', { class: 'col', style: 'gap:3px' },
      week.map((segs, d) => h('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
        h('span', { class: 'muted', style: 'width:34px' }, DAY_NAMES[d]),
        h('div', { style: 'position:relative;flex:1;height:18px;background:var(--bg);border:1px solid var(--line);border-radius:4px;overflow:hidden' },
          segs.map(x => h('div', { title: `${s.modes.find(m => m.id === x.modeId)?.name}: ${formatTime(x.from)} to ${formatTime(x.to % 1440)}`, style: `position:absolute;top:0;bottom:0;left:${(x.from / 1440) * 100}%;width:${((x.to - x.from) / 1440) * 100}%;background:${color(x.modeId)};opacity:.85` })),
          d === p.day ? h('div', { style: `position:absolute;top:0;bottom:0;left:${(p.minutes / 1440) * 100}%;width:2px;background:#fff` }) : null)))),
    h('div', { class: 'row muted', style: 'font-size:11px;justify-content:space-between;padding-left:40px' }, ['12 AM', '6 AM', '12 PM', '6 PM', '12 AM'].map(t => h('span', null, t))),
    h('div', { class: 'row' }, s.modes.map(m => h('span', { class: 'row', style: 'gap:4px' }, h('span', { class: 'swatch', style: `background:${m.color ?? '#555'}` }), m.name))),
    sch.events.some(e => e.enabled) ? null : h('p', { class: 'muted' }, 'Add some times to see the week.'));
}

function skipCard() {
  const s = show(), sch = s.schedule;
  const date = h('input', { type: 'date' });
  return h('div', { class: 'card col' },
    h('h3', null, 'Days off'),
    h('p', { class: 'muted' }, 'On these dates the schedule does nothing (holidays, private events).'),
    h('div', { class: 'row' }, [...sch.skipDates].sort().map(d => h('span', { class: 'chip on', title: 'Remove', onclick: () => setShow('schedule', { ...sch, skipDates: sch.skipDates.filter(x => x !== d) }) }, d, ' ×'))),
    h('div', { class: 'row' }, date, h('button', { onclick: () => { if (date.value && !sch.skipDates.includes(date.value)) setShow('schedule', { ...sch, skipDates: [...sch.skipDates, date.value] }); } }, 'Add day off')));
}

/** Called on live updates and every few seconds so the clock and "Now" lines stay current. */
export function updateScheduleLive(root: HTMLElement) {
  const el = root.querySelector<HTMLElement>('[data-sched=now]');
  if (el) el.replaceChildren(...nowLines());
  const hold = root.querySelector<HTMLElement>('[data-sched=hold]');
  if (hold) { hold.className = client.live?.scheduleHold ? 'on' : ''; hold.textContent = client.live?.scheduleHold ? 'Hold is on' : 'Hold'; }
  const cur = client.live?.mode?.id;
  root.querySelectorAll<HTMLElement>('[data-mode]').forEach(c => { c.style.borderColor = c.dataset.mode === cur ? 'var(--accent)' : ''; });
}
