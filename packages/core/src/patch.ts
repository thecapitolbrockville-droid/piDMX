import { footprint, ProfileRegistry } from './profiles.js';
import type { PatchedFixture } from './types.js';

export interface PatchIssue {
  kind: 'overlap' | 'past-512' | 'bad-address' | 'unknown-profile' | 'shared';
  fixtureId: string;
  otherId?: string;
  message: string;
}

export function fixtureFootprint(reg: ProfileRegistry, f: PatchedFixture): number {
  return footprint(reg.mode(f.profileId, f.mode));
}

/** Two fixtures on the same address with the same profile and mode are treated as one look on purpose (e.g. 8 ceiling heads on d289). */
export function isIntentionalShare(a: PatchedFixture, b: PatchedFixture): boolean {
  if (a.linkedTo === b.id || b.linkedTo === a.id) return true;
  return a.universe === b.universe && a.address === b.address && a.profileId === b.profileId && a.mode === b.mode;
}

export function checkPatch(reg: ProfileRegistry, fixtures: PatchedFixture[]): PatchIssue[] {
  const issues: PatchIssue[] = [];
  for (const f of fixtures) {
    const fp = fixtureFootprint(reg, f);
    if (!reg.get(f.profileId)) issues.push({ kind: 'unknown-profile', fixtureId: f.id, message: `${f.name}: profile "${f.profileId}" is missing` });
    if (!Number.isInteger(f.address) || f.address < 1 || f.address > 512) issues.push({ kind: 'bad-address', fixtureId: f.id, message: `${f.name}: address must be 1 to 512` });
    else if (f.address + fp - 1 > 512) issues.push({ kind: 'past-512', fixtureId: f.id, message: `${f.name}: runs past channel 512 (needs ${fp} channels from ${f.address})` });
  }
  for (let i = 0; i < fixtures.length; i++) {
    for (let j = i + 1; j < fixtures.length; j++) {
      const a = fixtures[i], b = fixtures[j];
      if (a.universe !== b.universe) continue;
      const fa = fixtureFootprint(reg, a), fb = fixtureFootprint(reg, b);
      if (a.address <= b.address + fb - 1 && b.address <= a.address + fa - 1) {
        if (isIntentionalShare(a, b)) issues.push({ kind: 'shared', fixtureId: b.id, otherId: a.id, message: `${b.name} shares d${pad3(a.address)} with ${a.name} (they always do the same thing)` });
        else issues.push({ kind: 'overlap', fixtureId: b.id, otherId: a.id, message: `${b.name} (d${pad3(b.address)}-${pad3(b.address + fb - 1)}) overlaps ${a.name} (d${pad3(a.address)}-${pad3(a.address + fa - 1)})` });
      }
    }
  }
  return issues;
}

/** First start address where `size` channels fit in the universe, or null if it is full. */
export function nextFreeAddress(reg: ProfileRegistry, fixtures: PatchedFixture[], universe: number, size: number, from = 1, ignoreId?: string): number | null {
  const used = usageMap(reg, fixtures.filter(f => f.id !== ignoreId), universe);
  for (let a = Math.max(1, from); a + size - 1 <= 512; a++) {
    let ok = true;
    for (let c = a; c < a + size; c++) if (used[c - 1]) { ok = false; a = c; break; }
    if (ok) return a;
  }
  return null;
}

/** 512 entries: fixture id using each channel (first one wins), or null. */
export function usageMap(reg: ProfileRegistry, fixtures: PatchedFixture[], universe: number): (string | null)[] {
  const map: (string | null)[] = new Array(512).fill(null);
  for (const f of fixtures) {
    if (f.universe !== universe) continue;
    const fp = fixtureFootprint(reg, f);
    for (let c = f.address; c < f.address + fp && c <= 512; c++) if (c >= 1 && !map[c - 1]) map[c - 1] = f.id;
  }
  return map;
}

export const pad3 = (n: number) => String(n).padStart(3, '0');

/** "Set fixture to d025, mode 8ch" */
export function addressLabel(f: PatchedFixture): string {
  return `Set to d${pad3(f.address)}, mode ${f.mode}` + (f.universe !== 1 ? `, universe ${f.universe}` : '');
}

/** Obey-70 style label: each fixture button covers 16 channels (1A = 1-16, 1B = 17-32 ...). */
export function obeyButton(address: number): string {
  const block = Math.floor((address - 1) / 16);
  const button = Math.floor(block / 2) + 1;
  return `${button}${block % 2 === 0 ? 'A' : 'B'} ch ${((address - 1) % 16) + 1}`;
}
