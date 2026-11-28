// Offline copy of the Open Fixture Library (MIT licence, see library/OFL-LICENSE.txt).
// The small index is used for searching; the full snapshot is unzipped the first time a light is imported.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromOfl, type FixtureProfile } from '@pidmx/core';

export interface LibraryEntry { id: string; manufacturer: string; name: string; categories: string[]; modes: { name: string; channels: number }[] }
export interface LibraryInfo { available: boolean; fixtures: number; manufacturers: number; date?: string; commit?: string; dir: string }

export class FixtureLibrary {
  private index: LibraryEntry[] | null = null;
  private meta: Record<string, unknown> = {};
  private snapshot: { manufacturers: Record<string, { name: string }>; fixtures: Record<string, any> } | null = null;

  constructor(readonly dir: string) {}

  private file(prefix: string) {
    try { return fs.readdirSync(this.dir).filter(f => f.startsWith(prefix)).sort().pop(); } catch { return undefined; }
  }

  private loadIndex(): LibraryEntry[] {
    if (this.index) return this.index;
    const f = this.file('ofl-index-');
    if (!f) return (this.index = []);
    const j = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8'));
    this.meta = j.meta ?? {};
    this.index = j.fixtures ?? [];
    return this.index!;
  }

  info(): LibraryInfo {
    const idx = this.loadIndex();
    return { available: idx.length > 0, fixtures: idx.length, manufacturers: new Set(idx.map(e => e.manufacturer)).size, date: this.meta.commit_date as string, commit: String(this.meta.repo_commit ?? '').slice(0, 8), dir: this.dir };
  }

  /** Every word must match the manufacturer, name, category or a mode like "7ch". Best matches first. */
  search(query: string, limit = 60): (LibraryEntry & { score: number })[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const out: (LibraryEntry & { score: number })[] = [];
    for (const e of this.loadIndex()) {
      const name = e.name.toLowerCase(), man = e.manufacturer.toLowerCase();
      const hay = `${man} ${name} ${e.id} ${e.categories.join(' ').toLowerCase()} ${e.modes.map(m => m.channels + 'ch').join(' ')}`;
      if (!words.every(w => hay.includes(w))) continue;
      let score = 0;
      for (const w of words) { if (name.startsWith(w)) score += 3; else if (name.includes(w)) score += 2; if (man.startsWith(w)) score += 2; }
      out.push({ ...e, score });
    }
    return out.sort((a, b) => b.score - a.score || a.manufacturer.localeCompare(b.manufacturer) || a.name.localeCompare(b.name)).slice(0, limit);
  }

  private loadSnapshot() {
    if (this.snapshot) return this.snapshot;
    const f = this.file('ofl-snapshot-');
    if (!f) throw new Error('The offline fixture library is not installed.');
    this.snapshot = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(this.dir, f))).toString('utf8'));
    return this.snapshot!;
  }

  has(key: string) { return this.loadIndex().some(e => e.id === key); }

  /** Full profile for "manufacturer/fixture", or null if it isn't in the offline copy. */
  profile(key: string): FixtureProfile | null {
    const snap = this.loadSnapshot();
    let json = snap.fixtures[key];
    for (let i = 0; json?.redirectTo && i < 3; i++) json = snap.fixtures[json.redirectTo];   // "same light, other brand"
    if (!json) return null;
    return fromOfl(json, { key, manufacturer: snap.manufacturers[key.split('/')[0]]?.name });
  }

  licence(): string {
    try { return fs.readFileSync(path.join(this.dir, 'OFL-LICENSE.txt'), 'utf8'); } catch { return ''; }
  }
}
