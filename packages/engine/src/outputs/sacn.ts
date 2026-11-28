import dgram from 'node:dgram';
import { randomBytes } from 'node:crypto';
import type { Driver } from './driver.js';

/** Builds an E1.31 (sACN) data packet for one universe (1-63999). */
export function sacnPacket(frame: Uint8Array, universe: number, sequence: number, cid: Buffer, sourceName = 'piDMX', priority = 100): Buffer {
  const p = Buffer.alloc(638);
  // Root layer
  p.writeUInt16BE(0x0010, 0);
  p.writeUInt16BE(0x0000, 2);
  Buffer.from('ASC-E1.17\0\0\0', 'ascii').copy(p, 4);
  p.writeUInt16BE(0x7000 | (638 - 16), 16);
  p.writeUInt32BE(0x00000004, 18);
  cid.copy(p, 22, 0, 16);
  // Framing layer
  p.writeUInt16BE(0x7000 | (638 - 38), 38);
  p.writeUInt32BE(0x00000002, 40);
  p.write(sourceName.slice(0, 63), 44, 'utf8');
  p.writeUInt8(priority, 108);
  p.writeUInt16BE(0, 109);           // sync address
  p.writeUInt8(sequence & 0xff, 111);
  p.writeUInt8(0, 112);              // options
  p.writeUInt16BE(universe, 113);
  // DMP layer
  p.writeUInt16BE(0x7000 | (638 - 115), 115);
  p.writeUInt8(0x02, 117);
  p.writeUInt8(0xa1, 118);
  p.writeUInt16BE(0x0000, 119);
  p.writeUInt16BE(0x0001, 121);
  p.writeUInt16BE(513, 123);
  p.writeUInt8(0, 125);              // DMX start code
  Buffer.from(frame.buffer, frame.byteOffset, 512).copy(p, 126);
  return p;
}

export const sacnMulticast = (u: number) => `239.255.${(u >> 8) & 0xff}.${u & 0xff}`;

export class SacnDriver implements Driver {
  readonly label: string;
  private sock: dgram.Socket | null = null;
  private seq = 0;
  private frames = 0;
  private last = 0;
  private err = '';
  private cid = randomBytes(16);
  private dest: string;
  constructor(private universe: number, host?: string) {
    this.dest = host || sacnMulticast(universe);
    this.label = `sACN universe ${universe} to ${this.dest}`;
  }
  async start() {
    this.sock = dgram.createSocket('udp4');
    this.sock.on('error', e => { this.err = e.message; });
    await new Promise<void>(res => this.sock!.bind(0, () => res()));
  }
  send(frame: Uint8Array, changed: boolean) {
    const now = Date.now();
    if (!this.sock || (!changed && now - this.last < 1000)) return;
    this.last = now;
    this.seq = (this.seq + 1) & 0xff;
    this.sock.send(sacnPacket(frame, this.universe, this.seq, this.cid), 5568, this.dest, e => { this.err = e ? e.message : ''; });
    this.frames++;
  }
  async close() { this.sock?.close(); this.sock = null; }
  status() { return { ok: !this.err, message: this.err || `Sending to ${this.dest}:5568`, framesSent: this.frames }; }
}
