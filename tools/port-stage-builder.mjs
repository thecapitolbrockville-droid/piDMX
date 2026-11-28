#!/usr/bin/env node
// Ports the single-file Stage Builder prototype (stage-builder_vN.html) into the piDMX web app.
// Run it again whenever a new prototype version arrives:
//   node tools/port-stage-builder.mjs path/to/stage-builder_v23.html [path/to/venue-plan.jpg]
// It writes packages/web/stage.html and packages/web/src/stage/builder.js, replacing the
// three.js CDN scripts with the bundled copy and exposing a few hooks for the live engine link.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
if (!src) { console.error('usage: port-stage-builder.mjs <stage-builder_vN.html> [venue-plan.jpg]'); process.exit(1); }
const html = fs.readFileSync(src, 'utf8');

const scriptStart = html.lastIndexOf('<script>');
const scriptEnd = html.lastIndexOf('</script>');
if (scriptStart < 0 || scriptEnd < scriptStart) throw new Error('Could not find the main <script> block');
let js = html.slice(scriptStart + '<script>'.length, scriptEnd);
let page = html.slice(0, scriptStart) + html.slice(scriptEnd + '</script>'.length);
page = page.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/three[^"]*"><\/script>\s*/g, '');

// fixture 3D models: let the app pick a model per fixture (packages/web/src/stage/models.ts)
const PATCHES = [
  ['const B = BODY[KINDS[f.kind].body || f.kind] || BODY.par;',
   'const B = (window.__pidmxModelFor && window.__pidmxModelFor(f)) || BODY[KINDS[f.kind].body || f.kind] || BODY.par;'],
  ["let yoke = null; if (f.kind==='spot'){ yoke = new THREE.Mesh(yokeGeo, M.body); mount.add(yoke); }",
   "let yoke = null; if (B.yoke || f.kind==='spot'){ yoke = new THREE.Mesh(B.yoke || yokeGeo, M.body); mount.add(yoke); } if (B.yoke) clamp_.visible = false;"],
  ['const e = {mount, aim, clamp:clamp_, yoke, body, lensMat, beam, beamMat, pool, poolMat, pick};',
   'const e = {mount, aim, clamp:clamp_, yoke, body, lensMat, beam, beamMat, pool, poolMat, pick, drop: B.drop, yokeY: B.yoke ? 0 : 0.06};'],
  ["const off = (f.kind==='bar'||f.kind==='strobe') ? 0.14 : 0.26;",
   "const off = e.drop ?? ((f.kind==='bar'||f.kind==='strobe') ? 0.14 : 0.26);"],
  ['if (e.yoke){ e.yoke.position.set(0, sgn*0.06, 0);',
   'if (e.yoke){ e.yoke.position.set(0, sgn*(e.yokeY ?? 0.06), 0);'],
];
for (const [from, to] of PATCHES) {
  if (!js.includes(from)) throw new Error('The prototype changed; update PATCHES in port-stage-builder.mjs for: ' + from.slice(0, 60));
  js = js.replace(from, to);
}

// hooks for the live link, placed just before the builder boots
const bootAt = js.lastIndexOf('boot();');
if (bootAt < 0) throw new Error('Could not find boot()');
const hooks = `
/* ---------- piDMX app hooks (added by tools/port-stage-builder.mjs) ---------- */
window.__pidmxStage = {
  get S(){ return S; }, KINDS, look, placeFix, placeAll, dirty, toast, layoutJSON, loadLayoutText,
  rebuildFixtures: () => { for (const f of S.fixtures) buildFix(f); dirty(); },
  loadMyVenue: typeof loadMyVenue === 'function' ? loadMyVenue : undefined,
  fixVisual: id => fixMap.get(id),
};
`;
js = js.slice(0, bootAt) + hooks + js.slice(bootAt);
js = `// Generated from ${path.basename(src)} by tools/port-stage-builder.mjs. Do not edit by hand:\n// change the prototype, then run "npm run port-stage -- <file>".\n/* eslint-disable */\n// @ts-nocheck\nimport { THREE } from './three-shim.js';\n` + js;

const titleFixed = page.replace(/<title>[^<]*<\/title>/, '<title>piDMX 3D</title>');
const withHead = titleFixed.startsWith('<!doctype') ? titleFixed : `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<link rel="icon" href="./icon.svg">\n` + titleFixed;
const out = withHead.replace(/(<div id="app">)/, '$1').trimEnd() + `\n<script type="module" src="./src/stage/main.ts"></script>\n`;

fs.writeFileSync(path.join(root, 'packages/web/stage.html'), out);
fs.writeFileSync(path.join(root, 'packages/web/src/stage/builder.js'), js);
const plan = process.argv[3] ?? path.join(path.dirname(src), 'venue-plan.jpg');
if (fs.existsSync(plan)) fs.copyFileSync(plan, path.join(root, 'packages/web/public/venue-plan.jpg'));
console.log(`Ported ${path.basename(src)} -> packages/web/stage.html + src/stage/builder.js (${Math.round(js.length / 1024)} KB)`);
