// Lights the 3D venue from the demo engine's DMX values. The 3D view is the Stage Builder's viewer,
// which leaves its handles on window.PIDMX_API (see tools/build-boards-demo.mjs).

import { channelValuesToLook, ProfileRegistry, rgbToHex, type ChannelType, type Show } from '@pidmx/core';

interface Fix { id: string; address: number; color: string; intensity: number; _trim?: number; _hot?: number }
interface Api { S(): { fixtures: Fix[]; room: { width: number; depth: number; height: number } }; placeFix(f: Fix): void; placeAll(): void; dirty(): void; look: { fill: number; haze: number }; applyFill(): void; lim(): { real: number }; fixMap: Map<string, any>; scene: any }
declare const THREE: any;

export function lightRoom(show: Show, frame: () => Uint8Array | undefined) {
  const api = (window as unknown as { PIDMX_API: Api }).PIDMX_API, S = api.S(), reg = new ProfileRegistry(show.profiles);
  const map = S.fixtures.flatMap(f => { const p = show.fixtures.find(x => x.address === f.address); const prof = p && reg.get(p.profileId), m = prof?.modes.find(x => x.name === p!.mode); f._trim = (f.intensity || 100) / 100; f._hot = 0; return m ? [{ f, types: m.channels.map(c => (c ? prof!.channels[c]?.type ?? 'generic' : 'unused') as ChannelType), kinta: p!.profileId.includes('kinta') }] : []; });
  const party = map.find(m => m.kinta), dots = party ? kinta(api, party.f) : null;
  api.look.fill = 0.4; api.applyFill();
  let last = 0, sorted = 0;
  return (t: number) => {
    const d = frame(); if (!d) return;
    const dt = Math.min(0.2, (t - last) / 1000); last = t;
    let changed = false; const moved: Fix[] = [];
    for (const { f, types, kinta: k } of map) {
      if (k) { if (f.intensity) { f.intensity = 0; moved.push(f); } continue; }
      const l = channelValuesToLook(types.map((type, i) => ({ type, value: d[f.address - 1 + i] }))), lv = Math.round(l.intensity * f._trim! * 1000) / 10, hex = rgbToHex(l.color);
      f._hot = Math.max(lv, f._hot! - dt * 25);
      if (f.intensity !== lv || (lv > 0 && f.color !== hex)) { f.color = hex; f.intensity = lv; moved.push(f); }
    }
    // the 3D view gives the first lights in its list real lamps: keep the ones in use there, but don't reshuffle on every beat
    if (t - sorted > 1500) { sorted = t; const n = api.lim().real, front = S.fixtures.slice(0, n), hot = (f: Fix) => (f._hot! > 1 ? 1 : 0); if (front.some(f => !hot(f)) && S.fixtures.slice(n).some(f => hot(f))) { S.fixtures.sort((a, b) => hot(b) - hot(a)); api.placeAll(); changed = true; } }
    if (!changed) for (const f of moved) api.placeFix(f);
    if (dots?.(d[party!.f.address - 1], d[party!.f.address], t) || moved.length || changed) api.dirty();
  };
}

/** The Chauvet Kinta in the reception ceiling: many coloured beams sweeping over the room. */
function kinta(api: Api, fx: Fix) {
  const N = 60, grp = new THREE.Group(), S = api.S(); api.scene.add(grp); grp.visible = false;
  const COLS = [0xff1a1a, 0x1aff3a, 0x2a4dff];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.45, 'rgba(255,255,255,.85)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c), sg = new THREE.PlaneGeometry(1, 1), bg = new THREE.CylinderGeometry(0.004, 0.06, 1, 6, 1, true); bg.translate(0, -0.5, 0);
  const items = Array.from({ length: N }, (_, i) => {
    const o = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: COLS[i % 3] };
    const spot = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ ...o, map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -10 })), beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ ...o, opacity: 0.07 }));
    spot.renderOrder = beam.renderOrder = 3; grp.add(spot, beam);
    return { th: ((14 + (i % 4) * 15 + (i % 7) * 2) * Math.PI) / 180, ph: i * 2.399963, col: i % 3, spot, beam };
  });
  const o = new THREE.Vector3(), dir = new THREE.Vector3(), n = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), D = new THREE.Vector3(0, -1, 0);
  let ang = 0, last = 0;
  const hit = () => {
    const W = S.room.width / 2, Q = S.room.depth / 2; let t = Infinity;
    const tr = (k: number, x: number, y: number, z: number) => { if (k > 0.01 && k < t) { t = k; n.set(x, y, z); } };
    if (dir.y < 0) tr(-o.y / dir.y, 0, 1, 0); if (dir.x > 0) tr((W - o.x) / dir.x, -1, 0, 0); if (dir.x < 0) tr((-W - o.x) / dir.x, 1, 0, 0); if (dir.z > 0) tr((Q - o.z) / dir.z, 0, 0, -1); if (dir.z < 0) tr((-Q - o.z) / dir.z, 0, 0, 1);
    return t;
  };
  return (mode: number, rot: number, t: number): boolean => {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    const e = api.fixMap.get(fx.id);
    if (!e || mode < 15) { const was = grp.visible; grp.visible = false; return was; }
    grp.visible = true; const auto = mode > 100;
    if (!auto && rot > 170) ang = Math.sin((t / 1000) * (0.4 + ((rot - 171) / 84) * 1.6)) * 1.05;
    else ang += ((auto ? 40 * Math.sin(t / 7000) : rot <= 85 ? -(8 + (rot / 85) * 140) : 8 + ((rot - 86) / 84) * 140) * Math.PI * dt) / 180;
    e.aim.getWorldPosition(o); o.y -= 0.12;
    const step = Math.floor(t / 600) % 4;
    for (const it of items) {
      const ph = it.ph + ang; dir.set(Math.sin(it.th) * Math.cos(ph), -Math.cos(it.th), Math.sin(it.th) * Math.sin(ph)).normalize();
      const len = hit(), lv = auto ? (step === 3 || it.col === step ? 1 : 0.08) : ((mode - 15) / 85) * 0.6 + 0.4, s = Math.max(0.18, len * 0.112);
      it.spot.position.copy(o).addScaledVector(dir, len).addScaledVector(n, 0.01); it.spot.scale.set(s, s, 1); it.spot.quaternion.setFromUnitVectors(Z, n); it.spot.material.opacity = 0.95 * lv;
      it.beam.position.copy(o); it.beam.scale.set(1 + len * 0.15, len, 1 + len * 0.15); it.beam.quaternion.setFromUnitVectors(D, dir); it.beam.material.opacity = 0.1 * lv * (api.look.haze / 0.55);
    }
    return true;
  };
}
