// Shared bits for music sync screens: the beat light and listening with a browser microphone.

import { BeatDetector, type MusicSettings } from '@pidmx/core';
import type { EngineClient } from './client.js';

/** Animate every [data-beatlight] element: it flashes on each beat the engine plays. */
export function runBeatLights(client: EngineClient) {
  const loop = () => {
    const m = client.live?.music;
    const now = Date.now() + client.clockOffset;
    let glow = 0;
    if (m?.on && m.bpm > 0 && m.lastBeat) {
      const period = 60_000 / m.bpm;
      // between engine updates, predict the next beats from the tempo so the light keeps time
      const since = (now - m.lastBeat) % period;
      glow = Math.max(0, 1 - since / 160);
    }
    document.querySelectorAll<HTMLElement>('[data-beatlight]').forEach(el => { el.style.opacity = String(0.18 + 0.82 * glow); });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

const WORKLET = `
class PidmxTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) { this.buf[this.n++] = ch[i]; if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; } }
    return true;
  }
}
registerProcessor('pidmx-tap', PidmxTap);`;

/**
 * Listen with this browser's microphone and send what it hears to the engine.
 * Browsers only allow the microphone on https or on the computer itself (localhost).
 */
export class BrowserListener {
  active = false;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private timer: number | undefined;

  static available() { return !!navigator.mediaDevices?.getUserMedia && window.isSecureContext; }

  async start(client: EngineClient, settings: MusicSettings) {
    if (this.active) return;
    if (!BrowserListener.available()) {
      throw new Error(`This browser only lets piDMX use the microphone on this computer itself (http://localhost:${location.port || 80}) or over https. Use the sound input on the piDMX computer instead, or open piDMX on localhost.`);
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new AudioContext();
    this.ctx = ctx;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const src = ctx.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(ctx, 'pidmx-tap');
    const mute = ctx.createGain(); mute.gain.value = 0;
    src.connect(node); node.connect(mute); mute.connect(ctx.destination);
    // thin the sound out to about 11 kHz: plenty for a kick drum
    const factor = Math.max(1, Math.floor(ctx.sampleRate / 11025));
    const det = new BeatDetector(ctx.sampleRate / factor, settings);
    let pending: number[] = [];
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const x = e.data, n = Math.floor(x.length / factor), y = new Float32Array(n);
      for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < factor; k++) s += x[i * factor + k]; y[i] = s / factor; }
      pending.push(...det.push(y, Date.now()).onsets);
    };
    this.timer = window.setInterval(() => {
      const now = Date.now();
      client.fire({ op: 'music.feed', onsetsAgo: pending.map(t => now - t), bpm: det.bpm, confidence: det.confidence, level: det.level, silent: det.silent });
      pending = [];
    }, 100);
    this.active = true;
  }

  stop() {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach(t => t.stop());
    this.ctx?.close().catch(() => {});
    this.ctx = null; this.stream = null; this.active = false;
  }
}
