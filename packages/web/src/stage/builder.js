// Generated from stage-builder_v27.html by tools/port-stage-builder.mjs. Do not edit by hand:
// change the prototype, then run "npm run port-stage -- <file>".
/* eslint-disable */
// @ts-nocheck
import { THREE } from './three-shim.js';

(function(){
'use strict';
const $ = s => document.querySelector(s);
// An exported walkthrough page sets window.PIDMX_VIEW = {title, layout, views, tour, lightsOnly} before this script runs.
const VIEW = window.PIDMX_VIEW || null, VIEWER = !!VIEW;
if (VIEWER) document.documentElement.classList.add('viewer');
// Keep a copy of this page's own code, so "Share 3D walkthrough" can write a stand-alone page from it.
const SELF = (() => { const sc = document.currentScript;
  return { script: sc ? sc.textContent : '',
    style: [...document.querySelectorAll('style')].filter(x => x.textContent.includes('lighting-console shell')).map(x => x.outerHTML).join('\n'),
    body: ['app','modal','toast','fileBp','fileLayout'].map(id => { const el = document.getElementById(id); return el ? el.outerHTML : ''; }).join('\n') }; })();
const FT = 0.3048, IN = 0.0254;
const ft = v => v*FT;
const deg = r => r*180/Math.PI, rad = d => d*Math.PI/180;
const uid = () => Math.random().toString(36).slice(2,9);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- Fixture types ---------- */
const KINDS = {
  rgb4:   {label:'RGB par 4ch',  beam:25, ch:4,  color:'#ffd9a0', body:'par'},
  rgb8:   {label:'RGB par 8ch',  beam:25, ch:8,  color:'#ffd9a0', body:'par'},
  par:    {label:'LED par',      beam:25, ch:8,  color:'#ffd9a0'},
  wash:   {label:'Wash',         beam:45, ch:10, color:'#8fb8ff'},
  spot:   {label:'Moving head',  beam:14, ch:16, color:'#ffffff'},
  bar:    {label:'LED bar',      beam:30, ch:12, color:'#c070ff'},
  strobe: {label:'Strobe',       beam:90, ch:4,  color:'#ffffff'},
};
const TRUSS_SIZES = {'0.29':'12" box truss','0.4':'16" box truss','0.52':'20.5" box truss','0.14':'2x6 wood beam (on edge)'};
const isLumber = o => o.type==='truss' && o.p.size < 0.2;   // a 2x6: 5.5" tall, 1.5" wide

/* ---------- State ---------- */
let S = null;               // the layout (all distances in metres)
let units = 'ft';
let sel = [];               // [{t:'obj'|'fix'|'bp', id}]
let tool = 'select';
let snap = true;
const look = {master:1, haze:0.55, beams:true, pools:true, quality:'auto', grid:true, fill:1, real:true, shadows:true, bounce:1, exposure:1.25};

function emptyLayout(){
  return {format:'pidmx-stage', version:1, storedUnits:'metres', name:'Untitled venue', units:'ft',
    room:{width:ft(40), depth:ft(30), height:ft(14)}, blueprint:null, objects:[], fixtures:[]};
}

/* ---------- Units ---------- */
function fmt(m, short){
  if (units === 'm') return (Math.round(m*100)/100).toFixed(2) + ' m';
  const neg = m < 0; let inch = Math.round(Math.abs(m)/IN);
  const f = Math.floor(inch/12), i = inch % 12;
  return (neg?'-':'') + f + "' " + i + '"';
}
function fmtBoth(m){ const u = units; units = 'ft'; const a = fmt(m); units = 'm'; const b = fmt(m); units = u; return u==='ft' ? a+' · '+b : b+' · '+a; }
function parseLen(str){
  let s = String(str).trim().toLowerCase().replace(/[’′]/g,"'").replace(/[”″]/g,'"').replace(/\s+/g,' ');
  if (!s) return NaN;
  let m;
  if ((m = s.match(/^(-?\d*\.?\d+)\s*(mm|cm|m)$/))) return +m[1] * ({mm:.001,cm:.01,m:1})[m[2]];
  if ((m = s.match(/^(-?\d*\.?\d+)\s*(?:'|ft|feet)\s*(?:(\d*\.?\d+)\s*(?:"|in|inch|inches)?)?$/))) { const sign = m[1].startsWith('-')?-1:1; return sign*(Math.abs(+m[1])*FT + (m[2]?+m[2]*IN:0)); }
  if ((m = s.match(/^(-?\d*\.?\d+)\s*(?:"|in|inch|inches)$/))) return +m[1]*IN;
  if ((m = s.match(/^(-?\d*\.?\d+)$/))) return units==='m' ? +m[1] : +m[1]*FT;
  if ((m = s.match(/^(-?\d+) (\d*\.?\d+)$/)) && units==='ft') return +m[1]*FT + +m[2]*IN;  // "12 6"
  return NaN;
}
const gridStep = () => units==='ft' ? FT/2 : 0.1;  // move snap: 6 inches or 10 cm

/* ---------- Three.js setup ---------- */
const view = $('#view');
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.outputEncoding = THREE.sRGBEncoding; renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;   // bright spots roll off like a camera instead of clipping to flat white
renderer.setClearColor(0x000000);
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 300);   // near plane not too close: phones often have a coarse depth buffer, and a tiny near value makes flat things flicker
const orbit = new THREE.OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true; orbit.dampingFactor = 0.12; orbit.maxPolarAngle = Math.PI*0.499;
orbit.screenSpacePanning = true;
const gizmo = new THREE.TransformControls(camera, renderer.domElement);
gizmo.setSize(0.85);
scene.add(gizmo);
const hemi = new THREE.HemisphereLight(0x9aa6b8, 0x0b0b0d, 0.5); scene.add(hemi);
const dl = new THREE.DirectionalLight(0xffffff, 0.45); dl.position.set(5, 12, 8); scene.add(dl);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let gridObjs = [];
function applyFill(){ hemi.intensity = 0.5*look.fill; dl.intensity = 0.45*look.fill;
  gridObjs.forEach(gl => gl.visible = look.grid && look.fill > 0);
  for (const m of Object.values(matCache)) if (m.metalness === 1) m.envMapIntensity = 0.06 + 0.94*look.fill;   // no fake reflections in a dark room
  dirty(); }
// How many fixtures get real light / bounce / shadows. Each real light costs every pixel some work, so slower PCs get fewer.
const TIERS = {high:{real:28, bounce:16, shadow:10}, mid:{real:16, bounce:8, shadow:6}, low:{real:8, bounce:4, shadow:2}};
let tier = 'high';
const lim = () => TIERS[tier];
window.pidmxDebug = () => ({tier, spots: scene.children.filter(c=>c.isSpotLight).length});   // fixtures that cast real light (three.js spotlights); the rest use light pools

const roomGroup = new THREE.Group(); scene.add(roomGroup);
const objGroup = new THREE.Group(); scene.add(objGroup);
const fixGroup = new THREE.Group(); scene.add(fixGroup);
const poolGroup = new THREE.Group(); scene.add(poolGroup);
const helperGroup = new THREE.Group(); scene.add(helperGroup);

const M = {
  wall: new THREE.MeshStandardMaterial({color:0x0c0d0f, roughness:.95, side:THREE.BackSide}),
  floor: new THREE.MeshStandardMaterial({color:0x17181b, roughness:.9}),
  truss: new THREE.MeshStandardMaterial({color:0xb8bec7, metalness:.65, roughness:.38}),
  stand: new THREE.MeshStandardMaterial({color:0x2b2e33, metalness:.5, roughness:.5}),
  body: new THREE.MeshStandardMaterial({color:0x1f2126, metalness:.4, roughness:.55}),
  cable: new THREE.LineBasicMaterial({color:0x50565f}),
  pick: new THREE.MeshBasicMaterial({visible:false}),
  dim: new THREE.LineBasicMaterial({color:0x5cc8ff, depthTest:false, transparent:true, opacity:.9}),
  selEdge: new THREE.LineBasicMaterial({color:0xffb347, depthTest:false, transparent:true, opacity:.9}),
};

/* Shared beam geometry: apex at origin, opens along -Z, radius 1 at z=-1 */
const beamGeo = new THREE.ConeGeometry(1, 1, 28, 1, true); beamGeo.translate(0,-0.5,0); beamGeo.rotateX(Math.PI/2);
const beamShader = {
  vertexShader:`varying float vZ; varying vec3 vN; varying vec3 vV;
    void main(){ vZ = -position.z; vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*mv; }`,
  fragmentShader:`uniform vec3 color; uniform float opacity; uniform float soft; varying float vZ; varying vec3 vN; varying vec3 vV;
    void main(){ float edge = pow(abs(dot(vN,vV)),mix(0.55,3.4,soft)); float fade = pow(clamp(1.0-vZ,0.0,1.0),1.3)*(0.35+0.65*smoothstep(0.0,0.08,vZ)); gl_FragColor = vec4(color, opacity*edge*fade); }`
};
const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64,64,0,64,64,64); gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(.55,'rgba(255,255,255,.55)'); gr.addColorStop(.85,'rgba(255,255,255,.12)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0,0,128,128); const t = new THREE.CanvasTexture(c); return t; })();
const poolTexs = new Map();
function poolTexFor(d){   // light pool with a hard edge (d=0) to a long, soft falloff (d=1); 6 cached steps
  const k = Math.round(clamp(d,0,1)*5); if (poolTexs.has(k)) return poolTexs.get(k);
  const s = k/5, c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64,64,0,64,64,64);
  if (s < 0.01){ gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(.78,'rgba(255,255,255,.95)'); gr.addColorStop(.86,'rgba(255,255,255,.35)'); gr.addColorStop(.92,'rgba(255,255,255,0)'); gr.addColorStop(1,'rgba(255,255,255,0)'); }
  else for (let i = 0; i <= 12; i++){ const x = i/12, edge = 0.9 - 0.25*s, w = 0.05 + 0.6*s; const a = x < edge - w ? 1 : x > edge + w*0.6 ? 0 : 0.5 + 0.5*Math.cos(Math.PI*(x-(edge-w))/(w*1.6)); gr.addColorStop(x, 'rgba(255,255,255,' + Math.max(0,Math.min(1,a)).toFixed(3) + ')'); }
  g.fillStyle = gr; g.fillRect(0,0,128,128); const t = new THREE.CanvasTexture(c); poolTexs.set(k, t); return t; }
const poolGeo = new THREE.PlaneGeometry(2,2);

/* Fixture body geometries (lens faces -Z) */
function cylZ(rt, rb, len, seg){ const g = new THREE.CylinderGeometry(rt, rb, len, seg||16); g.rotateX(Math.PI/2); return g; }
const BODY = {
  par:   {body: cylZ(.11,.12,.26), lens: (()=>{const g=new THREE.CircleGeometry(.1,20); g.rotateY(Math.PI); g.translate(0,0,-.131); return g;})()},
  wash:  {body: cylZ(.17,.15,.22), lens: (()=>{const g=new THREE.CircleGeometry(.15,24); g.rotateY(Math.PI); g.translate(0,0,-.111); return g;})()},
  spot:  {body: (()=>{const g=new THREE.SphereGeometry(.16,18,12); g.scale(1,1,1.25); return g;})(), lens:(()=>{const g=new THREE.CircleGeometry(.08,20); g.rotateY(Math.PI); g.translate(0,0,-.2); return g;})()},
  bar:   {body: new THREE.BoxGeometry(1.0,.09,.1), lens:(()=>{const g=new THREE.PlaneGeometry(.96,.06); g.rotateY(Math.PI); g.translate(0,0,-.051); return g;})()},
  strobe:{body: new THREE.BoxGeometry(.4,.16,.12), lens:(()=>{const g=new THREE.PlaneGeometry(.36,.12); g.rotateY(Math.PI); g.translate(0,0,-.061); return g;})()},
};
const yokeGeo = new THREE.BoxGeometry(.3,.08,.18);
const clampGeo = new THREE.CylinderGeometry(.018,.018,1,6);
const pickFixGeo = new THREE.BoxGeometry(.45,.45,.45);

/* ---------- Geometry helpers ---------- */
function mergeGeos(list){
  let n = 0; const parts = list.map(g => { const ng = g.index ? g.toNonIndexed() : g; n += ng.attributes.position.count; return ng; });
  const pos = new Float32Array(n*3), nor = new Float32Array(n*3); let o = 0;
  for (const g of parts){ pos.set(g.attributes.position.array, o*3); nor.set(g.attributes.normal.array, o*3); o += g.attributes.position.count; g.dispose(); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos,3)); out.setAttribute('normal', new THREE.BufferAttribute(nor,3)); return out;
}
const _Y = new THREE.Vector3(0,1,0);
function tube(a, b, r, seg){
  const d = new THREE.Vector3().subVectors(b,a); const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg||6, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(_Y, d.normalize());
  g.applyQuaternion(q); g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2); return g;
}
/* Box truss along X, centred at origin */
function trussGeo(L, s){
  const h = s/2 - 0.025, r = 0.024, parts = [], V = (x,y,z)=>new THREE.Vector3(x,y,z);
  const C = [[h,h],[h,-h],[-h,-h],[-h,h]];
  for (const [y,z] of C) parts.push(tube(V(-L/2,y,z), V(L/2,y,z), r, 8));
  const n = Math.max(1, Math.round(L / (s*1.0)));
  const step = L/n;
  for (let f=0; f<4; f++){
    const A = C[f], B = C[(f+1)%4];
    for (let i=0;i<n;i++){
      const x0 = -L/2 + i*step, x1 = x0 + step;
      const p = (i%2===0) ? [V(x0,A[0],A[1]), V(x1,B[0],B[1])] : [V(x0,B[0],B[1]), V(x1,A[0],A[1])];
      parts.push(tube(p[0], p[1], 0.009, 5));
    }
  }
  for (const x of [-L/2+0.02, L/2-0.02]) for (let f=0;f<4;f++){ const A=C[f],B=C[(f+1)%4]; parts.push(tube(V(x,A[0],A[1]),V(x,B[0],B[1]),0.012,5)); }
  return mergeGeos(parts);
}
function standGeo(H, bar){
  const parts = [], V = (x,y,z)=>new THREE.Vector3(x,y,z);
  parts.push(tube(V(0,0.35,0), V(0,H,0), 0.028, 10));
  for (let i=0;i<3;i++){ const a = i*Math.PI*2/3 + Math.PI/6; const f = V(Math.cos(a)*0.75, 0, Math.sin(a)*0.75); parts.push(tube(V(0,0.75,0), f, 0.016, 6)); parts.push(tube(V(0,0.45,0), V(f.x*0.55,0.12,f.z*0.55), 0.01, 5)); }
  if (bar > 0.05) parts.push(tube(V(-bar/2,H,0), V(bar/2,H,0), 0.022, 8));
  return mergeGeos(parts);
}

/* ---------- Surfaces: procedural textures with real-world scale ---------- */
function noiseFill(g, w, h, base, amt, n){
  g.fillStyle = base; g.fillRect(0,0,w,h);
  for (let i=0;i<(n||w*h/6);i++){ const a = Math.random()*amt; g.fillStyle = Math.random()<.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.fillRect(Math.random()*w, Math.random()*h, 1+Math.random()*2, 1+Math.random()*2); }
}
function rnd(a,b){ return a + Math.random()*(b-a); }
const TEXGEN = {
  'brick-light': (g,S) => {            // 1.2 m tile, whitewashed grey brick like the venue walls
    noiseFill(g,S,S,'#8e8e8b',.06);
    const bw = S/6, bh = S/18;
    for (let r=0;r<18;r++) for (let c=-1;c<7;c++){
      const x = c*bw + (r%2? bw/2:0), y = r*bh, v = rnd(178,228)|0, k = Math.random()<.14 ? -rnd(30,70) : 0;
      g.fillStyle = `rgb(${v+k},${v+k},${v-4+k})`; g.fillRect(x+2, y+2, bw-4, bh-4);
      for (let i=0;i<10;i++){ g.fillStyle = `rgba(${Math.random()<.5?0:255},${Math.random()<.5?0:255},${Math.random()<.5?0:255},0)`; }
      for (let i=0;i<18;i++){ g.fillStyle = `rgba(60,60,60,${rnd(0,.18)})`; g.fillRect(x+rnd(2,bw-6), y+rnd(2,bh-6), rnd(2,9), rnd(1,4)); }
    }
  },
  'paint-black': (g,S) => noiseFill(g,S,S,'#1d1d20',.035),
  'paint-darkgrey': (g,S) => noiseFill(g,S,S,'#3b3d41',.035),
  'wood-plank': (g,S) => {             // 2.4 m tile, grey wood-look vinyl planks
    noiseFill(g,S,S,'#77736f',.03);
    const ph = S/13;
    for (let r=0;r<13;r++){ let x = -rnd(0,S/2);
      while (x < S){ const L = S*rnd(.38,.6), v = rnd(95,140)|0;
        g.fillStyle = `rgb(${v},${v-3},${v-6})`; g.fillRect(x+1, r*ph+1, L-2, ph-2);
        g.strokeStyle = 'rgba(40,38,36,.25)'; for (let i=0;i<7;i++){ g.beginPath(); const yy = r*ph + rnd(3,ph-3); g.moveTo(x, yy); g.bezierCurveTo(x+L*.3, yy+rnd(-3,3), x+L*.6, yy+rnd(-3,3), x+L, yy+rnd(-2,2)); g.stroke(); }
        x += L; } }
  },
  'bench-black': (g,S) => {            // 0.5 m tile, dark slats with gaps
    g.fillStyle = '#0c0c0d'; g.fillRect(0,0,S,S); const n = 5, sw = S/n;
    for (let i=0;i<n;i++){ g.fillStyle = '#26262a'; g.fillRect(0, i*sw+3, S, sw-6); }
  },
  'red-paint': (g,S) => noiseFill(g,S,S,'#9c2630',.04),
  'concrete': (g,S) => noiseFill(g,S,S,'#8b8a86',.09),
  'wood-board': (g,S) => {             // 1.2 m tile, rough pine boards (target buffers)
    const n = 8, bw = S/n;
    for (let i=0;i<n;i++){ const v = rnd(165,205)|0; g.fillStyle = `rgb(${v},${v-30|0},${v-72|0})`; g.fillRect(i*bw, 0, bw, S);
      g.strokeStyle = 'rgba(90,60,30,.25)'; for (let k=0;k<6;k++){ g.beginPath(); const xx = i*bw + rnd(4,bw-4); g.moveTo(xx,0); g.bezierCurveTo(xx+rnd(-6,6),S*.3,xx+rnd(-6,6),S*.7,xx+rnd(-4,4),S); g.stroke(); }
      g.fillStyle = 'rgba(40,25,10,.6)'; g.fillRect(i*bw, 0, 2, S);
      for (let k=0;k<14;k++){ g.fillStyle = `rgba(70,45,25,${rnd(.1,.35)})`; g.fillRect(i*bw+rnd(2,bw-8), rnd(0,S), rnd(2,6), rnd(1,3)); } }
  },
  'wood-target': (g,S) => {            // fitted per face: pine boards with rings and a bullseye
    const n = 5, bw = S/n;
    for (let i=0;i<n;i++){ const v = rnd(170,205)|0; g.fillStyle = `rgb(${v},${v-28|0},${v-70|0})`; g.fillRect(i*bw, 0, bw, S);
      g.strokeStyle = 'rgba(90,60,30,.25)'; for (let k=0;k<6;k++){ g.beginPath(); const xx = i*bw + rnd(4,bw-4); g.moveTo(xx,0); g.bezierCurveTo(xx+rnd(-6,6),S*.3,xx+rnd(-6,6),S*.7,xx+rnd(-4,4),S); g.stroke(); }
      g.fillStyle = 'rgba(40,25,10,.6)'; g.fillRect(i*bw, 0, 2, S); }
    g.strokeStyle = 'rgba(30,20,12,.85)'; g.lineWidth = 3;
    for (const r of [.42,.33,.24,.15]){ g.beginPath(); g.arc(S/2, S*.5, S*r, 0, Math.PI*2); g.stroke(); }
    g.fillStyle = '#b3242a'; g.beginPath(); g.arc(S/2, S*.5, S*.06, 0, Math.PI*2); g.fill();
  },
};
const MATS = {
  'plain':       {label:'Plain colour'},
  'brick-light': {label:'Light grey brick',      tile:1.2, albedo:'#b8b8b4', rough:.95},
  'paint-black': {label:'Black paint',           tile:1.0, albedo:'#1f1f22', rough:.8},
  'paint-darkgrey': {label:'Dark grey paint',    tile:1.0, albedo:'#3d3f43', rough:.8},
  'wood-plank':  {label:'Grey plank floor',      tile:2.4, albedo:'#7a7672', rough:.7},
  'wood-board':  {label:'Wood boards',           tile:1.2, albedo:'#c09d6e', rough:.9},
  'wood-target': {label:'Wood target',           fit:true, albedo:'#c2a272', rough:.9},
  'bench-black': {label:'Black slatted bench',   tile:0.5, albedo:'#202023', rough:.7},
  'red-paint':   {label:'Dark red paint',        tile:1.0, albedo:'#9c2630', rough:.6},
  'steel':       {label:'Stainless steel',       tile:1.0, albedo:'#c4c8cc', rough:.28},
  'concrete':    {label:'Concrete',              tile:2.0, albedo:'#8b8a86', rough:.95},
};
const texCache = {}, matCache = {};
function surfTex(key){
  if (texCache[key]) return texCache[key];
  const S = key==='wood-target' ? 256 : 512, c = document.createElement('canvas'); c.width = c.height = S;
  TEXGEN[key](c.getContext('2d'), S);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texCache[key] = t;
}
function surfMat(key, color, side){
  const m = MATS[key] ? key : 'plain';
  const ck = m + '|' + (m==='plain' ? color : '') + '|' + (side||0);
  if (matCache[ck]) return matCache[ck];
  if (m==='steel') return matCache[ck] = new THREE.MeshStandardMaterial({color:0xd2d6da, metalness:1, roughness:.26, envMap:steelEnv(), side:side||THREE.FrontSide});
  const mat = m==='plain' ? new THREE.MeshStandardMaterial({color, roughness:.85, side:side||THREE.FrontSide})
    : new THREE.MeshStandardMaterial({map:surfTex(m), roughness:MATS[m].rough, side:side||THREE.FrontSide});
  return matCache[ck] = mat;
}
let _steelEnv = null;
function steelEnv(){   // reflections for brushed metal, so stainless parts catch a highlight
  if (_steelEnv !== null) return _steelEnv || null;
  try { const pm = new THREE.PMREMGenerator(renderer); _steelEnv = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture; pm.dispose(); } catch(e){ _steelEnv = false; }
  return _steelEnv || null;
}
function surfAlbedo(key, color){ const m = MATS[key]; return new THREE.Color(m && m.albedo ? m.albedo : (color || '#808080')); }
/* UVs in metres so a brick is brick-sized on any wall */
function worldUV(geo, tile){
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i=0;i<p.count;i++){
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v;
    if (ax >= ay && ax >= az){ u = p.getZ(i); v = p.getY(i); } else if (ay >= az){ u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u/tile, v/tile);
  }
  uv.needsUpdate = true; return geo;
}
function objSurface(o){ return o.p.mat || (o.type==='wall' ? 'paint-black' : o.type==='desk' ? 'red-paint' : 'plain'); }

/* ---------- Room ---------- */
let roomBox = null;
function buildRoom(){
  roomGroup.clear();
  const {width:W, depth:D, height:H} = S.room;
  const wm = S.room.wallMat || 'paint-black', fm = S.room.floorMat || 'plain';
  const wg = new THREE.BoxGeometry(W, H, D); if (MATS[wm].tile) worldUV(wg, MATS[wm].tile);
  // drop the box's bottom face: it sat exactly on the floor, and the two fought over every pixel (the floor flicker)
  { const g3 = wg.groups[3], idx = Array.from(wg.index.array); idx.splice(g3.start, g3.count); wg.setIndex(idx); wg.clearGroups(); }
  const walls = new THREE.Mesh(wg, wm==='plain' ? M.wall : surfMat(wm, null, THREE.BackSide)); walls.position.y = H/2; roomGroup.add(walls);
  const fg = new THREE.PlaneGeometry(W, D); if (MATS[fm].tile) worldUV(fg, MATS[fm].tile);
  const floor = new THREE.Mesh(fg, fm==='plain' ? M.floor : surfMat(fm)); floor.rotation.x = -Math.PI/2; roomGroup.add(floor); floor.receiveShadow = true; walls.receiveShadow = true;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W,H,D)), new THREE.LineBasicMaterial({color:0x2c333d})); edges.position.y = H/2; roomGroup.add(edges);
  // Grid from the back-left corner so lines land on whole feet / metres from the walls
  const minor = units==='ft' ? FT : 0.5, major = units==='ft' ? 5*FT : 1;
  gridObjs = [gridLines(W, D, minor, 0x1f242b, 0.004), gridLines(W, D, major, 0x2e3742, 0.005)];
  gridObjs.forEach(gl => { gl.visible = look.grid && look.fill > 0; roomGroup.add(gl); });
  roomBox = new THREE.Box3(new THREE.Vector3(-W/2,0,-D/2), new THREE.Vector3(W/2,H,D/2));
  if (bpMesh) roomGroup.add(bpMesh);
}
function gridLines(W, D, step, color, y){
  const pts = [];
  for (let x = 0; x <= W+1e-6; x += step) pts.push(-W/2+x, y, -D/2, -W/2+x, y, D/2);
  for (let z = 0; z <= D+1e-6; z += step) pts.push(-W/2, y, -D/2+z, W/2, y, -D/2+z);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts,3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({color}));
}

/* ---------- Supports & objects ---------- */
const objMap = new Map();   // id -> {group, picker}
function objDefaults(type){
  const H = S.room.height;
  if (type==='truss') return {type, name:'Truss '+(countType('truss')+1), pos:{x:0,y:0,z:0}, rotY:0, p:{length:ft(20), size:0.29, height:Math.min(ft(12), H-0.6), support:'hung'}};
  if (type==='stand') return {type, name:'Stand '+(countType('stand')+1), pos:{x:0,y:0,z:ft(5)}, rotY:0, p:{height:ft(9), bar:ft(4)}};
  if (type==='box') return {type, name:'Box '+(countType('box')+1), pos:{x:0,y:0,z:0}, rotY:0, p:{w:ft(4), d:ft(2), h:ft(3.5), color:'#3a3e46'}};
  if (type==='wall') return {type, name:'Wall '+(countType('wall')+1), pos:{x:0,y:0,z:0}, rotY:0, p:{length:ft(10), thick:ft(0.5), height:H}};
}
const countType = t => S.objects.filter(o=>o.type===t).length;
const getObj = id => S.objects.find(o=>o.id===id);
const getFix = id => S.fixtures.find(f=>f.id===id);

function buildObj(o){
  const old = objMap.get(o.id); if (old){ objGroup.remove(old.group); old.group.traverse(c=>{ if (c.geometry && c.geometry!==clampGeo) c.geometry.dispose(); }); }
  const g = new THREE.Group(); g.userData.ref = {t:'obj', id:o.id};
  let pick;
  if (o.type==='truss'){
    const {length:L, size:s, height:h, support} = o.p;
    if (isLumber(o)){ const bg = new THREE.BoxGeometry(L, s, 0.0381); const mk = o.p.mat || 'paint-darkgrey'; if (MATS[mk]?.tile) worldUV(bg, MATS[mk].tile); g.add(new THREE.Mesh(bg, surfMat(mk, '#3d3f43'))); }
    else g.add(new THREE.Mesh(trussGeo(L, s), M.truss));
    pick = new THREE.Mesh(new THREE.BoxGeometry(L, s+0.1, s+0.1), M.pick); g.add(pick);
    if (support==='towers'){
      const tg = trussGeo(h + s/2, s); tg.rotateZ(Math.PI/2);
      for (const x of [-L/2 - s/2, L/2 + s/2]){ const m = new THREE.Mesh(tg, M.truss); m.position.set(x, -(h+s/2)/2 + 0, 0); g.add(m);
        const base = new THREE.Mesh(new THREE.BoxGeometry(s*2.2,0.02,s*2.2), M.stand); base.position.set(x, -h - s/2 + 0.01, 0); g.add(base); }
    } else if (support==='hung'){
      const H = S.room.height, top = H - (h + s);
      if (top > 0.05){ const pts = []; for (const x of [-L/2+0.3, L/2-0.3]) { pts.push(x, s/2, 0, x, s/2+top, 0); }
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts,3)); g.add(new THREE.LineSegments(lg, M.cable)); }
    }
    g.position.set(o.pos.x, h + s/2, o.pos.z);
  } else if (o.type==='stand'){
    const {height:H, bar} = o.p;
    g.add(new THREE.Mesh(standGeo(H, bar), M.stand));
    pick = new THREE.Mesh(new THREE.BoxGeometry(Math.max(bar,0.5), H, 0.5), M.pick); pick.position.y = H/2; g.add(pick);
    g.position.set(o.pos.x, 0, o.pos.z);
  } else if (o.type==='logo'){
    // stainless-steel "C" mounted flat on a surface, facing +z
    const R = o.p.size/2, r = R*0.7, gap = rad(o.p.gap ?? 70), sh = new THREE.Shape();
    sh.absarc(0, 0, R, gap/2, Math.PI*2 - gap/2, false); sh.absarc(0, 0, r, Math.PI*2 - gap/2, gap/2, true);
    const geo = new THREE.ExtrudeGeometry(sh, {depth:o.p.thick || 0.012, bevelEnabled:true, bevelThickness:0.002, bevelSize:0.002, bevelSegments:1, curveSegments:48});
    const m = new THREE.Mesh(geo, surfMat('steel')); g.add(m);
    pick = new THREE.Mesh(new THREE.BoxGeometry(o.p.size, o.p.size, 0.05), M.pick); g.add(pick);
    g.position.set(o.pos.x, o.pos.y||0, o.pos.z);
  } else if (o.type==='desk'){
    // small computer desk: painted top, black square legs at one end, two-shelf unit at the other (long side = depth)
    const {w, d, h} = o.p, top = 0.025, post = 0.032, u = Math.min(0.32, d*0.32), black = surfMat('paint-black');
    const add = (bw, bh, bd, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat); m.position.set(x, y, z); g.add(m); };
    const tg = new THREE.BoxGeometry(w, top, d); worldUV(tg, MATS[objSurface(o)]?.tile || 1);
    const tm = new THREE.Mesh(tg, surfMat(objSurface(o), o.p.color)); tm.position.y = h - top/2; g.add(tm);
    const lh = h - top, xo = w/2 - post/2;
    for (const sx of [-1, 1]) add(post, lh, post, sx*xo, lh/2, -d/2 + post/2, black);                 // legs
    for (const sx of [-1, 1]) for (const z of [d/2 - post/2, d/2 - u + post/2]) add(post, lh, post, sx*xo, lh/2, z, black);   // shelf posts
    for (const y of [0.06, 0.34]) add(w - 0.01, 0.018, u, 0, y, d/2 - u/2, black);                  // shelves
    add(post*0.8, post*1.4, d - u, xo, 0.18, -u/2, black); add(post*0.8, post*1.4, d - u, -xo, 0.18, -u/2, black);   // stretchers
    add(w - 2*post, post*1.4, post*0.8, 0, 0.18, -d/2 + post/2, black);
    pick = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.pick); pick.position.y = h/2; g.add(pick);
    g.position.set(o.pos.x, o.pos.y||0, o.pos.z);
  } else if (o.type==='box' || o.type==='wall'){
    const w = o.type==='box' ? o.p.w : o.p.length, d = o.type==='box' ? o.p.d : o.p.thick, h = o.type==='box' ? o.p.h : o.p.height;
    const sk = objSurface(o);
    const geo = new THREE.BoxGeometry(w, h, d); geo.translate(0, h/2, 0); if (MATS[sk] && MATS[sk].tile) worldUV(geo, MATS[sk].tile);
    let mat = surfMat(sk, o.type==='box' ? o.p.color : '#2a2d33');
    if (o.type==='wall' && o.p.mat2 && o.p.mat2 !== sk) mat = [mat, mat, mat, mat, mat, surfMat(o.p.mat2, '#2a2d33')];   // faces: +x -x +y -y +z -z
    // very thin things lying on the floor (mats, tape lines) sit almost exactly on it; nudge them forward in depth so they don't flicker
    if (o.type==='box' && h < 0.03 && !(o.pos.y > 0.01)) mat = (Array.isArray(mat) ? mat : [mat]).map(x => { const c = x.clone(); c.polygonOffset = true; c.polygonOffsetFactor = -1; c.polygonOffsetUnits = -4; return c; });
    const m = new THREE.Mesh(geo, Array.isArray(mat) && mat.length === 1 ? mat[0] : mat); g.add(m); pick = m;
    g.position.set(o.pos.x, o.type==='box' ? (o.pos.y||0) : 0, o.pos.z);
  }
  g.rotation.y = o.rotY;
  pick.userData.ref = {t:'obj', id:o.id};
  g.traverse(c => { if (c.isMesh && c.material !== M.pick){ c.castShadow = true; c.receiveShadow = true; } });
  objGroup.add(g);
  objMap.set(o.id, {group:g, picker:pick});
}
function removeObjVisual(id){ const e = objMap.get(id); if (e){ objGroup.remove(e.group); objMap.delete(id); } }

