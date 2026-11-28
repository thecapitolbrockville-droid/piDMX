// Music sync (beat detection + beat clock). Pure code, no Node or browser APIs, so the same
// detector runs in the engine's audio thread (Pi microphone / line-in) and in a PC browser.
//
// How it works, in plain words:
//  1. BeatDetector listens to the bass (kick drum) part of the sound, 100 times a second.
//     A sudden jump in bass energy is an "onset" (a hit).
//  2. Every half second it looks at the last 8 seconds of hits and finds the most regular
//     spacing between them: that spacing is the tempo (BPM).
//  3. BeatClock is a metronome. It ticks at that tempo and gently nudges itself onto the
//     real hits, so the lights land on the beat even when a hit is missed or extra.

export interface DetectorOptions {
  /** 0-1, how easily a sound counts as a hit. Default 0.5. */
  sensitivity?: number;
  minBpm?: number;
  maxBpm?: number;
}

export interface DetectorOutput {
  /** ms timestamps of hits found in this chunk. */
  onsets: number[];
}

const ENV_RATE = 100;            // novelty samples per second (10 ms hops)
const HISTORY_S = 8;             // seconds of history used for the tempo

export class BeatDetector {
  bpm = 0;
  confidence = 0;
  /** 0-1 sound level (RMS, smoothed). */
  level = 0;
  /** true when there has been no real sound for a while. */
  silent = true;

  private hop: number;
  private lp1 = 0; private lp2 = 0; private a: number;
  private acc = 0; private accFull = 0; private n = 0;
  private prevLog = 0;
  private bassMax = 0;
  private novelty: Float32Array;
  private nIdx = 0; private nFilled = 0;
  private sinceTempo = 0;
  private lastOnset = -1e12;
  private recentPeak = 0;
  private silentFor = 0;
  private pendingBpm = 0;
  private sens: number; private minBpm: number; private maxBpm: number;
  /** a small look-back so a hit is reported at its peak, not one hop late */
  private prevNov = 0; private prevNovT = 0; private prev2Nov = 0;

  constructor(readonly sampleRate: number, opts: DetectorOptions = {}) {
    this.hop = Math.max(1, Math.round(sampleRate / ENV_RATE));
    // two one-pole low-pass filters at ~150 Hz: keeps the kick drum and bass
    this.a = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
    this.novelty = new Float32Array(ENV_RATE * HISTORY_S);
    this.sens = clamp(opts.sensitivity ?? 0.5, 0, 1);
    this.minBpm = opts.minBpm ?? 70;
    this.maxBpm = opts.maxBpm ?? 180;
  }

  configure(opts: DetectorOptions) {
    if (opts.sensitivity !== undefined) this.sens = clamp(opts.sensitivity, 0, 1);
    if (opts.minBpm) this.minBpm = opts.minBpm;
    if (opts.maxBpm) this.maxBpm = opts.maxBpm;
  }

  /**
   * Feed sound. samples: -1..1 floats (or Int16 values, scaled automatically).
   * endTime: ms timestamp of the LAST sample in this chunk.
   */
  push(samples: ArrayLike<number>, endTime: number, int16 = false): DetectorOutput {
    const onsets: number[] = [];
    const scale = int16 ? 1 / 32768 : 1;
    const len = samples.length;
    const msPerSample = 1000 / this.sampleRate;
    for (let i = 0; i < len; i++) {
      const x = samples[i] * scale;
      this.lp1 += this.a * (x - this.lp1);
      this.lp2 += this.a * (this.lp1 - this.lp2);
      this.acc += this.lp2 * this.lp2;
      this.accFull += x * x;
      if (++this.n >= this.hop) {
        const t = endTime - (len - 1 - i) * msPerSample;
        const hit = this.frame(this.acc / this.n, this.accFull / this.n, t);
        if (hit !== null) onsets.push(hit);
        this.acc = 0; this.accFull = 0; this.n = 0;
      }
    }
    return { onsets };
  }

