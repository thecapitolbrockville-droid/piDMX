// Plan away from the venue: planning mode (no lights connected), download a show file,
// and open one with a check against the lights at this venue before it is loaded.

import type { Show, ShowCheck } from '@pidmx/core';
import { download, h, modal, pickFile, toast } from '../ui.js';
import { client, run, show } from './state.js';

export const planning = () => !!client.info?.planning;

export function setPlanning(on: boolean) {
  return run(client.cmd({ op: 'plan.set', on }), on ? 'Planning mode on: no lights are driven, use the 3D view' : 'Planning mode off: lights are driven again');
}

/** Amber strip under the top bar while planning mode is on. */
export function planBanner(): Node | null {
  if (!planning()) return null;
  return h('div', { class: 'planbar' },
    h('b', null, 'Planning mode.'), ' No lights are being driven: everything you do shows in the 3D view only. ',
    h('a', { href: './stage.html', target: 'pidmx3d' }, 'Open 3D view'), ' · ',
    h('button', { onclick: () => setPlanning(false) }, 'Turn off'));
}

export function planCard(): Node {
  const s = show();
  const on = planning();
  return h('div', { class: 'card col' },
    h('h3', null, 'Plan a show away from the venue'),
    h('p', { class: 'muted', style: 'margin:0' },
      'Program a whole show at home with no lights plugged in, then bring the file to the venue. ',
      'Scenes remember each light by name, not by DMX address, so they work on the real lights.'),
    h('ol', { class: 'steps' },
      h('li', null, 'At home: run piDMX on your PC and turn on ', h('b', null, 'Planning mode'), ' (below). Open the ', h('a', { href: './stage.html', target: 'pidmx3d' }, '3D view'), ' next to this window.'),
      h('li', null, 'Build scenes and chases as normal (Program & scenes tab). The 3D view shows every change.'),
      h('li', null, h('b', null, 'Download show file'), ' and copy it to a USB stick, Dropbox or email.'),
      h('li', null, 'At the venue: ', h('b', null, 'Open show file'), '. piDMX checks it against the lights hanging there first, and keeps the venue\'s USB-DMX settings.')),
    h('label', { class: 'row', style: 'cursor:pointer' },
      h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => setPlanning((e.target as HTMLInputElement).checked) }),
      h('b', null, 'Planning mode'), h('span', { class: 'muted' }, on ? 'on: no lights are driven' : 'off: lights are driven')),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => downloadShow(s) }, 'Download show file'),
      h('button', { onclick: () => openShowFile() }, 'Open show file...')),
    s.exportInfo?.at ? h('p', { class: 'muted', style: 'margin:0;font-size:12px' }, `Last loaded from a file made ${new Date(s.exportInfo.at).toLocaleString()}${s.exportInfo.host ? ` on ${s.exportInfo.host}` : ''}.`) : null);
}

async function downloadShow(s: Show) {
  const name = `${s.name.replace(/[^\w -]/g, '') || 'show'}.pidmx.json`;
  try {
    // the engine stamps the file with when, where, and whether it was planned with no lights connected
    const res = await fetch('./api/show', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    download(name, JSON.stringify(await res.json(), null, 1));
  } catch {
    download(name, JSON.stringify(s, null, 1));
  }
}

export async function openShowFile() {
  const f = await pickFile('.json,application/json'); if (!f) return;
  let incoming: Show;
  try { incoming = JSON.parse(await f.text()); } catch { toast(`${f.name} is not a show file (it is not JSON).`); return; }
  const opts = { keepOutputs: true, keepPatch: false };
  let check: ShowCheck;
  try { check = await client.cmd<ShowCheck>({ op: 'show.check', show: incoming, keepOutputs: true }); }
  catch (e) { toast((e as Error).message); return; }
  opts.keepPatch = check.patchDiffers;

  const body = h('div', { class: 'col' });
  const paint = () => {
    const c = check;
    const ico = { error: '✕', warn: '!', info: 'i', ok: '✓' } as const;
    const shown = c.items.slice(0, 60);
    body.replaceChildren(...[
      h('p', { class: 'checksum ' + (c.counts.errors ? 'bad' : c.patchDiffers || c.counts.warnings ? 'mid' : 'good') }, c.summary),
      incoming.exportInfo?.at ? h('p', { class: 'muted', style: 'margin:0;font-size:12px' },
        `Made ${new Date(incoming.exportInfo.at).toLocaleString()}${incoming.exportInfo.host ? ` on ${incoming.exportInfo.host}` : ''}${c.plannedOffline ? ', planned with no lights connected' : ''}.`) : null,
      h('div', { class: 'row', style: 'gap:14px;font-size:13px' },
        h('span', null, h('b', null, String(c.counts.matched)), ' lights match'),
        c.counts.moved ? h('span', { class: 'warn' }, h('b', null, String(c.counts.moved)), ' at a different address') : null,
        c.counts.changedMode ? h('span', { class: 'warn' }, h('b', null, String(c.counts.changedMode)), ' in a different mode') : null,
        c.counts.newLights ? h('span', null, h('b', null, String(c.counts.newLights)), ' new') : null,
        c.counts.venueOnly ? h('span', { class: 'muted' }, h('b', null, String(c.counts.venueOnly)), ' only here') : null),
      h('ul', { class: 'checklist' }, shown.map(i => h('li', { class: 'lvl-' + i.level }, h('span', { class: 'ico' }, ico[i.level]), i.message)),
        c.items.length > shown.length ? h('li', { class: 'muted' }, `...and ${c.items.length - shown.length} more`) : null),
      h('label', { class: 'checkrow' },
        h('input', { type: 'checkbox', checked: opts.keepOutputs, onchange: async (e: Event) => {
          opts.keepOutputs = (e.target as HTMLInputElement).checked;
          try { check = await client.cmd<ShowCheck>({ op: 'show.check', show: incoming, keepOutputs: opts.keepOutputs }); } catch {}
          paint();
        } }),
        h('span', null, h('b', null, 'Keep this venue\'s outputs'), h('span', { class: 'muted' }, ' (USB-DMX, Art-Net, phone PIN). Recommended.'))),
      h('label', { class: 'checkrow' },
        h('input', { type: 'checkbox', checked: opts.keepPatch, onchange: (e: Event) => { opts.keepPatch = (e.target as HTMLInputElement).checked; } }),
        h('span', null, h('b', null, 'Keep this venue\'s addresses'), h('span', { class: 'muted' }, ' for lights that are set differently here, and keep lights the file does not have. Scenes follow each light to its address here.'))),
      h('p', { class: 'muted', style: 'margin:0;font-size:12px' }, 'The current show is kept as a backup on the engine (the last 20 versions).'),
    ].filter((n): n is NonNullable<typeof n> => !!n));
  };
  paint();
  modal(`Open ${f.name}`, body, [{
    label: 'Load show', primary: true, onClick: async () => {
      if (check.counts.errors && !confirm('This show has problems that will stop some lights working. Load it anyway?')) return false;
      const r = await run(client.cmd({ op: 'show.import', show: incoming, keepOutputs: opts.keepOutputs, keepPatch: opts.keepPatch }), `Loaded "${incoming.name}"`);
      return r !== undefined ? undefined : false;
    },
  }]);
}
