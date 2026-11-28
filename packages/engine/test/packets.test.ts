import { describe, expect, it } from 'vitest';
import { artDmxPacket } from '../src/outputs/artnet.js';
import { sacnPacket, sacnMulticast } from '../src/outputs/sacn.js';
import { enttecPacket } from '../src/outputs/enttec.js';

const frame = Uint8Array.from({ length: 512 }, (_, i) => i & 255);

describe('DMX output packets', () => {
  it('Art-Net ArtDmx', () => {
    const p = artDmxPacket(frame, 0x0123, 7);
    expect(p.subarray(0, 8).toString('latin1')).toBe('Art-Net\0');
    expect(p.readUInt16LE(8)).toBe(0x5000);
    expect(p.readUInt16BE(10)).toBe(14);
    expect(p[12]).toBe(7);
    expect(p[14]).toBe(0x23); expect(p[15]).toBe(0x01);
    expect(p.readUInt16BE(16)).toBe(512);
    expect(p[18 + 300]).toBe(300 & 255);
    expect(p.length).toBe(530);
  });
  it('sACN E1.31', () => {
    const cid = Buffer.alloc(16, 1);
    const p = sacnPacket(frame, 3, 9, cid);
    expect(p.length).toBe(638);
    expect(p.subarray(4, 16).toString('latin1')).toBe('ASC-E1.17\0\0\0');
    expect(p.readUInt16BE(16) & 0x0fff).toBe(622);
    expect(p.readUInt16BE(113)).toBe(3);
    expect(p[111]).toBe(9);
    expect(p.readUInt16BE(123)).toBe(513);
    expect(p[125]).toBe(0);
    expect(p[126 + 511]).toBe(511 & 255);
    expect(sacnMulticast(259)).toBe('239.255.1.3');
  });
  it('ENTTEC USB Pro label 6', () => {
    const p = enttecPacket(frame);
    expect([p[0], p[1], p[2], p[3], p[4]]).toEqual([0x7e, 6, 1, 2, 0]);
    expect(p[5 + 100]).toBe(100);
    expect(p[p.length - 1]).toBe(0xe7);
    expect(p.length).toBe(518);
  });
});
