// Fixture 3D models for the 3D view. They are built in code from simple shapes (no files to download),
// so they load instantly and stay light: a few hundred triangles each, and every copy of a model
// shares one geometry. The front lens always faces -Z (the beam direction) and is drawn as glowing
// LED dots or a lens disc that takes the light's live colour.

import * as THREE from 'three';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ModelKind = 'flatPar' | 'parCan' | 'wallLight' | 'bar' | 'movingHead' | 'movingWash' | 'strobe' | 'fogger' | 'scanner' | 'effect' | 'dimmer';

export const MODEL_LABELS: Record<ModelKind, string> = {
  flatPar: 'LED flat par', parCan: 'Par can', wallLight: '12-LED wall light', bar: 'LED bar', movingHead: 'Moving head (spot)',
  movingWash: 'Moving head (wash)', strobe: 'Strobe', fogger: 'Fog / haze machine', scanner: 'Scanner', effect: 'Party / effect light', dimmer: 'Generic / dimmer',
};

export interface ModelSpec {
  kind: ModelKind;
  /** number of LEDs on the face, for LED fixtures */
  leds?: number;
  /** overall width in metres (bars) or a size scale for the others */
  width?: number;
  /** true when hung upside down (from a truss or ceiling) */
  down?: boolean;
}

export interface FixtureModel {
  body: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
  /** pan yoke / bracket that turns with pan only (moving heads, brackets) */
  yoke?: THREE.BufferGeometry;
  /** distance from the hanging point to the centre of the head */
  drop: number;
  triangles: number;
}

const cache = new Map<string, FixtureModel>();

// ---------- small helpers (all geometry is built with the lens toward -Z) ----------
const cylZ = (rt: number, rb: number, len: number, seg = 20, z = 0) => { const g = new THREE.CylinderGeometry(rt, rb, len, seg); g.rotateX(Math.PI / 2); g.translate(0, 0, z); return g; };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const disc = (r: number, z: number, seg = 20, x = 0, y = 0) => { const g = new THREE.CircleGeometry(r, seg); g.rotateY(Math.PI); g.translate(x, y, z); return g; };
const rect = (w: number, h: number, z: number, x = 0, y = 0) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI); g.translate(x, y, z); return g; };
const merge = (parts: THREE.BufferGeometry[]) => {
  const flat = parts.map(p => (p.index ? p.toNonIndexed() : p));
  for (const p of flat) { if (!p.attributes.uv) p.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.attributes.position.count * 2), 2)); }
  const g = mergeBufferGeometries(flat, false)!;
  g.computeBoundingSphere();
  return g;
};
const tris = (g: THREE.BufferGeometry) => g.attributes.position.count / 3;

/** LED dots in rings (round fixtures): 1 centre + rings of 6, 12, 18... */
function ledRings(count: number, radius: number, z: number, ledR: number) {
  const parts: THREE.BufferGeometry[] = [];
  let left = count, ring = 0;
  const rings: number[] = [];
  while (left > 0) { const n = ring === 0 ? 1 : ring * 6; rings.push(Math.min(n, left)); left -= n; ring++; }
  const step = rings.length > 1 ? radius / (rings.length - 0.5) : 0;
  rings.forEach((n, r) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r * 0.3; parts.push(disc(ledR, z, 8, Math.cos(a) * r * step, Math.sin(a) * r * step)); } });
  return merge(parts);
}

/** LED dots in a grid (rectangular faces). */
function ledGrid(cols: number, rows: number, w: number, h: number, z: number, ledR: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) parts.push(disc(ledR, z, 8, (c - (cols - 1) / 2) * (w / cols), (r - (rows - 1) / 2) * (h / rows)));
  return merge(parts);
}

/** U-shaped bracket. Arms point down (inverted) or up. Origin = where it hangs. */
function bracket(halfW: number, armLen: number, thick: number, depth: number, down: boolean, withBase = false) {
  const s = down ? -1 : 1;
  const parts = [
    box(halfW * 2 + thick, thick, depth, 0, 0, 0),
    box(thick, armLen, depth, -halfW, s * armLen / 2, 0),
    box(thick, armLen, depth, halfW, s * armLen / 2, 0),
  ];
  if (withBase) parts.push(box(halfW * 1.6, 0.07, halfW * 1.3, 0, -s * 0.045, 0));
  return merge(parts);
}

