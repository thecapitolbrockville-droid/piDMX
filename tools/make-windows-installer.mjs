#!/usr/bin/env node
// Builds the Windows installer from the release bundle (run tools/make-release.mjs first).
//   node tools/make-windows-installer.mjs [--node 22.12.0]
// Needs makensis (NSIS) and tar; downloads the matching Node.js for Windows (x64) once into build/cache.
// Writes build/release/piDMX-Setup-<version>.exe

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const nodeVer = opt('node', '22.12.0');
const rel = path.join(root, 'build', 'release');
const bundle = path.join(rel, `pidmx-${version}.tgz`);
if (!fs.existsSync(bundle)) throw new Error(`Missing ${bundle}: run node tools/make-release.mjs first`);

const cache = path.join(root, 'build', 'cache'); fs.mkdirSync(cache, { recursive: true });
const zip = path.join(cache, `node-v${nodeVer}-win-x64.zip`);
if (!fs.existsSync(zip)) {
  console.log(`Downloading Node.js ${nodeVer} for Windows`);
  const res = await fetch(`https://nodejs.org/dist/v${nodeVer}/node-v${nodeVer}-win-x64.zip`);
  if (!res.ok) throw new Error(`Node.js download failed: ${res.status}`);
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
}
const stage = path.join(root, 'build', 'win');
fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(path.join(stage, 'app'), { recursive: true });
execFileSync('tar', ['-xzf', bundle, '-C', path.join(stage, 'app')], { stdio: 'inherit' });
// pull node.exe out of the zip (python's zipfile, unzip, or Windows tar can all read zips; use what is there)
const nodeExe = `node-v${nodeVer}-win-x64/node.exe`;
try { execFileSync('unzip', ['-o', '-j', zip, nodeExe, '-d', stage], { stdio: 'ignore' }); }
catch { execFileSync('tar', ['-xf', zip, '-C', stage, '--strip-components=1', nodeExe], { stdio: 'inherit' }); }
if (!fs.existsSync(path.join(stage, 'node.exe'))) throw new Error('could not extract node.exe');

const out = path.join(rel, `piDMX-Setup-${version}.exe`);
execFileSync('makensis', ['-V2', `-DVERSION=${version}`, `-DSTAGE=${stage}`, `-DOUTFILE=${out}`, path.join(root, 'deploy/windows/pidmx.nsi')], { stdio: 'inherit' });
console.log(`Windows installer: ${path.relative(root, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