/* Where a fixture mounts on a support, in the support's local space */
function supportSpan(o){
  if (o.type==='truss') return o.p.length;
  if (o.type==='stand') return Math.max(o.p.bar, 0);
  return 0;
}
function mountLocal(o, along){
  if (o.type==='truss') return new THREE.Vector3(clamp(along,-o.p.length/2,o.p.length/2), -o.p.size/2, 0);
  if (o.type==='stand') return new THREE.Vector3(clamp(along,-o.p.bar/2,o.p.bar/2), o.p.height + 0.03, 0);
  return new THREE.Vector3();
}
const canMount = o => o && (o.type==='truss' || o.type==='stand');

/* ---------- Fixtures ---------- */
const fixMap = new Map();
function fixDefaults(kind){
  const k = KINDS[kind];
  return {id:uid(), name:k.label+' '+(S.fixtures.filter(f=>f.kind===kind).length+1), kind, attachedTo:null, along:0,
    pos:{x:0, y:S.room.height-0.3, z:0}, hang:'inverted', pan:0, tilt:60, beam:k.beam, color:k.color, intensity:100,
    universe:1, address:0, channels:k.ch};
}
function buildFix(f){
  const old = fixMap.get(f.id); if (old){ fixGroup.remove(old.mount); poolGroup.remove(old.pool); old.lensMat.dispose(); old.beamMat.dispose(); old.poolMat.dispose(); }
  const mount = new THREE.Group();
  const clamp_ = new THREE.Mesh(clampGeo, M.stand); mount.add(clamp_);
  const aim = new THREE.Group(); aim.rotation.order = 'YXZ'; mount.add(aim);
  const B = (window.__pidmxModelFor && window.__pidmxModelFor(f)) || BODY[KINDS[f.kind].body || f.kind] || BODY.par;
  const body = new THREE.Mesh(B.body, M.body); aim.add(body);
  const lensMat = new THREE.MeshBasicMaterial({color:0xffffff}); const lens = new THREE.Mesh(B.lens, lensMat); aim.add(lens);
  let yoke = null; if (B.yoke || f.kind==='spot'){ yoke = new THREE.Mesh(B.yoke || yokeGeo, M.body); mount.add(yoke); } if (B.yoke) clamp_.visible = false;
  const beamMat = new THREE.ShaderMaterial({uniforms:{color:{value:new THREE.Color()}, opacity:{value:.5}, soft:{value:.35}}, vertexShader:beamShader.vertexShader, fragmentShader:beamShader.fragmentShader, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide});
  const beam = new THREE.Mesh(beamGeo, beamMat); beam.renderOrder = 2; aim.add(beam);
  const pick = new THREE.Mesh(pickFixGeo, M.pick); aim.add(pick);
  pick.userData.ref = {t:'fix', id:f.id}; body.userData.ref = {t:'fix', id:f.id};
  const poolMat = new THREE.MeshBasicMaterial({map:poolTex, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-8});   // units = depth-buffer steps, so this works whatever the phone's depth precision
  const pool = new THREE.Mesh(poolGeo, poolMat); pool.renderOrder = 1; poolGroup.add(pool);
  fixGroup.add(mount);
  const e = {mount, aim, clamp:clamp_, yoke, body, lensMat, beam, beamMat, pool, poolMat, pick, drop: B.drop, yokeY: B.yoke ? 0 : 0.06};
  fixMap.set(f.id, e);
  placeFix(f);
}
function removeFixVisual(id){ const e = fixMap.get(id); if (e){ fixGroup.remove(e.mount); poolGroup.remove(e.pool); dropSpot(e); fixMap.delete(id);} }
function dropSpot(e){ if (e.spot){ scene.remove(e.spot); scene.remove(e.spot.target); e.spot.dispose(); e.spot = null; } dropBounce(e); }
function dropBounce(e){ if (e.bounce){ scene.remove(e.bounce); e.bounce.dispose(); e.bounce = null; } }

