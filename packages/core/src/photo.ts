// Photo to scene: pull the main colours out of a photo and spread them across lights.
// Everything here is plain maths on RGBA pixels, so it runs the same in the browser and in tests.

import { colorToChannelValues, hexToRgb, rgbToHex, type RGB } from './color.js';
import type { ProfileRegistry } from './profiles.js';
import type { Group, PatchedFixture, SceneValue, Show } from './types.js';

/** A photo as raw pixels: 4 bytes (R, G, B, A) per pixel, row by row. */
export interface PhotoPixels { width: number; height: number; data: ArrayLike<number> }

export interface PaletteColor {
  /** The colour as it appears in the photo. */
  hex: string;
  /** Share of the photo (0-1) closest to this colour. */
  weight: number;
  /** Where in the photo it mostly sits: 0 = left/top, 1 = right/bottom. */
  cx: number;
  cy: number;
}

interface Bucket { n: number; r: number; g: number; b: number; x: number; y: number }

/**
 * The `count` main colours of a photo, biggest first.
 * Pixels are grouped (k-means) after a coarse histogram, so it is fast even on a big photo.
 * Near-black pixels are left out when there is enough colour elsewhere, since "black" is just
 * "light off" and is better done by not using that light.
 */
export function extractPalette(img: PhotoPixels, count = 5): PaletteColor[] {
  count = Math.max(1, Math.min(12, Math.round(count)));
  const { width: W, height: H, data } = img;
  const buckets = new Map<number, Bucket>();
  const step = Math.max(1, Math.floor(Math.sqrt((W * H) / 40_000)));   // sample at most ~40k pixels
  let total = 0;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const i = (y * W + x) * 4;
      if ((data[i + 3] ?? 255) < 128) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let k = buckets.get(key);
      if (!k) { k = { n: 0, r: 0, g: 0, b: 0, x: 0, y: 0 }; buckets.set(key, k); }
      k.n++; k.r += r; k.g += g; k.b += b; k.x += x / Math.max(1, W - 1); k.y += y / Math.max(1, H - 1);
      total++;
    }
  }
  if (!total) return [];
  let pts = [...buckets.values()].map(k => ({ n: k.n, r: k.r / k.n, g: k.g / k.n, b: k.b / k.n, x: k.x / k.n, y: k.y / k.n }));
  const bright = pts.filter(p => Math.max(p.r, p.g, p.b) >= 40);
  const brightShare = bright.reduce((a, p) => a + p.n, 0) / total;
  if (brightShare > 0.08) pts = bright;
  const used = pts.reduce((a, p) => a + p.n, 0);

  // k-means++ style seeding, deterministic: start from the heaviest bucket, then the farthest (weighted)
  const k = Math.min(count, pts.length);
  const centres: RGB[] = [];
  const heaviest = pts.reduce((a, p) => (p.n > a.n ? p : a), pts[0]);
  centres.push({ r: heaviest.r, g: heaviest.g, b: heaviest.b });
  const d2 = (p: RGB, c: RGB) => (p.r - c.r) ** 2 * 0.3 + (p.g - c.g) ** 2 * 0.59 + (p.b - c.b) ** 2 * 0.11 + chromaGap(p, c);
  while (centres.length < k) {
    let best = pts[0], bestScore = -1;
    for (const p of pts) {
      const near = Math.min(...centres.map(c => d2(p, c)));
      const score = near * Math.sqrt(p.n);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    if (bestScore <= 0) break;
    centres.push({ r: best.r, g: best.g, b: best.b });
  }

  const assign = new Array<number>(pts.length).fill(0);
  for (let iter = 0; iter < 12; iter++) {
    let moved = false;
    pts.forEach((p, i) => {
      let bi = 0, bd = Infinity;
      centres.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; bi = j; } });
      if (assign[i] !== bi) { assign[i] = bi; moved = true; }
    });
    const sums = centres.map(() => ({ n: 0, r: 0, g: 0, b: 0 }));
    pts.forEach((p, i) => { const s = sums[assign[i]]; s.n += p.n; s.r += p.r * p.n; s.g += p.g * p.n; s.b += p.b * p.n; });
    sums.forEach((s, j) => { if (s.n) centres[j] = { r: s.r / s.n, g: s.g / s.n, b: s.b / s.n }; });
    if (!moved && iter > 0) break;
  }

  const out = centres.map(() => ({ n: 0, x: 0, y: 0 }));
  pts.forEach((p, i) => { const o = out[assign[i]]; o.n += p.n; o.x += p.x * p.n; o.y += p.y * p.n; });
  return centres
    .map((c, j) => ({ hex: rgbToHex(c), weight: out[j].n / used, cx: out[j].n ? out[j].x / out[j].n : 0.5, cy: out[j].n ? out[j].y / out[j].n : 0.5 }))
    .filter(p => p.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

/** Extra distance between colours of different hue, so a small red patch is not swallowed by a big orange one. */
function chromaGap(a: RGB, b: RGB): number {
  const ha = hsv(a), hb = hsv(b);
  if (ha.s < 0.2 || hb.s < 0.2) return 0;
  const dh = Math.min(Math.abs(ha.h - hb.h), 360 - Math.abs(ha.h - hb.h));
  return (dh / 180) ** 2 * 2500 * Math.min(ha.s, hb.s);
}

export function hsv({ r, g, b }: RGB): { h: number; s: number; v: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d) {
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max ? d / max : 0, v: max };
}

