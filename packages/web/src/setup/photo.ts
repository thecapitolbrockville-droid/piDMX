// Photo to scene: load or snap a photo, pull out its main colours, spread them across lights,
// preview it (here, in the 3D view and on the lights) and save it as a scene.

import {
  extractPalette, photoAssignments, photoSceneValues, stagePositions,
  type PaletteColor, type PhotoAssignment, type PhotoMapping, type PhotoPixels, type PhotoSceneOptions, type Scene,
} from '@pidmx/core';
import { h, modal, pickFile, toast, uid } from '../ui.js';
import { field } from './patch.js';
import { client, refresh, registry, run, setShow, show } from './state.js';

const MAX_SIDE = 200;   // the photo is shrunk to this many pixels across: plenty for colours, and fast

interface PhotoState {
  name: string;
  pixels: PhotoPixels | null;
  preview: HTMLCanvasElement | null;
  palette: PaletteColor[];
  /** palette indexes the user switched off */
  off: Set<number>;
  count: number;
  opts: PhotoSceneOptions;
  /** chosen groups; empty = every light */
  groups: string[];
  previewing: boolean;
  stream: MediaStream | null;
}

const P: PhotoState = {
  name: '', pixels: null, preview: null, palette: [], off: new Set(), count: 5,
  opts: { mapping: 'spread', brightness: 'vivid' }, groups: [], previewing: false, stream: null,
};

// ---------- loading a photo ----------

async function loadBlob(blob: Blob, name: string) {
  let bmp: ImageBitmap | HTMLImageElement;
  try { bmp = await createImageBitmap(blob); }
  catch {
    bmp = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('bad image')); i.src = URL.createObjectURL(blob); })
      .catch(() => { toast('That file is not a photo piDMX can read (try a JPG or PNG).'); throw new Error('bad'); });
  }
  useImage(bmp, bmp.width, bmp.height, name);
}

function useImage(src: CanvasImageSource, w: number, hgt: number, name: string) {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, hgt));
  const W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(hgt * scale));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, W, H);
  P.pixels = { width: W, height: H, data: ctx.getImageData(0, 0, W, H).data };
  // a bigger copy to show on screen
  const big = document.createElement('canvas');
  const bs = Math.min(1, 900 / Math.max(w, hgt));
  big.width = Math.round(w * bs); big.height = Math.round(hgt * bs);
  big.getContext('2d')!.drawImage(src, 0, 0, big.width, big.height);
  P.preview = big;
  P.name = name.replace(/\.[^.]+$/, '');
  P.off.clear();
  P.palette = extractPalette(P.pixels, P.count);
  stopCamera();
  if (P.opts.mapping === 'position' && !hasLayout()) P.opts.mapping = 'spread';
  update();
}

async function startCamera() {
  try {
    P.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    refresh();
  } catch (e) {
    toast('Could not open a camera here (' + ((e as Error).message || 'blocked') + '). Pick a photo file instead.');
  }
}
function stopCamera() { P.stream?.getTracks().forEach(t => t.stop()); P.stream = null; }

// ---------- working out the look ----------

const activePalette = () => P.palette.filter((_, i) => !P.off.has(i));
const hasLayout = () => stagePositions(show().stage, show().fixtures).size > 0;

function targetIds(): string[] {
  const s = show();
  if (!P.groups.length) return s.fixtures.map(f => f.id);
  const ids = new Set<string>();
  for (const gid of P.groups) s.groups.find(g => g.id === gid)?.fixtureIds.forEach(id => ids.add(id));
  return s.fixtures.filter(f => ids.has(f.id)).map(f => f.id);
}

function assignments(): PhotoAssignment[] {
  const pal = activePalette();
  if (!pal.length || !P.pixels) return [];
  const groupIds = P.groups.length ? P.groups : show().groups.map(g => g.id);
  return photoAssignments(show(), pal, targetIds(), { ...P.opts, groupIds }, P.pixels);
}

/** Lights the preview is currently holding in the programmer. */
let previewed = new Set<string>();

function pushPreview() {
  const vals = photoSceneValues(registry(), show(), assignments());
  const by = new Map<string, Record<string, number>>();
  for (const v of vals) { const m = by.get(v.fixtureId) ?? {}; m[v.channel] = v.value; by.set(v.fixtureId, m); }
  const dropped = [...previewed].filter(id => !by.has(id));
  if (dropped.length) client.fire({ op: 'programmer.clear', fixtureIds: dropped });
  for (const [id, values] of by) client.fire({ op: 'programmer.set', fixtureIds: [id], values });
  previewed = new Set(by.keys());
}

