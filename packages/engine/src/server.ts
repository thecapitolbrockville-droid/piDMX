// HTTP + WebSocket server. Serves the web app (setup, phone, 3D) and talks to every client.
// Output never depends on a client: if every browser disconnects, the lights stay as they are.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { b64, normalizeShow, SETUP_ONLY, WIZARD_PHONE_OPS, type ClientMessage, type ClientRole, type ServerMessage, type Show } from '@pidmx/core';
import type { Engine } from './engine.js';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

interface Client { ws: WebSocket; role: ClientRole; authed: boolean; dmx: boolean; fps: number; lastDmx: number; sent: Map<number, Uint8Array> }

export function startServer(engine: Engine, opts: { port: number; webDir: string; host?: string }) {
  const clients = new Set<Client>();

  const publicShow = (s: Show): Show => ({ ...s, phone: { ...s.phone, pin: undefined } });
  const send = (c: Client, m: ServerMessage) => { if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m)); };
  const broadcast = (m: ServerMessage, filter: (c: Client) => boolean = () => true) => {
    const text = JSON.stringify(m);
    for (const c of clients) if (c.authed && filter(c) && c.ws.readyState === WebSocket.OPEN) c.ws.send(text);
  };

  engine.on('show', (s: Show) => {
    // the setup PC sees everything (including the phone PIN); phones and the 3D view never get the PIN
    broadcast({ t: 'show', show: s }, c => c.role === 'setup');
    broadcast({ t: 'show', show: publicShow(s) }, c => c.role !== 'setup');
  });
  let liveT: NodeJS.Timeout | null = null;
  engine.on('live', () => {
    // coalesce bursts (e.g. a fader drag) into at most ~30 updates a second
    if (liveT) return;
    liveT = setTimeout(() => { liveT = null; broadcast({ t: 'live', live: engine.live, now: Date.now() }); }, 33);
  });
  engine.on('info-changed', async () => { const info = await engine.info(); broadcast({ t: 'info', info }, c => c.role === 'setup'); });
  engine.on('wizard', w => broadcast({ t: 'wizard', wizard: w }));
  engine.on('updateStatus', async () => { const info = await engine.info(); broadcast({ t: 'info', info }, c => c.role === 'setup'); });
  setInterval(async () => { const info = await engine.info(); broadcast({ t: 'info', info }, c => c.role === 'setup'); }, 2000);
  // wizard needs the live value readout
  setInterval(() => { if (engine.wizard) broadcast({ t: 'wizard', wizard: engine.wizardView() }); }, 250);

  engine.on('frame', (frames: Map<number, Uint8Array>) => {
    const now = Date.now();
    for (const c of clients) {
      if (!c.dmx || !c.authed || now - c.lastDmx < 1000 / c.fps) continue;
      // slow Wi-Fi: skip this frame for this client instead of queueing (the lights don't care)
      if (c.ws.bufferedAmount > 256 * 1024) continue;
      c.lastDmx = now;
      for (const [u, f] of frames) {
        const prev = c.sent.get(u);
        if (prev && prev.every((v, i) => v === f[i])) continue;
        c.sent.set(u, Uint8Array.from(f));
        send(c, { t: 'dmx', u, data: b64(f) });
      }
    }
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    try {
      if (url.pathname === '/api/health') return json(res, { ok: true, ...(await engine.info()) });
      if (url.pathname === '/api/ports') return json(res, (await engine.info(true)).serialPorts);
      if (url.pathname === '/api/show' && req.method === 'GET') {
        res.setHeader('Content-Disposition', `attachment; filename="${engine.show.name.replace(/[^\w -]/g, '')}.pidmx.json"`);
        return json(res, engine.exportShow());
      }
      if (url.pathname === '/api/show' && req.method === 'POST') {
        const body = await readBody(req, 20 * 1024 * 1024);
        const show = normalizeShow(JSON.parse(body));
        await engine.apply({ op: 'show.replace', show });
        return json(res, { ok: true });
      }
      if (url.pathname === '/api/library/license') { res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.end(engine.library.licence()); }
      if (url.pathname === '/api/dmx') return json(res, Object.fromEntries([...engine.frames].map(([u, f]) => [u, Array.from(f)])));
      return serveStatic(opts.webDir, url.pathname, req, res);
    } catch (e) {
      res.statusCode = 400;
      return json(res, { ok: false, error: (e as Error).message });
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 20 * 1024 * 1024 });
  wss.on('connection', ws => {
    const c: Client = { ws, role: 'play', authed: false, dmx: false, fps: 30, lastDmx: 0, sent: new Map() };
    clients.add(c);
    const alive = { v: true };
    ws.on('pong', () => { alive.v = true; });
    const ping = setInterval(() => { if (!alive.v) { ws.terminate(); return; } alive.v = false; ws.ping(); }, 10_000);
    ws.on('close', () => { clients.delete(c); clearInterval(ping); });
    ws.on('error', () => {});
    ws.on('message', async raw => {
      let m: ClientMessage;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.t === 'ping') return send(c, { t: 'pong', ts: m.ts, now: Date.now() });
      if (m.t === 'hello') {
        c.role = m.role === 'setup' || m.role === 'viz' ? m.role : 'play';
        c.dmx = !!m.dmx; c.fps = Math.max(1, Math.min(44, m.fps ?? 30));
        const pin = engine.show.phone.pin;
        c.authed = c.role !== 'play' || !pin || m.pin === pin;
        send(c, { t: 'welcome', role: c.role, needPin: !!pin && c.role === 'play', ok: c.authed, info: await engine.info(c.role === 'setup') });
        if (!c.authed) return;
        send(c, { t: 'show', show: c.role === 'setup' ? engine.show : publicShow(engine.show) });
        send(c, { t: 'live', live: engine.live, now: Date.now() });
        send(c, { t: 'wizard', wizard: engine.wizardView() });
        c.sent.clear();
        return;
      }
      if (m.t === 'cmd') {
        if (!c.authed) return send(c, { t: 'ack', id: m.id, ok: false, error: 'PIN needed' });
        const op = m.cmd?.op;
        // phones and the 3D view can run the show; only the PC setup screen can change it
        const allowed = c.role === 'setup' || (!SETUP_ONLY.has(op) && (!WIZARD_PHONE_OPS.has(op) || !!engine.wizard));
        if (!allowed) return send(c, { t: 'ack', id: m.id, ok: false, error: 'Only the setup screen on the PC can do that.' });
        try {
          const result = await engine.apply(m.cmd);
          send(c, { t: 'ack', id: m.id, ok: true, result });
        } catch (e) {
          send(c, { t: 'ack', id: m.id, ok: false, error: (e as Error).message });
        }
      }
    });
  });

  server.listen(opts.port, opts.host ?? '0.0.0.0');
  return server;
}

function json(res: http.ServerResponse, data: unknown) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (b: Buffer) => { size += b.length; if (size > limit) { reject(new Error('Too large')); req.destroy(); } else chunks.push(b); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const PHONE_UA = /Android.+Mobile|iPhone|iPod|Windows Phone|Mobile Safari/i;

function serveStatic(dir: string, pathname: string, req: http.IncomingMessage, res: http.ServerResponse) {
  // phones always open in Play mode (spec 6: Setup is PC only)
  if (pathname === '/' || pathname === '/index.html') {
    if (PHONE_UA.test(req.headers['user-agent'] ?? '')) pathname = '/play.html';
  }
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/play') pathname = '/play.html';
  if (pathname === '/3d' || pathname === '/stage') pathname = '/stage.html';
  const file = path.normalize(path.join(dir, decodeURIComponent(pathname)));
  if (!file.startsWith(path.normalize(dir))) { res.statusCode = 403; return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.statusCode = 404; res.setHeader('Content-Type', 'text/plain');
      return res.end(fs.existsSync(dir) ? 'Not found' : `The web app is not built yet. Run "npm run build" (looked in ${dir}).`);
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', /\/assets\//.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache');
    fs.createReadStream(file).pipe(res);
  });
}
