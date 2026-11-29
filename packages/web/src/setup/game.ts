// Game lighting tab: which lights belong to each lane, what each scoring event does,
// a test panel to fire events by hand, the live event log, and how to connect a scoring system.

import {
  defaultGameRules, describeRule, EFFECT_KINDS, GAME_EVENTS, LANE_PARTS, lanesFromPatch,
  type EffectKind, type GameConfig, type GameLane, type GameLogEntry, type GameRule, type LanePart,
} from '@pidmx/core';
import { h, modal, toast, uid } from '../ui.js';
import { field } from './patch.js';
import { client, run, setShow, show } from './state.js';

let testLane = 1;
let testScore = '';

const game = (): GameConfig => show().game;
const saveGame = (patch: Partial<GameConfig>) => setShow('game', { ...game(), ...patch });
const eventLabel = (type: string) => GAME_EVENTS.find(e => e.type === type)?.label ?? type;

export function gameTab(): Node {
  const g = game();
  return h('div', { class: 'split' },
    h('div', { class: 'col' }, introCard(g), testCard(g), logCard()),
    h('div', { class: 'col' }, rulesCard(g), lanesCard(g), connectCard(g)));
}

function introCard(g: GameConfig) {
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Game lighting'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: g.enabled, onchange: (e: Event) => saveGame({ enabled: (e.target as HTMLInputElement).checked }) }), 'On'),
      h('button', { onclick: () => run(client.cmd({ op: 'game.clear' }), 'All game effects cleared') }, 'Clear all effects')),
    h('p', { class: 'muted' },
      'Your scoring or booking system tells piDMX what just happened ("bullseye on lane 3", "lane 5 booking started"), and piDMX answers with the lights: ',
      'a quick flash on that lane, a rainbow for the winner, or warm light that stays on while the lane is booked. ',
      'Flashes sit on top of whatever scene is running and then hand the lights back. The grand master and Blackout still win.'));
}

// ---------- test panel ----------

const TEST_BUTTONS = ['session_start', 'game_start', 'bullseye', 'killshot', 'throw', 'drop', 'miss', 'perfect_round', 'winner', 'game_end', 'session_end'];

function testCard(g: GameConfig) {
  const lanes = g.lanes.map(l => l.lane);
  if (testLane && !lanes.includes(testLane)) testLane = lanes[0] ?? 0;
  const fire = (type: string) => {
    const score = testScore.trim() === '' ? undefined : Number(testScore);
    run(client.cmd({ op: 'game.event', event: { type, lane: testLane || undefined, score, source: 'test panel' } }));
  };
  const custom = h('input', { placeholder: 'other event, e.g. happy_hour', style: 'width:200px' });
  return h('div', { class: 'card col' },
    h('h2', null, 'Test panel'),
    h('p', { class: 'muted' }, 'Fire an event by hand, exactly as if the scoring system sent it. Use it to check each lane and each effect.'),
    h('div', { class: 'row' },
      h('span', { class: 'muted' }, 'Lane'),
      h('select', { onchange: (e: Event) => { testLane = Number((e.target as HTMLSelectElement).value); } },
        lanes.map(n => h('option', { value: n, selected: n === testLane }, `Lane ${n}`)),
        h('option', { value: 0, selected: testLane === 0 }, 'Whole venue (every lane)')),
      h('span', { class: 'muted' }, 'Score'),
      h('input', { type: 'number', style: 'width:70px', placeholder: 'none', value: testScore, oninput: (e: Event) => { testScore = (e.target as HTMLInputElement).value; } })),
    h('div', { class: 'wizard-answers' }, TEST_BUTTONS.map(t => h('button', { onclick: () => fire(t) }, eventLabel(t)))),
    h('div', { class: 'row' }, custom, h('button', { onclick: () => { if (custom.value.trim()) fire(custom.value.trim()); } }, 'Send'),
      h('span', { class: 'grow' }),
      h('button', { onclick: () => run(client.cmd({ op: 'game.clear', lane: testLane || undefined }), testLane ? `Lane ${testLane} cleared` : 'Cleared') }, testLane ? `Clear lane ${testLane}` : 'Clear all')));
}

// ---------- event log ----------

