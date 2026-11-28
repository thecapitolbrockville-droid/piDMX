// Builds the engine into dist/ (engine.js + output-worker.js + audio-worker.js) with the version from the root package.json.
import { build } from 'esbuild';
import fs from 'node:fs';
const version = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
await build({
  entryPoints: ['src/main.ts', 'src/output-worker.ts', 'src/audio-worker.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node20', outdir: 'dist',
  external: ['serialport', 'ws'], define: { __PIDMX_VERSION__: JSON.stringify(version) },
  banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" }, logLevel: 'info',
});
fs.renameSync('dist/main.js', 'dist/engine.js');
