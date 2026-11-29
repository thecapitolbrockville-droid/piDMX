// piDMX engine entry point.
//   node dist/engine.js [--port 8080] [--data ./data] [--plan] [--output sim|enttec[:PORT]|artnet:HOST[:PORTADDR]|sacn[:UNIVERSE]]
// Environment: PIDMX_PORT, PIDMX_DATA, PIDMX_OUTPUT, PIDMX_PLAN=1, PIDMX_UPDATE_FEED (same meanings).
// PIDMX_ROOT is set by the launcher (deploy/launcher.mjs) when piDMX runs as an installed app that updates itself.

import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import type { OutputConfig } from '@pidmx/core';
import { Engine, VERSION } from './engine.js';
import { startServer } from './server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name: string) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };

export function parseOutput(spec: string | undefined): OutputConfig[] | undefined {
  if (!spec) return undefined;
  return spec.split(',').map(s => s.trim()).filter(Boolean).map((s): OutputConfig => {
    const [kind, a, b] = s.split(':');
    switch (kind) {
      case 'sim': return { type: 'sim' };
      case 'none': return { type: 'none' };
      case 'enttec': return { type: 'enttec', port: a ? s.slice('enttec:'.length) : 'auto' };
      case 'artnet': return { type: 'artnet', host: a || '255.255.255.255', portAddress: Number(b ?? 0) };
      case 'sacn': return { type: 'sacn', universe: Number(a ?? 1) };
      default: throw new Error(`Unknown output "${s}"`);
    }
  });
}

const port = Number(arg('port') ?? process.env.PIDMX_PORT ?? 8080);
const dataDir = path.resolve(arg('data') ?? process.env.PIDMX_DATA ?? path.join(os.homedir(), '.pidmx'));
const webDir = path.resolve(arg('web') ?? process.env.PIDMX_WEB ?? path.join(here, '../../web/dist'));
const outputOverride = parseOutput(arg('output') ?? process.env.PIDMX_OUTPUT);

const libraryDir = path.resolve(arg('library') ?? process.env.PIDMX_LIBRARY ?? path.join(here, '../library'));
const updateFeed = arg('update-feed') ?? process.env.PIDMX_UPDATE_FEED;
const planning = args.includes('--plan') || process.env.PIDMX_PLAN === '1' ? true : undefined;
const engine = new Engine({ dataDir, outputOverride, libraryDir, updateFeed, planning, workerUrl: new URL('./output-worker.js', import.meta.url), audioWorkerUrl: new URL('./audio-worker.js', import.meta.url) });
engine.start();
startServer(engine, { port, webDir });

console.log(`piDMX engine ${VERSION}`);
console.log(`  show:    ${engine.show.name} (${engine.show.fixtures.length} fixtures, ${engine.show.scenes.length} scenes)`);
console.log(`  data:    ${dataDir}`);
const lib = engine.library.info();
console.log(`  library: ${lib.available ? `${lib.fixtures} fixtures from ${lib.manufacturers} makers (Open Fixture Library, ${lib.date})` : 'offline fixture library not found'}`);
if (engine.planning) console.log('  PLANNING MODE: no lights are driven; program the show in the 3D view, then take the show file to the venue');
console.log(`  outputs: ${engine.show.universes.map(u => `U${u.id} ${u.outputs.map(o => o.type).join('+')}`).join(', ')}`);
console.log(`  updates: ${engine.updater.status.managed ? 'managed by the launcher, from ' + engine.updater.status.feed : 'check only (started from source)'}`);
console.log(`  open:    http://localhost:${port}  (phone: http://${os.hostname()}.local:${port}/play)`);

let stopping = false;
const shutdown = async (sig: string) => {
  if (stopping) return; stopping = true;
  console.log(`\n${sig}: saving and stopping`);
  await engine.stop();
  process.exit(0);
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
// never die on a stray error: keep the lights going and log it
process.on('uncaughtException', e => console.error('[engine] uncaught', e));
process.on('unhandledRejection', e => console.error('[engine] unhandled', e));