function logCard() {
  const box = h('div', { 'data-game-log': '' });
  fillLog(box);
  return h('div', { class: 'card col' }, h('h2', null, 'Event log'), h('p', { class: 'muted' }, 'The last events piDMX received, newest first, and what it did with each one.'), box);
}

function fillLog(box: HTMLElement) {
  const log = [...client.gameLog].reverse().slice(0, 30);
  box.replaceChildren(log.length ? h('table', null, h('tbody', null, log.map(logRow))) : h('p', { class: 'muted' }, 'Nothing yet. Press a button in the test panel.'));
}

function logRow(e: GameLogEntry) {
  const t = new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const ev = e.event;
  return h('tr', null,
    h('td', { class: 'mono muted' }, t),
    h('td', null, h('b', null, eventLabel(ev.type)), ev.lane ? ` · lane ${ev.lane}` : ' · venue', ev.score !== undefined ? ` · ${ev.score} pts` : '', ev.player ? ` · ${ev.player}` : '',
      h('div', { class: 'muted', style: 'font-size:12px' }, ev.source ?? '')),
    h('td', null, e.note ? h('span', { class: 'warn' }, e.note) : null,
      e.did.length ? e.did.map(d => h('div', null, d)) : (!e.note ? h('span', { class: 'muted' }, 'No rule for this event.') : null)));
}

export function updateGame(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-game-log]');
  if (box) fillLog(box);
}

// ---------- rules ----------

function rulesCard(g: GameConfig) {
  const s = show();
  const save = (rules: GameRule[]) => saveGame({ rules });
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `What each event does (${g.rules.length})`),
      h('button', { class: 'primary', onclick: () => ruleDialog() }, '+ New rule')),
    h('table', null, h('tbody', null, g.rules.map((r, i) => h('tr', null,
      h('td', null, h('input', { type: 'checkbox', checked: r.enabled, title: 'On / off', onchange: (e: Event) => save(g.rules.map(x => (x.id === r.id ? { ...x, enabled: (e.target as HTMLInputElement).checked } : x))) })),
      h('td', null, swatch(r), ' ', h('span', { class: r.enabled ? '' : 'muted' }, describeRule(r, s.groups, s.scenes, s.chases))),
      h('td', { style: 'white-space:nowrap' },
        h('button', { title: 'Try it on the test lane', onclick: () => run(client.cmd({ op: 'game.event', event: { type: r.event, lane: (r.lanes === 'all' ? testLane : r.lanes[0]) || undefined, score: r.minScore, source: 'test panel' } })) }, 'Try'),
        h('button', { onclick: () => ruleDialog(r) }, 'Edit'),
        h('button', { disabled: i === 0, onclick: () => { const n = [...g.rules]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; save(n); } }, '↑')))))),
    h('p', { class: 'muted' }, 'Several rules can answer the same event. When two effects land on the same light, the newest wins; a held colour comes back when a flash ends.'),
    h('div', { class: 'row end' }, h('button', { onclick: () => { if (confirm('Replace all rules with the suggested axe-venue rules?')) save(defaultGameRules()); } }, 'Reset to suggested rules')));
}

function swatch(r: GameRule) {
  const e = r.effect;
  const bg = e.kind === 'rainbow' ? 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f)' : e.kind === 'release' ? 'transparent' :
    e.kind === 'scene' ? (show().scenes.find(x => x.id === e.sceneId)?.color ?? '#555') : e.kind === 'chase' ? (show().chases.find(x => x.id === e.chaseId)?.color ?? '#555') : (e.color ?? '#fff');
  return h('span', { class: 'swatch', style: `background:${bg}` });
}