  private frame(bass: number, full: number, t: number): number | null {
    const rms = Math.sqrt(full);
    this.level += (Math.min(1, rms * 4) - this.level) * 0.1;
    if (rms < 0.004) this.silentFor += 1 / ENV_RATE; else this.silentFor = 0;
    this.silent = this.silentFor > 2;

    // novelty = how much the (log) bass energy jumped since the last hop
    // the floor (a few % of the loudest recent bass) stops quiet sounds between kicks counting as big jumps
    this.bassMax = Math.max(bass, this.bassMax * 0.9995);
    const lg = Math.log10(1e-7 + this.bassMax * 0.03 + bass);
    const nov = Math.max(0, lg - this.prevLog);
    this.prevLog = this.prevLog + (lg - this.prevLog) * 0.6;    // light smoothing so a sustained note isn't a hit every hop
    this.novelty[this.nIdx] = nov;
    this.nIdx = (this.nIdx + 1) % this.novelty.length;
    if (this.nFilled < this.novelty.length) this.nFilled++;

    if (++this.sinceTempo >= ENV_RATE / 2) { this.sinceTempo = 0; this.estimateTempo(); }

    // peak picking with an adaptive threshold: the previous hop is a hit if it was a local maximum
    // and clearly above the recent average
    let result: number | null = null;
    const p = this.prevNov;
    this.recentPeak = Math.max(this.recentPeak * 0.995, p);
    const mean = this.meanNovelty(150);
    const k = 1.4 + (1 - this.sens) * 2.2;
    const minGap = (60_000 / this.maxBpm) * 0.6;
    if (!this.silent && p > this.prev2Nov && p >= nov && p > mean * k && p > this.recentPeak * 0.25 && p > 0.05 && this.prevNovT - this.lastOnset > minGap) {
      this.lastOnset = this.prevNovT;
      result = this.prevNovT;
    }
    this.prev2Nov = p; this.prevNov = nov; this.prevNovT = t;
    return result;
  }

  private meanNovelty(count: number) {
    const n = Math.min(count, this.nFilled);
    if (!n) return 0;
    let s = 0;
    for (let i = 1; i <= n; i++) s += this.novelty[(this.nIdx - i + this.novelty.length) % this.novelty.length];
    return s / n;
  }

  /** Autocorrelation of the novelty curve: the lag with the strongest repeat is the beat period. */
  private estimateTempo() {
    const N = this.nFilled;
    if (N < ENV_RATE * 3 || this.silent) { if (this.silent) this.confidence *= 0.8; return; }
    const L = this.novelty.length;
    const start = (this.nIdx - N + L) % L;
    const x = new Float32Array(N);
    let mean = 0;
    for (let i = 0; i < N; i++) { x[i] = this.novelty[(start + i) % L]; mean += x[i]; }
    mean /= N;
    for (let i = 0; i < N; i++) x[i] -= mean;
    const minLag = Math.floor((60 * ENV_RATE) / this.maxBpm);
    const maxLag = Math.ceil((60 * ENV_RATE) / this.minBpm);
    let e0 = 0;
    for (let i = 0; i < N; i++) e0 += x[i] * x[i];
    if (e0 <= 0) return;
    const acf = new Float32Array(maxLag + 2);
    for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
      let s = 0;
      for (let i = lag; i < N; i++) s += x[i] * x[i - lag];
      acf[lag] = s / (N - lag);
    }
    let best = -1, bestScore = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (acf[lag] < acf[lag - 1] || acf[lag] < acf[lag + 1]) continue;
      // prefer tempos near 120 BPM a little (people dance there), and reward a strong double-length repeat
      const bpm = (60 * ENV_RATE) / lag;
      const w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
      const dbl = 2 * lag <= maxLag * 2 ? autocorrAt(x, 2 * lag) : 0;
      const score = (acf[lag] + 0.5 * Math.max(0, dbl)) * w;
      if (score > bestScore) { bestScore = score; best = lag; }
    }
    if (best < 0) return;
    // parabolic interpolation for a fractional lag
    const y0 = acf[best - 1], y1 = acf[best], y2 = acf[best + 1];
    const d = y0 - 2 * y1 + y2;
    const frac = d !== 0 ? clamp(0.5 * (y0 - y2) / d, -0.5, 0.5) : 0;
    const bpm = (60 * ENV_RATE) / (best + frac);
    const conf = clamp((y1 / (e0 / N)) * 1.5, 0, 1);
    // accept quickly when close to the current tempo, otherwise need two estimates that agree
    if (this.bpm && Math.abs(bpm - this.bpm) / this.bpm < 0.04) this.bpm += (bpm - this.bpm) * 0.3;
    else if (this.pendingBpm && Math.abs(bpm - this.pendingBpm) / this.pendingBpm < 0.04) { this.bpm = bpm; this.pendingBpm = 0; }
    else if (!this.bpm) this.bpm = bpm;
    else this.pendingBpm = bpm;
    this.confidence += (conf - this.confidence) * 0.4;
  }
}