const _cn = new THREE.Vector3();
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _m4 = new THREE.Matrix4();
function fixFrame(f){
  // world mount point + yaw of the parent + hang direction
  const o = f.attachedTo && getObj(f.attachedTo);
  if (o && objMap.has(o.id)){
    const g = objMap.get(o.id).group; g.updateMatrixWorld();
    const p = g.localToWorld(mountLocal(o, f.along));
    return {p, yaw:o.rotY, down: o.type==='truss'};
  }
  return {p:new THREE.Vector3(f.pos.x, f.pos.y, f.pos.z), yaw:0, down: f.hang==='inverted'};
}
function dirFromPanTilt(parentYaw, pan, tilt){
  const yaw = parentYaw - rad(pan), t = rad(tilt);
  return new THREE.Vector3(-Math.sin(yaw)*Math.cos(t), -Math.sin(t), -Math.cos(yaw)*Math.cos(t));
}
function placeFix(f){
  const e = fixMap.get(f.id); if (!e) return;
  const fr = fixFrame(f);
  const off = e.drop ?? ((f.kind==='bar'||f.kind==='strobe') ? 0.14 : 0.26);
  const sgn = fr.down ? -1 : 1;
  e.mount.position.copy(fr.p);
  e.clamp.scale.set(1, off, 1); e.clamp.position.set(0, sgn*off/2, 0);
  e.aim.position.set(0, sgn*off, 0);
  if (e.yoke){ e.yoke.position.set(0, sgn*(e.yokeY ?? 0.06), 0); e.yoke.rotation.y = fr.yaw - rad(f.pan); }
  e.aim.rotation.set(-rad(f.tilt), fr.yaw - rad(f.pan), 0);
  // beam length: first hit on the room surfaces
  const origin = e.aim.getWorldPosition(new THREE.Vector3());
  const dir = dirFromPanTilt(fr.yaw, f.pan, f.tilt);
  const hit = sceneHit(origin, dir);
  const len = hit ? Math.max(0.2, hit.t) : 15;
  const dif = clamp((f.diffusion ?? 35)/100, 0, 1), beamA = clamp(f.beam*(1+0.45*dif), 1, 140);
  const half = rad(beamA/2), r = len*Math.tan(half);
  e.beam.scale.set(r, r, len);
  const I = (f.intensity/100) * look.master;
  const col = new THREE.Color(f.color);
  e.lensMat.color.copy(col).multiplyScalar(0.25 + 0.75*I);
  e.beamMat.uniforms.color.value.copy(col); e.beamMat.uniforms.soft.value = dif;
  e.beamMat.uniforms.opacity.value = look.haze * 0.24 * I * (f.kind==='strobe'?0.5:1) * (14/Math.max(8,f.beam))**0.35 * (1 - 0.4*dif);
  e.beam.visible = look.beams && I > 0.01;
  // real light for the first MAX_REAL fixtures: lights surfaces properly and casts shadows
  const idx = S.fixtures.indexOf(f), real = look.real && idx < lim().real && I > 0.01;
  if (real && !e.spot){ e.spot = new THREE.SpotLight(0xffffff); e.spot.penumbra = 0.45; e.spot.decay = 1; scene.add(e.spot); scene.add(e.spot.target);
    e.spot.shadow.mapSize.set(1024, 1024); e.spot.shadow.bias = -0.0004; e.spot.shadow.camera.near = 0.2; }
  if (!real && e.spot) dropSpot(e);
  if (e.spot){
    e.spot.position.copy(origin); e.spot.target.position.copy(origin).addScaledVector(dir, len);
    e.spot.color.copy(col); e.spot.intensity = 2.4 * I * (25/Math.max(10,f.beam))**0.4 / (1 + 0.5*dif); e.spot.penumbra = 0.06 + 0.92*dif;
    e.spot.angle = Math.min(rad(clamp(beamA,2,140)/2) * (1.02 + 0.12*dif), Math.PI/2.2); e.spot.distance = Math.max(len*1.8, 2.5);
    const castNow = look.shadows && idx < lim().shadow; if (e.spot.castShadow !== castNow){ e.spot.castShadow = castNow; }
    e.spot.shadow.camera.far = e.spot.distance;
    // bounce: the lit surface re-emits some of the light, tinted by its own colour (a red table throws red, black paint almost nothing)
    if (hit && look.bounce > 0 && idx < lim().bounce){
      if (!e.bounce){ e.bounce = new THREE.PointLight(0xffffff, 0, 6, 1.4); scene.add(e.bounce); }
      const alb = hit.albedo || surfAlbedo(S.room.floorMat);
      const lum = 0.2126*alb.r + 0.7152*alb.g + 0.0722*alb.b;
      const spread = (Math.max(10,f.beam)/25)**0.6;                 // a wide beam lights more area, so more light bounces back
      e.bounce.color.copy(col).multiply(alb).multiplyScalar(1/Math.max(lum, 0.05));
      e.bounce.intensity = e.spot.intensity * lum * 0.55 * spread * look.bounce / (1 + 0.06*len*len) * (hit.small ? 0.3 : 1);   // a small table top catches only part of the beam, so it bounces less
      e.bounce.position.copy(hit.p).addScaledVector(hit.n, 0.45);
      e.bounce.distance = 4 + 2*Math.min(spread, 2);
    } else dropBounce(e);
  }
  if (hit && look.pools && !e.spot && I > 0.01){
    e.pool.visible = true; { const pt = poolTexFor(dif); if (e.poolMat.map !== pt){ e.poolMat.map = pt; e.poolMat.needsUpdate = true; } }
    const n = hit.n, cosI = Math.max(Math.abs(dir.dot(n)), 0.28);
    const x = _d.copy(dir).addScaledVector(n, -dir.dot(n));
    if (x.lengthSq() < 1e-6) x.set(1,0,0).addScaledVector(n, -n.x); x.normalize();
    const y = new THREE.Vector3().crossVectors(n, x);
    _m4.makeBasis(x, y, n); e.pool.quaternion.setFromRotationMatrix(_m4);
    // keep the pool on the surface it hit: clip it to that object's outline so it never hangs in the air past an edge
    if (hit.ob){ if (!e.clip) e.clip = [0,1,2,3,4,5].map(()=>new THREE.Plane()); const [bw, bh, bd] = hit.box, m = 0.03;
      e.clip[0].set(_cn.set(-1,0,0), bw/2+m); e.clip[1].set(_cn.set(1,0,0), bw/2+m); e.clip[2].set(_cn.set(0,-1,0), bh+m);
      e.clip[3].set(_cn.set(0,1,0), m); e.clip[4].set(_cn.set(0,0,-1), bd/2+m); e.clip[5].set(_cn.set(0,0,1), bd/2+m);
      for (const pl of e.clip) pl.applyMatrix4(hit.g.matrixWorld);
      if (e.poolMat.clippingPlanes !== e.clip){ e.poolMat.clippingPlanes = e.clip; e.poolMat.needsUpdate = true; } }
    else if (e.poolMat.clippingPlanes){ e.poolMat.clippingPlanes = null; e.poolMat.needsUpdate = true; }
    e.pool.position.copy(hit.p).addScaledVector(n, 0.006 + (f.id.charCodeAt(0)%7)*0.0004);
    const pr = hit.small ? Math.min(r * 1.15, 0.42) : r * 1.15; e.pool.scale.set(pr/cosI, pr, 1);   // on a small table the pool must not hang past its edges
    const fall = 1 / (1 + 0.04*len*len);
    // light reflected = light colour x surface colour: red light on a red table glows, on black paint it nearly vanishes
    const alb = hit.albedo || surfAlbedo(S.room.floorMat);
    e.poolMat.color.copy(col).multiply(alb).multiplyScalar((hit.small ? 1.1 : 1.9) * clamp(I * (0.16 + 0.75*fall) * (25/Math.max(10,f.beam))**0.5, 0, 0.85));
    e.poolMat.color.multiplyScalar(1/(1 + 0.55*dif));   // the same light spread over a wider, softer pool
  } else e.pool.visible = false;
}
const _ray = new THREE.Ray(), _box3 = new THREE.Box3(), _inv = new THREE.Matrix4(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3(), _hp = new THREE.Vector3();
function sceneHit(o, d){
  let best = roomHit(o, d);
  if (best) best.albedo = best.n.y > 0.5 ? surfAlbedo(S.room.floorMat || 'plain', '#5c5d62') : surfAlbedo(S.room.wallMat || 'paint-black');
  for (const ob of S.objects){
    if (ob.type!=='box' && ob.type!=='wall' && ob.type!=='desk') continue;
    const e = objMap.get(ob.id); if (!e) continue;
    const bx = ob.type!=='wall', w = bx ? ob.p.w : ob.p.length, dd = bx ? ob.p.d : ob.p.thick, h = bx ? ob.p.h : ob.p.height;
    e.group.updateMatrixWorld(); _inv.copy(e.group.matrixWorld).invert();
    _lo.copy(o).applyMatrix4(_inv); _ld.copy(d).transformDirection(_inv);
    _box3.min.set(-w/2, 0, -dd/2); _box3.max.set(w/2, h, dd/2);
    if (_box3.containsPoint(_lo)) continue;
    _ray.set(_lo, _ld); if (!_ray.intersectBox(_box3, _hp)) continue;
    const wp = _hp.clone().applyMatrix4(e.group.matrixWorld); const t = wp.distanceTo(o);
    if (t < 0.02 || (best && t >= best.t)) continue;
    // which face: the axis where the hit sits on the box surface
    const eps = 1e-3; const n = new THREE.Vector3();
    if (Math.abs(_hp.y - h) < eps) n.set(0,1,0); else if (Math.abs(_hp.y) < eps) n.set(0,-1,0);
    else if (Math.abs(_hp.x - w/2) < eps) n.set(1,0,0); else if (Math.abs(_hp.x + w/2) < eps) n.set(-1,0,0);
    else if (Math.abs(_hp.z - dd/2) < eps) n.set(0,0,1); else n.set(0,0,-1);
    const backFace = n.z < -0.5 && ob.type==='wall' && ob.p.mat2;
    n.transformDirection(e.group.matrixWorld);
    best = {t, p:wp, n, ob, g:e.group, box:[w, h, dd], small: ob.type!=='wall' && Math.max(w, dd) < 2.5, albedo: surfAlbedo(backFace ? ob.p.mat2 : objSurface(ob), ob.p.color)};
  }
  return best;
}
function roomHit(o, d){
  const {width:W, depth:D, height:H} = S.room; let best = null; const eps = 1e-3;
  const test = (t, n) => { if (t <= 0.02) return; const p = new THREE.Vector3().copy(o).addScaledVector(d, t);
    if (p.x < -W/2-eps || p.x > W/2+eps || p.y < -eps || p.y > H+eps || p.z < -D/2-eps || p.z > D/2+eps) return;
    if (!best || t < best.t) best = {t, p, n}; };
  if (d.y < -1e-6) test(-o.y/d.y, new THREE.Vector3(0,1,0));
  if (d.y >  1e-6) test((H-o.y)/d.y, new THREE.Vector3(0,-1,0));
  if (d.x < -1e-6) test((-W/2-o.x)/d.x, new THREE.Vector3(1,0,0));
  if (d.x >  1e-6) test((W/2-o.x)/d.x, new THREE.Vector3(-1,0,0));
  if (d.z < -1e-6) test((-D/2-o.z)/d.z, new THREE.Vector3(0,0,1));
  if (d.z >  1e-6) test((D/2-o.z)/d.z, new THREE.Vector3(0,0,-1));
  return best;
}
function aimAt(f, target){
  const e = fixMap.get(f.id); const fr = fixFrame(f);
  const origin = e ? e.aim.getWorldPosition(new THREE.Vector3()) : fr.p;
  const d = new THREE.Vector3().subVectors(target, origin).normalize();
  f.tilt = Math.round(deg(Math.asin(clamp(-d.y,-1,1)))*10)/10;
  const worldYaw = Math.atan2(-d.x, -d.z);
  let pan = deg(fr.yaw - worldYaw); pan = ((pan + 540) % 360) - 180; f.pan = Math.round(pan*10)/10;
}
function placeAttached(objId){ for (const f of S.fixtures) if (f.attachedTo===objId) placeFix(f); }
function placeAll(){ for (const f of S.fixtures) placeFix(f); }
let fillBefore = 1;
function setLightsOnly(on){ if (on){ if (look.fill > 0) fillBefore = look.fill; look.fill = 0; } else look.fill = fillBefore || 1; applyFill(); const b = document.getElementById('bLightsOnly'); b.setAttribute('aria-pressed', on); b.classList.toggle('on', on); if (curTab==='room') renderPane(); }

/* ---------- Blueprint underlay ---------- */
let bpMesh = null, bpTex = null, bpImgSize = null;
function buildBlueprint(cb){
  if (bpMesh){ roomGroup.remove(bpMesh); bpMesh.geometry.dispose(); bpMesh.material.dispose(); bpMesh = null; }
  if (bpTex){ bpTex.dispose(); bpTex = null; }
  const bp = S.blueprint; if (!bp || !bp.src) { cb && cb(); return; }
  const img = new Image();
  img.onload = () => {
    bpImgSize = {w:img.naturalWidth, h:img.naturalHeight};
    bpTex = new THREE.Texture(img); bpTex.encoding = THREE.sRGBEncoding; bpTex.anisotropy = renderer.capabilities.getMaxAnisotropy(); bpTex.needsUpdate = true;
    const g = new THREE.PlaneGeometry(1,1); g.rotateX(-Math.PI/2);
    bpMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({map:bpTex, transparent:true, opacity:bp.opacity, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-4}));
    bpMesh.renderOrder = -1; bpMesh.userData.ref = {t:'bp'};
    updateBlueprint(); roomGroup.add(bpMesh); dirty(); cb && cb();
  };
  img.src = bp.src;
}
function updateBlueprint(){
  if (!bpMesh || !S.blueprint) return; const bp = S.blueprint;
  const hM = bp.widthM * bpImgSize.h / bpImgSize.w;
  bpMesh.scale.set(bp.widthM, 1, hM); bpMesh.position.set(bp.x, 0.002, bp.z); bpMesh.rotation.y = bp.rot;
  bpMesh.material.opacity = bp.opacity; bpMesh.visible = bp.visible !== false;
}
function loadBlueprintFile(file){
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      // downscale very large scans so saved layouts stay a sensible size
      const max = 4096, k = Math.min(1, max/Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width*k); c.height = Math.round(img.height*k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const src = c.toDataURL('image/jpeg', 0.88);
      S.blueprint = {src, widthM:S.room.width, x:0, z:0, rot:0, opacity:0.75, visible:true, locked:false, calibrated:false, fileName:file.name};
      buildBlueprint(() => { commit(); setTab('bp'); setView('top'); toast('Blueprint added. Next: calibrate the scale.'); });
    };
    img.onerror = () => toast('That file could not be read as an image. Use PNG or JPG (export a PDF page as an image first).');
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

/* ---------- Selection, gizmo ---------- */
function isSel(t,id){ return sel.some(s=>s.t===t && s.id===id); }
function select(item, add){
  if (!item) sel = [];
  else if (add && item.t==='fix' && sel.every(s=>s.t==='fix')){ sel = isSel(item.t,item.id) ? sel.filter(s=>!(s.t===item.t&&s.id===item.id)) : sel.concat([item]); }
  else sel = [item];
  attachGizmo(); refreshSelHelpers(); if (sel.length) setTab(sel[0].t==='bp' ? 'bp' : 'sel'); else if (curTab==='sel') renderPane(); renderPatchSel(); dirty();
}
function attachGizmo(){
  gizmo.detach();
  if (sel.length !== 1 || (tool!=='move' && tool!=='rotate')) return;
  const s = sel[0]; let target = null;
  if (s.t==='obj') target = objMap.get(s.id)?.group;
  else if (s.t==='fix'){ const f = getFix(s.id); if (f && !f.attachedTo && tool==='move') target = fixMap.get(s.id)?.mount; }
  else if (s.t==='bp' && bpMesh && !S.blueprint.locked) target = bpMesh;
  if (!target) return;
  gizmo.setMode(tool==='rotate' ? 'rotate' : 'translate');
  gizmo.setTranslationSnap(snap ? gridStep() : null); gizmo.setRotationSnap(snap ? rad(15) : null);
  const o = s.t==='obj' ? getObj(s.id) : null;
  if (tool==='rotate'){ gizmo.showX = false; gizmo.showZ = false; gizmo.showY = true; }
  else { gizmo.showX = true; gizmo.showZ = true; gizmo.showY = (s.t==='fix') || (o && (o.type==='truss' || o.type==='box')); }
  gizmo.attach(target);
}
gizmo.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; if (!e.value) commit(); });
gizmo.addEventListener('objectChange', () => {
  const s = sel[0]; if (!s) return; const t = gizmo.object;
  const {width:W, depth:D, height:H} = S.room;
  if (s.t==='obj'){
    const o = getObj(s.id);
    o.pos.x = t.position.x; o.pos.z = t.position.z; o.rotY = t.rotation.y;
    if (o.type==='truss'){ o.p.height = clamp(t.position.y - o.p.size/2, 0.3, H - o.p.size); t.position.y = o.p.height + o.p.size/2; if (o.p.support==='towers' || o.p.support==='hung') pendingRebuild = o.id; }
    else if (o.type==='box'){ o.pos.y = Math.max(0, t.position.y); t.position.y = o.pos.y; }
    else t.position.y = 0;
    placeAll();
  } else if (s.t==='fix'){
    const f = getFix(s.id); t.position.y = clamp(t.position.y, 0, H);
    f.pos = {x:t.position.x, y:t.position.y, z:t.position.z}; placeFix(f);
  } else if (s.t==='bp'){
    t.position.y = 0.002; S.blueprint.x = t.position.x; S.blueprint.z = t.position.z; S.blueprint.rot = t.rotation.y;
  }
  refreshSelHelpers(); refreshFields(); dirty();
});
let pendingRebuild = null;
setInterval(() => { if (pendingRebuild){ const o = getObj(pendingRebuild); pendingRebuild = null; if (o){ buildObj(o); if (gizmo.object && sel[0]?.id===o.id) gizmo.attach(objMap.get(o.id).group); placeAttached(o.id); dirty(); } } }, 120);

/* Selection helpers: outline + dimension lines */
let selHelpers = new THREE.Group(); helperGroup.add(selHelpers);
function refreshSelHelpers(){
  helperGroup.remove(selHelpers); selHelpers = new THREE.Group(); helperGroup.add(selHelpers);
  const pts = [];
  for (const s of sel){
    let obj = null;
    if (s.t==='obj') obj = objMap.get(s.id)?.picker; else if (s.t==='fix') obj = fixMap.get(s.id)?.pick; else if (s.t==='bp') obj = bpMesh;
    if (!obj) continue;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (s.t==='obj' || s.t==='bp'){
      const h = new THREE.Box3Helper(box, 0xffb347); h.material = M.selEdge; selHelpers.add(h);
    } else {
      const h = new THREE.Box3Helper(box, 0xffb347); h.material = M.selEdge; selHelpers.add(h);
    }
    // drop line to the floor
    const c = box.getCenter(new THREE.Vector3()); const bottom = s.t==='obj' ? box.min.y : c.y;
    if (bottom > 0.05) pts.push(c.x, bottom, c.z, c.x, 0, c.z);
  }
  if (pts.length){ const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts,3)); const l = new THREE.LineSegments(g, M.dim); l.renderOrder = 5; selHelpers.add(l); }
}

/* ---------- Labels (HTML overlay) ---------- */
const labelLayer = $('#labels'); const labelPool = []; let labelQueue = [];
function lbl(p, text, cls){ labelQueue.push({p, text, cls}); }
const _p = new THREE.Vector3();
function flushLabels(){
  const w = view.clientWidth, h = view.clientHeight;
  labelQueue.forEach((L, i) => {
    let el = labelPool[i]; if (!el){ el = document.createElement('div'); labelLayer.appendChild(el); labelPool.push(el); }
    _p.copy(L.p).project(camera);
    if (_p.z > 1 || _p.z < -1){ el.hidden = true; return; }
    el.hidden = false; el.className = 'lbl ' + (L.cls||''); if (el.textContent !== L.text) el.textContent = L.text;
    el.style.left = ((_p.x+1)/2*w) + 'px'; el.style.top = ((1-_p.y)/2*h) + 'px';
  });
  for (let i = labelQueue.length; i < labelPool.length; i++) labelPool[i].hidden = true;
  labelQueue = [];
}
function queueLabels(){
  const {width:W, depth:D, height:H} = S.room;
  lbl(new THREE.Vector3(0, 0, D/2), 'W ' + fmt(W), 'room');
  lbl(new THREE.Vector3(W/2, 0, 0), 'D ' + fmt(D), 'room');
  lbl(new THREE.Vector3(W/2, H/2, D/2), 'H ' + fmt(H), 'room');
  for (const s of sel.slice(0, 6)){
    if (s.t==='obj'){
      const o = getObj(s.id); const g = objMap.get(s.id)?.group; if (!o || !g) continue;
      if (o.type==='truss'){
        lbl(g.localToWorld(new THREE.Vector3(0, o.p.size/2+0.25, 0)), fmt(o.p.length) + ' truss', 'sel');
        lbl(new THREE.Vector3(o.pos.x, o.p.height/2, o.pos.z), '↕ ' + fmt(o.p.height));
      } else if (o.type==='stand'){
        lbl(g.localToWorld(new THREE.Vector3(0, o.p.height + 0.35, 0)), fmt(o.p.height) + ' high', 'sel');
        if (o.p.bar > 0.05) lbl(g.localToWorld(new THREE.Vector3(0, o.p.height - 0.2, 0)), 'bar ' + fmt(o.p.bar));
      } else if (o.type==='box' || o.type==='desk'){
        lbl(g.localToWorld(new THREE.Vector3(0, o.p.h + 0.25, 0)), fmt(o.p.w)+' × '+fmt(o.p.d)+' × '+fmt(o.p.h), 'sel');
      } else if (o.type==='wall'){
        lbl(g.localToWorld(new THREE.Vector3(0, o.p.height + 0.25, 0)), fmt(o.p.length), 'sel');
      }
      lbl(new THREE.Vector3(o.pos.x, 0.02, o.pos.z), fmt(o.pos.x + W/2) + ' from left · ' + fmt(o.pos.z + D/2) + ' from back');
    } else if (s.t==='fix'){
      const f = getFix(s.id); const e = fixMap.get(s.id); if (!f || !e) continue;
      const p = e.aim.getWorldPosition(new THREE.Vector3());
      lbl(p.clone().add(new THREE.Vector3(0, 0.45, 0)), f.name + (f.address ? '  U'+f.universe+'.'+String(f.address).padStart(3,'0') : ''), 'sel');
      if (sel.length===1) lbl(new THREE.Vector3(p.x, p.y/2, p.z), '↕ ' + fmt(p.y));
    }
  }
  if (measure.a){ const b = measure.b || cursorPt; if (b){ lbl(measure.a.clone().lerp(b, .5).add(new THREE.Vector3(0,.15,0)), fmtBoth(measure.a.distanceTo(b))); } }
  if (trace.pts.length && cursorPt){ const a = trace.pts[trace.pts.length-1]; const b = traceTarget(cursorPt); lbl(a.clone().lerp(b,.5).add(new THREE.Vector3(0,.2,0)), fmt(a.distanceTo(b))); }
  if (calib.a){ const b = calib.b || cursorPt; if (b) lbl(calib.a.clone().lerp(b,.5).add(new THREE.Vector3(0,.15,0)), 'measured ' + fmt(calib.a.distanceTo(b))); }
}