export function fromHsv(h: number, s: number, v: number): RGB {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export type PhotoBrightness = 'vivid' | 'photo';

/**
 * Turn a photo colour into what a light should do.
 * Lights add light, so a dark brown in a photo is really "orange, turned down".
 *  - vivid: full brightness and a little extra saturation (best for most rooms)
 *  - photo: the same colour, at the photo's own brightness
 * Greys and whites become white (RGB all equal), at the photo's brightness in "photo" mode.
 */
export function lightColor(hex: string, brightness: PhotoBrightness = 'vivid'): { hex: string; level: number } {
  const { h, s, v } = hsv(hexToRgb(hex));
  const sat = s < 0.12 ? 0 : Math.min(1, brightness === 'vivid' ? s * 1.15 + 0.05 : s);
  const level = brightness === 'vivid' ? 1 : Math.max(0.05, v);
  return { hex: rgbToHex(fromHsv(h, sat, 1)), level: Math.round(level * 100) / 100 };
}

export type PhotoMapping = 'spread' | 'groups' | 'position' | 'dominant';

export interface PhotoSceneOptions {
  mapping: PhotoMapping;
  brightness: PhotoBrightness;
  /** For 'groups': the groups in the order they take the colours. */
  groupIds?: string[];
  /** For 'position': mirror the photo left/right (the photo was taken facing the other way). */
  flipX?: boolean;
  /** For 'position': mirror the photo top/bottom. */
  flipY?: boolean;
}

export interface PhotoAssignment { fixtureId: string; hex: string; level: number; paletteIndex: number }

/** Where each light sits in the 3D layout, as 0-1 across (u, left to right) and down (v, back to front) the room. */
export function stagePositions(stage: unknown, fixtures: PatchedFixture[]): Map<string, { u: number; v: number }> {
  const out = new Map<string, { u: number; v: number }>();
  const L = stage as { room?: { width?: number; depth?: number }; objects?: any[]; fixtures?: any[] } | undefined;
  if (!L || !Array.isArray(L.fixtures)) return out;
  const W = Number(L.room?.width) || 10, D = Number(L.room?.depth) || 10;
  const objs = new Map<string, any>((L.objects ?? []).map((o: any) => [o.id, o]));
  // several layout lights can share one patched address (e.g. 10 wall lights on d353): average them
  const acc = new Map<string, { u: number; v: number; n: number }>();
  for (const lf of L.fixtures) {
    const pf = fixtures.find(f => f.universe === (Number(lf.universe) || 1) && f.address === Number(lf.address));
    if (!pf) continue;
    let x = Number(lf.pos?.x) || 0, z = Number(lf.pos?.z) || 0;
    const o = lf.attachedTo ? objs.get(lf.attachedTo) : undefined;
    if (o?.pos) {
      const along = Number(lf.along) || 0, ry = Number(o.rotY) || 0;
      x = Number(o.pos.x) + along * Math.cos(ry);
      z = Number(o.pos.z) - along * Math.sin(ry);
    }
    const a = acc.get(pf.id) ?? { u: 0, v: 0, n: 0 };
    a.u += clamp01(x / W + 0.5); a.v += clamp01(z / D + 0.5); a.n++;
    acc.set(pf.id, a);
  }
  for (const [id, a] of acc) out.set(id, { u: a.u / a.n, v: a.v / a.n });
  return out;
}

/** Average colour of the photo around (u, v), both 0-1. */
export function samplePhoto(img: PhotoPixels, u: number, v: number, radius = 0.06): RGB {
  const { width: W, height: H, data } = img;
  const cx = clamp01(u) * (W - 1), cy = clamp01(v) * (H - 1);
  const rx = Math.max(1, radius * W), ry = Math.max(1, radius * H);
  let r = 0, g = 0, b = 0, n = 0;
  const step = Math.max(1, Math.floor(Math.min(rx, ry) / 6));
  for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(H - 1, Math.ceil(cy + ry)); y += step) {
    for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(W - 1, Math.ceil(cx + rx)); x += step) {
      const i = (y * W + x) * 4;
      if ((data[i + 3] ?? 255) < 128) continue;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  return n ? { r: r / n, g: g / n, b: b / n } : { r: 0, g: 0, b: 0 };
}

function nearestPalette(c: RGB, palette: PaletteColor[]): number {
  let best = 0, bd = Infinity;
  palette.forEach((p, i) => {
    const q = hexToRgb(p.hex);
    const d = (c.r - q.r) ** 2 * 0.3 + (c.g - q.g) ** 2 * 0.59 + (c.b - q.b) ** 2 * 0.11 + chromaGap(c, q);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** Palette indexes for n lights: each colour gets a share that matches its share of the photo, then they are interleaved. */
export function spreadPattern(palette: PaletteColor[], n: number): number[] {
  if (!palette.length || n <= 0) return [];
  const k = Math.min(palette.length, n);
  const tot = palette.slice(0, k).reduce((a, p) => a + p.weight, 0) || 1;
  // largest remainder, every colour at least once
  const raw = palette.slice(0, k).map(p => (p.weight / tot) * n);
  const counts = raw.map(x => Math.max(1, Math.floor(x)));
  let left = n - counts.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0; j = (j + 1) % k) { counts[order[j][1]]++; left--; }
  while (left < 0) { const i = counts.indexOf(Math.max(...counts)); counts[i]--; left++; }
  // interleave so neighbours differ: A B C A B A ...
  const out: number[] = [];
  const rem = [...counts];
  while (out.length < n) {
    for (let i = 0; i < k && out.length < n; i++) if (rem[i] > 0) { out.push(i); rem[i]--; }
  }
  return out;
}

/** Which colour each light gets. Lights are taken in patch order (universe, then address). */
export function photoAssignments(show: Show, palette: PaletteColor[], fixtureIds: string[], opts: PhotoSceneOptions, img?: PhotoPixels): PhotoAssignment[] {
  if (!palette.length) return [];
  const wanted = new Set(fixtureIds);
  const fixtures = show.fixtures.filter(f => wanted.has(f.id)).sort((a, b) => a.universe - b.universe || a.address - b.address);
  const pick = new Map<string, number>();
  const take = (id: string, i: number) => { if (!pick.has(id)) pick.set(id, i); };

  if (opts.mapping === 'dominant') fixtures.forEach(f => take(f.id, 0));
  else if (opts.mapping === 'groups') {
    const groups = (opts.groupIds ?? []).map(id => show.groups.find(g => g.id === id)).filter((g): g is Group => !!g);
    groups.forEach((g, gi) => g.fixtureIds.forEach(id => { if (wanted.has(id)) take(id, gi % palette.length); }));
  } else if (opts.mapping === 'position' && img) {
    const pos = stagePositions(show.stage, show.fixtures);
    for (const f of fixtures) {
      const p = pos.get(f.id); if (!p) continue;
      const u = opts.flipX ? 1 - p.u : p.u, v = opts.flipY ? 1 - p.v : p.v;
      take(f.id, nearestPalette(samplePhoto(img, u, v), palette));
    }
  }
  // everything not placed yet: spread the palette across what's left
  const rest = fixtures.filter(f => !pick.has(f.id));
  spreadPattern(palette, rest.length).forEach((pi, i) => take(rest[i].id, pi));

  return fixtures.filter(f => pick.has(f.id)).map(f => {
    const pi = pick.get(f.id)!;
    const lc = lightColor(palette[pi].hex, opts.brightness);
    return { fixtureId: f.id, hex: lc.hex, level: lc.level, paletteIndex: pi };
  });
}

/** Channel values for one light showing `hex` at `level` (0-1). Lights with no dimmer get the colour scaled down instead. */
export function fixtureColorValues(reg: ProfileRegistry, f: PatchedFixture, hex: string, level: number): Record<string, number> {
  const p = reg.get(f.profileId), m = p?.modes.find(x => x.name === f.mode);
  if (!p || !m) return {};
  const chans = m.channels.filter((c): c is string => !!c).map(n => p.channels[n] ?? { name: n, type: 'generic' as const }).filter(c => !c.locked);
  const hasDimmer = chans.some(c => c.type === 'intensity');
  const vals = colorToChannelValues(hex, chans.map(c => ({ name: c.name, type: c.type })));
  const out: Record<string, number> = {};
  const lv = clamp01(level);
  for (const c of chans) {
    if (c.type === 'intensity') out[c.name] = Math.round(255 * lv);
    else if (c.name in vals) out[c.name] = Math.round(hasDimmer ? vals[c.name] : vals[c.name] * lv);
  }
  return out;
}

/** Scene values for a set of assignments (ready for a Scene or the programmer). */
export function photoSceneValues(reg: ProfileRegistry, show: Show, assignments: PhotoAssignment[]): SceneValue[] {
  const out: SceneValue[] = [];
  for (const a of assignments) {
    const f = show.fixtures.find(x => x.id === a.fixtureId); if (!f) continue;
    for (const [channel, value] of Object.entries(fixtureColorValues(reg, f, a.hex, a.level))) out.push({ fixtureId: f.id, channel, value });
  }
  return out;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number(v) || 0));
