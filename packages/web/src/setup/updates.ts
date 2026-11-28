// Updates tab: which version is running, whether a newer one is out, and installing it safely.

import type { UpdateStatus } from '@pidmx/core';
import { h } from '../ui.js';
import { field } from './patch.js';
import { client, run } from './state.js';

const ago = (t?: number) => {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

export function updateAvailable(): string | null {
  const u = client.info?.update, v = client.info?.version;
  if (!u?.latest || !v) return null;
  const n = (s: string) => s.split('-')[0].split('.').map(Number);
  const a = n(u.latest.version), b = n(v);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0) ? u.latest.version : null;
  return null;
}

export function updatesTab(): Node {
  const info = client.info, u = info?.update;
  if (!u) return h('div', { class: 'card muted' }, 'This engine does not report update information.');
  const newer = updateAvailable();
  const cmd = (c: Parameters<typeof client.cmd>[0], ok?: string) => run(client.cmd(c), ok);
  return h('div', { class: 'col', style: 'max-width:760px' },
    h('div', { class: 'card col', 'data-upd': '1' },
      h('h2', null, 'Updates'),
      h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:150px' }, 'Running version'), h('b', null, info!.version)),
      h('div', { class: 'row' }, h('span', { class: 'muted', style: 'width:150px' }, 'Newest version'), h('b', null, u.latest?.version ?? '(not checked yet)'),
        h('span', { class: 'muted' }, ` · checked ${ago(u.lastCheck)}`)),
      statusLine(u),
      newer && u.latest?.notes ? h('details', { open: true }, h('summary', null, `What's new in ${newer}`), h('pre', { style: 'white-space:pre-wrap;font:inherit;margin:6px 0' }, u.latest.notes)) : null,
      h('div', { class: 'row', style: 'flex-wrap:wrap' },
        h('button', { disabled: u.state === 'checking' || u.state === 'downloading', onclick: () => cmd({ op: 'update.check' }) }, 'Check now'),
        newer && u.managed && u.state !== 'ready' && u.state !== 'waiting-idle' ? h('button', { disabled: u.state === 'downloading', onclick: () => cmd({ op: 'update.download' }) }, 'Download') : null,
        newer && u.managed ? h('button', { class: 'primary', disabled: u.state === 'downloading' || u.state === 'waiting-idle' || u.state === 'installing', onclick: () => cmd({ op: 'update.install', when: 'idle' }) }, 'Install when the lights are idle') : null,
        newer && u.managed ? h('button', { disabled: u.state === 'downloading' || u.state === 'installing', onclick: () => {
          if (confirm(`Install ${newer} now?\n\npiDMX saves the show, restarts in a few seconds and brings the same look back. The lights may drop out for a moment while it restarts.`)) cmd({ op: 'update.install', when: 'now' });
        } }, 'Install now') : null,
        u.state === 'waiting-idle' ? h('button', { onclick: () => cmd({ op: 'update.cancel' }) }, 'Cancel install') : null),
      h('p', { class: 'muted', style: 'margin:0' }, 'Updates never interrupt a show: piDMX downloads the new version in the background and only switches when you say so. ',
        '"Idle" means nothing is lit by piDMX (or Blackout is on) for 30 seconds. If a new version does not start properly, piDMX goes back to this one by itself.')),
    h('div', { class: 'card col' },
      h('h3', { style: 'margin:0' }, 'Settings'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: u.autoCheck, onchange: (e: Event) => cmd({ op: 'update.settings', autoCheck: (e.target as HTMLInputElement).checked }) }), 'Check for updates every 6 hours (needs internet; the lights never do)'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: u.autoInstall, disabled: !u.managed, onchange: (e: Event) => cmd({ op: 'update.settings', autoInstall: (e.target as HTMLInputElement).checked }) }), 'Install updates by myself after the lights have been idle for 10 minutes'),
      u.previous && u.managed ? h('div', { class: 'row' }, h('span', { class: 'grow muted' }, `The previous version (${u.previous}) is kept, in case you want to go back.`),
        h('button', { onclick: () => { if (confirm(`Go back to ${u.previous}? piDMX restarts in a few seconds.`)) cmd({ op: 'update.rollback' }); } }, `Go back to ${u.previous}`)) : null,
      h('details', null, h('summary', { class: 'muted' }, 'Advanced'),
        field('Update address', h('input', { value: u.feed, style: 'width:100%', onchange: (e: Event) => cmd({ op: 'update.settings', feed: (e.target as HTMLInputElement).value.trim() }, 'Saved') })),
        h('p', { class: 'muted' }, 'Leave empty for the official piDMX downloads.'))),
    u.managed ? null : h('div', { class: 'card muted' }, 'This copy was started from the source code (npm start), so it can check for updates but not install them. ',
      'Use the Windows installer or the Raspberry Pi image to get automatic updates, or update this copy with git pull and npm run build.'));
}

function statusLine(u: UpdateStatus): Node | null {
  const text = u.state === 'checking' ? 'Checking...'
    : u.state === 'downloading' ? `Downloading... ${Math.round((u.progress ?? 0) * 100)}%`
    : u.state === 'installing' ? 'Installing: piDMX restarts in a few seconds.'
    : u.message ?? (u.state === 'ready' ? `Version ${u.latest?.version} is downloaded and ready to install.` : '');
  if (!text) return null;
  const cls = u.state === 'error' || u.rolledBack ? 'warn' : '';
  return h('div', { class: 'row ' + cls, 'data-upd-status': '1' }, h('span', { class: 'dot ' + (u.state === 'error' ? 'bad' : 'ok') }), text);
}
