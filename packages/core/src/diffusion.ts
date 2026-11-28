// Beam softness ("diffusion"): how hard or soft the edge of a light's beam is,
// from a crisp spot (0) to a fully frosted wash (100).
// On most lights this is a physical thing (the lens, or a frost gel you add), so piDMX stores it
// per light and uses it for the 3D view. If a light has a real frost or zoom channel, the setting
// is linked to that channel: it becomes the channel's resting value, and the 3D view reads the
// channel's live DMX value, so a scene that changes the frost also changes the 3D beam.

import type { ChannelDef, ChannelType, FixtureProfile, PatchedFixture } from './types.js';

export interface DiffusionPreset { id: 'hard' | 'medium' | 'soft' | 'frost'; label: string; value: number; hint: string }

export const DIFFUSION_PRESETS: readonly DiffusionPreset[] = [
  { id: 'hard', label: 'Hard', value: 0, hint: 'Crisp, sharp-edged spot' },
  { id: 'medium', label: 'Medium', value: 35, hint: 'Slightly soft edge, like most LED pars' },
  { id: 'soft', label: 'Soft', value: 65, hint: 'Soft wash with a gentle edge' },
  { id: 'frost', label: 'Frost', value: 100, hint: 'Fully frosted: wide, even, no edge' },
];

export const clampDiffusion = (v: unknown): number => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

/** The preset closest to a value, for showing "Soft" next to 62. */
export function diffusionPreset(v: number): DiffusionPreset {
  return DIFFUSION_PRESETS.reduce((a, b) => (Math.abs(b.value - v) < Math.abs(a.value - v) ? b : a));
}

/** What a light looks like out of the box, guessed from its shape and name. */
export function defaultDiffusion(profile: FixtureProfile | undefined): number {
  if (!profile) return 35;
  const name = `${profile.manufacturer} ${profile.model}`.toLowerCase();
  const shape = profile.physical?.shape;
  if (shape === 'spot' || shape === 'scanner' || /\b(spot|profile|beam|scanner|laser)\b/.test(name)) return 10;
  if (shape === 'wash' || /\b(wash|fresnel|flood|frost)\b/.test(name)) return 60;
  if (shape === 'strobe' || /strobe/.test(name)) return 80;
  if (shape === 'bar' || /\bbar\b/.test(name)) return 50;
  if (/wall/.test(name)) return 45;
  return 35;
}

const LINK_ORDER: ChannelType[] = ['frost', 'zoom'];

/** The channel that really changes the beam's softness, if the light has one (frost first, then zoom). */
export function diffusionChannel<T extends { name: string; def: ChannelDef }>(channels: T[]): T | undefined {
  for (const t of LINK_ORDER) { const c = channels.find(x => x.def.type === t && !x.def.locked); if (c) return c; }
  return undefined;
}

/** DMX value for a frost/zoom channel at a given softness. Zoom: narrow = hard, wide = soft. */
export const diffusionToDmx = (d: number): number => Math.round(clampDiffusion(d) * 2.55);
export const dmxToDiffusion = (v: number): number => Math.round((Math.max(0, Math.min(255, v)) / 255) * 100);

/** The softness to use for a patched light when no frost/zoom channel says otherwise. */
export function fixtureDiffusion(f: PatchedFixture, profile: FixtureProfile | undefined): number {
  return f.diffusion !== undefined ? clampDiffusion(f.diffusion) : defaultDiffusion(profile);
}

/** The channels of a patched light in its mode, with their definitions. */
export function modeChannels(f: PatchedFixture, profile: FixtureProfile | undefined): { name: string; def: ChannelDef; offset: number }[] {
  const m = profile?.modes.find(x => x.name === f.mode);
  if (!profile || !m) return [];
  const out: { name: string; def: ChannelDef; offset: number }[] = [];
  m.channels.forEach((name, offset) => { if (name) out.push({ name, def: profile.channels[name] ?? { name, type: 'generic' }, offset }); });
  return out;
}

/** Softness the light has right now: from its frost/zoom channel's DMX value when it has one, else its setting. */
export function liveDiffusion(f: PatchedFixture, profile: FixtureProfile | undefined, frame: Uint8Array | undefined): { value: number; linked: string | null } {
  const ch = diffusionChannel(modeChannels(f, profile));
  if (ch && frame) return { value: dmxToDiffusion(frame[f.address - 1 + ch.offset] ?? 0), linked: ch.name };
  return { value: fixtureDiffusion(f, profile), linked: ch ? ch.name : null };
}
