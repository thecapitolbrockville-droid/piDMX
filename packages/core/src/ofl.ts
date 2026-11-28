// Open Fixture Library import (spec 4.1). Converts an OFL fixture JSON
// (https://open-fixture-library.org/<manufacturer>/<fixture>.json) into a piDMX profile.

import type { ChannelDef, ChannelType, FixtureProfile, ModeDef, Physical, Range } from './types.js';

type OflCap = { type: string; dmxRange?: [number, number]; color?: string; comment?: string; shutterEffect?: string; colors?: string[]; slotNumber?: number; [k: string]: unknown };
type OflChannel = { capability?: OflCap; capabilities?: OflCap[]; defaultValue?: number | string; highlightValue?: number | string; fineChannelAliases?: string[]; name?: string };
export interface OflFixture {
  name: string;
  shortName?: string;
  categories?: string[];
  physical?: { dimensions?: [number, number, number]; lens?: { degreesMinMax?: [number, number] }; focus?: { panMax?: number | string; tiltMax?: number | string } };
  availableChannels?: Record<string, OflChannel>;
  templateChannels?: Record<string, OflChannel>;
  modes: { name: string; shortName?: string; channels: (string | null | object)[] }[];
  comment?: string;
}

const COLOR_MAP: Record<string, ChannelType> = {
  red: 'red', green: 'green', blue: 'blue', white: 'white', 'warm white': 'white', 'cold white': 'white',
  amber: 'amber', uv: 'uv', lime: 'lime', cyan: 'cyan', magenta: 'magenta', yellow: 'yellow', indigo: 'blue',
};

function typeOf(name: string, allCaps: OflCap[]): ChannelType {
  // a channel often starts with a "no function" range (e.g. 0-9 = off): look at what it does after that
  const caps = allCaps.filter(k => k.type !== 'NoFunction');
  const c = caps[0]?.type ?? (allCaps.length ? 'NoFunction' : 'Generic');
  const lower = name.toLowerCase();
  switch (c) {
    case 'Intensity': return 'intensity';
    case 'ColorIntensity': return COLOR_MAP[(caps[0].color ?? '').toLowerCase()] ?? 'generic';
    case 'ShutterStrobe': return caps.some(k => /strobe|pulse|random/i.test(String(k.shutterEffect))) ? 'strobe' : 'shutter';
    case 'StrobeSpeed': case 'StrobeDuration': return 'strobe';
    case 'Pan': case 'PanContinuous': return 'pan';
    case 'Tilt': case 'TiltContinuous': return 'tilt';
    case 'PanTiltSpeed': return 'panTiltSpeed';
    case 'ColorPreset': return 'colorMacro';
    case 'WheelSlot': case 'WheelShake': case 'WheelRotation': case 'WheelSlotRotation':
      if (/gobo/.test(lower)) return /rot/.test(lower) ? 'goboRotation' : 'gobo';
      return /colou?r/.test(lower) ? 'colorWheel' : 'generic';
    case 'Effect': case 'EffectDuration': case 'EffectParameter': return 'program';
    case 'EffectSpeed': case 'Speed': return 'speed';
    case 'SoundSensitivity': return 'sound';
    case 'Focus': return 'focus';
    case 'Zoom': case 'BeamAngle': return 'zoom';
    case 'Prism': case 'PrismRotation': return 'prism';
    case 'Iris': case 'IrisEffect': return 'iris';
    case 'Frost': case 'FrostEffect': return 'frost';
    case 'Fog': case 'FogOutput': case 'FogType': return 'fog';
    case 'Maintenance': return 'control';
    case 'ColorTemperature': return 'cto';
    case 'NoFunction': return 'unused';
  }
  // mixed capabilities: a channel that is mostly "Generic" but has an intensity range etc.
  if (caps.some(k => k.type === 'Intensity')) return 'intensity';
  return 'generic';
}

function labelOf(c: OflCap): string {
  if (c.comment) return c.comment;
  const bits = [c.type.replace(/([a-z])([A-Z])/g, '$1 $2')];
  if (c.color) bits.push(c.color);
  if (c.shutterEffect) bits.push(c.shutterEffect);
  if (c.slotNumber !== undefined) bits.push('slot ' + c.slotNumber);
  return bits.join(' ');
}

