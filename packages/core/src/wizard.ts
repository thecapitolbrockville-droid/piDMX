// "What is this light?" wizard (spec 4.4). Pure logic: the engine asks it for channel values
// each frame and the UI sends the user's answers. The light is set to address 1 (or any start).

import type { ChannelDef, ChannelType, FixtureProfile, Physical, Range } from './types.js';

export type WizardAnswer =
  | 'dimmer' | 'shutter'
  | 'red' | 'green' | 'blue' | 'white' | 'amber' | 'uv' | 'colorSteps' | 'autoColor'
  | 'strobe' | 'speed' | 'sound'
  | 'pan' | 'tilt' | 'fine' | 'moveSpeed'
  | 'gobo' | 'goboSpin' | 'focus' | 'prism'
  | 'nothing' | 'reset' | 'other' | 'skip';

export const ANSWER_GROUPS: { group: string; answers: { a: WizardAnswer; label: string }[] }[] = [
  { group: 'Brightness', answers: [{ a: 'dimmer', label: 'Gets brighter (dimmer)' }, { a: 'shutter', label: 'Opens / closes (shutter)' }] },
  { group: 'Colour', answers: [{ a: 'red', label: 'Red' }, { a: 'green', label: 'Green' }, { a: 'blue', label: 'Blue' }, { a: 'white', label: 'White' }, { a: 'amber', label: 'Amber' }, { a: 'uv', label: 'UV' }, { a: 'colorSteps', label: 'Colour changes in steps' }, { a: 'autoColor', label: 'Colours change by themselves' }] },
  { group: 'Effects', answers: [{ a: 'strobe', label: 'Flashing / strobe' }, { a: 'speed', label: 'Changes the speed of something' }, { a: 'sound', label: 'Sound mode turned on' }] },
  { group: 'Movement', answers: [{ a: 'pan', label: 'Moves side to side (pan)' }, { a: 'tilt', label: 'Moves up and down (tilt)' }, { a: 'fine', label: 'Moves a tiny bit (fine)' }, { a: 'moveSpeed', label: 'Movement speed' }] },
  { group: 'Beam', answers: [{ a: 'gobo', label: 'Pattern / gobo changes' }, { a: 'goboSpin', label: 'Gobo spins' }, { a: 'focus', label: 'Focus / zoom' }, { a: 'prism', label: 'Prism' }] },
  { group: 'Other', answers: [{ a: 'nothing', label: 'Nothing happens' }, { a: 'reset', label: 'Light reset / went dark' }, { a: 'other', label: 'Something else' }, { a: 'skip', label: 'Not sure (skip)' }] },
];

const TYPE_OF: Record<WizardAnswer, ChannelType> = {
  dimmer: 'intensity', shutter: 'shutter', red: 'red', green: 'green', blue: 'blue', white: 'white', amber: 'amber', uv: 'uv',
  colorSteps: 'colorMacro', autoColor: 'program', strobe: 'strobe', speed: 'speed', sound: 'sound',
  pan: 'pan', tilt: 'tilt', fine: 'generic', moveSpeed: 'panTiltSpeed', gobo: 'gobo', goboSpin: 'goboRotation', focus: 'focus', prism: 'prism',
  nothing: 'unused', reset: 'control', other: 'generic', skip: 'generic',
};
const NAME_OF: Partial<Record<ChannelType, string>> = {
  intensity: 'Dimmer', shutter: 'Shutter', red: 'Red', green: 'Green', blue: 'Blue', white: 'White', amber: 'Amber', uv: 'UV',
  colorMacro: 'Colour macro', program: 'Programs', strobe: 'Strobe', speed: 'Speed', sound: 'Sound', pan: 'Pan', tilt: 'Tilt',
  panTiltSpeed: 'Move speed', gobo: 'Gobo', goboRotation: 'Gobo rotation', focus: 'Focus', prism: 'Prism', control: 'Control / reset', unused: 'Unused',
};
/** Answers that change in steps: map their ranges. */
const RANGED: ReadonlySet<WizardAnswer> = new Set(['colorSteps', 'autoColor', 'strobe', 'sound', 'gobo']);
const OPEN_TYPES: ReadonlySet<ChannelType> = new Set(['intensity', 'shutter']);
const COLOR_TYPES: ReadonlySet<ChannelType> = new Set(['red', 'green', 'blue', 'white']);

