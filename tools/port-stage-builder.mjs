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

// the main block is the last <script> tag on a line of its own (the code itself contains '<script>' strings)
const scriptStart = html.lastIndexOf('\n<script>\n') + 1;
const scriptEnd = html.lastIndexOf('</script>');
if (scriptStart < 1 || scriptEnd < scriptStart) throw new Error('Could not find the main <script> block');
let js = html.slice(scriptStart + '<script>'.length, scriptEnd);
let page = html.slice(0, scriptStart) + html.slice(scriptEnd + '</script>'.length);
page = page.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/three[^"]*"><\/script>\s*/g, '');

// fixture 3D models: let the app pick a model per fixture (packages/web/src/stage/models.ts)
const PATCHES = [
  // lets live.ts know when the sample venue has finished loading
  ["  fetch('venue-plan.jpg').then(", "  return fetch('venue-plan.jpg').then("],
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
  // beam softness (diffusion, packages/core/src/diffusion.ts): 0 = hard spot, 100 = full frost.
  // It softens the beam's edge in haze, the spotlight penumbra and the pool's falloff, and frost spreads the beam a little wider.
  ['uniform vec3 color; uniform float opacity;', 'uniform vec3 color; uniform float opacity; uniform float soft;'],
  ['pow(abs(dot(vN,vV)),1.6)', 'pow(abs(dot(vN,vV)),mix(0.55,3.4,soft))'],
  ['uniforms:{color:{value:new THREE.Color()}, opacity:{value:.5}}', 'uniforms:{color:{value:new THREE.Color()}, opacity:{value:.5}, soft:{value:.35}}'],
  ['const poolGeo = new THREE.PlaneGeometry(2,2);',
   `const poolTexs = new Map();
function poolTexFor(d){   // light pool with a hard edge (d=0) to a long, soft falloff (d=1); 6 cached steps
  const k = Math.round(clamp(d,0,1)*5); if (poolTexs.has(k)) return poolTexs.get(k);
  const s = k/5, c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64,64,0,64,64,64);
  if (s < 0.01){ gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(.78,'rgba(255,255,255,.95)'); gr.addColorStop(.86,'rgba(255,255,255,.35)'); gr.addColorStop(.92,'rgba(255,255,255,0)'); gr.addColorStop(1,'rgba(255,255,255,0)'); }
  else for (let i = 0; i <= 12; i++){ const x = i/12, edge = 0.9 - 0.25*s, w = 0.05 + 0.6*s; const a = x < edge - w ? 1 : x > edge + w*0.6 ? 0 : 0.5 + 0.5*Math.cos(Math.PI*(x-(edge-w))/(w*1.6)); gr.addColorStop(x, 'rgba(255,255,255,' + Math.max(0,Math.min(1,a)).toFixed(3) + ')'); }
  g.fillStyle = gr; g.fillRect(0,0,128,128); const t = new THREE.CanvasTexture(c); poolTexs.set(k, t); return t; }
const poolGeo = new THREE.PlaneGeometry(2,2);`],
  ['const half = rad(clamp(f.beam,1,120)/2), r = len*Math.tan(half);',
   'const dif = clamp((f.diffusion ?? 35)/100, 0, 1), beamA = clamp(f.beam*(1+0.45*dif), 1, 140);\n  const half = rad(beamA/2), r = len*Math.tan(half);'],
  ['e.beamMat.uniforms.color.value.copy(col);', 'e.beamMat.uniforms.color.value.copy(col); e.beamMat.uniforms.soft.value = dif;'],
  ['(14/Math.max(8,f.beam))**0.35;', '(14/Math.max(8,f.beam))**0.35 * (1 - 0.4*dif);'],
  ['e.spot.intensity = 2.4 * I * (25/Math.max(10,f.beam))**0.4;', 'e.spot.intensity = 2.4 * I * (25/Math.max(10,f.beam))**0.4 / (1 + 0.5*dif); e.spot.penumbra = 0.06 + 0.92*dif;'],
  ['e.spot.angle = Math.min(rad(clamp(f.beam,2,120)/2) * 1.08, Math.PI/2.2);', 'e.spot.angle = Math.min(rad(clamp(beamA,2,140)/2) * (1.02 + 0.12*dif), Math.PI/2.2);'],
  ['e.pool.visible = true;', 'e.pool.visible = true; { const pt = poolTexFor(dif); if (e.poolMat.map !== pt){ e.poolMat.map = pt; e.poolMat.needsUpdate = true; } }'],
  ['} else e.pool.visible = false;', '  e.poolMat.color.multiplyScalar(1/(1 + 0.55*dif));   // the same light spread over a wider, softer pool\n  } else e.pool.visible = false;'],
  ["F.num('Beam angle', ()=>f.beam, v=>{ f.beam = v; changedFix(f); }, 2, 120, 1, '°');",
   `F.num('Beam angle', ()=>f.beam, v=>{ f.beam = v; changedFix(f); }, 2, 120, 1, '°');
  { const setD = (v, done) => { f.diffusion = v; changedFix(f, done); if (done !== false && window.__pidmxSetDiffusion) window.__pidmxSetDiffusion([f], v); };
    F.range('Beam softness', ()=>f.diffusion ?? 35, setD, 0, 100, 1);
    F.buttons([['Hard', ()=>{ setD(0); renderPane(); }], ['Medium', ()=>{ setD(35); renderPane(); }], ['Soft', ()=>{ setD(65); renderPane(); }], ['Frost', ()=>{ setD(100); renderPane(); }]]);
    F.note('How harsh the edge of the beam is: Hard is a crisp spot, Frost is a soft, even wash.' + (f.diffusionLink ? ' This light has a real ' + f.diffusionLink + ' channel, so piDMX sends it to the light too.' : ' Shown in 3D only (add a frost gel or diffuser to change the real light).')); }`],
  ["F.num('Beam angle', ()=>list[0].beam, v=>all(f=>f.beam=v), 2, 120, 1, '°');",
   `F.num('Beam angle', ()=>list[0].beam, v=>all(f=>f.beam=v), 2, 120, 1, '°');
  { const setD = (v, done) => { all(f=>f.diffusion=v, done); if (done !== false && window.__pidmxSetDiffusion) window.__pidmxSetDiffusion(list, v); };
    F.range('Beam softness', ()=>list[0].diffusion ?? 35, setD, 0, 100, 1);
    F.buttons([['Hard', ()=>{ setD(0); renderPane(); }], ['Medium', ()=>{ setD(35); renderPane(); }], ['Soft', ()=>{ setD(65); renderPane(); }], ['Frost', ()=>{ setD(100); renderPane(); }]]); }`],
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
  get S(){ return S; }, camera, orbit, KINDS, look, placeFix, placeAll, dirty, toast, layoutJSON, loadLayoutText,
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
// the stand-alone prototype doubles as the template for "Share 3D walkthrough" exports (see src/stage/walkthrough-hook.ts)
fs.copyFileSync(src, path.join(root, 'packages/web/public/walkthrough-template.html'));
const plan = process.argv[3] ?? path.join(path.dirname(src), 'venue-plan.jpg');
if (fs.existsSync(plan)) fs.copyFileSync(plan, path.join(root, 'packages/web/public/venue-plan.jpg'));
console.log(`Ported ${path.basename(src)} -> packages/web/stage.html + src/stage/builder.js (${Math.round(js.length / 1024)} KB)`);