function update() {
  if (P.previewing) pushPreview();
  refresh();
}

function stopPreview() {
  P.previewing = false;
  if (previewed.size) client.fire({ op: 'programmer.clear', fixtureIds: [...previewed] });
  previewed.clear();
  refresh();
}

// ---------- the tab ----------

export function photoTab(): Node {
  const s = show();
  return h('div', { class: 'split' },
    h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Photo to scene'),
          P.pixels ? h('button', { onclick: () => { P.pixels = null; P.preview = null; P.palette = []; if (P.previewing) stopPreview(); else refresh(); } }, 'New photo') : null),
        h('p', { class: 'muted', style: 'margin:0' }, 'Snap or pick a photo of a look you like (a sunset, a poster, a bar you liked). piDMX finds its main colours and spreads them across your lights.'),
        P.stream ? cameraView() : P.preview ? photoView() : dropZone()),
      P.palette.length ? paletteCard() : null),
    h('div', { class: 'col' }, P.palette.length ? mappingCard(s) : h('div', { class: 'card muted' }, 'Load a photo to start. Nothing changes on the lights until you press Preview.')));
}

function dropZone() {
  const zone = h('div', {
    class: 'photo-drop', tabindex: 0,
    onclick: async () => { const f = await pickFile('image/*'); if (f) loadBlob(f, f.name).catch(() => {}); },
    ondragover: (e: DragEvent) => { e.preventDefault(); zone.classList.add('over'); },
    ondragleave: () => zone.classList.remove('over'),
    ondrop: (e: DragEvent) => { e.preventDefault(); zone.classList.remove('over'); const f = e.dataTransfer?.files?.[0]; if (f) loadBlob(f, f.name).catch(() => {}); },
  }, h('div', { style: 'font-size:28px' }, '🖼'), h('div', null, h('b', null, 'Pick a photo'), ' or drop one here'), h('div', { style: 'font-size:12px' }, 'You can also paste a picture (Ctrl+V)'));
  return h('div', { class: 'col' }, zone,
    h('div', { class: 'row' },
      h('button', { onclick: startCamera }, 'Use the camera'),
      h('span', { class: 'muted', style: 'font-size:12px' }, 'A laptop webcam, or a phone or tablet camera if this page is open there.')));
}

function cameraView() {
  const v = h('video', { autoplay: true, playsInline: true, muted: true });
  v.srcObject = P.stream;
  return h('div', { class: 'col' }, h('div', { class: 'photo-wrap' }, v),
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: () => { if (v.videoWidth) useImage(v, v.videoWidth, v.videoHeight, 'Camera ' + new Date().toLocaleTimeString()); } }, 'Snap'),
      h('button', { onclick: () => { stopCamera(); refresh(); } }, 'Cancel')));
}

function photoView() {
  const c = P.preview!;
  const wrap = h('div', { class: 'photo-wrap' }, c);
  // in "across the room" mode, show where each light takes its colour from
  if (P.opts.mapping === 'position') {
    const pos = stagePositions(show().stage, show().fixtures);
    const pal = activePalette();
    for (const a of assignments()) {
      const p = pos.get(a.fixtureId); if (!p) continue;
      const u = P.opts.flipX ? 1 - p.u : p.u, v = P.opts.flipY ? 1 - p.v : p.v;
      wrap.appendChild(h('span', { class: 'photo-dot', title: show().fixtures.find(f => f.id === a.fixtureId)?.name ?? '', style: `left:${u * 100}%;top:${v * 100}%;background:${pal[a.paletteIndex]?.hex ?? a.hex}` }));
    }
  }
  return wrap;
}

function paletteCard() {
  return h('div', { class: 'card col' },
    h('div', { class: 'row' }, h('h3', { class: 'grow', style: 'margin:0' }, 'Colours in the photo'),
      h('span', { class: 'muted' }, 'How many'),
      h('input', { type: 'range', min: 1, max: 8, value: P.count, style: 'width:110px', oninput: (e: Event) => {
        P.count = Number((e.target as HTMLInputElement).value);
        if (P.pixels) { P.palette = extractPalette(P.pixels, P.count); P.off.clear(); }
        update();
      } }), h('b', { class: 'mono' }, String(P.count))),
    h('div', { class: 'palette' }, P.palette.map((c, i) => h('div', { class: 'pc' + (P.off.has(i) ? ' off' : '') },
      h('label', { class: 'sw', style: `background:${c.hex}`, title: 'Click to change this colour' },
        h('input', { type: 'color', value: c.hex, onchange: (e: Event) => { P.palette[i] = { ...c, hex: (e.target as HTMLInputElement).value }; update(); } })),
      h('span', null, Math.round(c.weight * 100) + '%'),
      h('button', { style: 'padding:0 6px;font-size:11px', onclick: () => { P.off.has(i) ? P.off.delete(i) : P.off.add(i); update(); } }, P.off.has(i) ? 'Use' : 'Skip')))),
    h('p', { class: 'muted', style: 'margin:0;font-size:12px' }, 'Biggest first. Click a colour to change it, or Skip one you don\'t want. Black is left out: it just means "light off".'));
}

