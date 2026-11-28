import type { Driver } from './driver.js';

/** Simulated output: no hardware. The 3D view and DMX monitor show what would be sent. */
export class SimDriver implements Driver {
  readonly label = 'Simulated (no hardware)';
  private frames = 0;
  async start() {}
  send() { this.frames++; }
  async close() {}
  status() { return { ok: true, message: 'Simulating: no lights attached', framesSent: this.frames }; }
}