function autocorrAt(x: Float32Array, lag: number) {
  if (lag >= x.length) return 0;
  let s = 0;
  for (let i = lag; i < x.length; i++) s += x[i] * x[i - lag];
  return s / (x.length - lag);
}

// ---------------------------------------------------------------------------

export interface ClockOptions {
  /** 'hold' stops beats when the music goes quiet; 'freewheel' keeps the last tempo. */
  whenSilent?: 'hold' | 'freewheel';
  /** ms: fire beats this much early. */
  offset?: number;
}

/**
 * A metronome that follows the music. Feed it a tempo and hits (from a detector) or taps;
 * call tick(now) every frame and it returns the beats that just happened.
 */
export class BeatClock {
  bpm = 0;
  beats = 0;
  lastBeat = 0;
  /** ms epoch of the next beat (before offset). 0 = not running. */
  next = 0;
  private taps: number[] = [];
  private lastHit = 0;
  silent = false;

  constructor(public opts: ClockOptions = {}) {}

  get period() { return this.bpm > 0 ? 60_000 / this.bpm : 0; }
  get running() { return this.next > 0 && this.bpm > 0; }

  /** Set the tempo from the detector (or a typed BPM). */
  setTempo(bpm: number, now: number) {
    if (!(bpm > 20 && bpm < 400)) return;
    this.bpm = bpm;
    if (!this.next) this.next = (this.lastHit && now - this.lastHit < 2000 ? this.lastHit : now) + this.period;
  }

  /** A hit from the detector at time t. Pulls the clock's phase toward it (a soft phase lock). */
  hit(t: number) {
    this.lastHit = t;
    if (!this.running) return;
    const P = this.period;
    // nearest beat to the hit, counting the last beat and the next one
    let err = t - this.next;
    if (Math.abs(t - (this.next - P)) < Math.abs(err)) err = t - (this.next - P);
    if (Math.abs(err) < P * 0.2) this.next += err * 0.25;
  }

  /** Tap tempo: 2+ taps set the BPM, every tap puts the beat right there. */
  tap(now: number) {
    this.taps = this.taps.filter(x => now - x < 3000);
    this.taps.push(now);
    this.taps = this.taps.slice(-6);
    if (this.taps.length >= 2) {
      const iv = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
      if (iv > 150 && iv < 2000) this.bpm = 60_000 / iv;
    }
    if (this.bpm > 0) { this.next = now; }
  }

  /** Make "now" a beat (resync / downbeat). */
  resync(now: number) { if (this.bpm > 0) this.next = now; }

  scale(f: number) {
    if (!this.bpm) return;
    const b = this.bpm * f;
    if (b < 30 || b > 360) return;
    this.bpm = b;
  }

  stop() { this.next = 0; this.taps = []; }

  /** Call every frame. Returns beat times (ms) that happened since the last call. */
  tick(now: number): number[] {
    if (!this.running) return [];
    if (this.silent && this.opts.whenSilent !== 'freewheel') {
      // hold: keep the phase moving but don't fire
      while (this.next <= now) this.next += this.period;
      return [];
    }
    const out: number[] = [];
    const early = this.opts.offset ?? 0;
    // if we fell far behind (e.g. the computer slept) skip ahead instead of firing a burst
    if (now - (this.next - early) > this.period * 4) this.next = now + early;
    while (this.next - early <= now) {
      out.push(this.next - early);
      this.lastBeat = this.next - early;
      this.beats++;
      this.next += this.period;
    }
    return out;
  }
}

/** The brightness factor for "pulse on the beat": 1 right on the beat, falling to 1 - depth. */
export function pulseFactor(now: number, lastBeat: number, depth: number, decayMs: number) {
  if (!lastBeat || depth <= 0) return 1;
  const dt = Math.max(0, now - lastBeat);
  const k = Math.exp(-dt / Math.max(20, decayMs));
  return 1 - depth + depth * k;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
