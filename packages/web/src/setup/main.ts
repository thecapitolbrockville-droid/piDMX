// Setup mode (PC): patch, program, scenes, groups, chases, phone layout, fixtures, wizard, outputs.

import '../style.css';
import { h, mount } from '../ui.js';
import { fixturesTab } from './fixtures.js';
import { chasesTab, groupsTab, phoneTab } from './groups.js';
import { outputsTab, showTab, updateMonitor, updateStatus } from './outputs.js';
import { patchTab } from './patch.js';
import { programTab, updateProgramLive } from './program.js';
import { client, setRerender } from './state.js';
import { updateWizard, wizardTab } from './wizard.js';
import { musicTab, setMusicRerender, updateMusicLive } from './music.js';
import { scheduleTab, updateScheduleLive } from './schedule.js';
import { runBeatLights } from '../beat.js';

const TABS: { id: string; label: string; render: () => Node }[] = [
  { id: 'program', label: 'Program & scenes', render: programTab },
  { id: 'patch', label: 'Patch', render: patchTab },
  { id: 'groups', label: 'Groups', render: groupsTab },
  { id: 'chases', label: 'Chases', render: chasesTab },
  { id: 'music', label: 'Music sync', render: musicTab },
  { id: 'schedule', label: 'Modes & schedule', render: scheduleTab },
  { id: 'phone', label: 'Phone screen', render: phoneTab },
  { id: 'fixtures', label: 'Fixtures', render: fixturesTab },
  { id: 'wizard', label: 'What is this light?', render: wizardTab },
  { id: 'outputs', label: 'Outputs & monitor', render: outputsTab },
  { id: 'show', label: 'Show file', render: showTab },
];

const root = document.getElementById('app')!;
const tabId = () => (TABS.some(t => '#' + t.id === location.hash) ? location.hash.slice(1) : 'program');
let pageEl: HTMLElement | null = null;

function render() {
  const cur = tabId();
  if (!client.show) {
    return mount(root, h('div', { class: 'setup' }, topbar(), h('div'), h('div', { class: 'page muted' }, client.connected ? 'Loading the show...' : 'Connecting to the piDMX engine...')));
  }
  const scroll = pageEl?.scrollTop ?? 0;
  pageEl = h('div', { class: 'page' }, TABS.find(t => t.id === cur)!.render());
  mount(root, h('div', { class: 'setup' }, topbar(),
    h('nav', { class: 'tabs' }, TABS.map(t => h('button', { class: t.id === cur ? 'on' : '', onclick: () => { location.hash = t.id; } }, t.label))),
    pageEl));
  pageEl.scrollTop = scroll;
  onLive();
  if (cur === 'outputs') updateMonitor(pageEl);
}

function topbar() {
  const live = client.live;
  return h('header', { class: 'topbar' },
    h('span', { class: 'brand' }, h('b', null, 'pi'), 'DMX', h('span', { class: 'muted', style: 'font-weight:400;margin-left:8px' }, client.show?.name ?? '')),
    h('span', { class: 'grow' }),
    h('span', { class: 'row muted' }, h('span', { class: 'dot ' + (client.connected ? 'ok' : 'bad') }), client.connected ? 'Engine connected' : 'Reconnecting... (lights keep their last look)'),
    h('a', { href: './stage.html', target: 'pidmx3d' }, h('button', null, 'Open 3D view')),
    h('a', { href: './play.html', target: 'pidmxplay' }, h('button', null, 'Phone view')),
    h('button', { id: 'topBo', class: live?.blackout ? 'stop' : '', onclick: () => client.fire({ op: 'blackout', on: !client.live?.blackout }) }, 'Blackout'));
}

function onLive() {
  if (!pageEl) return;
  updateProgramLive(pageEl);
  const cur = tabId();
  if (cur === 'music') updateMusicLive(pageEl);
  if (cur === 'schedule') updateScheduleLive(pageEl);
  const bo = document.getElementById('topBo'); if (bo) bo.className = client.live?.blackout ? 'stop' : '';
}

setRerender(render);
setMusicRerender(render);
runBeatLights(client);
// keep the schedule clock ticking on screen
setInterval(() => { if (pageEl && tabId() === 'schedule') updateScheduleLive(pageEl); }, 5000);
client.on('show', render);
client.on('status', render);
client.on('live', onLive);
client.on('info', () => { if (pageEl && tabId() === 'outputs') updateStatus(pageEl); });
client.on('dmx', () => { if (pageEl && tabId() === 'outputs') updateMonitor(pageEl); });
client.on('wizard', () => { if (pageEl && tabId() === 'wizard') updateWizard(pageEl); });
window.addEventListener('hashchange', render);
render();