/* ---------- Tools: measure, trace walls, calibrate, aim ---------- */
const measure = {a:null, b:null, line:null};
const trace = {pts:[], line:null};
const calib = {a:null, b:null, line:null};
let cursorPt = null;
function lineObj(pts, mat){ const g = new THREE.BufferGeometry().setFromPoints(pts); const l = new THREE.Line(g, mat||M.dim); l.renderOrder = 6; return l; }
function refreshToolLines(){
  for (const k of [measure, trace, calib]) if (k.line){ helperGroup.remove(k.line); k.line.geometry.dispose(); k.line = null; }
  const lift = v => v.clone().setY(v.y + 0.01);
  if (measure.a){ const b = measure.b || cursorPt; if (b){ measure.line = lineObj([lift(measure.a), lift(b)]); helperGroup.add(measure.line); } }
  if (trace.pts.length){ const pts = trace.pts.map(lift); if (cursorPt) pts.push(lift(traceTarget(cursorPt))); trace.line = lineObj(pts, M.selEdge); helperGroup.add(trace.line); }
  if (calib.a){ const b = calib.b || cursorPt; if (b){ calib.line = lineObj([lift(calib.a), lift(b)]); helperGroup.add(calib.line); } }
}
function snapPt(p){ if (!snap) return p; const s = gridStep(), W = S.room.width, D = S.room.depth; return new THREE.Vector3(Math.round((p.x+W/2)/s)*s - W/2, p.y, Math.round((p.z+D/2)/s)*s - D/2); }
function traceTarget(p){
  let q = snapPt(p);
  if (trace.pts.length){
    const a = trace.pts[trace.pts.length-1];
    if (shiftDown){ const dx = q.x-a.x, dz = q.z-a.z; if (Math.abs(dx) > Math.abs(dz)) q.z = a.z; else q.x = a.x; }
    if (trace.pts.length > 2 && q.distanceTo(trace.pts[0]) < 0.35) q = trace.pts[0].clone();
  }
  return q;
}
function finishTrace(){
  const pts = trace.pts; let added = 0;
  for (let i=0;i<pts.length-1;i++){
    const a = pts[i], b = pts[i+1]; const len = a.distanceTo(b); if (len < 0.05) continue;
    const o = Object.assign({id:uid()}, objDefaults('wall'));
    o.pos = {x:(a.x+b.x)/2, y:0, z:(a.z+b.z)/2}; o.rotY = Math.atan2(-(b.z-a.z), b.x-a.x); o.p.length = len;
    S.objects.push(o); buildObj(o); added++;
  }
  trace.pts = []; refreshToolLines();
  if (added){ commit(); toast(added + (added===1?' wall':' walls') + ' added'); renderPane(); }
}
function setTool(t){
  if (tool==='trace' && t!=='trace' && trace.pts.length) finishTrace();
  if (t!=='calibrate'){ calib.a = calib.b = null; $('#calib').hidden = true; }
  if (t!=='measure'){ measure.a = measure.b = null; }
  tool = t;
  document.querySelectorAll('.tool[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool===t));
  const hints = {
    measure:'Click two points to measure. Esc to clear.',
    trace:'Click to place wall corners. Shift keeps lines straight. Click the first point, press Enter or right-click to finish.',
    calibrate:'Click both ends of a distance you know on the blueprint, such as a wall or a door.',
    aim:'Click the floor or a wall where the selected light should point.',
  };
  const h = $('#hint'); h.hidden = !hints[t]; h.textContent = hints[t] || '';
  attachGizmo(); refreshToolLines(); dirty();
}

/* ---------- Pointer handling ---------- */
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0,1,0), 0);
let downAt = null, shiftDown = false;
function setNdc(e){ const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX-r.left)/r.width)*2-1, -((e.clientY-r.top)/r.height)*2+1); ray.setFromCamera(ndc, camera); }
function floorHit(){ const p = new THREE.Vector3(); return ray.ray.intersectPlane(floorPlane, p) ? p : null; }
function surfaceHit(){
  const hits = ray.intersectObjects([...objMap.values()].map(e=>e.picker), false);
  const h = roomHit(ray.ray.origin, ray.ray.direction) || null;
  // camera may be outside the room: use plane hit on the far side
  let best = hits.length ? {p:hits[0].point, t:hits[0].distance} : null;
  const fp = floorHit();
  if (!best && fp) best = {p:fp};
  return best ? best.p : null;
}
function pickAt(){
  const targets = [];
  for (const e of fixMap.values()) targets.push(e.pick);
  for (const e of objMap.values()) targets.push(e.picker);
  if (bpMesh && S.blueprint && !S.blueprint.locked && bpMesh.visible) targets.push(bpMesh);
  const hits = ray.intersectObjects(targets, false);
  return hits.length ? hits[0].object.userData.ref : null;
}
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => { downAt = {x:e.clientX, y:e.clientY, b:e.button, axis:gizmo.axis}; });
cv.addEventListener('pointermove', e => {
  setNdc(e); const p = floorHit(); cursorPt = p && roomBox && Math.abs(p.x) < S.room.width/2+5 ? p : null;
  $('#sCursor').textContent = cursorPt ? fmt(cursorPt.x + S.room.width/2) + ' , ' + fmt(cursorPt.z + S.room.depth/2) : '–';
  if (measure.a && !measure.b || trace.pts.length || (calib.a && !calib.b)) { refreshToolLines(); }
  dirty();
});
cv.addEventListener('contextmenu', e => { if (tool==='trace'){ e.preventDefault(); finishTrace(); } });
cv.addEventListener('pointerup', e => {
  if (VIEWER) return;
  if (!downAt) return; const moved = Math.hypot(e.clientX-downAt.x, e.clientY-downAt.y) > 5; const axis = downAt.axis; downAt = null;
  if (moved || axis || e.button !== 0) return;
  setNdc(e);
  if (tool==='measure'){ const p = surfaceHit(); if (!p) return; if (!measure.a || measure.b){ measure.a = snapPt(p).setY(p.y); measure.b = null; } else measure.b = snapPt(p).setY(p.y); refreshToolLines(); dirty(); return; }
  if (tool==='trace'){ const p = floorHit(); if (!p) return; const q = traceTarget(p); if (trace.pts.length > 2 && q.equals(trace.pts[0])){ trace.pts.push(q); finishTrace(); return; } trace.pts.push(q); refreshToolLines(); dirty(); return; }
  if (tool==='calibrate'){ const p = floorHit(); if (!p) return; if (!calib.a || calib.b){ calib.a = p; calib.b = null; $('#calib').hidden = true; } else { calib.b = p; $('#calib').hidden = false; $('#calibLen').focus(); } refreshToolLines(); dirty(); return; }
  if (tool==='aim'){ const p = surfaceHit() || floorHit(); if (!p) return; for (const s of sel) if (s.t==='fix'){ const f = getFix(s.id); aimAt(f, p); placeFix(f); } commit(); setTool('select'); refreshSelHelpers(); renderPane(); return; }
  const ref = pickAt(); select(ref, e.shiftKey || e.ctrlKey || e.metaKey);
});
cv.addEventListener('dblclick', () => { if (tool==='trace') finishTrace(); });
window.addEventListener('keydown', e => {
  if (VIEWER) return;
  shiftDown = e.shiftKey;
  if (e.target.closest('input,textarea,select')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey||e.metaKey) && k==='z'){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey||e.metaKey) && k==='y'){ e.preventDefault(); redo(); return; }
  if ((e.ctrlKey||e.metaKey) && k==='d'){ e.preventDefault(); duplicateSel(); return; }
  if ((e.ctrlKey||e.metaKey) && k==='s'){ e.preventDefault(); saveLayout(); return; }
  if (k==='q') setTool('select'); else if (k==='w') setTool('move'); else if (k==='e') setTool('rotate'); else if (k==='m') setTool('measure'); else if (k==='t') setTool('trace');
  else if (k==='delete' || k==='backspace') deleteSel();
  else if (k==='enter' && tool==='trace') finishTrace();
  else if (k==='escape'){ if (tool==='trace' && trace.pts.length){ trace.pts = []; refreshToolLines(); } else if (tool!=='select' && tool!=='move' && tool!=='rotate') setTool('select'); else select(null); dirty(); }
});
window.addEventListener('keyup', e => { shiftDown = e.shiftKey; });

/* ---------- Add / delete / duplicate ---------- */
function centerOfView(){ const p = new THREE.Vector3(); ray.setFromCamera(new THREE.Vector2(0,0), camera); const h = ray.ray.intersectPlane(floorPlane, p); const {width:W, depth:D} = S.room; return h ? new THREE.Vector3(clamp(p.x,-W/2+1,W/2-1),0,clamp(p.z,-D/2+1,D/2-1)) : new THREE.Vector3(); }
function addObj(type){
  const o = Object.assign({id:uid()}, objDefaults(type)); const c = snapPt(centerOfView()); o.pos.x = c.x; o.pos.z = c.z;
  S.objects.push(o); buildObj(o); commit(); if (tool==='select') setTool('move'); select({t:'obj', id:o.id});
}
function addFixture(kind, support, count){
  kind = kind || 'rgb8'; count = count || 1;
  const s = support || (sel.length===1 && sel[0].t==='obj' ? getObj(sel[0].id) : null);
  const made = [];
  for (let i=0;i<count;i++){
    const f = fixDefaults(kind);
    if (canMount(s)){ f.attachedTo = s.id; f.hang = s.type==='truss' ? 'inverted' : 'upright'; f.tilt = s.type==='truss' ? 55 : 20; }
    else { const c = centerOfView(); f.pos = {x:c.x, y:S.room.height - 0.25, z:c.z}; f.tilt = 90; }
    S.fixtures.push(f); made.push(f);
  }
  if (canMount(s)) spreadOn(s.id);
  autoAddress(made);
  made.forEach(buildFix);
  commit(); updateStatus();
  if (canMount(s) && count > 1) { toast(count + ' lights added to ' + s.name); renderPane(); }
  else select({t:'fix', id:made[made.length-1].id});
}
function spreadOn(objId){
  const o = getObj(objId); const list = S.fixtures.filter(f=>f.attachedTo===objId); const span = supportSpan(o); const n = list.length;
  list.forEach((f,i) => { f.along = n===1 ? 0 : -span/2 + span*(i+0.5)/n; });
  placeAttached(objId);
}
function deleteSel(){
  if (!sel.length) return; let n = 0;
  for (const s of sel){
    if (s.t==='obj'){ const kids = S.fixtures.filter(f=>f.attachedTo===s.id); kids.forEach(f=>removeFixVisual(f.id)); S.fixtures = S.fixtures.filter(f=>f.attachedTo!==s.id); removeObjVisual(s.id); S.objects = S.objects.filter(o=>o.id!==s.id); n++; }
    else if (s.t==='fix'){ removeFixVisual(s.id); S.fixtures = S.fixtures.filter(f=>f.id!==s.id); n++; }
  }
  if (n){ select(null); placeAll(); commit(); updateStatus(); toast('Deleted. Ctrl+Z to undo.'); }
}
function duplicateSel(){
  if (sel.length!==1 || sel[0].t==='bp') return; const s = sel[0];
  if (s.t==='obj'){
    const o = JSON.parse(JSON.stringify(getObj(s.id))); o.id = uid(); o.name = o.name.replace(/\d+$/,'') + (countType(o.type)+1); o.pos.z += (o.type==='truss'?1.5:1);
    S.objects.push(o); buildObj(o);
    const kids = S.fixtures.filter(f=>f.attachedTo===s.id).map(f => Object.assign(JSON.parse(JSON.stringify(f)), {id:uid(), attachedTo:o.id, address:0}));
    kids.forEach(f=>{ f.name = KINDS[f.kind].label + ' ' + (S.fixtures.filter(x=>x.kind===f.kind).length+1); S.fixtures.push(f); });
    autoAddress(kids); kids.forEach(buildFix); commit(); select({t:'obj', id:o.id});
  } else {
    const f = Object.assign(JSON.parse(JSON.stringify(getFix(s.id))), {id:uid(), address:0});
    f.name = KINDS[f.kind].label + ' ' + (S.fixtures.filter(x=>x.kind===f.kind).length+1);
    if (f.attachedTo){ const o = getObj(f.attachedTo); f.along = clamp(f.along + 0.5, -supportSpan(o)/2, supportSpan(o)/2); } else f.pos.x += 0.5;
    S.fixtures.push(f); autoAddress([f]); buildFix(f); commit(); select({t:'fix', id:f.id});
  }
  updateStatus();
}

/* ---------- DMX patch ---------- */
function autoAddress(list){
  for (const f of list){
    let u = f.universe || 1;
    for (;;){
      const used = S.fixtures.filter(x=>x!==f && x.universe===u && x.address>0).map(x=>[x.address, x.address+x.channels-1]).sort((a,b)=>a[0]-b[0]);
      let start = 1;
      for (const [a,b] of used){ if (start + f.channels - 1 < a) break; start = Math.max(start, b+1); }
      if (start + f.channels - 1 <= 512){ f.universe = u; f.address = start; break; }
      u++;
    }
  }
}
function conflicts(){
  const bad = new Set(); const fx = S.fixtures.filter(f=>f.address>0);
  for (let i=0;i<fx.length;i++) for (let j=i+1;j<fx.length;j++){ const a = fx[i], b = fx[j];
    if (a.universe!==b.universe) continue;
    if (a.address===b.address && a.channels===b.channels && a.kind===b.kind) continue;   // same address on purpose: several lights that always do the same thing
    if (a.address <= b.address+b.channels-1 && b.address <= a.address+a.channels-1){ bad.add(a.id); bad.add(b.id); } }
  for (const f of fx) if (f.address + f.channels - 1 > 512) bad.add(f.id);
  return bad;
}

/* ---------- Undo ---------- */
let hist = [], future = [];
function snapshotStr(){ const bp = S.blueprint; const o = Object.assign({}, S, {blueprint: bp ? Object.assign({}, bp, {src: bp.src ? '#bp' : null}) : null}); return JSON.stringify(o); }
let bpSrcCache = null;
function commit(){
  if (S.blueprint) bpSrcCache = S.blueprint.src;
  const s = snapshotStr(); if (hist[hist.length-1] !== s){ hist.push(s); if (hist.length > 80) hist.shift(); future = []; }
  autosave(); updateStatus(); $('#venueName').textContent = S.name;
}
function restore(str){
  const o = JSON.parse(str); if (o.blueprint && o.blueprint.src==='#bp') o.blueprint.src = bpSrcCache;
  const bpChanged = JSON.stringify(o.blueprint && {...o.blueprint, src:0}) !== JSON.stringify(S.blueprint && {...S.blueprint, src:0}) || (!!o.blueprint !== !!S.blueprint);
  S = o; sel = sel.filter(s => s.t==='bp' ? !!S.blueprint : s.t==='obj' ? !!getObj(s.id) : !!getFix(s.id));
  rebuildAll(bpChanged); autosave();
}
function undo(){ if (hist.length < 2) return toast('Nothing to undo'); future.push(hist.pop()); restore(hist[hist.length-1]); toast('Undone'); }
function redo(){ if (!future.length) return; const s = future.pop(); hist.push(s); restore(s); }

function rebuildAll(withBp){
  gizmo.detach();
  for (const id of [...objMap.keys()]) removeObjVisual(id);
  for (const id of [...fixMap.keys()]) removeFixVisual(id);
  buildRoom();
  S.objects.forEach(buildObj); S.fixtures.forEach(buildFix);
  if (withBp !== false) buildBlueprint(); else updateBlueprint();
  attachGizmo(); refreshSelHelpers(); renderPane(); updateStatus(); $('#venueName').textContent = S.name; dirty();
}

/* ---------- Save / load ---------- */
let downloads = null;
if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { downloads = d; }).catch(()=>{});
function layoutJSON(){ return JSON.stringify(Object.assign({}, S, {units, savedAt:new Date().toISOString()}), null, 1); }
async function saveLayout(){
  const data = layoutJSON(); const filename = (S.name || 'venue').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-') + '.pidmx-stage.json';
  if (downloads){
    try { await downloads.save({filename, data}); toast('Saved ' + filename); return; }
    catch(err){ if (err && err.code==='declined') return; }
  }
  openModal(`<h2>Save layout</h2><p class="note">Copy this text into a file named <b>${esc(filename)}</b>. Open it again with <b>Open…</b>.</p><textarea id="mText" readonly></textarea><div class="btns"><button class="btn primary" id="mCopy">Copy</button><button class="btn" id="mClose">Close</button></div>`);
  $('#mText').value = data;
  $('#mCopy').onclick = () => { navigator.clipboard.writeText(data).then(()=>toast('Copied'), ()=>{ $('#mText').select(); toast('Press Ctrl+C to copy'); }); };
}
function loadLayoutText(txt){
  let o; try { o = JSON.parse(txt); } catch(e){ toast('That is not a valid layout file.'); return false; }
  if (!o || !o.room || !Array.isArray(o.objects) || !Array.isArray(o.fixtures)){ toast('That file is not a piDMX stage layout.'); return false; }
  o.fixtures.forEach(f => { const k = KINDS[f.kind] ? f.kind : 'rgb8'; f.kind = k; f.channels = f.channels || KINDS[k].ch; f.universe = f.universe || 1; f.address = f.address || 0; });
  S = o; if (o.units) setUnits(o.units, true); sel = []; hist = []; future = [];
  rebuildAll(true); commit(); setView('persp'); toast('Opened ' + (S.name||'layout'));
  return true;
}
function openLoad(){
  openModal(`<h2>Open a layout</h2><p class="note">Choose a saved <b>.pidmx-stage.json</b> file, or paste its text below.</p><div class="btns"><button class="btn primary" id="mFile">Choose file…</button></div><textarea id="mText" placeholder="Paste layout JSON here"></textarea><div class="btns"><button class="btn" id="mPaste">Open pasted text</button><button class="btn" id="mMine">My venue floor plan</button><button class="btn" id="mExample">Load example venue</button><button class="btn" id="mClose">Cancel</button></div>`);
  $('#mFile').onclick = () => $('#fileLayout').click();
  $('#mPaste').onclick = () => { if (loadLayoutText($('#mText').value)) closeModal(); };
  $('#mMine').onclick = () => { closeModal(); loadMyVenue(); };
  $('#mExample').onclick = () => { closeModal(); loadLayoutText(JSON.stringify(exampleVenue())); };
}
$('#fileLayout').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { if (loadLayoutText(r.result)) closeModal(); }; r.readAsText(f); e.target.value=''; });
$('#fileBp').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadBlueprintFile(f); e.target.value=''; });
let saveT = null;
function autosave(){ if (VIEWER) return; clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('pidmx-stage', layoutJSON()); } catch(e){ try { localStorage.setItem('pidmx-stage', JSON.stringify(Object.assign({}, S, {blueprint:null}))); } catch(_){} } }, 600); }

function openModal(html){ $('#modalBox').innerHTML = html; $('#modal').hidden = false; const c = $('#mClose'); if (c) c.onclick = closeModal; }
function closeModal(){ $('#modal').hidden = true; }
$('#modal').addEventListener('click', e => { if (e.target.id==='modal') closeModal(); });
let toastT = null;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(()=>t.hidden=true, 2600); }

