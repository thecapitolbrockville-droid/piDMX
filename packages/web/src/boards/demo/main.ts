// The boards as a page of their own, playing against the 3D venue. Built by tools/build-boards-demo.mjs.

import { venueShow } from '@pidmx/core';
import { Deck } from '../deck.js';
import { key, sheet } from '../parts.js';
import { h } from '../../ui.js';
import { DemoEngine } from './engine.js';
import { lightRoom } from './room.js';

const show = venueShow();
show.stage = (window as unknown as { PIDMX_VIEW: { layout: unknown } }).PIDMX_VIEW.layout;
const fresh = DemoEngine.fresh;
const eng = new DemoEngine(show, 's-blue');
if (fresh) {
  // open mid-evening: a few groups in, one nearly done
  const start = (lanes: number[], minutes: number, color?: string) => { eng.fire({ op: 'board.lane', lanes, act: 'start', minutes }); if (color) eng.fire({ op: 'board.zone', zones: lanes.map(n => `lane:${n}`), set: { color } }); };
  start([2, 3], 43, '#ff4f8b'); start([6], 7); eng.fire({ op: 'board.lane', lanes: [7], act: 'ready' });
}

const help = () => sheet('How the boards work', [
  h('ul', { class: 'steps' }, ...[
    'Lanes: press Start and the lane lights up and counts down. Last call and time\'s up come on by themselves. Press the target picture for time, group colour and balance.',
    'Lane numbers link lanes. Linked lanes move together from any fader, key or colour.',
    'Party lighting takes over the room and puts everything back when you press it again. Groups can keep throwing: the target guard keeps their targets lit.',
    'Record, then any memory key, stores what the board is doing.',
    'Customize lets you move, resize, add and remove controls, or make a new board with +.',
  ].map(t => h('li', null, t))),
  h('p', { class: 'note' }, 'Shortcuts: 1 to 8 link lanes, P party, T tap the beat, Z undo, Esc unlink.'),
  h('p', { class: 'note' }, 'This page drives the 3D venue only, not your real lights. The groups shown at first are examples. Your changes stay in this browser.'),
], [{ label: 'Start fresh', go: () => { DemoEngine.reset(); setTimeout(() => location.reload(), 500); } }]);

const app = document.getElementById('app')!;
let room: ((t: number) => void) | null = null;
const deck = new Deck(document.body, eng, { setup: true, music: false, viz: into => { into.append(app); app.hidden = false; room = lightRoom(show, () => eng.frames.get(1)); setTimeout(() => document.querySelector<HTMLElement>('#vbar [data-stop="1"]')?.click(), 60); }, extra: [key('Help', help, 'small')] });
void deck;
let last = 0;
const loop = (t: number) => { requestAnimationFrame(loop); if (t - last < 30) return; last = t; eng.tick(); if (room && document.querySelector('.has3d')) room(t); };
requestAnimationFrame(loop);
(window as unknown as { pidmxDemo: unknown }).pidmxDemo = eng;