export interface WizardChannel {
  answer?: WizardAnswer;
  type?: ChannelType;
  description?: string;
  ranges?: Range[];
  fineOf?: number;
  retested?: boolean;
}

export type WizardPhase = 'channel' | 'ranges' | 'recover' | 'confirmFootprint' | 'summary' | 'stopped';

export interface WizardState {
  universe: number;
  address: number;
  /** footprint if known, else up to 32 */
  maxChannels: number;
  countKnown: boolean;
  phase: WizardPhase;
  current: number;
  /** "snapRamp" plays the pattern, "hold" keeps holdValue */
  pattern: 'snapRamp' | 'hold';
  holdValue: number;
  patternStart: number;
  channels: WizardChannel[];
  retestQueue: number[];
  /** range mapping */
  sweepStart: number;
  markers: { value: number; label: string }[];
  /** what to show the user */
  prompt: string;
  suggestedFootprint?: number;
}

export const SWEEP_STEPS = 16, SWEEP_MS = 1500;
const sweepValue = (step: number) => Math.min(255, step * 16 + (step === SWEEP_STEPS - 1 ? 15 : 8));

export class WizardSession {
  s: WizardState;
  constructor(opts: { universe: number; address?: number; channels?: number }, now = Date.now()) {
    const known = !!opts.channels && opts.channels > 0;
    this.s = {
      universe: opts.universe, address: opts.address ?? 1, maxChannels: known ? Math.min(opts.channels!, 64) : 32, countKnown: known,
      phase: 'channel', current: 0, pattern: 'snapRamp', holdValue: 0, patternStart: now,
      channels: [], retestQueue: [], sweepStart: 0, markers: [], prompt: '',
    };
    this.updatePrompt();
  }

  private ch(i: number): WizardChannel { return (this.s.channels[i] ??= {}); }
  private foundTypes() { return this.s.channels.map(c => c?.type); }

  /** Values for the light's channels (offset 0 = its start address). */
  values(now: number): number[] {
    const s = this.s;
    const out = new Array(s.maxChannels).fill(0);
    if (s.phase === 'stopped' || s.phase === 'recover' || s.phase === 'summary' || s.phase === 'confirmFootprint') return out;
    const types = this.foundTypes();
    const retesting = s.retestQueue.length > 0 || this.ch(s.current).retested;
    types.forEach((t, i) => {
      if (i === s.current || !t) return;
      if (OPEN_TYPES.has(t)) out[i] = 255;                     // dimmer / shutter held open
      else if (retesting && COLOR_TYPES.has(t)) out[i] = 255;  // re-test with the light showing white
    });
    if (!retesting) {
      // channels that did nothing so far are held open, in case one is a master dimmer
      s.channels.forEach((c, i) => { if (i !== s.current && c?.answer === 'nothing' && !c.retested) out[i] = 255; });
    }
    if (s.phase === 'ranges') {
      const step = Math.min(SWEEP_STEPS - 1, Math.floor((now - s.sweepStart) / SWEEP_MS));
      out[s.current] = sweepValue(step);
      return out;
    }
    if (s.pattern === 'hold') { out[s.current] = s.holdValue; return out; }
    // snap 0 -> full -> 0 (1 s each), then a 5 s ramp up, repeat
    const t = ((now - s.patternStart) / 1000) % 8;
    out[s.current] = t < 1 ? 0 : t < 2 ? 255 : t < 3 ? 0 : Math.round(((t - 3) / 5) * 255);
    if (t > 7) out[s.current] = 0;   // never sit at the top for long (some lights reset at high values)
    return out;
  }

  sweepStep(now: number) { return Math.min(SWEEP_STEPS - 1, Math.floor((now - this.s.sweepStart) / SWEEP_MS)); }
  sweepDone(now: number) { return now - this.s.sweepStart >= SWEEP_STEPS * SWEEP_MS; }
  currentValue(now: number) { return this.values(now)[this.s.current] ?? 0; }

