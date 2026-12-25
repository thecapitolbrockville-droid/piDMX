// Setup mode (PC): patch, program, scenes, groups, chases, phone layout, fixtures, wizard, outputs.

import '../style.css';
import { h, mount } from '../ui.js';
import { fixturesTab } from './fixtures.js';
import { gameTab, updateGame } from './game.js';
import { chasesTab, groupsTab, phoneTab } from './groups.js';
import { cueKey, cuesTab, updateCuesLive } from './cues.js';
import { consoleTab, updateConsoleLive } from './console.js';
import { updateAvailable, updatesTab } from './updates.js';
import { outputsTab, showTab, updateMonitor, updateStatus } from './outputs.js';
import { patchTab } from './patch.js';
import { photoTab } from './photo.js';
import { planBanner, planning } from './plan.js';
import { programTab, updateProgramLive } from './program.js';
import { client, setRerender } from './state.js';
import { updateWizard, wizardTab } from './wizard.js';
import { musicTab, setMusicRerender, updateMusicLive } from './music.js';
import { scheduleTab, updateScheduleLive } from './schedule.js';
import { runBeatLights } from '../beat.js';

const TABS: { id: string; label: string; render: () => Node }[] = [
  { id: 'console', label: 'Console', render: consoleTab },
  { id: 'program', label: 'Program & scenes', render: programTab },
  { id: 'photo', label: 'Photo to scene', render: photoTab },
  { id: 'patch', label: 'Patch', render: patchTab },
  { id: 'groups', label: 'Groups', render: groupsTab },
  { id: 'chases', label: 'Chases', render: chasesTab },
  { id: 'music', label: 'Music sync', render: musicTab },
  { id: 'schedule', label: 'Modes & schedule', render: scheduleTab },
  { id: 'cues', label: 'Cue lists', render: cuesTab },
  { id: 'phone', label: 'Phone screen', render: phoneTab },
  { id: 'game', label: 'Game lighting', render: gameTab },
  { id: 'fixtures', label: 'Fixtures', render: fixturesTab },
  { id: 'wizard', label: 'What is this light?', render: wizardTab },
  { id: 'outputs', label: 'Outputs & monitor', render: outputsTab },
  { id: 'show', label: 'Show file', render: showTab },
  { id: 'updates', label: 'Updates', render: updatesTab },
];

const root = document.getElementById('app')!;
const tabId = () => (TABS.some(t => '#' + t.id === location.hash) ? location.hash.slice(1) : 'program');
let pageEl: HTMLElement | null = null;

function render() {
  const cur = tabId();
  if (!client.show) {
    return mount(root, h('div', { class: 'setup' }, topbar(), h('div'), h('div'), h('div', { class: 'page muted' }, client.connected ? 'Loading the show...' : 'Connecting to the piDMX engine...')));
  }
  const scroll = pageEl?.scrollTop ?? 0;
  pageEl = h('div', { class: 'page' }, TABS.find(t => t.id === cur)!.render());
  mount(root, h('div', { class: 'setup' }, topbar(), planBanner() ?? h('div'),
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
    planning() ? h('span', { class: 'tag plan' }, 'PLANNING: no lights connected') : null,
    h('span', { class: 'row muted' }, h('span', { class: 'dot ' + (client.connected ? 'ok' : 'bad') }), client.connected ? 'Engine connected' : 'Reconnecting... (lights keep their last look)'),
    updateAvailable() ? h('button', { class: 'primary', title: 'A newer piDMX is available', onclick: () => { location.hash = 'updates'; } }, `Update ${updateAvailable()}`) : null,
    h('a', { href: './boards.html', target: 'pidmxboards' }, h('button', { class: 'primary' }, 'Boards')),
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
  if (tabId() === 'cues') updateCuesLive(pageEl);
  if (tabId() === 'console') updateConsoleLive(pageEl);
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
let updKey = '';
let wasPlanning = planning();
client.on('info', () => {
  if (planning() !== wasPlanning) { wasPlanning = planning(); render(); return; }
  if (pageEl && tabId() === 'outputs') updateStatus(pageEl);
  // redraw when the update state changes (the Updates tab, and the "Update available" button in the top bar)
  const u = client.info?.update, k = JSON.stringify([client.info?.version, u?.state, u?.latest?.version, u?.message, u?.autoCheck, u?.autoInstall, u?.previous, Math.round((u?.progress ?? 0) * 20)]);
  if (k !== updKey) { updKey = k; if (!document.querySelector('.modal')) render(); }
});
client.on('dmx', () => { if (pageEl && tabId() === 'outputs') updateMonitor(pageEl); });
client.on('wizard', () => { if (pageEl && tabId() === 'wizard') updateWizard(pageEl); });
client.on('game', () => { if (pageEl && tabId() === 'game') updateGame(pageEl); });
window.addEventListener('hashchange', render);
setInterval(() => { if (pageEl && tabId() === 'cues') updateCuesLive(pageEl); }, 250);   // fade bar and auto-GO countdown
window.addEventListener('keydown', e => { if (tabId() === 'cues') cueKey(e); });
render();