/* ---------- Panel (inspector) ---------- */
let curTab = 'sel';
const pane = $('#pane');
let fields = [];
function setTab(t){ curTab = t; document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on', b.dataset.tab===t)); renderPane(); }
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

/* tiny form builder */
function Form(root){ this.root = root; }
Form.prototype.h3 = function(t){ const h = document.createElement('h3'); h.textContent = t; this.root.appendChild(h); return this; };
Form.prototype.note = function(html){ const p = document.createElement('p'); p.className = 'note'; p.innerHTML = html; this.root.appendChild(p); return this; };
Form.prototype.row = function(label, el){ const r = document.createElement('div'); r.className = 'row'; const l = document.createElement('label'); l.textContent = label; const id = 'f' + fields.length + '_' + label.replace(/\W/g,''); el.id = el.id || id; l.htmlFor = el.id; r.append(l, el); this.root.appendChild(r); return el; };
Form.prototype.len = function(label, get, set, opts){
  const i = document.createElement('input'); i.type = 'text'; i.className = 'len'; i.value = fmt(get());
  const apply = () => { const v = parseLen(i.value); if (!isFinite(v) || (opts && opts.min!=null && v < opts.min)){ i.classList.add('bad'); return; } i.classList.remove('bad'); set(v); i.value = fmt(get()); };
  i.addEventListener('change', apply); i.addEventListener('keydown', e => { if (e.key==='Enter') i.blur(); });
  fields.push({el:i, get:()=>fmt(get())}); return this.row(label, i);
};
Form.prototype.num = function(label, get, set, min, max, step, suffix){
  const i = document.createElement('input'); i.type = 'number'; if (min!=null) i.min = min; if (max!=null) i.max = max; i.step = step || 1; i.value = get();
  i.addEventListener('change', () => { let v = +i.value; if (!isFinite(v)) return; v = clamp(v, min??-Infinity, max??Infinity); set(v); i.value = get(); });
  fields.push({el:i, get}); const el = this.row(label + (suffix ? ' ('+suffix+')' : ''), i); return el;
};
Form.prototype.text = function(label, get, set){ const i = document.createElement('input'); i.type = 'text'; i.value = get(); i.addEventListener('change', () => set(i.value)); fields.push({el:i, get}); return this.row(label, i); };
Form.prototype.select = function(label, opts, get, set){ const s = document.createElement('select'); for (const [v,t] of opts){ const o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o); } s.value = String(get()); s.addEventListener('change', () => set(s.value)); return this.row(label, s); };
Form.prototype.range = function(label, get, set, min, max, step, live){ const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = get(); i.addEventListener('input', () => { set(+i.value, false); }); i.addEventListener('change', () => set(+i.value, true)); fields.push({el:i, get}); return this.row(label, i); };
Form.prototype.color = function(label, get, set){ const i = document.createElement('input'); i.type = 'color'; i.value = get(); i.addEventListener('input', () => set(i.value, false)); i.addEventListener('change', () => set(i.value, true)); return this.row(label, i); };
Form.prototype.check = function(label, get, set){ const i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!get(); i.addEventListener('change', () => set(i.checked)); const r = this.row(label, i); i.style.justifySelf = 'start'; i.style.accentColor = 'var(--accent)'; return r; };
Form.prototype.buttons = function(list){ const d = document.createElement('div'); d.className = 'btns'; for (const [t, fn, cls] of list){ const b = document.createElement('button'); b.className = 'btn ' + (cls||''); b.textContent = t; b.onclick = fn; d.appendChild(b); } this.root.appendChild(d); return d; };
function refreshFields(){ for (const f of fields){ if (document.activeElement === f.el) continue; const v = f.get(); if (f.el.value !== String(v)) f.el.value = v; } }

function renderPane(){
  fields = []; pane.innerHTML = '';
  ({sel:paneSel, room:paneRoom, bp:paneBp, patch:panePatch})[curTab]();
}
function heading(t, sub){ const h = document.createElement('h2'); h.textContent = t; pane.appendChild(h); if (sub){ const p = document.createElement('p'); p.className = 'sub'; p.textContent = sub; pane.appendChild(p); } }

function paneSel(){
  const F = new Form(pane);
  if (!sel.length){
    heading('Nothing selected', 'Click a truss, stand, light or wall in the 3D view.');
    F.buttons([['Open my venue floor plan (82\' × 31\')', loadMyVenue, 'primary']]);
    F.note('<b>Build your space:</b> set the room size on the <b>Room</b> tab, or add a floor plan on the <b>Blueprint</b> tab and trace the walls.');
    F.note('<b>Add rigging:</b> use <b>Truss</b> and <b>Stand</b> on the left. Select one, then add lights to it.');
    F.note('<b>Shortcuts:</b> Q select · W move · E rotate · M measure · T walls · Ctrl+D duplicate · Delete · Ctrl+Z undo. Shift-click to select several lights.');
    return;
  }
  if (sel.length > 1 || sel[0].t==='fix' && sel.length===1 && false) {}
  if (sel.length > 1){ return paneMultiFix(F); }
  const s = sel[0];
  if (s.t==='obj') return paneObj(F, getObj(s.id));
  if (s.t==='fix') return paneFix(F, getFix(s.id));
}
function changedObj(o, rebuild){ if (rebuild) buildObj(o); else { const g = objMap.get(o.id).group; g.position.x = o.pos.x; g.position.z = o.pos.z; g.rotation.y = o.rotY; }
  placeAll(); if (gizmo.object) attachGizmo(); refreshSelHelpers(); commit(); dirty(); }
function posRows(F, o){
  const {width:W, depth:D} = S.room;
  F.len('From left wall', ()=>o.pos.x + W/2, v=>{ o.pos.x = v - W/2; changedObj(o, o.type==='box'); });
  F.len('From back wall', ()=>o.pos.z + D/2, v=>{ o.pos.z = v - D/2; changedObj(o, o.type==='box'); });
  F.num('Rotation', ()=>Math.round(deg(o.rotY)*10)/10, v=>{ o.rotY = rad(v); changedObj(o); }, -360, 360, 1, '°');
}
function paneObj(F, o){
  const kids = S.fixtures.filter(f=>f.attachedTo===o.id);
  const titles = {truss:'Truss', stand:'Tripod stand', box:'Box', wall:'Wall', desk:'Desk', logo:'Logo'};
  heading(o.name, titles[o.type] + (canMount(o) ? ' · ' + kids.length + (kids.length===1?' light':' lights') : ''));
  F.text('Name', ()=>o.name, v=>{ o.name = v || o.name; commit(); renderPane(); });
  F.h3('Size');
  if (o.type==='truss'){
    F.len('Length', ()=>o.p.length, v=>{ o.p.length = clamp(v, 0.3, 60); changedObj(o, true); }, {min:0.3});
    F.select('Truss type', Object.entries(TRUSS_SIZES), ()=>String(o.p.size), v=>{ o.p.size = +v; changedObj(o, true); });
    F.len('Height to bottom', ()=>o.p.height, v=>{ o.p.height = clamp(v, 0.3, S.room.height - o.p.size); changedObj(o, true); }, {min:0});
    F.select('Held up by', [['hung','Hung from the ceiling'],['towers','Truss towers (goalpost)'],['posts','Sits on posts / uprights']], ()=>o.p.support, v=>{ o.p.support = v; changedObj(o, true); });
    F.note('Clearance to ceiling: <b>' + esc(fmt(S.room.height - o.p.height - o.p.size)) + '</b>');
  } else if (o.type==='stand'){
    F.len('Height', ()=>o.p.height, v=>{ o.p.height = clamp(v, 0.8, Math.min(6, S.room.height)); changedObj(o, true); });
    F.len('T-bar width', ()=>o.p.bar, v=>{ o.p.bar = clamp(v, 0, 3); changedObj(o, true); });
  } else if (o.type==='logo'){
    F.len('Size', ()=>o.p.size, v=>{ o.p.size = Math.max(0.05, v); changedObj(o, true); });
    F.len('Centre height', ()=>o.pos.y||0, v=>{ o.pos.y = Math.max(0, v); changedObj(o, true); });
  } else if (o.type==='box' || o.type==='desk'){
    F.len('Width', ()=>o.p.w, v=>{ o.p.w = Math.max(0.02, v); changedObj(o, true); });
    F.len('Depth', ()=>o.p.d, v=>{ o.p.d = Math.max(0.02, v); changedObj(o, true); });
    F.len('Height', ()=>o.p.h, v=>{ o.p.h = Math.max(0.02, v); changedObj(o, true); });
    F.len('Off the floor', ()=>o.pos.y||0, v=>{ o.pos.y = Math.max(0, v); changedObj(o, true); });
    F.select('Surface', Object.entries(MATS).map(([k,m])=>[k,m.label]), ()=>objSurface(o), v=>{ o.p.mat = v; changedObj(o, true); renderPane(); });
    if (objSurface(o)==='plain') F.color('Colour', ()=>o.p.color, (v, done)=>{ o.p.color = v; if (done){ buildObj(o); placeAll(); commit(); } dirty(); });
  } else if (o.type==='wall'){
    F.len('Length', ()=>o.p.length, v=>{ o.p.length = Math.max(0.05, v); changedObj(o, true); });
    F.len('Thickness', ()=>o.p.thick, v=>{ o.p.thick = Math.max(0.02, v); changedObj(o, true); });
    F.len('Height', ()=>o.p.height, v=>{ o.p.height = Math.max(0.1, v); changedObj(o, true); });
    F.select('Surface, side A', Object.entries(MATS).map(([k,m])=>[k,m.label]), ()=>objSurface(o), v=>{ o.p.mat = v; changedObj(o, true); placeAll(); });
    F.select('Surface, side B', [['','Same as side A']].concat(Object.entries(MATS).map(([k,m])=>[k,m.label])), ()=>o.p.mat2||'', v=>{ o.p.mat2 = v || undefined; changedObj(o, true); placeAll(); });
  }
  F.h3('Position'); posRows(F, o);
  if (canMount(o)){
    F.h3('Lights on this ' + (o.type==='truss'?'truss':'stand'));
    const d = document.createElement('div'); d.className = 'inline';
    const n = document.createElement('input'); n.type = 'number'; n.min = 1; n.max = 48; n.value = o.type==='truss' ? 6 : 2; n.style.width = '64px'; n.id = 'addCount'; n.setAttribute('aria-label','How many lights');
    const k = document.createElement('select'); k.id = 'addKind'; k.setAttribute('aria-label','Light type'); for (const [v,t] of Object.entries(KINDS)){ const op = document.createElement('option'); op.value = v; op.textContent = t.label; k.appendChild(op); }
    const b = document.createElement('button'); b.className = 'btn primary small'; b.textContent = 'Add'; b.onclick = () => addFixture(k.value, o, clamp(+n.value||1, 1, 48));
    for (const el of [n,k]){ el.style.background='var(--bg)'; el.style.border='1px solid var(--line)'; el.style.borderRadius='5px'; el.style.padding='4px 6px'; }
    d.append(n, k, b); pane.appendChild(d);
    if (kids.length){
      F.buttons([['Space evenly', ()=>{ spreadOn(o.id); commit(); dirty(); }], ['Select all ' + kids.length, ()=>{ sel = kids.map(f=>({t:'fix', id:f.id})); attachGizmo(); refreshSelHelpers(); renderPane(); dirty(); }]]);
      const ul = document.createElement('div'); ul.style.marginTop = '8px';
      kids.forEach(f => { const r = document.createElement('div'); r.className = 'note'; r.style.cursor = 'pointer'; r.innerHTML = `<span class="sw" style="background:${esc(f.color)}"></span>${esc(f.name)} <span class="chip">U${f.universe}.${String(f.address).padStart(3,'0')}</span> <span style="float:right">${esc(fmt(f.along + supportSpan(o)/2))}</span>`; r.onclick = () => select({t:'fix', id:f.id}); ul.appendChild(r); });
      pane.appendChild(ul);
    }
  }
  F.buttons([['Duplicate', duplicateSel], ['Delete' + (kids.length ? ' with ' + kids.length + ' lights' : ''), deleteSel, 'danger']]);
}
function changedFix(f, done){ placeFix(f); refreshSelHelpers(); dirty(); if (done !== false) commit(); }
function paneFix(F, f){
  const o = f.attachedTo && getObj(f.attachedTo);
  heading(f.name, KINDS[f.kind].label + (o ? ' on ' + o.name : ' · free-standing'));
  F.text('Name', ()=>f.name, v=>{ f.name = v || f.name; commit(); renderPane(); });
  F.select('Type', Object.entries(KINDS).map(([k,v])=>[k,v.label]), ()=>f.kind, v=>{ f.kind = v; f.beam = KINDS[v].beam; f.channels = KINDS[v].ch; buildFix(f); refreshSelHelpers(); commit(); renderPane(); });
  F.h3('Mounting');
  const supports = S.objects.filter(canMount);
  F.select('Mounted on', [['', 'Nothing (free / ceiling / wall)']].concat(supports.map(x=>[x.id, x.name])), ()=>f.attachedTo||'', v=>{
    const e = fixMap.get(f.id); const wp = e.mount.position.clone();
    if (!v){ f.attachedTo = null; f.pos = {x:wp.x, y:wp.y, z:wp.z}; f.hang = wp.y > S.room.height/2 ? 'inverted' : 'upright'; }
    else { f.attachedTo = v; f.along = 0; const s = getObj(v); f.hang = s.type==='truss' ? 'inverted' : 'upright'; }
    changedFix(f); attachGizmo(); renderPane(); });
  if (o){
    const span = supportSpan(o);
    if (span > 0.05) F.len('From left end', ()=>f.along + span/2, v=>{ f.along = clamp(v - span/2, -span/2, span/2); changedFix(f); });
  } else {
    const {width:W, depth:D} = S.room;
    F.len('From left wall', ()=>f.pos.x + W/2, v=>{ f.pos.x = v - W/2; changedFix(f); });
    F.len('From back wall', ()=>f.pos.z + D/2, v=>{ f.pos.z = v - D/2; changedFix(f); });
    F.len('Height', ()=>f.pos.y, v=>{ f.pos.y = clamp(v, 0, S.room.height); changedFix(f); });
    F.select('Hangs', [['inverted','Upside down (ceiling, pipe)'],['upright','Upright (floor, wall shelf)']], ()=>f.hang, v=>{ f.hang = v; changedFix(f); });
  }
  F.h3('Aim');
  F.range('Tilt down', ()=>f.tilt, (v,done)=>{ f.tilt = v; changedFix(f, done); }, -90, 90, 1);
  F.num('Tilt', ()=>f.tilt, v=>{ f.tilt = v; changedFix(f); }, -90, 90, 1, '°');
  F.range('Pan', ()=>f.pan, (v,done)=>{ f.pan = v; changedFix(f, done); }, -180, 180, 1);
  F.num('Pan', ()=>f.pan, v=>{ f.pan = v; changedFix(f); }, -180, 180, 1, '°');
  F.note('Tilt 90° points straight down, 0° level, negative points up. Pan 0° faces the back wall' + (o ? ' (turns with the ' + (o.type) + ')' : '') + '.');
  F.buttons([['Aim at a point…', ()=>setTool('aim'), 'primary']]);
  F.h3('Beam');
  F.num('Beam angle', ()=>f.beam, v=>{ f.beam = v; changedFix(f); }, 2, 120, 1, '°');
  { const setD = (v, done) => { f.diffusion = v; changedFix(f, done); if (done !== false && window.__pidmxSetDiffusion) window.__pidmxSetDiffusion([f], v); };
    F.range('Beam softness', ()=>f.diffusion ?? 35, setD, 0, 100, 1);
    F.buttons([['Hard', ()=>{ setD(0); renderPane(); }], ['Medium', ()=>{ setD(35); renderPane(); }], ['Soft', ()=>{ setD(65); renderPane(); }], ['Frost', ()=>{ setD(100); renderPane(); }]]);
    F.note('How harsh the edge of the beam is: Hard is a crisp spot, Frost is a soft, even wash.' + (f.diffusionLink ? ' This light has a real ' + f.diffusionLink + ' channel, so piDMX sends it to the light too.' : ' Shown in 3D only (add a frost gel or diffuser to change the real light).')); }
  F.color('Colour', ()=>f.color, (v,done)=>{ f.color = v; changedFix(f, done); });
  F.range('Intensity', ()=>f.intensity, (v,done)=>{ f.intensity = v; changedFix(f, done); }, 0, 100, 1);
  F.h3('DMX patch');
  const bad = conflicts().has(f.id);
  F.num('Universe', ()=>f.universe, v=>{ f.universe = v; commit(); renderPane(); }, 1, 64, 1);
  F.num('Start address', ()=>f.address, v=>{ f.address = v; commit(); renderPane(); }, 0, 512, 1);
  F.num('Channels', ()=>f.channels, v=>{ f.channels = v; commit(); renderPane(); }, 1, 512, 1);
  F.note(f.address ? (bad ? '<span class="chip warn">Overlaps another light</span> ' : '<span class="chip ok">OK</span> ') + 'Uses ' + f.address + '–' + (f.address + f.channels - 1) + '. Set the light itself to <b>d' + String(f.address).padStart(3,'0') + '</b>.' : 'Not patched yet.');
  F.buttons([['Next free address', ()=>{ f.address = 0; autoAddress([f]); commit(); renderPane(); }], ['Duplicate', duplicateSel], ['Delete', deleteSel, 'danger']]);
}
function paneMultiFix(F){
  const list = sel.map(s=>getFix(s.id)).filter(Boolean);
  heading(list.length + ' lights selected', 'Changes apply to all of them.');
  const all = (fn, done) => { list.forEach(f => { fn(f); placeFix(f); }); refreshSelHelpers(); dirty(); if (done !== false) commit(); };
  F.h3('Aim');
  F.buttons([['Aim all at one point…', ()=>setTool('aim'), 'primary']]);
  F.range('Tilt down', ()=>list[0].tilt, (v,done)=>all(f=>f.tilt=v, done), -90, 90, 1);
  F.range('Pan', ()=>list[0].pan, (v,done)=>all(f=>f.pan=v, done), -180, 180, 1);
  F.h3('Beam');
  F.num('Beam angle', ()=>list[0].beam, v=>all(f=>f.beam=v), 2, 120, 1, '°');
  { const setD = (v, done) => { all(f=>f.diffusion=v, done); if (done !== false && window.__pidmxSetDiffusion) window.__pidmxSetDiffusion(list, v); };
    F.range('Beam softness', ()=>list[0].diffusion ?? 35, setD, 0, 100, 1);
    F.buttons([['Hard', ()=>{ setD(0); renderPane(); }], ['Medium', ()=>{ setD(35); renderPane(); }], ['Soft', ()=>{ setD(65); renderPane(); }], ['Frost', ()=>{ setD(100); renderPane(); }]]); }
  F.color('Colour', ()=>list[0].color, (v,done)=>all(f=>f.color=v, done));
  F.range('Intensity', ()=>list[0].intensity, (v,done)=>all(f=>f.intensity=v, done), 0, 100, 1);
  F.buttons([['Re-address in order', ()=>{ list.forEach(f=>f.address=0); autoAddress(list); commit(); renderPane(); }], ['Delete all', deleteSel, 'danger']]);
}
function paneRoom(){
  const F = new Form(pane);
  heading('Room', 'The black box your rig lives in. Every size accepts feet and inches (12\' 6") or metres (3.8 m).');
  F.text('Venue name', ()=>S.name, v=>{ S.name = v || 'Untitled venue'; commit(); });
  F.h3('Size');
  const room = (k, v) => { S.room[k] = clamp(v, 1, 200); buildRoom(); S.objects.forEach(o=>{ if (o.type==='truss' && o.p.support==='hung') buildObj(o); }); placeAll(); commit(); dirty(); };
  F.len('Width (left–right)', ()=>S.room.width, v=>room('width', v), {min:1});
  F.len('Depth (back–front)', ()=>S.room.depth, v=>room('depth', v), {min:1});
  F.len('Ceiling height', ()=>S.room.height, v=>room('height', v), {min:1});
  F.note('Floor area <b>' + esc(units==='ft' ? Math.round(S.room.width*S.room.depth/(FT*FT)).toLocaleString() + ' sq ft' : (S.room.width*S.room.depth).toFixed(1) + ' m²') + '</b>');
  F.buttons([['Fit room to drawn walls', fitRoomToWalls], ['Fit room to blueprint', fitRoomToBp]]);
  F.h3('Surfaces');
  F.select('Floor', Object.entries(MATS).filter(([k])=>k!=='wood-target').map(([k,m])=>[k, k==='plain' ? 'Plain dark floor' : m.label]), ()=>S.room.floorMat||'plain', v=>{ S.room.floorMat = v; buildRoom(); placeAll(); commit(); dirty(); });
  F.select('Outer walls', Object.entries(MATS).filter(([k])=>k!=='wood-target').map(([k,m])=>[k, k==='plain' ? 'Plain black box' : m.label]), ()=>S.room.wallMat||'paint-black', v=>{ S.room.wallMat = v; buildRoom(); placeAll(); commit(); dirty(); });
  F.note('Light pools take on the surface colour, so a blue light looks dim on black paint and bright on light brick.');
  F.check('Show grid', ()=>look.grid, v=>{ look.grid = v; buildRoom(); dirty(); });
  F.h3('Editing');
  F.check('Snap to grid', ()=>snap, v=>{ snap = v; attachGizmo(); });
  F.note('Snap moves in ' + (units==='ft' ? '6-inch' : '10 cm') + ' steps and rotates in 15° steps. Grid lines are every ' + (units==='ft' ? 'foot (bright every 5 ft)' : '50 cm (bright every metre)') + ', measured from the back-left corner.');
  F.h3('Preview look');
  F.range('Master', ()=>look.master*100, v=>{ look.master = v/100; placeAll(); dirty(); }, 0, 100, 1);
  F.range('Haze', ()=>look.haze*100, v=>{ look.haze = v/100; placeAll(); dirty(); }, 0, 100, 1);
  F.check('Show beams', ()=>look.beams, v=>{ look.beams = v; placeAll(); dirty(); });
  F.check('Light on surfaces', ()=>look.pools, v=>{ look.pools = v; placeAll(); dirty(); });
  F.range('Room fill light', ()=>look.fill*100, v=>{ look.fill = v/100; applyFill(); }, 0, 100, 1);
  F.check('Real light', ()=>look.real, v=>{ look.real = v; placeAll(); dirty(); });
  F.check('Shadows', ()=>look.shadows, v=>{ look.shadows = v; placeAll(); dirty(); });
  F.range('Exposure', ()=>Math.round(look.exposure*100), v=>{ look.exposure = v/100; renderer.toneMappingExposure = look.exposure; dirty(); }, 30, 250, 5);
  F.range('Light bounce', ()=>look.bounce*100, v=>{ look.bounce = v/100; placeAll(); dirty(); }, 0, 200, 5);
  F.note('Room fill at 0 shows only what your lights light up (or use <b>Lights only</b> by the view buttons). Right now real light covers the first ' + lim().real + ' lights (the first ' + lim().bounce + ' also bounce); the first ' + lim().shadow + ' also cast shadows, so walls block their light. <b>Light bounce</b> lets lit surfaces spill a little of their own colour onto what is around them. The rest of the lights use quicker light pools.');
  F.select('Render quality', [['auto','Auto (steps down if it gets slow)'],['low','Fast (laptops, tablets)'],['mid','Balanced'],['high','Best']], ()=>look.quality, v=>{ look.quality = v; tier = v==='auto' ? 'high' : v; slow = []; resize(); placeAll(); renderPane(); });
  F.h3('Start over');
  F.buttons([['My venue floor plan', loadMyVenue, 'primary'], ['Load example venue', ()=>loadLayoutText(JSON.stringify(exampleVenue()))], ['Empty room', newRoom, 'danger']]);
}
function paneBp(){
  const F = new Form(pane); const bp = S.blueprint;
  heading('Blueprint', 'Trace your walls from a floor plan, photo or sketch.');
  if (!bp){
    F.note('<b>1.</b> Add an image of your floor plan (PNG or JPG; for a PDF, export the page as an image).');
    F.note('<b>2.</b> Calibrate: click both ends of something you know the length of, then type its real size.');
    F.note('<b>3.</b> Use the <b>Walls</b> tool to trace over it, then <b>Fit room to drawn walls</b>.');
    F.buttons([['Add floor plan image…', ()=>$('#fileBp').click(), 'primary']]);
    return;
  }
  F.note(bp.calibrated ? '<span class="chip ok">Scale set</span> ' + esc(bp.fileName||'') : '<span class="chip warn">Not calibrated</span> Sizes are a guess until you calibrate.');
  F.buttons([['Calibrate scale…', ()=>{ setView('top'); setTool('calibrate'); }, bp.calibrated ? '' : 'primary'], ['Trace walls', ()=>{ setView('top'); setTool('trace'); }, bp.calibrated ? 'primary' : '']]);
  F.h3('Placement');
  const upd = () => { updateBlueprint(); refreshSelHelpers(); dirty(); commit(); };
  F.len('Image width', ()=>bp.widthM, v=>{ bp.widthM = Math.max(0.5, v); upd(); });
  F.len('Centre from left', ()=>bp.x + S.room.width/2, v=>{ bp.x = v - S.room.width/2; upd(); });
  F.len('Centre from back', ()=>bp.z + S.room.depth/2, v=>{ bp.z = v - S.room.depth/2; upd(); });
  F.num('Rotation', ()=>Math.round(deg(bp.rot)*10)/10, v=>{ bp.rot = rad(v); upd(); }, -360, 360, 0.5, '°');
  F.range('Opacity', ()=>bp.opacity*100, (v,done)=>{ bp.opacity = v/100; updateBlueprint(); dirty(); if (done) commit(); }, 5, 100, 1);
  F.check('Show', ()=>bp.visible!==false, v=>{ bp.visible = v; upd(); });
  F.check('Lock in place', ()=>bp.locked, v=>{ bp.locked = v; if (v && sel[0]?.t==='bp') select(null); commit(); });
  F.note(bp.locked ? 'Locked, so clicks go to the rig, not the image.' : 'Unlocked: click the image, then use Move or Rotate to drag it into place.');
  F.buttons([['Fit room to blueprint', fitRoomToBp], ['Replace image…', ()=>$('#fileBp').click()], ['Remove', ()=>{ S.blueprint = null; buildBlueprint(); commit(); renderPane(); }, 'danger']]);
}
function panePatch(){
  heading('Patch', S.fixtures.length + ' lights · ' + new Set(S.fixtures.map(f=>f.universe)).size + ' universe(s) · ' + S.fixtures.reduce((a,f)=>a+f.channels,0) + ' channels');
  const bad = conflicts();
  const F = new Form(pane);
  F.note(bad.size ? '<span class="chip warn">' + bad.size + ' lights overlap</span> Use <b>Re-address all</b> or fix the red rows.' : '<span class="chip ok">No address overlaps</span>');
  F.buttons([['Re-address all', ()=>{ S.fixtures.forEach(f=>{ f.address = 0; f.universe = 1; }); autoAddress(S.fixtures); commit(); renderPane(); }]]);
  const t = document.createElement('table'); t.className = 'patch';
  t.innerHTML = '<thead><tr><th>Light</th><th>Type</th><th>Addr</th><th>Ch</th><th>On</th></tr></thead>';
  const tb = document.createElement('tbody');
  const sorted = S.fixtures.slice().sort((a,b)=> (a.universe-b.universe) || (a.address-b.address));
  for (const f of sorted){
    const tr = document.createElement('tr'); tr.dataset.id = f.id; if (isSel('fix', f.id)) tr.className = 'sel';
    const o = f.attachedTo && getObj(f.attachedTo);
    tr.innerHTML = `<td><span class="sw" style="background:${esc(f.color)}"></span>${esc(f.name)}</td><td>${esc(KINDS[f.kind].label)}</td><td class="mono" style="${bad.has(f.id)?'color:var(--warn)':''}">${f.address ? f.universe + '.' + String(f.address).padStart(3,'0') : '–'}</td><td class="mono">${f.channels}</td><td>${esc(o ? o.name : 'free')}</td>`;
    tr.onclick = e => { select({t:'fix', id:f.id}, e.shiftKey||e.ctrlKey||e.metaKey); setTab('patch'); };
    tb.appendChild(tr);
  }
  t.appendChild(tb); const wrap = document.createElement('div'); wrap.style.overflowX = 'auto'; wrap.appendChild(t); pane.appendChild(wrap);
}
function renderPatchSel(){ if (curTab==='patch') document.querySelectorAll('table.patch tr[data-id]').forEach(tr => tr.classList.toggle('sel', isSel('fix', tr.dataset.id))); }