function build(spec: ModelSpec): FixtureModel {
  const down = spec.down ?? true;
  const k = spec.kind;
  let body: THREE.BufferGeometry, lens: THREE.BufferGeometry, yoke: THREE.BufferGeometry | undefined, drop = 0.26;
  switch (k) {
    case 'flatPar': {
      // slim LED par: short wide can with cooling fins and a bracket
      const n = spec.leds ?? 36, R = 0.1 * (spec.width ?? 1);
      body = merge([cylZ(R, R, 0.09, 24), cylZ(R * 0.9, R * 0.8, 0.03, 20, 0.055), ...[-0.5, 0, 0.5].map(y => box(R * 1.6, 0.006, 0.02, 0, y * R, 0.075))]);
      lens = ledRings(n, R * 0.82, -0.0455, Math.min(0.011, R * 0.5 / Math.sqrt(n)));
      yoke = bracket(R + 0.012, 0.13, 0.012, 0.03, down);
      drop = 0.13;
      break;
    }
    case 'parCan': {
      const R = 0.1 * (spec.width ?? 1);
      body = merge([cylZ(R * 1.05, R, 0.34, 24), cylZ(R * 1.18, R * 1.18, 0.02, 24, -0.17), cylZ(R * 0.5, R * 0.6, 0.06, 16, 0.2)]);
      lens = disc(R * 0.95, -0.181, 24);
      yoke = bracket(R + 0.03, 0.14, 0.014, 0.035, down);
      drop = 0.14;
      break;
    }
    case 'wallLight': {
      // small 12-LED wash: low box head on a short bracket
      const n = spec.leds ?? 12;
      body = merge([box(0.17, 0.07, 0.07), box(0.15, 0.05, 0.02, 0, 0, 0.045)]);
      lens = ledGrid(Math.ceil(n / 2), 2, 0.15, 0.05, -0.0355, 0.0085);
      yoke = bracket(0.095, 0.06, 0.01, 0.03, down);
      drop = 0.06;
      break;
    }
    case 'bar': {
      const W = spec.width ?? 1.0, n = spec.leds ?? Math.max(8, Math.round(W * 24));
      body = merge([box(W, 0.07, 0.08), box(W * 0.98, 0.05, 0.02, 0, 0, 0.05), box(0.02, 0.09, 0.09, -W / 2 + 0.01, 0, 0), box(0.02, 0.09, 0.09, W / 2 - 0.01, 0, 0)]);
      lens = ledGrid(n, 1, W * 0.94, 0.04, -0.0405, 0.012);
      yoke = merge([bracket(W * 0.3, 0.07, 0.012, 0.04, down)]);
      drop = 0.07;
      break;
    }
    case 'movingHead':
    case 'movingWash': {
      const wash = k === 'movingWash';
      const R = wash ? 0.15 : 0.12;
      body = wash
        ? merge([cylZ(R, R * 0.85, 0.24, 24), cylZ(R * 0.7, R * 0.5, 0.08, 16, 0.15), cylZ(0.04, 0.04, 2 * R + 0.06, 10).rotateY(Math.PI / 2)])
        : merge([cylZ(R * 0.75, R, 0.36, 20, -0.02), new THREE.SphereGeometry(R, 16, 10).translate(0, 0, 0.12), cylZ(0.04, 0.04, 2 * R + 0.06, 10).rotateY(Math.PI / 2)]);
      lens = wash ? ledRings(19, R * 0.8, -0.1205, 0.018) : disc(R * 0.6, -0.201, 22);
      // yoke arms reach the head's tilt axis; the base sits at the hanging point
      yoke = bracket(R + 0.04, 0.26, 0.035, 0.1, down, true);
      drop = 0.26;
      break;
    }
    case 'strobe': {
      body = merge([box(0.36, 0.14, 0.1), box(0.3, 0.1, 0.03, 0, 0, 0.065)]);
      lens = rect(0.32, 0.1, -0.0505);
      yoke = bracket(0.2, 0.1, 0.012, 0.03, down);
      drop = 0.1;
      break;
    }
    case 'fogger': {
      body = merge([box(0.24, 0.18, 0.44), box(0.06, 0.03, 0.2, 0, 0.105, 0.05), cylZ(0.025, 0.035, 0.05, 12, -0.245)]);
      lens = disc(0.022, -0.271, 12);
      drop = 0.1;
      break;
    }
    case 'scanner': {
      body = merge([box(0.18, 0.2, 0.5, 0, 0, 0.1), box(0.14, 0.14, 0.02, 0, 0, -0.16)]);
      lens = rect(0.12, 0.12, -0.171);
      yoke = bracket(0.11, 0.12, 0.014, 0.04, down);
      drop = 0.12;
      break;
    }
    case 'effect': {
      // party / derby effect: dome on a box base
      body = merge([box(0.26, 0.26, 0.08, 0, 0, 0.04), cylZ(0.125, 0.125, 0.02, 20, -0.005)]);
      lens = new THREE.SphereGeometry(0.106, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0, -0.002);
      yoke = bracket(0.15, 0.1, 0.012, 0.03, down);
      drop = 0.1;
      break;
    }
    default: {
      body = merge([cylZ(0.11, 0.12, 0.26, 20)]);
      lens = disc(0.1, -0.131, 20);
      drop = 0.26;
    }
  }
  return { body, lens, yoke, drop, triangles: tris(body) + tris(lens) + (yoke ? tris(yoke) : 0) };
}