function ruleDialog(existing?: GameRule) {
  const s = show(), g = game();
  const r: GameRule = existing ? structuredClone(existing) : { id: uid('gr-'), enabled: true, event: 'bullseye', lanes: 'all', parts: ['target'], effect: { kind: 'flash', color: '#00ff40', duration: 1.5, count: 3, level: 1 } };
  const known = GAME_EVENTS.some(e => e.type === r.event);
  const evSel = h('select', null, GAME_EVENTS.map(e => h('option', { value: e.type, selected: e.type === r.event }, e.label)), h('option', { value: '', selected: !known }, 'Other (type it)...'));
  const evOther = h('input', { value: known ? '' : r.event, placeholder: 'event name, e.g. happy_hour', hidden: known });
  const evHint = h('div', { class: 'muted', style: 'font-size:12px' }, GAME_EVENTS.find(e => e.type === r.event)?.hint ?? 'Any event name your system sends.');
  evSel.onchange = () => { evOther.hidden = evSel.value !== ''; evHint.textContent = GAME_EVENTS.find(e => e.type === evSel.value)?.hint ?? 'Any event name your system sends.'; };

  const lanesIn = h('input', { value: r.lanes === 'all' ? '' : r.lanes.join(', '), placeholder: 'every lane (or e.g. 1, 2, 5)' });
  const target = h('select', null, h('option', { value: '', selected: !r.groupId }, 'Lights of the lane the event is for'),
    s.groups.map(x => h('option', { value: x.id, selected: x.id === r.groupId }, `Group: ${x.name}`)));
  const parts = new Set<LanePart>(r.parts);
  const partChips = h('div', { class: 'row' }, LANE_PARTS.map(p => {
    const chip = h('span', { class: 'chip' + (parts.has(p.id) ? ' on' : ''), onclick: () => { parts.has(p.id) ? parts.delete(p.id) : parts.add(p.id); chip.classList.toggle('on', parts.has(p.id)); } }, p.label);
    return chip;
  }));
  target.onchange = () => { partChips.hidden = !!target.value; };
  partChips.hidden = !!r.groupId;
  const minScore = h('input', { type: 'number', style: 'width:80px', value: r.minScore ?? '', placeholder: 'any' });

  const e = r.effect;
  const kind = h('select', null, EFFECT_KINDS.map(k => h('option', { value: k.id, selected: k.id === e.kind }, k.label)));
  const kindHint = h('div', { class: 'muted', style: 'font-size:12px' });
  const color = h('input', { type: 'color', value: e.color ?? '#ffffff' });
  const color2on = h('input', { type: 'checkbox', checked: !!e.color2 });
  const color2 = h('input', { type: 'color', value: e.color2 ?? '#ffffff' });
  const duration = h('input', { type: 'number', min: 0, step: 0.1, style: 'width:80px', value: e.duration });
  const count = h('input', { type: 'number', min: 1, step: 1, style: 'width:80px', value: e.count ?? 3 });
  const level = h('input', { type: 'range', min: 0, max: 100, value: Math.round((e.level ?? 1) * 100) });
  const fade = h('input', { type: 'number', min: 0, step: 0.1, style: 'width:80px', value: e.fade ?? 0 });
  const scene = h('select', null, s.scenes.map(x => h('option', { value: x.id, selected: x.id === e.sceneId }, x.name)));
  const chase = h('select', null, s.chases.map(x => h('option', { value: x.id, selected: x.id === e.chaseId }, x.name)));
  const rows = {
    color: field('Colour', color), color2: field('Between flashes', h('span', { class: 'row' }, color2on, 'show', color2, h('span', { class: 'muted' }, '(off = dark)'))),
    duration: field('How long (s)', h('span', { class: 'row' }, duration, h('span', { class: 'muted', 'data-dur-hint': '' }))),
    count: field('How many times', count), level: field('Brightness', level), fade: field('Fade in (s)', fade), scene: field('Scene', scene), chase: field('Chase', chase),
  };
  const show_ = (k: EffectKind) => {
    const want: Record<keyof typeof rows, boolean> = {
      color: ['flash', 'pulse', 'strobe', 'hold'].includes(k), color2: k === 'flash' || k === 'strobe', duration: k !== 'release',
      count: ['flash', 'pulse', 'strobe', 'rainbow'].includes(k), level: ['flash', 'pulse', 'strobe', 'rainbow', 'hold'].includes(k), fade: k === 'hold', scene: k === 'scene', chase: k === 'chase',
    };
    for (const [name, el] of Object.entries(rows)) (el as HTMLElement).hidden = !want[name as keyof typeof rows];
    kindHint.textContent = EFFECT_KINDS.find(x => x.id === k)?.hint ?? '';
    const dh = rows.duration.querySelector('[data-dur-hint]');
    if (dh) dh.textContent = ['hold', 'scene', 'chase'].includes(k) ? '0 = until turned off' : '';
  };
  kind.onchange = () => show_(kind.value as EffectKind);
  show_(e.kind);

  const build = (): GameRule | null => {
    const event = (evSel.value || evOther.value).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!event) { toast('Pick or type an event.'); return null; }
    const laneNums = lanesIn.value.split(/[ ,;]+/).map(Number).filter(n => n > 0);
    const k = kind.value as EffectKind;
    if (k === 'scene' && !scene.value) { toast('Make a scene first.'); return null; }
    if (k === 'chase' && !chase.value) { toast('Make a chase first.'); return null; }
    return {
      ...r, event, lanes: laneNums.length ? laneNums : 'all', groupId: target.value || undefined, parts: [...parts],
      minScore: minScore.value === '' ? undefined : Number(minScore.value),
      effect: {
        kind: k, duration: Number(duration.value) || 0, color: color.value, color2: color2on.checked ? color2.value : undefined,
        count: Number(count.value) || 1, level: Number(level.value) / 100, fade: Number(fade.value) || 0,
        sceneId: k === 'scene' ? scene.value : undefined, chaseId: k === 'chase' ? chase.value : undefined,
      },
    };
  };
  const put = async (rule: GameRule) => {
    const rules = g.rules.some(x => x.id === rule.id) ? g.rules.map(x => (x.id === rule.id ? rule : x)) : [...g.rules, rule];
    await saveGame({ rules });
  };
  modal(existing ? 'Edit rule' : 'New rule', h('div', null,
    h('h3', null, 'When'), field('Event', h('div', { class: 'col', style: 'gap:4px' }, evSel, evOther, evHint)),
    field('On lanes', lanesIn), field('Only if score is at least', minScore),
    h('h3', null, 'Which lights'), field('Lights', target), field('', partChips),
    h('h3', null, 'Do this'), field('Effect', h('div', { class: 'col', style: 'gap:4px' }, kind, kindHint)),
    ...Object.values(rows)), [
    ...(existing ? [{ label: 'Delete', danger: true, onClick: async () => { await saveGame({ rules: g.rules.filter(x => x.id !== r.id) }); } }] : []),
    { label: 'Save and try', onClick: async () => {
      const rule = build(); if (!rule) return false;
      await put(rule);
      await run(client.cmd({ op: 'game.event', event: { type: rule.event, lane: (rule.lanes === 'all' ? testLane : rule.lanes[0]) || undefined, score: rule.minScore, source: 'test panel' } }));
      return false;
    } },
    { label: 'Save', primary: true, onClick: async () => { const rule = build(); if (!rule) return false; await put(rule); } },
  ]);
}