function fitRoomToWalls(){
  const walls = S.objects.filter(o=>o.type==='wall'); if (!walls.length) return toast('Draw some walls first (Walls tool).');
  const b = new THREE.Box3(); walls.forEach(o => { const c = Math.cos(o.rotY), s = Math.sin(o.rotY); const hx = o.p.length/2;
    b.expandByPoint(new THREE.Vector3(o.pos.x + c*hx, 0, o.pos.z - s*hx)); b.expandByPoint(new THREE.Vector3(o.pos.x - c*hx, 0, o.pos.z + s*hx)); });
  shiftAndResize(b, Math.max(...walls.map(o=>o.p.height)));
}
function fitRoomToBp(){
  const bp = S.blueprint; if (!bp || !bpImgSize) return toast('Add a blueprint first.');
  const hM = bp.widthM * bpImgSize.h / bpImgSize.w; const c = Math.abs(Math.cos(bp.rot)), s = Math.abs(Math.sin(bp.rot));
  const w = bp.widthM*c + hM*s, d = bp.widthM*s + hM*c;
  shiftAndResize(new THREE.Box3(new THREE.Vector3(bp.x-w/2,0,bp.z-d/2), new THREE.Vector3(bp.x+w/2,0,bp.z+d/2)));
}
function shiftAndResize(b, h){
  const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
  S.objects.forEach(o => { o.pos.x -= c.x; o.pos.z -= c.z; });
  S.fixtures.forEach(f => { if (!f.attachedTo){ f.pos.x -= c.x; f.pos.z -= c.z; } });
  if (S.blueprint){ S.blueprint.x -= c.x; S.blueprint.z -= c.z; }
  S.room.width = Math.max(1, size.x); S.room.depth = Math.max(1, size.z); if (h) S.room.height = h;
  rebuildAll(false); commit(); setView('persp'); toast('Room is now ' + fmt(S.room.width) + ' × ' + fmt(S.room.depth));
}
function newRoom(){
  S = emptyLayout(); S.units = units; sel = []; hist = []; future = []; rebuildAll(true); commit(); setView('persp'); setTab('room'); toast('Empty room. Set its size here.');
}

/* Calibration panel */
$('#calibApply').onclick = () => {
  const real = parseLen($('#calibLen').value); const bp = S.blueprint;
  if (!isFinite(real) || real <= 0 || !calib.a || !calib.b){ $('#calibLen').classList.add('bad'); return; }
  $('#calibLen').classList.remove('bad');
  const measured = calib.a.distanceTo(calib.b); if (measured < 1e-4) return;
  const k = real / measured;
  if (bp){ bp.widthM *= k; bp.x = calib.a.x + (bp.x - calib.a.x)*k; bp.z = calib.a.z + (bp.z - calib.a.z)*k; bp.calibrated = true; updateBlueprint(); }
  commit(); setTool('select'); $('#calibLen').value = '';
  toast('Scale set. ' + (bp ? 'Image is ' + fmt(bp.widthM) + ' wide. Now trace the walls.' : '')); setTab('bp');
};
$('#calibCancel').onclick = () => setTool('select');
$('#calibLen').addEventListener('keydown', e => { if (e.key==='Enter') $('#calibApply').click(); });

/* ---------- Units toggle ---------- */
function setUnits(u, quiet){ units = u; S && (S.units = u); $('#uFt').classList.toggle('on', u==='ft'); $('#uM').classList.toggle('on', u==='m'); if (!quiet && S){ buildRoom(); attachGizmo(); renderPane(); dirty(); autosave(); } }
$('#uFt').onclick = () => setUnits('ft'); $('#uM').onclick = () => setUnits('m');

