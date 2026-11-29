// Connection to the engine. Reconnects by itself; the engine keeps the lights going meanwhile.

import { unb64, type ClientRole, type Command, type EngineInfo, type GameLogEntry, type LiveState, type ServerMessage, type Show, type WizardState } from '@pidmx/core';

export type WizardView = (WizardState & { summary: string; value: number; sweepStep: number }) | null;

export class EngineClient {
  show: Show | null = null;
  live: LiveState | null = null;
  info: EngineInfo | null = null;
  wizard: WizardView = null;
  /** Recent game events (setup screen only), newest last. */
  gameLog: GameLogEntry[] = [];
  frames = new Map<number, Uint8Array>();
  connected = false;
  needPin = false;
  /** engine clock minus ours, for fades shown on screen */
  clockOffset = 0;
  /** The engine's clock (ms), for fade bars and countdowns. */
  engineNow() { return Date.now() + this.clockOffset; }
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, { res: (v: unknown) => void; rej: (e: Error) => void }>();
  private listeners = new Map<string, Set<(arg?: unknown) => void>>();
  private retry = 500;

  constructor(private role: ClientRole, private opts: { dmx?: boolean; fps?: number; pin?: string } = {}) {
    this.connect();
  }

  on(ev: 'show' | 'live' | 'info' | 'wizard' | 'dmx' | 'status' | 'toast' | 'game', fn: (arg?: any) => void) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev)!.add(fn);
    return () => this.listeners.get(ev)!.delete(fn);
  }
  private emit(ev: string, arg?: unknown) { this.listeners.get(ev)?.forEach(f => f(arg)); }

  setPin(pin: string) { this.opts.pin = pin; try { localStorage.setItem('pidmx-pin', pin); } catch {} this.ws?.close(); }

  private connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 500;
      let pin = this.opts.pin;
      if (!pin) try { pin = localStorage.getItem('pidmx-pin') ?? undefined; } catch {}
      ws.send(JSON.stringify({ t: 'hello', role: this.role, dmx: this.opts.dmx, fps: this.opts.fps, pin }));
      ws.send(JSON.stringify({ t: 'ping', ts: Date.now() }));
    };
    ws.onmessage = ev => this.handle(JSON.parse(ev.data) as ServerMessage);
    ws.onclose = () => {
      this.connected = false;
      this.emit('status', false);
      for (const p of this.pending.values()) p.rej(new Error('Connection lost'));
      this.pending.clear();
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 1.6, 5000);
    };
  }

  private handle(m: ServerMessage) {
    switch (m.t) {
      case 'welcome': this.needPin = m.needPin && !m.ok; this.connected = m.ok; this.info = m.info; this.emit('status', m.ok); break;
      case 'show': this.show = m.show; this.emit('show', m.show); break;
      case 'live': this.live = m.live; this.emit('live', m.live); break;
      case 'info': this.info = m.info; this.emit('info', m.info); break;
      case 'wizard': this.wizard = m.wizard; this.emit('wizard', m.wizard); break;
      case 'dmx': { const f = unb64(m.data); this.frames.set(m.u, f); this.emit('dmx', m.u); break; }
      case 'pong': this.clockOffset = m.now - (m.ts + Date.now()) / 2; break;
      case 'toast': this.emit('toast', m.message); break;
      case 'gameLog': this.gameLog = m.log; this.emit('game'); break;
      case 'gameEvent': this.gameLog = [...this.gameLog, m.entry].slice(-60); this.emit('game', m.entry); break;
      case 'ack': {
        const p = m.id !== undefined ? this.pending.get(m.id) : undefined;
        if (p) { this.pending.delete(m.id!); m.ok ? p.res(m.result) : p.rej(new Error(m.error || 'Failed')); }
        else if (!m.ok && m.error) this.emit('toast', m.error);
        break;
      }
    }
  }

  /** Send a command. Resolves with the engine's result. */
  cmd<T = unknown>(cmd: Command): Promise<T> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Not connected to the piDMX engine'));
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ t: 'cmd', id, cmd }));
    return new Promise<T>((res, rej) => this.pending.set(id, { res: res as (v: unknown) => void, rej }));
  }

  /** Fire and forget, for faders (no ack wait). */
  fire(cmd: Command) { this.cmd(cmd).catch(e => this.emit('toast', e.message)); }
}