function num(v: number | string | undefined, fallback = 0): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const m = /^(\d+(?:\.\d+)?)%$/.exec(v); if (m) return Math.round(parseFloat(m[1]) * 2.55); const n = parseInt(v, 10); if (!isNaN(n)) return n; }
  return fallback;
}

export function fromOfl(json: OflFixture, opts: { manufacturer?: string; key?: string } = {}): FixtureProfile {
  if (!json || typeof json !== 'object' || !Array.isArray(json.modes)) throw new Error('This is not an Open Fixture Library fixture file (no "modes").');
  const channels: Record<string, ChannelDef> = {};
  const avail = json.availableChannels ?? {};
  for (const [name, c] of Object.entries(avail)) {
    const caps: OflCap[] = c.capabilities ?? (c.capability ? [c.capability] : []);
    const type = typeOf(name, caps);
    const ranges: Range[] | undefined = c.capabilities && c.capabilities.length > 1
      ? c.capabilities.map(k => ({ from: k.dmxRange?.[0] ?? 0, to: k.dmxRange?.[1] ?? 255, label: labelOf(k), ...(k.colors?.[0] ? { color: k.colors[0] } : {}) }))
      : undefined;
    channels[name] = { name, type, default: num(c.defaultValue, type === 'shutter' ? 255 : 0), highlight: c.highlightValue !== undefined ? num(c.highlightValue) : undefined, ranges };
    for (const fine of c.fineChannelAliases ?? []) channels[fine] = { name: fine, type, default: 0, fineOf: name };
  }
  // shutters must be open by default or the light stays dark; OFL marks the open range
  for (const [name, c] of Object.entries(avail)) {
    const def = channels[name];
    if (c.capabilities && c.defaultValue === undefined) {
      const open = c.capabilities.find(k => k.shutterEffect === 'Open');
      if (open?.dmxRange) def.default = open.dmxRange[0];
    }
  }
  const modes: ModeDef[] = json.modes.map(m => ({
    name: m.shortName || m.name,
    channels: m.channels.map((c, i) => {
      if (c === null) return null;
      if (typeof c === 'string') {
        if (!channels[c]) channels[c] = { name: c, type: 'generic', default: 0 };   // template / switching channels we don't model yet
        return c;
      }
      const name = `Matrix ${i + 1}`;   // pixel-matrix insert blocks are not supported yet
      channels[name] = { name, type: 'generic', default: 0 };
      return name;
    }),
  }));
  const ph = json.physical;
  const cats = (json.categories ?? []).join(' ').toLowerCase();
  const shape: Physical['shape'] = /moving head/.test(cats) ? 'spot' : /strobe/.test(cats) ? 'strobe' : /pixel bar|bar/.test(cats) ? 'bar' : /smoke|hazer/.test(cats) ? 'fogger' : /scanner/.test(cats) ? 'scanner' : /dimmer/.test(cats) ? 'dimmer' : 'par';
  const physical: Physical = {
    shape,
    dimensions: ph?.dimensions,
    beamAngle: ph?.lens?.degreesMinMax ? ph.lens.degreesMinMax[0] : undefined,
    zoomRange: ph?.lens?.degreesMinMax,
    panRange: typeof ph?.focus?.panMax === 'number' ? ph.focus.panMax : undefined,
    tiltRange: typeof ph?.focus?.tiltMax === 'number' ? ph.focus.tiltMax : undefined,
  };
  const manufacturer = opts.manufacturer ?? (opts.key ? opts.key.split('/')[0].replace(/-/g, ' ').replace(/\b\w/g, s => s.toUpperCase()) : 'Unknown');
  const id = 'ofl-' + (opts.key ?? (manufacturer + '-' + json.name)).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { id, manufacturer, model: json.name, source: 'ofl', channels, modes, physical, notes: json.comment, oflKey: opts.key };
}

/** "chauvet-dj/slimpar-64" -> download URL */
export const oflUrl = (key: string) => `https://open-fixture-library.org/${key.replace(/^\/+|\.json$/g, '')}.json`;
/** Same file straight from the OFL GitHub repository (used if the website can't be reached). */
export const oflRawUrl = (key: string) => `https://raw.githubusercontent.com/OpenLightingProject/open-fixture-library/master/fixtures/${key.replace(/^\/+|\.json$/g, '')}.json`;