  replay(now = Date.now()) { this.s.pattern = 'snapRamp'; this.s.patternStart = now; if (this.s.phase === 'ranges') { this.s.sweepStart = now; this.s.markers = this.s.markers.slice(0, 1); } }
  hold(value: number) { this.s.pattern = 'hold'; this.s.holdValue = Math.max(0, Math.min(255, Math.round(value))); }
  stop() { this.s.phase = 'stopped'; this.s.prompt = 'Stopped. Every channel is at 0.'; }
  resume(now = Date.now()) { if (this.s.phase === 'stopped') { this.s.phase = 'channel'; this.replay(now); this.updatePrompt(); } }

  answer(a: WizardAnswer, description?: string, now = Date.now()) {
    const s = this.s;
    if (s.phase !== 'channel') return;
    const c = this.ch(s.current);
    const wasRetest = !!c.retested;
    c.answer = a; c.description = description;
    let type = TYPE_OF[a];
    if (a === 'fine') {
      const prev = this.s.channels[s.current - 1]?.type;
      if (prev === 'pan' || prev === 'tilt') { type = prev; c.fineOf = s.current - 1; }
    }
    c.type = type;
    if (a === 'reset') {
      // send 0 at once and wait for the light to come back
      s.phase = 'recover'; this.updatePrompt(); return;
    }
    if (RANGED.has(a)) {
      s.phase = 'ranges'; s.sweepStart = now; s.markers = [{ value: 0, label: a === 'strobe' ? 'Off' : a === 'sound' ? 'Off' : 'Start' }];
      this.updatePrompt(); return;
    }
    if (a === 'nothing' && wasRetest) c.type = 'unused';
    this.advance(now);
  }

  /** User pressed "Changed!" during range mapping. */
  markChange(label: string, now = Date.now()) {
    if (this.s.phase !== 'ranges') return;
    const v = sweepValue(this.sweepStep(now));
    const last = this.s.markers[this.s.markers.length - 1];
    if (last && last.value >= v) { last.label = label || last.label; return; }
    this.s.markers.push({ value: v, label: label || `Range ${this.s.markers.length + 1}` });
  }
  renameMarker(i: number, label: string) { const m = this.s.markers[i]; if (m) m.label = label; }

  finishRanges(now = Date.now()) {
    const s = this.s;
    if (s.phase !== 'ranges') return;
    const ms = [...s.markers].sort((a, b) => a.value - b.value);
    const ranges: Range[] = ms.map((m, i) => ({ from: i === 0 ? 0 : m.value, to: i + 1 < ms.length ? ms[i + 1].value - 1 : 255, label: m.label }));
    this.ch(s.current).ranges = ranges;
    s.phase = 'channel';
    this.advance(now);
  }

  lightIsBack(now = Date.now()) {
    if (this.s.phase !== 'recover') return;
    this.s.phase = 'channel';
    this.advance(now);
  }

  /** Confirm the footprint after the "I don't know" run stopped. */
  confirmFootprint(n: number) {
    this.s.maxChannels = n;
    this.s.channels = this.s.channels.slice(0, n);
    for (let i = 0; i < n; i++) this.ch(i).type ??= 'unused';
    this.s.phase = 'summary';
    this.updatePrompt();
  }

  private advance(now: number) {
    const s = this.s;
    s.pattern = 'snapRamp'; s.patternStart = now;
    // a dimmer or shutter was just found: re-test the earlier "nothing" channels with the light open
    const openFound = s.channels.some(c => c?.type && (OPEN_TYPES.has(c.type) || COLOR_TYPES.has(c.type)));
    if (s.retestQueue.length) {
      s.current = s.retestQueue.shift()!;
      this.ch(s.current).retested = true;
      this.updatePrompt(); return;
    }
    let next = s.current + 1;
    // when we were in a retest pass, continue after the furthest channel tested
    const furthest = s.channels.length - 1;
    if (next <= furthest) next = furthest + 1;
    // "I don't know" footprint: 4 dead channels in a row past the last working one ends the run
    if (!s.countKnown) {
      let lastWorking = -1;
      s.channels.forEach((c, i) => { if (c?.answer && c.answer !== 'nothing') lastWorking = i; });
      if (next - 1 - lastWorking >= 4) {
        s.suggestedFootprint = lastWorking + 1;
        if (this.queueRetests(openFound)) return;
        s.phase = 'confirmFootprint'; this.updatePrompt(); return;
      }
    }
    if (next >= s.maxChannels) {
      if (this.queueRetests(openFound)) return;
      if (!s.countKnown) { s.suggestedFootprint = s.maxChannels; s.phase = 'confirmFootprint'; this.updatePrompt(); return; }
      s.phase = 'summary'; this.updatePrompt(); return;
    }
    s.current = next;
    this.updatePrompt();
  }

