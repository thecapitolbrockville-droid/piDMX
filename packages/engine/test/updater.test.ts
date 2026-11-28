import { describe, expect, it } from 'vitest';
import { compareVersions, validFeed } from '../src/updater.js';

describe('updater', () => {
  it('compares versions the way people expect', () => {
    expect(compareVersions('0.10.0', '0.9.3')).toBe(1);
    expect(compareVersions('0.3.0', '0.3.0')).toBe(0);
    expect(compareVersions('v0.3.1', '0.3.0')).toBe(1);
    expect(compareVersions('0.4.0-beta', '0.4.0')).toBe(-1);
    expect(compareVersions('0.3.0', '1.0.0')).toBe(-1);
  });
  it('only accepts a complete feed with an https download and a SHA-256', () => {
    const ok = { version: '0.3.1', bundle: { url: 'https://github.com/x/y/releases/download/v0.3.1/pidmx-0.3.1.tgz', sha256: 'a'.repeat(64) } };
    expect(validFeed(ok)).toBe(true);
    expect(validFeed({ ...ok, bundle: { ...ok.bundle, url: 'http://evil.example/x.tgz' } })).toBe(false);
    expect(validFeed({ ...ok, bundle: { ...ok.bundle, sha256: 'abc' } })).toBe(false);
    expect(validFeed({ ...ok, version: 'latest' })).toBe(false);
    expect(validFeed(null)).toBe(false);
  });
});