function mappingCard(s: ReturnType<typeof show>) {
  const layout = hasLayout();
  const list = assignments();
  const opt = (v: PhotoMapping, label: string, disabled = false) => h('option', { value: v, selected: P.opts.mapping === v, disabled }, label);
  const help: Record<PhotoMapping, string> = {
    spread: 'Each colour gets a share of the lights that matches its share of the photo, mixed along the patch so neighbours differ.',
    groups: 'Each group takes one colour, in the order you pick the groups (biggest colour first).',
    position: 'The photo is laid over the room as seen from the Top view in 3D: left of the photo = left of the room, top = the back wall. Each light takes the colour above it.',
    dominant: 'Every chosen light gets the photo\'s main colour.',
  };
  return h('div', { class: 'col' },
    h('div', { class: 'card col' },
      h('h3', { style: 'margin:0' }, 'Which lights'),
      h('div', { class: 'row' },
        h('span', { class: 'chip' + (!P.groups.length ? ' on' : ''), onclick: () => { P.groups = []; update(); } }, 'All lights'),
        s.groups.map(g => {
          const i = P.groups.indexOf(g.id);
          return h('span', { class: 'chip' + (i >= 0 ? ' on' : ''), onclick: () => { i >= 0 ? P.groups.splice(i, 1) : P.groups.push(g.id); update(); } },
            g.color ? h('span', { class: 'swatch', style: `background:${g.color}` }) : null, g.name, i >= 0 && P.opts.mapping === 'groups' ? h('b', { class: 'mono' }, String(i + 1)) : null);
        })),
      h('h3', { style: 'margin:6px 0 0' }, 'How to spread the colours'),
      h('select', { onchange: (e: Event) => { P.opts.mapping = (e.target as HTMLSelectElement).value as PhotoMapping; update(); } },
        opt('spread', 'Mix across the lights'), opt('groups', 'One colour per group'),
        opt('position', layout ? 'Lay the photo across the room (uses the 3D layout)' : 'Lay the photo across the room (needs a 3D layout saved to the show)', !layout),
        opt('dominant', 'Main colour only')),
      h('p', { class: 'muted', style: 'margin:0;font-size:12px' }, help[P.opts.mapping]),
      P.opts.mapping === 'position' ? h('div', { class: 'row' },
        h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: !!P.opts.flipX, onchange: (e: Event) => { P.opts.flipX = (e.target as HTMLInputElement).checked; update(); } }), 'Flip left / right'),
        h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: !!P.opts.flipY, onchange: (e: Event) => { P.opts.flipY = (e.target as HTMLInputElement).checked; update(); } }), 'Flip top / bottom')) : null,
      h('h3', { style: 'margin:6px 0 0' }, 'Brightness'),
      h('div', { class: 'row' },
        h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'radio', name: 'pbright', checked: P.opts.brightness === 'vivid', onchange: () => { P.opts.brightness = 'vivid'; update(); } }), h('b', null, 'Vivid'), h('span', { class: 'muted' }, 'full, rich colour')),
        h('label', { class: 'row', style: 'cursor:pointer' }, h('input', { type: 'radio', name: 'pbright', checked: P.opts.brightness === 'photo', onchange: () => { P.opts.brightness = 'photo'; update(); } }), h('b', null, 'Like the photo'), h('span', { class: 'muted' }, 'dark parts are dimmer')))),
    h('div', { class: 'card col' },
      h('div', { class: 'row' }, h('h3', { class: 'grow', style: 'margin:0' }, `Preview: ${list.length} light${list.length === 1 ? '' : 's'}`),
        P.previewing
          ? h('button', { class: 'on', onclick: stopPreview }, 'Stop preview')
          : h('button', { class: 'primary', disabled: !list.length, onclick: () => { P.previewing = true; pushPreview(); refresh(); } }, 'Preview on lights and 3D'),
        h('a', { href: './stage.html', target: 'pidmx3d' }, h('button', null, 'Open 3D view'))),
      P.previewing ? h('p', { class: 'muted', style: 'margin:0;font-size:12px' }, client.info?.planning
        ? 'Planning mode is on, so this shows in the 3D view only. Changes update as you go.'
        : 'This is on the real lights and in the 3D view now (like the programmer). Changes update as you go.') : null,
      layout ? roomMap(list) : null,
      h('div', { class: 'assign' }, list.map(a => h('span', null, h('span', { class: 'swatch', style: `background:${a.hex};opacity:${0.35 + a.level * 0.65}` }), s.fixtures.find(f => f.id === a.fixtureId)?.name ?? a.fixtureId))),
      h('div', { class: 'row end' }, h('button', { class: 'primary', disabled: !list.length, onclick: () => saveDialog(list) }, 'Save as scene...'))));
}

