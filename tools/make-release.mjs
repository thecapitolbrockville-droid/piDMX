#!/usr/bin/env node
// Builds the piDMX release bundle: one download that runs on the Pi and on Windows (Node.js 20+).
//   node tools/make-release.mjs [--notes "What's new"] [--repo owner/piDMX-releases] [--skip-build]
// Writes build/release/:
//   pidmx-<version>.tgz   engine, web screens, fixture library, launcher, production node_modules
//                         (serialport ships ready-made builds for Pi, Windows, Mac and Linux PCs)
//   latest.json           the update feed: version, notes, download address and SHA-256
// The GitHub workflow (.github/workflows/release.yml) uploads both to the public releases repo,
// and the installed copies of piDMX find them through
// https://github.com/<repo>/releases/latest/download/latest.json

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const repo = opt('repo', process.env.PIDMX_RELEASES_REPO || 'thecapitolbrockville-droid/piDMX-releases');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const sh = (cmd, a, cwd = root) => execFileSync(cmd, a, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

function notesFor(v) {
  const given = opt('notes');
  if (given) return given;
  try {
    const log = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
    const m = log.match(new RegExp(`^## ${v.replace(/\./g, '\\.')}[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm'));
    if (m) return m[1].trim();
  } catch { /* no changelog */ }
  return `piDMX ${v}`;
}

if (!args.includes('--skip-build')) sh(npm, ['run', 'build']);

const out = path.join(root, 'build', 'release');
const app = path.join(out, 'app');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'engine'), { recursive: true });
for (const f of ['engine.js', 'output-worker.js', 'audio-worker.js']) fs.copyFileSync(path.join(root, 'packages/engine/dist', f), path.join(app, 'engine', f));
fs.cpSync(path.join(root, 'packages/web/dist'), path.join(app, 'web'), { recursive: true });
fs.cpSync(path.join(root, 'packages/engine/library'), path.join(app, 'library'), { recursive: true });
fs.copyFileSync(path.join(root, 'deploy/launcher.mjs'), path.join(app, 'launcher.mjs'));
fs.writeFileSync(path.join(app, 'VERSION'), version + '\n');
fs.mkdirSync(path.join(app, 'deploy'));
for (const f of ['pidmx.service', '99-pidmx-dmx.rules', 'install-pi.sh']) fs.copyFileSync(path.join(root, 'deploy', f), path.join(app, 'deploy', f));
const enginePkg = JSON.parse(fs.readFileSync(path.join(root, 'packages/engine/package.json'), 'utf8'));
const deps = Object.fromEntries(Object.entries(enginePkg.dependencies).filter(([k]) => !k.startsWith('@pidmx/')));
// pin to the exact versions we built and tested with
for (const k of Object.keys(deps)) deps[k] = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', k, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'pidmx-app', version, private: true, type: 'module', dependencies: deps }, null, 2));
sh(npm, ['install', '--omit=dev', '--no-audit', '--no-fund', '--no-package-lock', '--ignore-scripts'], app);
for (const f of ['LICENSE', 'README.md']) if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(app, f));

const tgz = path.join(out, `pidmx-${version}.tgz`);
sh('tar', ['-czf', tgz, '-C', app, '.']);
const buf = fs.readFileSync(tgz);
const feed = {
  version, date: new Date().toISOString().slice(0, 10), notes: notesFor(version),
  bundle: { url: `https://github.com/${repo}/releases/download/v${version}/pidmx-${version}.tgz`, sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length },
};
fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify(feed, null, 2));
fs.writeFileSync(path.join(out, 'RELEASE_NOTES.md'), `${feed.notes}

## Download
- **Windows PC:** \`piDMX-Setup-${version}.exe\`. Run it, then open piDMX from the Start menu.
- **Raspberry Pi (new SD card):** \`piDMX-${version}-raspberry-pi.img.xz\`. Flash it with Raspberry Pi Imager, start the Pi, then open http://pidmx.local
- **Raspberry Pi you already set up:** \`curl -fsSL https://github.com/${repo}/releases/latest/download/install-pi.sh | sudo bash\`

Installed copies of piDMX find this version by themselves (Setup > Updates).
`);
console.log(`\npiDMX ${version}: ${path.relative(root, tgz)} (${(buf.length / 1e6).toFixed(1)} MB), latest.json -> ${repo}`);