  private queueRetests(openFound: boolean): boolean {
    const s = this.s;
    if (!openFound) return false;
    const limit = s.suggestedFootprint ?? s.maxChannels;
    s.retestQueue = s.channels.map((c, i) => (c?.answer === 'nothing' && !c.retested && i < limit ? i : -1)).filter(i => i >= 0);
    if (!s.retestQueue.length) return false;
    s.current = s.retestQueue.shift()!;
    this.ch(s.current).retested = true;
    s.pattern = 'snapRamp';
    this.updatePrompt();
    return true;
  }

  private updatePrompt() {
    const s = this.s, n = s.current + 1, of = s.countKnown ? ` of ${s.maxChannels}` : '';
    s.prompt =
      s.phase === 'channel' ? (this.s.channels[s.current]?.retested ? `Channel ${n}${of} again, now with the light open: what is it doing?` : `Channel ${n}${of}: what is the light doing?`)
      : s.phase === 'ranges' ? `Channel ${n}: press "Changed!" each time the light does something different.`
      : s.phase === 'recover' ? `Channel ${n} is back at 0. Wait for the light to come back, then press "Light is back".`
      : s.phase === 'confirmFootprint' ? `The last ${4} channels did nothing. Does your light use ${s.suggestedFootprint} channels? Check its menu (e.g. "7CH").`
      : s.phase === 'summary' ? 'Done. Check the summary, test it, then save the profile.'
      : 'Stopped. Every channel is at 0.';
  }

  summary(): string {
    return this.s.channels.slice(0, this.footprint()).map((c, i) => `${i + 1} ${c?.type ? (NAME_OF[c.type] ?? c.description ?? 'Unknown') : 'Unknown'}${c?.ranges ? ` (${c.ranges.length} ranges)` : ''}`).join(' · ');
  }

  footprint() { return this.s.phase === 'summary' ? this.s.maxChannels : Math.max(this.s.channels.length, this.s.suggestedFootprint ?? 0); }

  toProfile(opts: { id: string; model: string; manufacturer?: string; shape?: Physical['shape'] }): FixtureProfile {
    const channels: Record<string, ChannelDef> = {};
    const order: string[] = [];
    const used = new Map<string, number>();
    const names: string[] = [];
    const n = this.footprint();
    for (let i = 0; i < n; i++) {
      const c = this.s.channels[i] ?? {};
      const type: ChannelType = c.type ?? 'unused';
      let base = c.fineOf !== undefined ? `${names[c.fineOf]} fine` : type === 'generic' && c.description ? c.description : (NAME_OF[type] ?? 'Channel');
      if (type === 'unused' || (type === 'generic' && !c.description)) base = `${base} ${i + 1}`;
      const k = (used.get(base) ?? 0) + 1; used.set(base, k);
      const name = k > 1 ? `${base} ${k}` : base;
      names.push(name);
      channels[name] = {
        name, type, default: type === 'shutter' ? 255 : 0, highlight: OPEN_TYPES.has(type) || COLOR_TYPES.has(type) ? 255 : undefined,
        ranges: c.ranges, locked: type === 'control' ? true : undefined,
        ...(c.fineOf !== undefined ? { fineOf: names[c.fineOf] } : {}),
      };
      order.push(name);
    }
    return {
      id: opts.id, manufacturer: opts.manufacturer || 'Unknown', model: opts.model, source: 'wizard', channels,
      modes: [{ name: `${n}ch`, channels: order }], physical: { shape: opts.shape ?? 'par', beamAngle: 25 },
      notes: 'Learned by wizard: ' + this.summary(),
    };
  }
}
