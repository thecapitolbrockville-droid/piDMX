// Builds the boards as one stand-alone page with the 3D venue above them (no engine, no lights):
//   node tools/build-boards-demo.mjs <stage-builder.html> <layout.pidmx-stage.json> <out.html>
import { build } from 'esbuild';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const [src, layoutFile, out] = process.argv.slice(2);
if (!out) { console.error('Usage: build-boards-demo.mjs <stage-builder.html> <layout.json> <out.html>'); process.exit(1); }
const r = await build({
  entryPoints: [fileURLToPath(new URL('../packages/web/src/boards/demo/main.ts', import.meta.url))], bundle: true, write: false, outdir: 'x', format: 'iife', target: 'es2022', charset: 'utf8',
  loader: { '.woff2': 'dataurl', '.woff': 'empty' },
});
const js = r.outputFiles.find(f => f.path.endsWith('.js')).text, css = r.outputFiles.find(f => f.path.endsWith('.css')).text;

let page = fs.readFileSync(src, 'utf8');
const rep = (a, b) => { if (page.split(a).length !== 2) throw new Error('Expected once in the Stage Builder: ' + a); page = page.replace(a, () => b); };
const layout = JSON.parse(fs.readFileSync(layoutFile, 'utf8'));
layout.blueprint = null;
// lanes 5-8 UV / white hang on the back-wall side of their target light, like lanes 1-4
for (const [n, z] of [[5, -1.9431], [6, -0.0381], [7, 1.8669], [8, 3.7719]]) { const f = layout.fixtures.find(x => x.name === `Lane ${n} UV / White`); if (f) f.along = +(1.0668 - (z - 0.25)).toFixed(4); }
const view = { title: 'Axe venue boards', layout, views: [
  { name: 'Front', pos: [0, 7.2, 14], target: [0, 0.2, 0.4] }, { name: 'Lanes 1-4', pos: [2.5, 4.2, 0], target: [-9, 0.8, 0] }, { name: 'Lanes 5-8', pos: [-0.5, 4.2, 0], target: [12, 0.8, 0] }, { name: 'Reception', pos: [2, 3.4, 5.6], target: [2, 1, -3] },
], tour: false, lightsOnly: false, quality: 'mid' };
// keep every lamp allocated (switching lamps on and off recompiles shaders), hide the room outline, and hand over the 3D handles
rep('idx < lim().real && I > 0.01;', 'idx < lim().real;');
rep('edges.position.y = H/2; roomGroup.add(edges);', 'edges.position.y = H/2;');
rep('boot();\n})();', 'window.PIDMX_API = {S: () => S, placeFix, placeAll, dirty, look, applyFill, lim, fixMap, scene, camera, orbit};\nboot();\n})();');
page = page.replace(/<title>.*?<\/title>/, () => `<title>Axe venue boards</title><meta name="claude:search" content="Working lighting desks for an axe-throwing venue, with the venue in 3D above them. Run lane sessions with faders and countdown clocks, start party lighting, call bullseyes and face-offs, record looks onto memory keys, program single lights, and drag controls around to build your own board. Looks like a graphite and wood lighting console.">`);
page = page.replace(/<meta name="viewport"[^>]*>/, '');
const at = page.indexOf('<script src="https://cdn.jsdelivr.net');
const safe = s => s.replace(/<\//g, '<\\/');
const extra = '\nhtml,body{background:#161716}.viz #app{position:absolute;inset:0;width:auto!important;height:100%!important}.viz #app>header{display:none!important}.viz #vhint{display:none}.viz #vbar{background:none!important;padding:8px 12px!important}.viz #vbar button{min-height:36px;border-radius:6px;background:#2a2b2bdd;border-color:#0c0c0c;color:#ece7dc;font:600 14px "Barlow Semi Condensed",sans-serif}.viz #vbar button.on{background:#ece2ca;color:#1b1914}\n';
page = page.slice(0, at) + `<style>${css}${extra}</style>\n<script>window.PIDMX_VIEW = ${safe(JSON.stringify(view))};</script>\n` + page.slice(at) + `\n<script>${safe(js)}</script>\n`;
if (!/^\s*<!doctype/i.test(page)) page = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' + page + '\n</html>';
fs.writeFileSync(out, page);
console.log(`${out}: ${Math.round(page.length / 1024)} KB`);
