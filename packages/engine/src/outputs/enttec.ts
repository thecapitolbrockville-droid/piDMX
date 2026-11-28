import type { Driver } from './driver.js';

/** ENTTEC DMX USB Pro "Output Only Send DMX Packet" (label 6): 0x7E, label, len LSB, len MSB, start code + 512 data, 0xE7. */
/** Any ENTTEC Pro message: 0x7E, label, length LSB/MSB, data, 0xE7. */
export function enttecMessage(label: number, data: Uint8Array = new Uint8Array(0)): Buffer {
  const p = Buffer.alloc(data.length + 5);
  p[0] = 0x7e; p[1] = label; p[2] = data.length & 0xff; p[3] = data.length >> 8;
  Buffer.from(data).copy(p, 4);
  p[data.length + 4] = 0xe7;
  return p;
}

/** Pulls complete messages out of the bytes the interface sends back. */
export class EnttecReader {
  private buf = Buffer.alloc(0);
  push(chunk: Buffer): { label: number; data: Buffer }[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out: { label: number; data: Buffer }[] = [];
    for (;;) {
      const start = this.buf.indexOf(0x7e);
      if (start < 0) { this.buf = Buffer.alloc(0); break; }
      if (this.buf.length - start < 5) { this.buf = this.buf.subarray(start); break; }
      const len = this.buf[start + 2] | (this.buf[start + 3] << 8);
      if (len > 600) { this.buf = this.buf.subarray(start + 1); continue; }
      if (this.buf.length - start < len + 5) { this.buf = this.buf.subarray(start); break; }
      if (this.buf[start + 4 + len] === 0xe7) out.push({ label: this.buf[start + 1], data: Buffer.from(this.buf.subarray(start + 4, start + 4 + len)) });
      this.buf = this.buf.subarray(start + (this.buf[start + 4 + len] === 0xe7 ? len + 5 : 1));
    }
    return out;
  }
}

/** "Get widget parameters" reply (label 3): firmware, break/MAB time and refresh rate. */
export function parseWidgetParams(d: Buffer) {
  return { firmware: `${d[1]}.${d[0]}`, breakUs: Math.round(d[2] * 10.67), mabUs: Math.round(d[3] * 10.67), rate: d[4] };
}
/** Serial number reply (label 10): 4 bytes of BCD, least significant first. */
export function parseSerial(d: Buffer) {
  let s = '';
  for (let i = 3; i >= 0; i--) s += ((d[i] >> 4) & 0xf).toString() + (d[i] & 0xf).toString();
  return s.replace(/^0+(?=\d)/, '');
}

export function enttecPacket(frame: Uint8Array): Buffer {
  const len = 513;
  const p = Buffer.alloc(len + 5);
  p[0] = 0x7e; p[1] = 6; p[2] = len & 0xff; p[3] = len >> 8;
  p[4] = 0;    // DMX start code
  Buffer.from(frame.buffer, frame.byteOffset, 512).copy(p, 5);
  p[len + 4] = 0xe7;
  return p;
}

type SerialPortCtor = new (opts: { path: string; baudRate: number; autoOpen?: boolean }) => {
  open(cb: (err: Error | null) => void): void; write(b: Buffer): boolean; close(cb?: () => void): void; drain(cb: () => void): void;
  on(ev: 'close' | 'error', cb: (e?: Error) => void): void;
  on(ev: 'data', cb: (b: Buffer) => void): void; isOpen: boolean; writableNeedDrain?: boolean;
};

let serialModule: Promise<{ SerialPort: SerialPortCtor & { list(): Promise<any[]> } } | null> | null = null;
export function loadSerial() {
  serialModule ??= import('serialport').then(m => m as any).catch(() => null);
  return serialModule;
}

export async function listSerialPorts() {
  const m = await loadSerial();
  if (!m) return [];
  try { return (await m.SerialPort.list()).map(p => ({ path: p.path, manufacturer: p.manufacturer, vendorId: p.vendorId, productId: p.productId })); }
  catch { return []; }
}

