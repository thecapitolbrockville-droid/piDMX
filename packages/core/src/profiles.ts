import type { ChannelDef, ChannelType, FixtureProfile, ModeDef, Range } from './types.js';

const ch = (name: string, type: ChannelType, extra: Partial<ChannelDef> = {}): ChannelDef => ({ name, type, default: 0, ...extra });

const STROBE_RANGES: Range[] = [
  { from: 0, to: 9, label: 'Off' },
  { from: 10, to: 255, label: 'Strobe slow to fast' },
];
const PROGRAM_RANGES: Range[] = [
  { from: 0, to: 9, label: 'Off (manual colour)' },
  { from: 10, to: 255, label: 'Built-in programs' },
];
const SOUND_RANGES: Range[] = [
  { from: 0, to: 127, label: 'Off' },
  { from: 128, to: 255, label: 'Sound active' },
];

/** Common channel set used by the generic RGB/RGBW profiles. */
const GENERIC_CHANNELS: Record<string, ChannelDef> = {
  Dimmer: ch('Dimmer', 'intensity', { highlight: 255 }),
  Red: ch('Red', 'red', { highlight: 255 }),
  Green: ch('Green', 'green', { highlight: 255 }),
  Blue: ch('Blue', 'blue', { highlight: 255 }),
  White: ch('White', 'white', { highlight: 255 }),
  Strobe: ch('Strobe', 'strobe', { ranges: STROBE_RANGES }),
  Programs: ch('Programs', 'program', { ranges: PROGRAM_RANGES }),
  Speed: ch('Speed', 'speed'),
  Sound: ch('Sound', 'sound', { ranges: SOUND_RANGES }),
};

function generic(id: string, model: string, modes: ModeDef[], shape: 'par' | 'dimmer' | 'wash' = 'par', notes?: string): FixtureProfile {
  const used = new Set(modes.flatMap(m => m.channels).filter((c): c is string => !!c));
  const channels: Record<string, ChannelDef> = {};
  for (const n of used) channels[n] = { ...(GENERIC_CHANNELS[n] ?? ch(n, 'generic')) };
  return { id, manufacturer: 'Generic', model, source: 'builtin', channels, modes, physical: { shape, beamAngle: 25 }, notes };
}

export const BUILTIN_PROFILES: FixtureProfile[] = [
  generic('generic-rgb', 'RGB par', [
    { name: '3ch', channels: ['Red', 'Green', 'Blue'] },
    { name: '4ch', channels: ['Dimmer', 'Red', 'Green', 'Blue'] },
    { name: '8ch', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Strobe', 'Programs', 'Speed', 'Sound'] },
  ], 'par', 'Default channel order for budget RGB lights. If yours differs, copy this profile and fix the order.'),
  generic('generic-rgbw', 'RGBW par', [
    { name: '4ch', channels: ['Red', 'Green', 'Blue', 'White'] },
    { name: '8ch', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe', 'Programs', 'Speed'] },
  ]),
  generic('generic-dimmer', 'Dimmer', [{ name: '1ch', channels: ['Dimmer'] }], 'dimmer'),
  generic('generic-36led-mini-flat-par', '36 LED Mini Flat Par', [
    { name: '3ch', channels: ['Red', 'Green', 'Blue'] },
    { name: '7ch', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Strobe', 'Programs', 'Speed'] },
  ], 'par', '7ch order is the common one for this light but is not guaranteed. Check it with Channel test.'),
  {
    id: 'generic-16ch-effect', manufacturer: 'Generic', model: 'Effect / party light (unknown 16ch)', source: 'builtin',
    channels: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`Ch ${i + 1}`, ch(`Ch ${i + 1}`, 'generic')])),
    modes: [{ name: '16ch', channels: Array.from({ length: 16 }, (_, i) => `Ch ${i + 1}`) }],
    physical: { shape: 'wash', beamAngle: 45 },
    notes: 'Placeholder until the real channel chart is known. Run the "What is this light?" wizard on it.',
  },
];

export class ProfileRegistry {
  private map = new Map<string, FixtureProfile>();
  constructor(custom: FixtureProfile[] = []) {
    for (const p of BUILTIN_PROFILES) this.map.set(p.id, p);
    for (const p of custom) this.map.set(p.id, p);
  }
  get(id: string): FixtureProfile | undefined { return this.map.get(id); }
  all(): FixtureProfile[] { return [...this.map.values()]; }
  mode(profileId: string, mode: string): ModeDef | undefined {
    return this.get(profileId)?.modes.find(m => m.name === mode);
  }
}

export function footprint(mode: ModeDef | undefined): number {
  return mode ? mode.channels.length : 0;
}

/** Copy a profile so the user can fix its channel order (the "Channel order" quick editor). */
export function cloneProfile(p: FixtureProfile, newId: string, model: string): FixtureProfile {
  return { ...structuredClone(p), id: newId, model, source: 'custom' };
}

/** OFL-style JSON export of a profile (close to the Open Fixture Library format). */
export function toOflJson(p: FixtureProfile): unknown {
  const capOf = (c: ChannelDef): unknown => {
    const simple: Partial<Record<ChannelType, unknown>> = {
      intensity: { type: 'Intensity' },
      red: { type: 'ColorIntensity', color: 'Red' }, green: { type: 'ColorIntensity', color: 'Green' },
      blue: { type: 'ColorIntensity', color: 'Blue' }, white: { type: 'ColorIntensity', color: 'White' },
      amber: { type: 'ColorIntensity', color: 'Amber' }, uv: { type: 'ColorIntensity', color: 'UV' },
      pan: { type: 'Pan' }, tilt: { type: 'Tilt' }, speed: { type: 'Speed' }, focus: { type: 'Focus' }, zoom: { type: 'Zoom' },
    };
    if (c.ranges?.length) return { capabilities: c.ranges.map(r => ({ dmxRange: [r.from, r.to], type: 'Generic', comment: r.label })) };
    return { capability: simple[c.type] ?? { type: 'Generic' } };
  };
  return {
    $schema: 'https://raw.githubusercontent.com/OpenLightingProject/open-fixture-library/master/schemas/fixture.json',
    name: p.model,
    categories: ['Color Changer'],
    meta: { authors: ['piDMX'], createDate: new Date().toISOString().slice(0, 10), lastModifyDate: new Date().toISOString().slice(0, 10) },
    comment: p.notes,
    availableChannels: Object.fromEntries(Object.values(p.channels).filter(c => !c.fineOf).map(c => [c.name, {
      ...(c.default ? { defaultValue: c.default } : {}),
      ...(Object.values(p.channels).some(f => f.fineOf === c.name) ? { fineChannelAliases: Object.values(p.channels).filter(f => f.fineOf === c.name).map(f => f.name) } : {}),
      ...(capOf(c) as object),
    }])),
    modes: p.modes.map(m => ({ name: m.name, channels: m.channels })),
  };
}