export function fixtureModel(spec: ModelSpec): FixtureModel {
  const key = `${spec.kind}|${spec.leds ?? ''}|${spec.width ? spec.width.toFixed(2) : ''}|${spec.down ?? true}`;
  let m = cache.get(key);
  if (!m) { m = build(spec); cache.set(key, m); }
  return m;
}

// ---------- choosing a model ----------

export interface ModelHints {
  /** the profile's 3D shape (from the profile, OFL categories, or the wizard) */
  shape?: string;
  /** profile dimensions in mm [w, h, d] */
  dimensions?: [number, number, number];
  /** channel types the fixture has */
  channelTypes?: string[];
  /** fixture / profile names, for "wall light", "36 LED", "mini flat par" and so on */
  names: string[];
  /** the Stage Builder's own fixture kind (rgb4, rgb8, par, wash, spot, bar, strobe) */
  builderKind?: string;
  down?: boolean;
}

export function chooseModel(h: ModelHints): ModelSpec {
  const text = h.names.join(' ').toLowerCase();
  const types = new Set(h.channelTypes ?? []);
  const leds = (() => { const m = /(\d{1,3})\s*(?:x\s*\d+\s*w\s*)?leds?\b/.exec(text) ?? /(\d{1,3})\s*-\s*led/.exec(text); return m ? Math.min(200, Number(m[1])) : undefined; })();
  const down = h.down;
  const mm = h.dimensions;
  const spec = (kind: ModelKind, extra: Partial<ModelSpec> = {}): ModelSpec => ({ kind, leds, down, ...extra });
  const moves = types.has('pan') || types.has('tilt');
  if (/\bwall (desk )?light|wall desk|12 led wall/.test(text)) return spec('wallLight', { leds: leds ?? 12 });
  if (h.shape === 'fogger' || types.has('fog') || /fog|haze|smoke/.test(text)) return spec('fogger');
  if (h.shape === 'scanner' || /scanner/.test(text)) return spec('scanner');
  if (moves || h.shape === 'spot' || h.builderKind === 'spot') {
    const wash = h.shape === 'wash' || /wash|beam ?wash|aura/.test(text) || (!types.has('gobo') && types.has('red'));
    return spec(wash ? 'movingWash' : 'movingHead');
  }
  if (h.shape === 'bar' || h.builderKind === 'bar' || /\bbar\b|batten/.test(text)) return spec('bar', { width: mm ? Math.max(0.3, Math.min(2, mm[0] / 1000)) : 1 });
  if (h.shape === 'strobe' || h.builderKind === 'strobe' || /strobe|atomic/.test(text)) return spec('strobe');
  if (/party|derby|moonflower|effect|gobo flower|disco/.test(text)) return spec('effect');
  if (h.shape === 'dimmer' && !types.has('red')) return spec('dimmer');
  if (/par ?(56|64|can)\b|par-?can/.test(text) && !/slim|flat|led/.test(text)) return spec('parCan');
  // budget LED pars (Curt's generic RGB lights, the 36-LED mini flat par, SlimPARs...) are flat LED pars
  const width = mm ? Math.max(0.6, Math.min(2.2, mm[0] / 200)) : undefined;
  if (h.shape === 'wash' || h.builderKind === 'wash') return spec('flatPar', { leds: leds ?? 18, width: width ?? 1.4 });
  return spec('flatPar', { leds: leds ?? (types.has('white') ? 12 : 36), width });
}

export const ALL_MODEL_KINDS = Object.keys(MODEL_LABELS) as ModelKind[];