/**
 * ENTTEC DMX USB Pro (and compatibles: DMXking ultraDMX, many "Pro"-style clones).
 * The interface has its own chip for DMX timing and keeps sending the last frame by itself,
 * so a busy computer can never make the lights flicker. Reconnects by itself if unplugged.
 */
export class EnttecProDriver implements Driver {
  label: string;
  private port: InstanceType<SerialPortCtor> | null = null;
  private frames = 0;
  private msg = 'Starting';
  private ok = false;
  private retry: NodeJS.Timeout | null = null;
  private closed = false;
  private busy = false;
  constructor(private path: string) { this.label = `ENTTEC USB Pro (${path})`; }

  async start() { await this.connect(); }

  private async connect() {
    if (this.closed) return;
    const m = await loadSerial();
    if (!m) { this.msg = 'USB serial support is not installed (npm package "serialport")'; this.ok = false; return; }
    let path = this.path;
    if (path === 'auto') {
      const ports = await listSerialPorts();
      const ftdi = ports.find(p => (p.vendorId ?? '').toLowerCase() === '0403') ?? ports.find(p => /enttec|dmx/i.test(p.manufacturer ?? ''));
      if (!ftdi) { this.msg = 'No USB-DMX interface found. Plug it in; piDMX keeps looking.'; this.ok = false; this.scheduleRetry(); return; }
      path = ftdi.path;
    }
    this.label = `ENTTEC USB Pro (${path})`;
    const port = new m.SerialPort({ path, baudRate: 57600, autoOpen: false });
    port.on('error', e => { this.msg = e?.message ?? 'Serial error'; this.ok = false; });
    port.on('close', () => { this.ok = false; this.port = null; if (!this.closed) { this.msg = 'Interface unplugged. Reconnecting...'; this.scheduleRetry(); } });
    port.open(err => {
      if (err) { this.msg = `Could not open ${path}: ${err.message}`; this.ok = false; this.scheduleRetry(); return; }
      this.port = port; this.ok = true; this.msg = `Sending on ${path}`;
      this.identify(port, path);
    });
  }

  /** Ask the interface who it is, so the Outputs screen can show "ENTTEC DMX USB Pro, serial ..., firmware ...". */
  private identify(port: InstanceType<SerialPortCtor>, path: string) {
    const reader = new EnttecReader();
    let firmware = '', serial = '';
    const show = () => { this.msg = `ENTTEC Pro-style interface on ${path}${serial ? `, serial ${serial}` : ''}${firmware ? `, firmware ${firmware}` : ''}: sending`; };
    port.on('data', (b: Buffer) => {
      for (const m of reader.push(b)) {
        if (m.label === 3 && m.data.length >= 5) { firmware = parseWidgetParams(m.data).firmware; show(); }
        if (m.label === 10 && m.data.length >= 4) { serial = parseSerial(m.data); show(); }
      }
    });
    port.write(enttecMessage(3, new Uint8Array([0, 0])));
    port.write(enttecMessage(10));
    setTimeout(() => {
      if (!firmware && !serial && this.ok)
        this.msg = `Sending on ${path}, but the interface did not answer like an ENTTEC DMX USB Pro. If the lights don't respond, it may be a basic "Open DMX" cable, which piDMX doesn't drive yet.`;
    }, 2000);
  }

  private scheduleRetry() {
    if (this.retry || this.closed) return;
    this.retry = setTimeout(() => { this.retry = null; this.connect(); }, 2000);
  }

  send(frame: Uint8Array) {
    // the Pro repeats the last frame itself; we still refresh every tick, but never queue up writes
    if (!this.port || !this.ok || this.busy) return;
    const okToWrite = this.port.write(enttecPacket(frame));
    this.frames++;
    if (!okToWrite) { this.busy = true; this.port.drain(() => { this.busy = false; }); }
  }

  async close() {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    await new Promise<void>(res => (this.port ? this.port.close(() => res()) : res()));
  }

  status() { return { ok: this.ok, message: this.msg, framesSent: this.frames }; }
}
