// The DMX output loop. It runs in its own thread so nothing the web UI or 3D clients do
// (big saves, slow Wi-Fi, a lagging browser) can delay or stall the DMX stream.
// The main thread writes the newest frames into shared memory; this loop sends whatever
// is there at a steady rate and keeps sending the last look forever if the main thread stalls.

import { parentPort, workerData } from 'node:worker_threads';
import type { OutputConfig, OutputStatus } from '@pidmx/core';
import type { Driver } from './outputs/driver.js';
import { ArtNetDriver } from './outputs/artnet.js';
import { EnttecProDriver } from './outputs/enttec.js';
import { SacnDriver } from './outputs/sacn.js';
import { SimDriver } from './outputs/sim.js';

export interface WorkerConfig { universes: { id: number; slot: number; outputs: OutputConfig[]; enabled: boolean }[]; fps: number }

const shared = new Uint8Array(workerData.buffer as SharedArrayBuffer);
let drivers: { universe: number; slot: number; driver: Driver }[] = [];
let timer: NodeJS.Timeout | null = null;
const lastSent = new Map<number, Uint8Array>();

function makeDriver(o: OutputConfig): Driver | null {
  switch (o.type) {
    case 'sim': return new SimDriver();
    case 'artnet': return new ArtNetDriver(o.host || '255.255.255.255', o.portAddress ?? 0);
    case 'sacn': return new SacnDriver(o.universe || 1, o.host);
    case 'enttec': return new EnttecProDriver(o.port || 'auto');
    default: return null;
  }
}

async function configure(cfg: WorkerConfig) {
  if (timer) clearInterval(timer);
  await Promise.all(drivers.map(d => d.driver.close().catch(() => {})));
  drivers = [];
  lastSent.clear();
  for (const u of cfg.universes) {
    if (!u.enabled) continue;
    for (const o of u.outputs) {
      const d = makeDriver(o);
      if (!d) continue;
      try { await d.start(); } catch (e) { /* status() reports it */ }
      drivers.push({ universe: u.id, slot: u.slot, driver: d });
    }
  }
  const period = 1000 / Math.max(10, Math.min(44, cfg.fps || 40));
  let next = Date.now() + period;
  // steady loop with drift correction
  const tick = () => {
    const slots = new Set(drivers.map(d => d.slot));
    const changed = new Map<number, boolean>();
    for (const slot of slots) {
      const frame = shared.subarray(slot * 512, slot * 512 + 512);
      const prev = lastSent.get(slot);
      let diff = !prev;
      if (prev) for (let i = 0; i < 512; i++) if (prev[i] !== frame[i]) { diff = true; break; }
      if (diff) lastSent.set(slot, Uint8Array.from(frame));
      changed.set(slot, diff);
    }
    for (const d of drivers) {
      try { d.driver.send(lastSent.get(d.slot)!, changed.get(d.slot)!); } catch { /* never let one output stop the others */ }
    }
  };
  const loop = () => {
    tick();
    next += period;
    const wait = next - Date.now();
    if (wait < -period * 5) next = Date.now() + period;   // fell far behind (e.g. machine suspended): resync
    timer = setTimeout(loop, Math.max(0, wait)) as unknown as NodeJS.Timeout;
  };
  timer = setTimeout(loop, period) as unknown as NodeJS.Timeout;
}

function report() {
  const out: OutputStatus[] = drivers.map(d => ({ universe: d.universe, type: d.driver instanceof SimDriver ? 'sim' : d.driver instanceof ArtNetDriver ? 'artnet' : d.driver instanceof SacnDriver ? 'sacn' : 'enttec', label: d.driver.label, ...d.driver.status() }));
  parentPort?.postMessage({ t: 'status', outputs: out });
}
setInterval(report, 1000);

parentPort?.on('message', (m: { t: 'config'; cfg: WorkerConfig } | { t: 'stop' }) => {
  if (m.t === 'config') configure(m.cfg).then(report);
  if (m.t === 'stop') { if (timer) clearTimeout(timer); Promise.all(drivers.map(d => d.driver.close())).finally(() => process.exit(0)); }
});