/** A top-down sketch of the room with each light in its colour. */
function roomMap(list: PhotoAssignment[]) {
  const c = h('canvas', { class: 'planmap', width: 780, height: 300 });
  const pos = stagePositions(show().stage, show().fixtures);
  const lit = new Map(list.map(a => [a.fixtureId, a]));
  requestAnimationFrame(() => {
    const ctx = c.getContext('2d'); if (!ctx) return;
    const W = c.width, H = c.height, pad = 14;
    const room = (show().stage as { room?: { width?: number; depth?: number } } | undefined)?.room;
    const ar = (Number(room?.width) || 2.6) / (Number(room?.depth) || 1);
    let rw = W - pad * 2, rh = rw / ar;
    if (rh > H - pad * 2) { rh = H - pad * 2; rw = rh * ar; }
    const x0 = (W - rw) / 2, y0 = (H - rh) / 2;
    ctx.fillStyle = '#0d1015'; ctx.fillRect(x0, y0, rw, rh);
    ctx.strokeStyle = '#2b3440'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, rw - 1, rh - 1);
    ctx.fillStyle = '#7f8896'; ctx.font = '11px system-ui'; ctx.fillText('back wall', x0 + 6, y0 + 13);
    for (const [id, p] of pos) {
      const a = lit.get(id);
      const x = x0 + p.u * rw, y = y0 + p.v * rh;
      if (a) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, 26);
        g.addColorStop(0, a.hex + 'cc'); g.addColorStop(1, a.hex + '00');
        ctx.globalAlpha = 0.35 + a.level * 0.65; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = a ? a.hex : '#3a414d'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#000'; ctx.stroke();
    }
  });
  return c;
}

function saveDialog(list: PhotoAssignment[]) {
  const s = show();
  const name = h('input', { value: P.name ? `${P.name} look` : `Photo look ${s.scenes.length + 1}` });
  const fade = h('input', { type: 'number', min: 0, step: 0.1, value: s.settings.defaultFade });
  const mode = h('select', null, [['exclusive', 'Exclusive (turns off other looks)'], ['toggle', 'Toggle (layers on top)'], ['flash', 'Flash (on while held)']].map(([v, l]) => h('option', { value: v }, l)));
  const pal = activePalette();
  const color = h('input', { type: 'color', value: pal[0]?.hex ?? '#ffb347' });
  const phone = h('input', { type: 'checkbox', checked: true });
  modal('Save photo look as a scene', h('div', null, field('Name', name), field('Button colour', color), field('Fade (s)', fade), field('Mode', mode),
    field('On the phone', h('label', { class: 'row' }, phone, 'Add a button to the first phone page')),
    h('p', { class: 'muted' }, `${list.length} lights. The scene stores the colours, not the photo, so it works like any other scene.`)), [{
    label: 'Save scene', primary: true, onClick: async () => {
      const values = photoSceneValues(registry(), s, list);
      const m = mode.value as Scene['mode'];
      const sc: Scene = { id: uid('s-'), name: name.value || 'Photo look', values, fadeIn: Number(fade.value) || 0, fadeOut: Number(fade.value) || 0, mode: m, bank: m === 'exclusive' ? 'look' : undefined, color: color.value };
      try { await setShow('scenes', [...s.scenes, sc]); } catch { return false; }
      toast(`Saved "${sc.name}"`);
      if (phone.checked && s.phone.pages[0]) {
        const pages = structuredClone(s.phone.pages);
        pages[0].pads.push({ sceneId: sc.id });
        await run(setShow('phone', { ...s.phone, pages }));
      }
      if (P.previewing) stopPreview();
    },
  }]);
}

// paste a picture from the clipboard while this tab is open
window.addEventListener('paste', e => {
  if (location.hash !== '#photo') return;
  const item = [...(e.clipboardData?.items ?? [])].find(i => i.type.startsWith('image/'));
  const f = item?.getAsFile();
  if (f) { e.preventDefault(); loadBlob(f, 'Pasted photo').catch(() => {}); }
});
