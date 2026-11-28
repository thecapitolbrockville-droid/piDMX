import type { ChannelType } from './types.js';

export interface RGB { r: number; g: number; b: number }

export function hexToRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 255, g: 255, b: 255 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

export const COLOR_TYPES: ReadonlySet<ChannelType> = new Set(['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'cyan', 'magenta', 'yellow']);
export const isColor = (t: ChannelType) => COLOR_TYPES.has(t);

/** Channel values a colour picker sets for a fixture with these channel types. */
export function colorToChannelValues(hex: string, channels: { name: string; type: ChannelType }[]): Record<string, number> {
  const { r, g, b } = hexToRgb(hex);
  const w = Math.min(r, g, b);
  const out: Record<string, number> = {};
  const hasRgb = channels.some(c => c.type === 'red');
  for (const c of channels) {
    switch (c.type) {
      case 'red': out[c.name] = r; break;
      case 'green': out[c.name] = g; break;
      case 'blue': out[c.name] = b; break;
      case 'white': out[c.name] = hasRgb ? w : Math.round((r + g + b) / 3); break;
      case 'cyan': out[c.name] = 255 - r; break;
      case 'magenta': out[c.name] = 255 - g; break;
      case 'yellow': out[c.name] = 255 - b; break;
      case 'amber': case 'uv': case 'lime': out[c.name] = 0; break;
    }
  }
  return out;
}

/** Turn a fixture's channel values back into a visible colour and brightness (for the 3D view and the DMX monitor). */
export function channelValuesToLook(values: { type: ChannelType; value: number }[]): { color: RGB; intensity: number } {
  let r = 0, g = 0, b = 0, dim: number | null = null, hasColor = false, generic = 0, genericCount = 0;
  for (const { type, value } of values) {
    switch (type) {
      case 'red': r += value; hasColor = true; break;
      case 'green': g += value; hasColor = true; break;
      case 'blue': b += value; hasColor = true; break;
      case 'white': r += value; g += value; b += value; hasColor = true; break;
      case 'amber': r += value; g += value * 0.75; hasColor = true; break;
      case 'lime': r += value * 0.6; g += value; hasColor = true; break;
      case 'uv': r += value * 0.35; b += value * 0.9; hasColor = true; break;
      case 'cyan': r -= value; hasColor = true; break;
      case 'intensity': dim = dim === null ? value : Math.max(dim, value); break;
      case 'generic': generic = Math.max(generic, value); genericCount++; break;
    }
  }
  if (!hasColor) {
    // dimmer-only or unknown fixture: show it as warm white at its level
    const lvl = dim ?? (genericCount ? generic : 0);
    return { color: { r: 255, g: 236, b: 200 }, intensity: lvl / 255 };
  }
  const peak = Math.max(r, g, b, 1);
  const color = { r: Math.min(255, (r / peak) * 255), g: Math.min(255, (g / peak) * 255), b: Math.min(255, (b / peak) * 255) };
  const colorLevel = Math.min(1, peak / 255);
  return { color, intensity: (dim === null ? 1 : dim / 255) * colorLevel };
}