/* ---------- Toolbar ---------- */
document.querySelectorAll('.tool[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
document.querySelectorAll('.tool[data-add]').forEach(b => b.onclick = () => { const t = b.dataset.add; if (t==='fixture') addFixture('rgb8'); else addObj(t); });
$('#bSave').onclick = saveLayout; $('#bShare').onclick = openShare; $('#bLoad').onclick = openLoad; $('#bUndo').onclick = undo;
$('#bNew').onclick = () => { openModal('<h2>Start a new room?</h2><p class="note">This clears the current layout. Save it first if you want to keep it.</p><div class="btns"><button class="btn danger" id="mYes">Clear and start new</button><button class="btn" id="mClose">Cancel</button></div>'); $('#mYes').onclick = () => { closeModal(); newRoom(); }; };
document.querySelectorAll('#viewbtns button[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
$('#bLightsOnly').onclick = () => setLightsOnly(look.fill > 0);

/* ---------- Camera views ---------- */
function setView(v){
  const {width:W, depth:D, height:H} = S.room; const R = Math.max(W, D);
  const t = new THREE.Vector3(0, v==='top' ? 0 : H*0.3, 0);
  const fov = rad(camera.fov), aspect = camera.aspect;
  const distFor = (w, h) => Math.max(h/2/Math.tan(fov/2), w/2/Math.tan(fov/2)/aspect) * 1.12;
  if (v==='top'){ camera.position.set(0, distFor(W, D) , 0.001); }
  else if (v==='front'){ camera.position.set(0, H*0.45, D/2 + distFor(W, H)*0.9); }
  else if (v==='side'){ camera.position.set(W/2 + distFor(D, H)*0.9, H*0.45, 0); }
  else { camera.position.set(W*0.55, H*1.5 + R*0.35, D*0.5 + R*0.55); }
  orbit.target.copy(t); camera.lookAt(t); orbit.update(); dirty();
}

/* ---------- Render loop ---------- */
let needs = true; const dirty = () => { needs = true; };
orbit.addEventListener('change', dirty);
gizmo.addEventListener('change', dirty);
function resize(){
  const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(VIEWER ? Math.min(dpr, 1.5) : tier==='low' ? 1 : look.quality==='high' ? Math.min(dpr, 2) : Math.min(dpr, 1.5));
  renderer.setSize(w, h, false); camera.aspect = w/h; camera.updateProjectionMatrix(); dirty();
}
new ResizeObserver(resize).observe(view);
let frames = 0, lastT = performance.now(), lastFrame = 0, slow = [];
function loop(){
  requestAnimationFrame(loop);
  const moving = orbit.update();
  if (!needs && !moving) return;
  needs = false;
  queueLabels();
  renderer.render(scene, camera);
  flushLabels();
  frames++; const now = performance.now();
  // Auto quality: while the view is moving, if frames keep taking longer than 1/20 s, use fewer real lights
  if (look.quality==='auto' && tier!=='low' && now - lastFrame < 600){ slow.push(now - lastFrame); if (slow.length > 30) slow.shift();
    if (slow.length === 30 && slow.reduce((a,b)=>a+b,0)/30 > 50){ tier = tier==='high' ? 'mid' : 'low'; slow = []; resize(); placeAll(); if (curTab==='room') renderPane(); } }
  lastFrame = now;
  if (now - lastT > 1000){ $('#sFps').textContent = Math.round(frames*1000/(now-lastT)); frames = 0; lastT = now; }
  $('#sCalls').textContent = renderer.info.render.calls;
}
function updateStatus(){ $('#sFix').textContent = S.fixtures.length; $('#sObj').textContent = S.objects.filter(canMount).length; }

/* ---------- Example: an axe-throwing venue, about 50 lights ---------- */
function exampleVenue(){
  const L = emptyLayout(); L.name = 'Example: axe-throwing venue'; L.units = 'ft';
  const W = ft(60), D = ft(40), H = ft(14); L.room = {width:W, depth:D, height:H};
  const X = v => ft(v) - W/2, Z = v => ft(v) - D/2;   // feet from left / back walls
  const O = (type, name, x, z, p, extra) => { const o = Object.assign({id:uid(), type, name, pos:{x:X(x), y:0, z:Z(z)}, rotY:0, p}, extra||{}); L.objects.push(o); return o; };
  // six lanes along the back wall: 8 ft wide, 15 ft deep, chain-link dividers
  for (let i=0;i<=6;i++) O('box', 'Lane divider ' + (i+1), 6 + i*8, 7.5, {w:ft(0.33), d:ft(15), h:ft(8), color:'#33373e'});
  for (let i=0;i<6;i++) O('box', 'Target ' + (i+1), 10 + i*8, 0.4, {w:ft(4), d:ft(0.6), h:ft(5), color:'#6b5135'}, {pos:{x:X(10+i*8), y:ft(1.5), z:Z(0.4)}});
  O('box', 'Bar counter', 46, 34, {w:ft(14), d:ft(2.5), h:ft(3.5), color:'#2e3440'});
  for (let i=0;i<4;i++) O('box', 'Table ' + (i+1), 10 + i*7, 30, {w:ft(4), d:ft(3), h:ft(2.5), color:'#2f333a'});
  const laneTruss = O('truss', 'Lane truss', 30, 12, {length:ft(48), size:0.29, height:ft(10.5), support:'hung'});
  const frontTruss = O('truss', 'Front truss', 30, 21, {length:ft(50), size:0.29, height:ft(11.5), support:'hung'});
  const loungeTruss = O('truss', 'Lounge truss', 22, 30, {length:ft(20), size:0.29, height:ft(11.5), support:'towers'});
  const standL = O('stand', 'Stand L', 3, 33, {height:ft(9), bar:ft(4)}); standL.rotY = rad(-35);
  const standR = O('stand', 'Stand R', 57, 25, {height:ft(9), bar:ft(4)}); standR.rotY = rad(35);
  const fx = []; let n = {};
  const F = (kind, sup, along, extra) => { n[kind] = (n[kind]||0)+1; const k = KINDS[kind];
    const f = Object.assign({id:uid(), name:k.label+' '+n[kind], kind, attachedTo:sup?sup.id:null, along:along||0, pos:{x:0,y:0,z:0}, hang:sup && sup.type==='stand' ? 'upright' : 'inverted', pan:0, tilt:60, beam:k.beam, color:k.color, intensity:100, universe:1, address:0, channels:k.ch}, extra||{});
    L.fixtures.push(f); fx.push(f); return f; };
  // 12 pars on the lane truss, two per target
  const pars = [];
  for (let i=0;i<6;i++) for (const dx of [-1.2, 1.2]) pars.push([F('rgb8', laneTruss, ft(10 + i*8 + dx) - ft(30), {color:'#fff1d6', beam:22}), new THREE.Vector3(X(10+i*8), ft(4), Z(0.6))]);
  // 8 washes + 4 movers on the front truss
  const washes = []; for (let i=0;i<8;i++) washes.push([F('wash', frontTruss, ft(-21 + i*6), {color: i%2 ? '#4f7bff' : '#ff9a3c'}), new THREE.Vector3(X(9 + i*6), 0, Z(10))]);
  const movers = []; for (let i=0;i<4;i++) movers.push([F('spot', frontTruss, ft(-24 + i*16), {color:['#ff3fa4','#3ff0ff','#ffe14a','#9a5bff'][i]}), new THREE.Vector3(X(12 + i*12), 0, Z(26))]);
  // 6 pars on the lounge truss over the tables
  const lounge = []; for (let i=0;i<6;i++) lounge.push([F('rgb4', loungeTruss, ft(-8.3 + i*3.33), {color:'#ffb56b', beam:30}), new THREE.Vector3(X(10 + i*4.3), 0, Z(30))]);
  // 4 pars on each stand
  const stands = []; for (const [s, tx] of [[standL, 14], [standR, 44]]) for (let i=0;i<4;i++) stands.push([F('rgb4', s, ft(-1.5 + i), {color:'#c8f0ff'}), new THREE.Vector3(X(tx + (i-1.5)*2), ft(3), Z(22))]);
  // 10 LED bars washing the side walls from the floor
  for (let i=0;i<5;i++){ F('bar', null, 0, {pos:{x:X(1), y:0.05, z:Z(19 + i*4.2)}, hang:'upright', pan:-90, tilt:-62, color:'#a24bff', beam:35}); F('bar', null, 0, {pos:{x:X(59), y:0.05, z:Z(19 + i*4.2)}, hang:'upright', pan:90, tilt:-62, color:'#a24bff', beam:35}); }
  // 2 strobes on the ceiling
  F('strobe', null, 0, {pos:{x:X(20), y:H-0.15, z:Z(18)}, tilt:80, intensity:35});
  F('strobe', null, 0, {pos:{x:X(40), y:H-0.15, z:Z(18)}, tilt:80, intensity:35});
  // aim the rigged lights at their targets using the real geometry
  const tmpS = S; S = L; buildRoom(); L.objects.forEach(buildObj);
  for (const [f, tgt] of [].concat(pars, washes, movers, lounge, stands)) aimAt(f, tgt);
  for (const f of fx){ f.tilt = Math.round(f.tilt); f.pan = Math.round(f.pan); }
  autoAddress(L.fixtures);
  S = tmpS;
  return L;
}

/* ---------- Curt's venue, built from the floor plan (82' x 31') ---------- */
const MY_VENUE = {"format": "pidmx-stage", "version": 1, "storedUnits": "metres", "name": "Axe venue (from floor plan)", "units": "ft", "room": {"width": 24.9936, "depth": 9.4488, "height": 4.8768, "floorMat": "wood-plank", "wallMat": "paint-black"}, "blueprint": {"src": "venue-plan.jpg", "widthM": 26.3622, "x": -0.0718, "z": 0.0406, "rot": 0, "opacity": 0.45, "visible": false, "locked": true, "calibrated": true, "fileName": "More Detailed Floorplan.jpg"}, "objects": [{"id": "mrp2dnt", "type": "wall", "name": "Wall behind targets 1-4", "pos": {"x": -8.8392, "y": 0, "z": 0.9144}, "rotY": -1.570796, "p": {"length": 7.62, "thick": 0.1524, "height": 4.2672, "mat": "paint-black"}}, {"id": "ylnwyxk", "type": "wall", "name": "Grey brick wall left", "pos": {"x": -3.9929, "y": 0, "z": -2.8956}, "rotY": 0, "p": {"length": 9.6926, "thick": 0.1524, "height": 2.4384, "mat": "brick-light"}}, {"id": "apyi3c4", "type": "wall", "name": "Grey brick wall right", "pos": {"x": 6.9799, "y": 0, "z": -2.8956}, "rotY": 0, "p": {"length": 9.8146, "thick": 0.1524, "height": 2.4384, "mat": "brick-light"}}, {"id": "74i11im", "type": "wall", "name": "Wall behind targets 5-8", "pos": {"x": 11.8872, "y": 0, "z": 0.9144}, "rotY": -1.570796, "p": {"length": 7.62, "thick": 0.1524, "height": 4.2672, "mat": "paint-black"}}, {"id": "ay4186k", "type": "wall", "name": "Reception partition left (back)", "pos": {"x": -0.3048, "y": 0, "z": -2.286}, "rotY": -1.570796, "p": {"length": 1.2192, "thick": 0.1006, "height": 1.2192, "mat": "paint-black"}}, {"id": "ltwnusr", "type": "wall", "name": "Reception partition left (front)", "pos": {"x": -0.3048, "y": 0, "z": 4.1148}, "rotY": -1.570796, "p": {"length": 1.2192, "thick": 0.1006, "height": 1.2192, "mat": "paint-black"}}, {"id": "z38ylgn", "type": "wall", "name": "Reception partition right (back)", "pos": {"x": 3.3528, "y": 0, "z": -2.286}, "rotY": -1.570796, "p": {"length": 1.2192, "thick": 0.1006, "height": 1.2192, "mat": "paint-black"}}, {"id": "0hwf669", "type": "wall", "name": "Reception partition right (front)", "pos": {"x": 3.3528, "y": 0, "z": 4.1148}, "rotY": -1.570796, "p": {"length": 1.2192, "thick": 0.1006, "height": 1.2192, "mat": "paint-black"}}, {"id": "wha9eht", "type": "box", "name": "Lane divider 3/4", "pos": {"x": -7.0104, "y": 0, "z": -0.9906}, "rotY": 0, "p": {"w": 3.6576, "d": 0.1006, "h": 1.2192, "color": "#b9832f", "mat": "paint-darkgrey"}}, {"id": "rudzu6q", "type": "box", "name": "Lane divider 5/6", "pos": {"x": 10.0584, "y": 0, "z": -0.9906}, "rotY": 0, "p": {"w": 3.6576, "d": 0.1006, "h": 1.2192, "color": "#b9832f", "mat": "paint-darkgrey"}}, {"id": "lvjoplq", "type": "box", "name": "Lane divider 2/3", "pos": {"x": -7.0104, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 3.6576, "d": 0.1006, "h": 1.2192, "color": "#b9832f", "mat": "paint-darkgrey"}}, {"id": "zwmf1vb", "type": "box", "name": "Lane divider 6/7", "pos": {"x": 10.0584, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 3.6576, "d": 0.1006, "h": 1.2192, "color": "#b9832f", "mat": "paint-darkgrey"}}, {"id": "yro6pqo", "type": "box", "name": "Lane divider 1/2", "pos": {"x": -7.0104, "y": 0, "z": 2.8194}, "rotY": 0, "p": {"w": 3.6576, "d": 0.1006, "h": 1.2192, "color": "#b9832f", "mat": "paint-darkgrey"}}, {"id": "bf41n0n", "type": "box", "name": "Lane divider 7/8", "pos": {"x": 10.0584, "y": 0, "z": 2.8194}, "rotY": 0, "p": {"w": 3.6576, "d": 0.1006, "h": 1.2192, "color": "#b9832f", "mat": "paint-darkgrey"}}, {"id": "hb9pakg", "type": "box", "name": "Throw line 12 ft (lanes 1-4)", "pos": {"x": -5.1816, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 0.1651, "d": 7.62, "h": 0.003, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "zm9fc46", "type": "box", "name": "Throw line 17 ft (lanes 1-4)", "pos": {"x": -3.6576, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 0.1651, "d": 7.62, "h": 0.003, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "hb00vjb", "type": "box", "name": "Throw line 12 ft (lanes 5-8)", "pos": {"x": 8.2296, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 0.1651, "d": 7.62, "h": 0.003, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "dd5zd4o", "type": "box", "name": "Throw line 17 ft (lanes 5-8)", "pos": {"x": 6.7056, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 0.1651, "d": 7.62, "h": 0.003, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "7y9xo7o", "type": "truss", "name": "2x6 beam lanes 1-4", "pos": {"x": -5.1816, "y": 0, "z": 0.9144000000000001}, "rotY": 1.5707963267948966, "p": {"length": 7.315200000000001, "size": 0.14, "height": 3.048, "support": "posts", "mat": "paint-darkgrey"}}, {"id": "fiwsehd", "type": "truss", "name": "2x6 beam lanes 5-8", "pos": {"x": 8.2296, "y": 0, "z": 1.0668}, "rotY": 1.5707963267948966, "p": {"length": 7.315200000000001, "size": 0.14, "height": 3.048, "support": "posts", "mat": "paint-darkgrey"}}, {"id": "5tiqx44", "type": "truss", "name": "TRUSS RECEPTION", "pos": {"x": 1.3716000000000002, "y": 0, "z": 1.0668}, "rotY": 1.5707963267948966, "p": {"length": 1.8288000000000002, "size": 0.29, "height": 3.9697999999999998, "support": "hung"}}, {"id": "ka4hndu", "type": "wall", "name": "Seating T crossbar (1-4)", "pos": {"x": -0.3048, "y": 0, "z": 0.9906}, "rotY": -1.570796, "p": {"length": 2.4384, "thick": 0.1006, "height": 1.2192, "mat": "paint-black", "mat2": "brick-light"}}, {"id": "ivvymds", "type": "wall", "name": "Seating T stem (1-4)", "pos": {"x": -1.524, "y": 0, "z": 0.9906}, "rotY": -3.141593, "p": {"length": 2.4384, "thick": 0.1006, "height": 1.2192, "mat": "paint-black"}}, {"id": "jwxsq30", "type": "box", "name": "Bench 4' corner, wall side (1-4 back)", "pos": {"x": -0.5593, "y": 0, "z": -2.2098}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "oi9g9vf", "type": "box", "name": "Bench 5' along wall (1-4 back)", "pos": {"x": -1.524, "y": 0, "z": -2.6167}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "bwz69cq", "type": "box", "name": "Bench 4' corner, T side (1-4 back)", "pos": {"x": -0.5593, "y": 0, "z": 0.3292}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "ru4t7ir", "type": "box", "name": "Bench 5' along T (1-4 back)", "pos": {"x": -1.524, "y": 0, "z": 0.7361}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "xiqtgj4", "type": "desk", "name": "Desk 42\"x19\" (1-4 back)", "pos": {"x": -1.6185, "y": 0, "z": -0.9449}, "rotY": 0, "p": {"w": 0.4826, "d": 1.0668, "h": 0.762, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "w38ny1a", "type": "box", "name": "Bench 4' corner, wall side (1-4 front)", "pos": {"x": -0.5593, "y": 0, "z": 4.191}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "7g1bzq2", "type": "box", "name": "Bench 5' along wall (1-4 front)", "pos": {"x": -1.524, "y": 0, "z": 4.5979}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "sqxo7qe", "type": "box", "name": "Bench 4' corner, T side (1-4 front)", "pos": {"x": -0.5593, "y": 0, "z": 1.652}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "v9076js", "type": "box", "name": "Bench 5' along T (1-4 front)", "pos": {"x": -1.524, "y": 0, "z": 1.2451}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "law4a2y", "type": "desk", "name": "Desk 42\"x19\" (1-4 front)", "pos": {"x": -1.6185, "y": 0, "z": 2.9261}, "rotY": 0, "p": {"w": 0.4826, "d": 1.0668, "h": 0.762, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "yychard", "type": "wall", "name": "Seating T crossbar (5-8)", "pos": {"x": 3.3528, "y": 0, "z": 0.9906}, "rotY": 1.570796, "p": {"length": 2.4384, "thick": 0.1006, "height": 1.2192, "mat": "paint-black", "mat2": "brick-light"}}, {"id": "wa3c7df", "type": "wall", "name": "Seating T stem (5-8)", "pos": {"x": 4.572, "y": 0, "z": 0.9906}, "rotY": -0.0, "p": {"length": 2.4384, "thick": 0.1006, "height": 1.2192, "mat": "paint-black"}}, {"id": "jc1973w", "type": "box", "name": "Bench 4' corner, wall side (5-8 back)", "pos": {"x": 3.6073, "y": 0, "z": -2.2098}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "mgn9be0", "type": "box", "name": "Bench 5' along wall (5-8 back)", "pos": {"x": 4.572, "y": 0, "z": -2.6167}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "f15h47j", "type": "box", "name": "Bench 4' corner, T side (5-8 back)", "pos": {"x": 3.6073, "y": 0, "z": 0.3292}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "6uqm5qe", "type": "box", "name": "Bench 5' along T (5-8 back)", "pos": {"x": 4.572, "y": 0, "z": 0.7361}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "laczum6", "type": "desk", "name": "Desk 42\"x19\" (5-8 back)", "pos": {"x": 4.6665, "y": 0, "z": -0.9449}, "rotY": 0, "p": {"w": 0.4826, "d": 1.0668, "h": 0.762, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "e6e2pbs", "type": "box", "name": "Bench 4' corner, wall side (5-8 front)", "pos": {"x": 3.6073, "y": 0, "z": 4.191}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "w5uss6z", "type": "box", "name": "Bench 5' along wall (5-8 front)", "pos": {"x": 4.572, "y": 0, "z": 4.5979}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "dgow7gc", "type": "box", "name": "Bench 4' corner, T side (5-8 front)", "pos": {"x": 3.6073, "y": 0, "z": 1.652}, "rotY": 0, "p": {"w": 0.4054, "d": 1.2192, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "mi7rml0", "type": "box", "name": "Bench 5' along T (5-8 front)", "pos": {"x": 4.572, "y": 0, "z": 1.2451}, "rotY": 0, "p": {"w": 1.524, "d": 0.4054, "h": 0.4572, "color": "#1d1f23", "mat": "bench-black"}}, {"id": "o8g496t", "type": "desk", "name": "Desk 42\"x19\" (5-8 front)", "pos": {"x": 4.6665, "y": 0, "z": 2.9261}, "rotY": 0, "p": {"w": 0.4826, "d": 1.0668, "h": 0.762, "color": "#d63a3a", "mat": "red-paint"}}, {"id": "1zv6zps", "type": "box", "name": "Lane 4 lower buffer", "pos": {"x": -8.6868, "y": 0.2286, "z": -1.9431}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "23rcsim", "type": "box", "name": "Lane 4 target", "pos": {"x": -8.6868, "y": 0.9398, "z": -1.9431}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "uc4p3s3", "type": "box", "name": "Lane 4 upper buffer", "pos": {"x": -8.6868, "y": 2.159, "z": -1.9431}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "kkob5le", "type": "box", "name": "Lane 5 lower buffer", "pos": {"x": 11.7348, "y": 0.2286, "z": -1.9431}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "kil2oce", "type": "box", "name": "Lane 5 target", "pos": {"x": 11.7348, "y": 0.9398, "z": -1.9431}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "dggbr0m", "type": "box", "name": "Lane 5 upper buffer", "pos": {"x": 11.7348, "y": 2.159, "z": -1.9431}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "1cefgaj", "type": "box", "name": "Lane 3 lower buffer", "pos": {"x": -8.6868, "y": 0.2286, "z": -0.0381}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "8cfbhym", "type": "box", "name": "Lane 3 target", "pos": {"x": -8.6868, "y": 0.9398, "z": -0.0381}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "2ceo9wj", "type": "box", "name": "Lane 3 upper buffer", "pos": {"x": -8.6868, "y": 2.159, "z": -0.0381}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "huscedy", "type": "box", "name": "Lane 6 lower buffer", "pos": {"x": 11.7348, "y": 0.2286, "z": -0.0381}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "g7k7vw8", "type": "box", "name": "Lane 6 target", "pos": {"x": 11.7348, "y": 0.9398, "z": -0.0381}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "ppja16u", "type": "box", "name": "Lane 6 upper buffer", "pos": {"x": 11.7348, "y": 2.159, "z": -0.0381}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "absl7au", "type": "box", "name": "Lane 2 lower buffer", "pos": {"x": -8.6868, "y": 0.2286, "z": 1.8669}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "nu7692w", "type": "box", "name": "Lane 2 target", "pos": {"x": -8.6868, "y": 0.9398, "z": 1.8669}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "qv9njd6", "type": "box", "name": "Lane 2 upper buffer", "pos": {"x": -8.6868, "y": 2.159, "z": 1.8669}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "f40pj8g", "type": "box", "name": "Lane 7 lower buffer", "pos": {"x": 11.7348, "y": 0.2286, "z": 1.8669}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "f09333z", "type": "box", "name": "Lane 7 target", "pos": {"x": 11.7348, "y": 0.9398, "z": 1.8669}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "x1nz2x0", "type": "box", "name": "Lane 7 upper buffer", "pos": {"x": 11.7348, "y": 2.159, "z": 1.8669}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "0mqk2mz", "type": "box", "name": "Lane 1 lower buffer", "pos": {"x": -8.6868, "y": 0.2286, "z": 3.7719}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "w43p57x", "type": "box", "name": "Lane 1 target", "pos": {"x": -8.6868, "y": 0.9398, "z": 3.7719}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "1d1ryjm", "type": "box", "name": "Lane 1 upper buffer", "pos": {"x": -8.6868, "y": 2.159, "z": 3.7719}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "wxm6zbx", "type": "box", "name": "Lane 8 lower buffer", "pos": {"x": 11.7348, "y": 0.2286, "z": 3.7719}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "i3ltd0v", "type": "box", "name": "Lane 8 target", "pos": {"x": 11.7348, "y": 0.9398, "z": 3.7719}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 1.2192, "color": "#7a5a36", "mat": "wood-target"}}, {"id": "45tybn8", "type": "box", "name": "Lane 8 upper buffer", "pos": {"x": 11.7348, "y": 2.159, "z": 3.7719}, "rotY": 0, "p": {"w": 0.1524, "d": 1.1684, "h": 0.7112, "color": "#7a5a36", "mat": "wood-board"}}, {"id": "4qa3c4k", "type": "box", "name": "Reception desk", "pos": {"x": 1.524, "y": 0.0, "z": -1.5113}, "rotY": 0, "p": {"w": 1.8034, "d": 0.5842, "h": 1.0287, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "albj4tq", "type": "box", "name": "Reception desk top", "pos": {"x": 1.524, "y": 1.0287, "z": -1.5113}, "rotY": 0, "p": {"w": 1.8542, "d": 0.635, "h": 0.0381, "color": "#3a3c40", "mat": "plain"}}, {"id": "xvnztr7", "type": "box", "name": "Reception table left (6 ft)", "pos": {"x": 0.128, "y": 0.0, "z": 0.9906}, "rotY": 0, "p": {"w": 0.762, "d": 1.8288, "h": 0.762, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "rkddpf8", "type": "box", "name": "Reception table right (6 ft)", "pos": {"x": 2.92, "y": 0.0, "z": 0.9906}, "rotY": 0, "p": {"w": 0.762, "d": 1.8288, "h": 0.762, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "e26p0kb", "type": "box", "name": "Rubber mat 4", "pos": {"x": -7.5438, "y": 0.0, "z": -1.9431}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "u3tml86", "type": "box", "name": "Rubber mat 5", "pos": {"x": 10.5918, "y": 0.0, "z": -1.9431}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "6u43nx0", "type": "box", "name": "Rubber mat 3", "pos": {"x": -7.5438, "y": 0.0, "z": -0.0381}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "0s7cwu9", "type": "box", "name": "Rubber mat 6", "pos": {"x": 10.5918, "y": 0.0, "z": -0.0381}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "0zlikc3", "type": "box", "name": "Rubber mat 2", "pos": {"x": -7.5438, "y": 0.0, "z": 1.8669}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "jvve72z", "type": "box", "name": "Rubber mat 7", "pos": {"x": 10.5918, "y": 0.0, "z": 1.8669}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "nab4h39", "type": "box", "name": "Rubber mat 1", "pos": {"x": -7.5438, "y": 0.0, "z": 3.7719}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "mjyraae", "type": "box", "name": "Rubber mat 8", "pos": {"x": 10.5918, "y": 0.0, "z": 3.7719}, "rotY": 0, "p": {"w": 2.1336, "d": 1.524, "h": 0.0122, "color": "#2a2d33", "mat": "paint-black"}}, {"id": "logoc01", "type": "logo", "name": "Logo C (stainless steel)", "pos": {"x": 1.524, "y": 0.5334, "z": -1.2172}, "rotY": 0, "p": {"size": 0.6604, "thick": 0.012, "gap": 70, "mat": "steel"}}, {"id": "post34", "type": "box", "name": "Upright (2x6) at divider 3/4", "pos": {"x": -5.1815999999999995, "y": 0, "z": -0.9906}, "rotY": 0, "p": {"w": 0.1397, "d": 0.038099999999999995, "h": 3.048, "color": "#3d3f43", "mat": "paint-darkgrey"}}, {"id": "post56", "type": "box", "name": "Upright (2x6) at divider 5/6", "pos": {"x": 8.229600000000001, "y": 0, "z": -0.9906}, "rotY": 0, "p": {"w": 0.1397, "d": 0.038099999999999995, "h": 3.048, "color": "#3d3f43", "mat": "paint-darkgrey"}}, {"id": "post23", "type": "box", "name": "Upright (2x6) at divider 2/3", "pos": {"x": -5.1815999999999995, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 0.1397, "d": 0.038099999999999995, "h": 3.048, "color": "#3d3f43", "mat": "paint-darkgrey"}}, {"id": "post67", "type": "box", "name": "Upright (2x6) at divider 6/7", "pos": {"x": 8.229600000000001, "y": 0, "z": 0.9144}, "rotY": 0, "p": {"w": 0.1397, "d": 0.038099999999999995, "h": 3.048, "color": "#3d3f43", "mat": "paint-darkgrey"}}, {"id": "post12", "type": "box", "name": "Upright (2x6) at divider 1/2", "pos": {"x": -5.1815999999999995, "y": 0, "z": 2.8194}, "rotY": 0, "p": {"w": 0.1397, "d": 0.038099999999999995, "h": 3.048, "color": "#3d3f43", "mat": "paint-darkgrey"}}, {"id": "post78", "type": "box", "name": "Upright (2x6) at divider 7/8", "pos": {"x": 8.229600000000001, "y": 0, "z": 2.8194}, "rotY": 0, "p": {"w": 0.1397, "d": 0.038099999999999995, "h": 3.048, "color": "#3d3f43", "mat": "paint-darkgrey"}}, {"id": "tv01", "type": "box", "name": "TV above opening", "pos": {"x": 1.46, "y": 1.98, "z": -2.73}, "rotY": 0, "p": {"w": 1.23, "d": 0.08, "h": 0.72, "color": "#0d0e10", "mat": "plain"}}], "fixtures": [{"id": "lane1", "name": "Lane 1 RGB Lane (target)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": -2.8575, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 9, "channels": 4}, {"id": "lane2", "name": "Lane 2 RGB Lane (target)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": -0.9525, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 41, "channels": 4}, {"id": "lane3", "name": "Lane 3 RGB Lane (target)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": 0.9525, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 73, "channels": 4}, {"id": "lane4", "name": "Lane 4 RGB Lane (target)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": 2.8575, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 105, "channels": 4}, {"id": "lane5", "name": "Lane 5 RGB Lane (target)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": 3.0099, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 137, "channels": 4}, {"id": "lane6", "name": "Lane 6 RGB Lane (target)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": 1.1049, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 169, "channels": 4}, {"id": "lane7", "name": "Lane 7 RGB Lane (target)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": -0.8001, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 201, "channels": 4}, {"id": "lane8", "name": "Lane 8 RGB Lane (target)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": -2.7051, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 19.9, "beam": 20, "color": "#fff1d6", "intensity": 100, "universe": 1, "address": 233, "channels": 4}, {"id": "rcp1", "name": "Ceiling RGB head 1 (on 6' table left)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": 0.35, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -12.4, "tilt": 66.6, "beam": 20, "color": "#dfe6ff", "intensity": 100, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp2", "name": "Ceiling RGB head 2 (on 6' table right)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": 0.25, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -173.6, "tilt": 62.1, "beam": 20, "color": "#dfe6ff", "intensity": 100, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp3", "name": "Ceiling RGB head 3 (on red table 1-4 back)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": 0.15, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 31.9, "tilt": 39.8, "beam": 20, "color": "#dfe6ff", "intensity": 40, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp4", "name": "Ceiling RGB head 4 (on red table 1-4 front)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": 0.05, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -32.6, "tilt": 39.6, "beam": 20, "color": "#dfe6ff", "intensity": 40, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp5", "name": "Ceiling RGB head 5 (on red table 5-8 back)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": -0.05, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 148.0, "tilt": 37.0, "beam": 20, "color": "#dfe6ff", "intensity": 40, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp6", "name": "Ceiling RGB head 6 (on red table 5-8 front)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": -0.15, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -152.6, "tilt": 38.3, "beam": 20, "color": "#dfe6ff", "intensity": 40, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp7", "name": "Ceiling RGB head 7 (on reception desk)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": -0.25, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 93.1, "tilt": 43.0, "beam": 20, "color": "#dfe6ff", "intensity": 100, "universe": 1, "address": 289, "channels": 4}, {"id": "rcp8", "name": "Ceiling RGB head 8 (on entrance floor)", "kind": "rgb4", "attachedTo": "5tiqx44", "along": -0.35, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -93.0, "tilt": 52.1, "beam": 20, "color": "#dfe6ff", "intensity": 100, "universe": 1, "address": 289, "channels": 4}, {"id": "wall1", "name": "Wall light L 1 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": -5.3384, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wall2", "name": "Wall light L 2 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": -4.1192, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wall3", "name": "Wall light L 3 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": -2.9, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wall4", "name": "Wall light L 4 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": -1.6807999999999998, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wall5", "name": "Wall light L 5 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": -0.4615999999999998, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wallR1", "name": "Wall light R1 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 3.5096, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wallR2", "name": "Wall light R2 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 4.7288, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wallR3", "name": "Wall light R3 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 5.948, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wallR4", "name": "Wall light R4 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 7.1672, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "wallR5", "name": "Wall light R5 (12 LED, straight down the brick)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 8.3864, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 0, "tilt": 84, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 353, "channels": 8}, {"id": "tvd1", "name": "Wall desk light left of TV (12 LED, group D)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 0.6, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": 158.8, "tilt": 47.1, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 340, "channels": 8}, {"id": "tvd2", "name": "Wall desk light right of TV (12 LED, group D)", "kind": "rgb8", "attachedTo": null, "along": 0, "pos": {"x": 2.35, "y": 2.7384, "z": -2.7294}, "hang": "inverted", "pan": -162.9, "tilt": 47.8, "beam": 30, "color": "#e8d8ff", "intensity": 85, "universe": 1, "address": 340, "channels": 8}, {"id": "party1", "name": "Party light", "kind": "wash", "attachedTo": "5tiqx44", "along": -0.7, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0, "tilt": 90, "beam": 60, "color": "#ff3cc8", "intensity": 100, "universe": 1, "address": 305, "channels": 16}, {"id": "seat1", "name": "Lane 1 RGB Seating (on table 1-4 front)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": -3.55, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 156.6, "tilt": 27.4, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 1, "channels": 4}, {"id": "seat2", "name": "Lane 2 RGB Seating (on table 1-4 front)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": -0.15, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -152.4, "tilt": 26.5, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 33, "channels": 4}, {"id": "seat3", "name": "Lane 3 RGB Seating (on table 1-4 back)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": 0.15, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 154.4, "tilt": 26.9, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 65, "channels": 4}, {"id": "seat4", "name": "Lane 4 RGB Seating (on table 1-4 back)", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": 3.55, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -154.6, "tilt": 27.0, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 97, "channels": 4}, {"id": "seat5", "name": "Lane 5 RGB Seating (on table 5-8 back)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": 3.55, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -23.4, "tilt": 27.4, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 129, "channels": 4}, {"id": "seat6", "name": "Lane 6 RGB Seating (on table 5-8 back)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": 0.15, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 27.6, "tilt": 26.5, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 161, "channels": 4}, {"id": "seat7", "name": "Lane 7 RGB Seating (on table 5-8 front)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": -0.15, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -25.6, "tilt": 26.9, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 193, "channels": 4}, {"id": "seat8", "name": "Lane 8 RGB Seating (on table 5-8 front)", "kind": "rgb4", "attachedTo": "fiwsehd", "along": -3.55, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 25.4, "tilt": 27.0, "beam": 25, "color": "#ffb56b", "intensity": 40, "universe": 1, "address": 225, "channels": 4}, {"id": "uv1", "name": "Lane 1 UV / White", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": -2.6075, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 17, "channels": 4}, {"id": "uv2", "name": "Lane 2 UV / White", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": -0.7025, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 49, "channels": 4}, {"id": "uv3", "name": "Lane 3 UV / White", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": 1.2025000000000001, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 81, "channels": 4}, {"id": "uv4", "name": "Lane 4 UV / White", "kind": "rgb4", "attachedTo": "7y9xo7o", "along": 3.1075, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": 0.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 113, "channels": 4}, {"id": "uv5", "name": "Lane 5 UV / White", "kind": "rgb4", "attachedTo": "fiwsehd", "along": 2.7599, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 145, "channels": 4}, {"id": "uv6", "name": "Lane 6 UV / White", "kind": "rgb4", "attachedTo": "fiwsehd", "along": 0.8549, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 177, "channels": 4}, {"id": "uv7", "name": "Lane 7 UV / White", "kind": "rgb4", "attachedTo": "fiwsehd", "along": -1.0501, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 209, "channels": 4}, {"id": "uv8", "name": "Lane 8 UV / White", "kind": "rgb4", "attachedTo": "fiwsehd", "along": -2.9551, "pos": {"x": 0, "y": 0, "z": 0}, "hang": "inverted", "pan": -180.0, "tilt": 58.3, "beam": 30, "color": "#7b3cff", "intensity": 100, "universe": 1, "address": 241, "channels": 4}], "views": [{"name": "Lanes 1-4", "pos": [-1.2, 2.1, 0.95], "target": [-8.7, 1.4, 0.95]}, {"name": "Lanes 5-8", "pos": [4.3, 2.1, 1.0], "target": [11.8, 1.4, 1.0]}, {"name": "Reception", "pos": [1.52, 2.4, 4.6], "target": [1.52, 0.8, -1.6]}, {"name": "Seating", "pos": [-4.4, 2.6, 4.3], "target": [-1.4, 0.6, 0.9]}]};
function loadMyVenue(){
  const L = JSON.parse(JSON.stringify(MY_VENUE));
  const done = () => loadLayoutText(JSON.stringify(L));
  return fetch('venue-plan.jpg').then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }))
    .then(src => { L.blueprint.src = src; done(); }).catch(() => { L.blueprint = null; done(); });
}

/* ---------- Shareable 3D walkthrough ---------- */
// Camera stops live in the layout (S.views) so they are saved with it: [{name, pos:[x,y,z], target:[x,y,z]}]
const r3 = v => [v.x, v.y, v.z].map(n => Math.round(n*1000)/1000);
function addCurrentView(name){ S.views = S.views || []; S.views.push({name: name || ('Stop ' + (S.views.length+1)), pos:r3(camera.position), target:r3(orbit.target)}); commit(); }
async function walkthroughHTML(opts){
  const layout = JSON.parse(JSON.stringify(S)); layout.blueprint = null; layout.units = units;   // the floor-plan image is not needed to look around, and keeps the file small
  const data = {title: opts.title, layout, views: layout.views || [], tour: opts.tour, lightsOnly: opts.lightsOnly, made: new Date().toISOString().slice(0,10)};
  const safe = JSON.stringify(data).replace(/</g, '\\u003c');
  const cdn = ['build/three.min.js','examples/js/controls/OrbitControls.js','examples/js/controls/TransformControls.js','examples/js/environments/RoomEnvironment.js']
    .map(f => '<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/' + f + '"></' + 'script>').join('\n');
  if (!SELF.script){
    // inside the piDMX app this code is bundled, so it can't copy itself: start from the stand-alone template page the app ships instead
    const url = window.PIDMX_WALKTHROUGH_TEMPLATE; if (!url) throw new Error('No walkthrough template available');
    let t = await fetch(url).then(r => { if (!r.ok) throw new Error('Template not found'); return r.text(); });
    t = t.replace(/<title>[^<]*<\/title>/, '<title>' + esc(opts.title) + '</title>');
    if (!/^\s*<!doctype/i.test(t)) t = '<!doctype html>\n<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n' + t;
    const at = t.indexOf('<script src="https://cdn.jsdelivr.net'); if (at < 0) throw new Error('Template has no three.js script');
    return t.slice(0, at) + '<script>window.PIDMX_VIEW = ' + safe + ';</' + 'script>\n' + t.slice(at);
  }
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>' + esc(opts.title) + '</title>\n'
    + '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Condensed:wght@400;500;600&display=swap">\n'
    + SELF.style + '\n<style>html,body{margin:0}</style></head><body>\n' + SELF.body + '\n<script>window.PIDMX_VIEW = ' + safe + ';</' + 'script>\n' + cdn + '\n<script>' + SELF.script + '</' + 'script>\n</body></html>\n';
}
async function downloadText(filename, data, mime){
  if (downloads){ try { await downloads.save({filename, data}); toast('Saved ' + filename); return true; } catch(err){ if (err && err.code==='declined') return false; } }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type:mime})); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 2000); toast('Saved ' + filename); return true; } catch(e){ return false; }
}
function openShare(){
  S.views = S.views || [];
  const stopsHTML = () => S.views.length ? S.views.map((v,i) => `<div class="stop"><input type="text" data-i="${i}" value="${esc(v.name)}" aria-label="Stop name"><button class="btn small" data-go="${i}">Go</button><button class="btn small" data-del="${i}">Remove</button></div>`).join('') : '<p class="note">No camera stops yet. Close this, move the 3D view to a spot you like, then open it again and press <b>Add current view</b>.</p>';
  openModal(`<h2>Share a 3D walkthrough</h2>
    <p class="note">Makes one stand-alone web page of this venue for a phone or any browser: drag to look around, pinch to zoom, buttons for each camera stop, and an automatic tour. Send the file, put it in Dropbox and share the link, or put it on your website. Nobody can edit anything from it.</p>
    <div class="row2"><label for="wTitle">Title</label><input type="text" id="wTitle" value="${esc(S.name || 'Our venue')}"></div>
    <h3 style="margin:6px 0 0">Camera stops</h3><div class="stops" id="wStops">${stopsHTML()}</div>
    <div class="btns"><button class="btn" id="wAdd">Add current view</button></div>
    <div class="row2"><label><input type="checkbox" id="wTour" checked> Start with an automatic tour</label><label><input type="checkbox" id="wDark"> Start in Lights only</label></div>
    <div class="btns"><button class="btn primary" id="wExport">Download walkthrough page</button><button class="btn" id="mClose">Close</button></div>`);
  const wire = () => {
    document.querySelectorAll('#wStops input[data-i]').forEach(inp => inp.onchange = () => { S.views[+inp.dataset.i].name = inp.value.trim() || S.views[+inp.dataset.i].name; commit(); });
    document.querySelectorAll('#wStops [data-go]').forEach(b => b.onclick = () => { const v = S.views[+b.dataset.go]; camera.position.fromArray(v.pos); orbit.target.fromArray(v.target); orbit.update(); dirty(); closeModal(); });
    document.querySelectorAll('#wStops [data-del]').forEach(b => b.onclick = () => { S.views.splice(+b.dataset.del, 1); commit(); $('#wStops').innerHTML = stopsHTML(); wire(); });
  };
  wire();
  $('#wAdd').onclick = () => { addCurrentView(); $('#wStops').innerHTML = stopsHTML(); wire(); toast('Added the current view'); };
  $('#wExport').onclick = async () => {
    const title = $('#wTitle').value.trim() || 'Venue walkthrough';
    let html; try { html = await walkthroughHTML({title, tour: $('#wTour').checked, lightsOnly: $('#wDark').checked}); } catch(e){ toast('Could not build the walkthrough: ' + e.message); return; }
    const filename = title.replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-') + '-3D-walkthrough.html';
    if (await downloadText(filename, html, 'text/html')) closeModal();
  };
}

function bootViewer(){
  S = JSON.parse(JSON.stringify(VIEW.layout)); S.blueprint = null;
  look.quality = VIEW.quality || 'low'; tier = TIERS[look.quality] ? look.quality : 'low'; look.grid = false; look.fill = 0.45;
  setUnits(S.units || 'ft', true);
  resize(); rebuildAll(true); applyFill();
  document.title = VIEW.title || document.title;
  $('.brand span').textContent = '3D walkthrough'; $('#venueName').textContent = VIEW.title || S.name || '';
  orbit.enableDamping = true; orbit.dampingFactor = 0.12; orbit.maxPolarAngle = Math.PI*0.49; orbit.minDistance = 1;
  orbit.maxDistance = Math.max(S.room.width, S.room.depth) * 2.2; orbit.screenSpacePanning = true;
  const W = S.room.width, D = S.room.depth, H = S.room.height;
  // stops: whole room first, then the saved ones, then a view from above
  const overview = () => { if (camera.aspect >= 1){ const p0 = camera.position.clone(), t0 = orbit.target.clone(); setView('persp'); const r = [camera.position.clone(), orbit.target.clone()]; camera.position.copy(p0); orbit.target.copy(t0); return r; }
    const long = W >= D;   // phone held upright: look down the long side of the room so it fits
    return long ? [new THREE.Vector3(-W*0.52, Math.max(H*1.2, W*0.76), 0), new THREE.Vector3(W*0.06, 0, 0)] : [new THREE.Vector3(0, Math.max(H*1.2, D*0.76), D*0.52), new THREE.Vector3(0, 0, -D*0.06)]; };
  const fromAbove = () => { const p0 = camera.position.clone(), t0 = orbit.target.clone(); setView('top'); const r = [camera.position.clone(), orbit.target.clone()]; camera.position.copy(p0); orbit.target.copy(t0); return r; };
  const stops = [{name:'Whole venue', get: overview}].concat((VIEW.views||[]).map(v => ({name:v.name, get: () => [new THREE.Vector3().fromArray(v.pos), new THREE.Vector3().fromArray(v.target)]})), [{name:'From above', get: fromAbove}]);
  const bar = $('#vbar');
  bar.innerHTML = stops.map((st,i) => `<button data-stop="${i}">${esc(st.name)}</button>`).join('') + '<button id="vTour" aria-pressed="false">▶ Tour</button><button id="vLights" aria-pressed="false">Lights only</button>';
  let anim = null, touring = false, tourI = 0, tourT = null;
  function fly(to, tgt, ms){ const p0 = camera.position.clone(), t0 = orbit.target.clone(), start = performance.now(), dur = ms || 900;
    anim = () => { const k = Math.min(1, (performance.now()-start)/dur), e = k<.5 ? 2*k*k : 1-Math.pow(-2*k+2,2)/2;
      camera.position.lerpVectors(p0, to, e); orbit.target.lerpVectors(t0, tgt, e); orbit.update(); dirty(); if (k >= 1) anim = null; }; }
  function go(i, ms){ const [p, t] = stops[i].get(); bar.querySelectorAll('[data-stop]').forEach(b => b.classList.toggle('on', +b.dataset.stop===i)); fly(p, t, ms);
    const b = bar.querySelector(`[data-stop="${i}"]`); if (b) b.scrollIntoView({inline:'center', block:'nearest', behavior:'smooth'}); }
  function setTour(on){ touring = on; clearTimeout(tourT); const b = $('#vTour'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.textContent = on ? '❚❚ Tour' : '▶ Tour';
    orbit.autoRotate = false; if (on) step(); }
  function step(){ if (!touring) return; go(tourI, 2600); tourI = (tourI + 1) % stops.length;
    tourT = setTimeout(() => { if (!touring) return; orbit.autoRotate = true; orbit.autoRotateSpeed = 0.35; tourT = setTimeout(() => { orbit.autoRotate = false; step(); }, 3200); }, 2700); }
  bar.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => { setTour(false); go(+b.dataset.stop); });
  $('#vTour').onclick = () => setTour(!touring);
  $('#vLights').onclick = () => { const on = look.fill > 0; setLightsOnly(on); $('#vLights').classList.toggle('on', on); $('#vLights').setAttribute('aria-pressed', on); };
  // touching the view hands control back to the visitor
  renderer.domElement.addEventListener('pointerdown', () => { if (touring) setTour(false); anim = null; });
  (function tick(){ requestAnimationFrame(tick); if (anim) anim(); else if (orbit.autoRotate){ orbit.update(); dirty(); } })();
  const [p, t] = stops[0].get(); camera.position.copy(p); orbit.target.copy(t); orbit.update(); bar.querySelector('[data-stop="0"]').classList.add('on');
  if (VIEW.lightsOnly) $('#vLights').click();
  const h = document.createElement('div'); h.id = 'vhint'; h.textContent = 'Drag to look around · pinch to zoom · two fingers to move'; $('#view').appendChild(h);
  setTimeout(() => h.style.opacity = 0, 5000);
  if (VIEW.tour) setTimeout(() => { if (!anim) setTour(true); }, 2500);
  loop();
}

/* ---------- Boot ---------- */
function boot(){
  if (VIEWER) return bootViewer();
  let saved = null; try { saved = localStorage.getItem('pidmx-stage'); } catch(e){}
  let ok = false;
  if (saved){ try { const o = JSON.parse(saved); if (o && o.room && Array.isArray(o.objects)){ S = o; ok = true; } } catch(e){} }
  if (!ok) S = exampleVenue();
  setUnits(S.units || 'ft', true);
  resize(); rebuildAll(true); commit(); setView('persp');
  loop();
}

/* ---------- piDMX app hooks (added by tools/port-stage-builder.mjs) ---------- */
window.__pidmxStage = {
  get S(){ return S; }, camera, orbit, KINDS, look, placeFix, placeAll, dirty, toast, layoutJSON, loadLayoutText,
  rebuildFixtures: () => { for (const f of S.fixtures) buildFix(f); dirty(); },
  loadMyVenue: typeof loadMyVenue === 'function' ? loadMyVenue : undefined,
  fixVisual: id => fixMap.get(id),
};
boot();
})();
