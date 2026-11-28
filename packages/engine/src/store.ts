// Show and live-state storage: plain JSON files, written atomically (write a temp file,
// flush it to disk, then rename) so a power cut can never leave a half-written show.
// The last 20 versions of the show are kept in backups/.

import fs from 'node:fs';
import path from 'node:path';

export class Store {
  constructor(readonly dir: string) {
    fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
  }
  file(name: string) { return path.join(this.dir, name); }

  read<T>(name: string): T | null {
    for (const f of [this.file(name), this.file(name + '.bak')]) {
      try { return JSON.parse(fs.readFileSync(f, 'utf8')) as T; } catch { /* try the next one */ }
    }
    return null;
  }

  write(name: string, data: unknown, backup = false) {
    const target = this.file(name);
    const tmp = target + '.tmp';
    const text = JSON.stringify(data, null, 1);
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(target)) { try { fs.copyFileSync(target, target + '.bak'); } catch {} }
    fs.renameSync(tmp, target);
    if (backup) this.rotateBackup(name, text);
  }

  private lastBackup = 0;
  private rotateBackup(name: string, text: string) {
    const now = Date.now();
    if (now - this.lastBackup < 60_000) return;   // at most one backup a minute
    this.lastBackup = now;
    const dir = path.join(this.dir, 'backups');
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(dir, `${stamp}-${name}`), text);
    const old = fs.readdirSync(dir).filter(f => f.endsWith(name)).sort();
    for (const f of old.slice(0, Math.max(0, old.length - 20))) fs.rmSync(path.join(dir, f), { force: true });
  }
}
