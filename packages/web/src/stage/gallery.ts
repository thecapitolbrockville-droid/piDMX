// A page that shows every built-in fixture model, so they can be checked at a glance.
import '../style.css';
import * as THREE from 'three';
import { ALL_MODEL_KINDS, fixtureModel, MODEL_LABELS, type ModelKind } from './models.js';
import { h, mount } from '../ui.js';

const SIZE = 260;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(SIZE, SIZE);
renderer.outputEncoding = THREE.sRGBEncoding;
const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.4, roughness: 0.5 });
const colours = ['#ffd9a0', '#ff2a20', '#1f4dff', '#00ff40', '#ff00c8', '#ffffff', '#00e0ff', '#ffb347', '#7a00ff', '#ffe000', '#ffffff'];

function snapshot(kind: ModelKind, i: number) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x11141a);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.3); key.position.set(1.5, 2, -1.5); scene.add(key);
  const m = fixtureModel({ kind, down: true });
  const mount_ = new THREE.Group();
  const aim = new THREE.Group(); aim.position.y = -m.drop; aim.rotation.x = 0.35; mount_.add(aim);
  aim.add(new THREE.Mesh(m.body, bodyMat));
  aim.add(new THREE.Mesh(m.lens, new THREE.MeshBasicMaterial({ color: colours[i % colours.length] })));
  if (m.yoke) mount_.add(new THREE.Mesh(m.yoke, bodyMat));
  mount_.rotation.y = 0.6;
  scene.add(mount_);
  const box = new THREE.Box3().setFromObject(mount_);
  const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 20);
  cam.position.set(c.x - r * 1.0, c.y + r * 0.2, c.z - r * 2.8); cam.lookAt(c);
  renderer.render(scene, cam);
  const out = h('canvas', { width: SIZE * renderer.getPixelRatio(), height: SIZE * renderer.getPixelRatio(), style: `width:${SIZE}px;height:${SIZE}px;border-radius:8px;display:block` });
  out.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  return { canvas: out, triangles: m.triangles };
}

mount(document.getElementById('app')!, h('div', { class: 'page' },
  h('h2', null, 'Fixture models'),
  h('p', { class: 'muted' }, 'The 3D view picks one of these for every light from its type, size, channels and name. Each is a few hundred triangles and every copy shares one model, so 50+ lights stay smooth.'),
  h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px' },
    ALL_MODEL_KINDS.map((k, i) => { const s = snapshot(k, i); return h('div', { class: 'card col', style: 'align-items:center' }, s.canvas, h('b', null, MODEL_LABELS[k]), h('span', { class: 'muted' }, `${Math.round(s.triangles)} triangles`)); }))));
