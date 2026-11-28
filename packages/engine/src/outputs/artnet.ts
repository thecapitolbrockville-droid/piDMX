import dgram from 'node:dgram';
import type { Driver } from './driver.js';

/** Builds an ArtDmx packet (Art-Net 4, OpCode 0x5000). portAddress = 15-bit Net(7) / SubNet(4) / Universe(4). */
export function artDmxPacket(frame: Uint8Array, portAddress: number, sequence: number): Buffer {
  const len = 512;
  const p = Buffer.alloc(18 + len);
  p.write('Art-Net\0', 0, 'ascii');
  p.writeUInt16LE(0x5000, 8);      // OpCode ArtDmx (little endian)
  p.writeUInt16BE(14, 10);         // protocol version 14
  p.writeUInt8(sequence & 0xff, 12);
  p.writeUInt8(0, 13);             // physical port
  p.writeUInt8(portAddress & 0xff, 14);          // SubUni
  p.writeUInt8((portAddress >> 8) & 0x7f, 15);   // Net
  p.writeUInt16BE(len, 16);
  Buffer.from(frame.buffer, frame.byteOffset, 512).copy(p, 18);
  return p;
}

export class ArtNetDriver implements Driver {
  readonly label: string;
  private sock: dgram.Socket | null = null;
  private seq = 1;
  private frames = 0;
  private last = 0;
  private err = '';
  constructor(private host: string, private portAddress: number) {
    this.label = `Art-Net to ${host} (port address ${portAddress})`;
  }
  async start() {
    this.sock = dgram.createSocket('udp4');
    this.sock.on('error', e => { this.err = e.message; });
    await new Promise<void>(res => this.sock!.bind(0, () => res()));
    try { this.sock.setBroadcast(true); } catch {}
  }
  send(frame: Uint8Array, changed: boolean) {
    const now = Date.now();
    // send on change, and at least once a second so nodes don't time out
    if (!this.sock || (!changed && now - this.last < 1000)) return;
    this.last = now;
    const pkt = artDmxPacket(frame, this.portAddress, this.seq);
    this.seq = this.seq >= 255 ? 1 : this.seq + 1;
    this.sock.send(pkt, 6454, this.host, e => { this.err = e ? e.message : ''; });
    this.frames++;
  }
  async close() { this.sock?.close(); this.sock = null; }
  status() { return { ok: !this.err, message: this.err || `Sending to ${this.host}:6454`, framesSent: this.frames }; }
}