// ---------- lanes ----------

function lanesCard(g: GameConfig) {
  const s = show();
  const names = new Map(s.fixtures.map(f => [f.id, f.name]));
  const list = (ids: string[]) => ids.length ? ids.map(id => names.get(id) ?? '(deleted)').join(', ') : h('span', { class: 'muted' }, 'none');
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, `Lanes (${g.lanes.length})`),
      h('button', { onclick: () => { const found = lanesFromPatch(s); if (!found.length) return toast('No fixtures named "Lane 1 ..." in the patch. Add lanes by hand.'); if (!g.lanes.length || confirm(`Replace the lane list with the ${found.length} lanes found in the patch?`)) saveGame({ lanes: found }); } }, 'Find lanes in the patch'),
      h('button', { class: 'primary', onclick: () => { const n = Math.max(0, ...g.lanes.map(l => l.lane)) + 1; laneDialog({ lane: n, name: `Lane ${n}`, target: [], seating: [], extra: [] }, true); } }, '+ Lane')),
    h('p', { class: 'muted' }, 'Which lights belong to each lane. The lane number must match the one your scoring system sends.'),
    h('table', null, h('thead', null, h('tr', null, h('th', null, 'Lane'), ...LANE_PARTS.map(p => h('th', null, p.label)), h('th', null, ''))),
      h('tbody', null, g.lanes.map(l => h('tr', null,
        h('td', null, h('b', null, String(l.lane)), l.name !== `Lane ${l.lane}` ? h('div', { class: 'muted', style: 'font-size:12px' }, l.name) : null),
        ...LANE_PARTS.map(p => h('td', { style: 'font-size:12px' }, list(l[p.id]))),
        h('td', null, h('button', { onclick: () => laneDialog(l) }, 'Edit')))))));
}

function laneDialog(lane: GameLane, isNew = false) {
  const s = show(), g = game();
  const l = structuredClone(lane);
  const num = h('input', { type: 'number', min: 1, style: 'width:80px', value: l.lane });
  const name = h('input', { value: l.name });
  const pickers = LANE_PARTS.map(p => field(p.label, h('div', { class: 'row' }, s.fixtures.map(f => {
    const chip = h('span', { class: 'chip' + (l[p.id].includes(f.id) ? ' on' : ''), onclick: () => {
      l[p.id] = l[p.id].includes(f.id) ? l[p.id].filter(x => x !== f.id) : [...l[p.id], f.id];
      chip.classList.toggle('on', l[p.id].includes(f.id));
    } }, f.name);
    return chip;
  }))));
  modal(isNew ? 'New lane' : `Lane ${lane.lane}`, h('div', null, field('Lane number', num), field('Name', name), ...pickers), [
    ...(!isNew ? [{ label: 'Delete', danger: true, onClick: async () => { await saveGame({ lanes: g.lanes.filter(x => x.lane !== lane.lane) }); } }] : []),
    { label: 'Save', primary: true, onClick: async () => {
      const n = Math.round(Number(num.value));
      if (!(n > 0)) { toast('Lane number must be 1 or more.'); return false; }
      if (n !== lane.lane && g.lanes.some(x => x.lane === n)) { toast(`Lane ${n} already exists.`); return false; }
      const next = { ...l, lane: n, name: name.value || `Lane ${n}` };
      const lanes = [...g.lanes.filter(x => x.lane !== lane.lane), next].sort((a, b) => a.lane - b.lane);
      await saveGame({ lanes });
    } },
  ]);
}

// ---------- connecting a scoring system ----------

function connectCard(g: GameConfig) {
  const base = `${location.protocol}//${location.host}`;
  const keyPart = g.key ? `&key=${encodeURIComponent(g.key)}` : '';
  const keyHeader = g.key ? ` -H "X-Pidmx-Key: ${g.key}"` : '';
  const pre = (t: string) => h('pre', { class: 'mono', style: 'white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px;margin:0;font-size:12px' }, t);
  const keyIn = h('input', { value: g.key ?? '', placeholder: 'no key (anyone on the Wi-Fi)' });
  return h('div', { class: 'card col' },
    h('h2', null, 'Connect a scoring or booking system'),
    h('p', { class: 'muted' }, 'Anything on the venue network can send events: a script, a scoring app, a Stream Deck button, or a plain web address.'),
    h('b', null, 'Simplest: open a web address'),
    pre(`${base}/api/event?type=bullseye&lane=3${keyPart}`),
    h('b', null, 'From a program (HTTP POST, JSON)'),
    pre(`curl -X POST ${base}/api/events${keyHeader} \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"bullseye","lane":3,"score":6}'`),
    h('b', null, 'Live connection (WebSocket)'),
    pre(`connect ${base.replace(/^http/, 'ws')}/ws\nsend {"t":"hello","role":"game"${g.key ? `,"key":"${g.key}"` : ''}}\nsend {"t":"event","event":{"type":"game_start","lane":2}}`),
    h('p', { class: 'muted' }, 'Event names: ', GAME_EVENTS.map(e => e.type).join(', '), '. Any other name works too if a rule uses it. "lane" can be left out for whole-venue events.'),
    field('Event key', h('span', { class: 'row' }, keyIn, h('button', { onclick: () => run(saveGame({ key: keyIn.value.trim() || undefined }), keyIn.value.trim() ? 'Event key set' : 'Event key removed') }, 'Set'))),
    h('p', { class: 'muted' }, 'Optional. With a key, only systems that send it can trigger the lights, so a guest on the Wi-Fi cannot.'));
}


