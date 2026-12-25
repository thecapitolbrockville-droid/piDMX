// piDMX data model (spec section 8). Everything the engine stores is in a Show.
// Values are stored per fixture and per channel NAME, never raw address,
// so re-patching a fixture keeps every scene working.

import type { BoardLive, BoardsConfig } from './boards.js';
import type { ActiveEffect, GameConfig } from './game.js';

export type ChannelType =
  | 'intensity' | 'red' | 'green' | 'blue' | 'white' | 'amber' | 'uv' | 'lime'
  | 'cyan' | 'magenta' | 'yellow' | 'cto'
  | 'pan' | 'tilt' | 'panTiltSpeed'
  | 'strobe' | 'shutter' | 'colorMacro' | 'colorWheel' | 'program' | 'speed' | 'sound'
  | 'gobo' | 'goboRotation' | 'focus' | 'zoom' | 'prism' | 'iris' | 'frost'
  | 'fog' | 'fan' | 'control' | 'generic' | 'unused';

export interface Range {
  from: number;
  to: number;
  label: string;
  /** Optional colour for colour wheel / macro slots, as #rrggbb. */
  color?: string;
}

export interface ChannelDef {
  name: string;
  type: ChannelType;
  /** Value when nothing controls it (0-255). */
  default?: number;
  /** Value used by Highlight / Identify. */
  highlight?: number;
  /** If set, this is the fine (16-bit low byte) half of the named coarse channel. */
  fineOf?: string;
  ranges?: Range[];
  /** Locked channels (e.g. a reset channel found by the wizard) are held at their default and never used in scenes. */
  locked?: boolean;
}

export interface ModeDef {
  name: string;
  /** Channel names in DMX order. null = unused slot (still counts towards the footprint). */
  channels: (string | null)[];
}

export type BodyShape = 'par' | 'wash' | 'spot' | 'bar' | 'strobe' | 'scanner' | 'fogger' | 'dimmer' | 'other';

export interface Physical {
  shape?: BodyShape;
  /** width, height, depth in mm */
  dimensions?: [number, number, number];
  beamAngle?: number;
  zoomRange?: [number, number];
  panRange?: number;
  tiltRange?: number;
  cells?: number;
}

export type ProfileSource = 'builtin' | 'ofl' | 'custom' | 'wizard';

export interface FixtureProfile {
  id: string;
  manufacturer: string;
  model: string;
  source: ProfileSource;
  channels: Record<string, ChannelDef>;
  modes: ModeDef[];
  physical?: Physical;
  notes?: string;
  /** OFL key such as "chauvet-dj/slimpar-64" when imported. */
  oflKey?: string;
}

export interface PatchedFixture {
  id: string;
  name: string;
  profileId: string;
  mode: string;
  universe: number;
  /** 1-512 */
  address: number;
  /** Explicit "Link to fixture" so a shared address is intentional, not a mistake. */
  linkedTo?: string;
  notes?: string;
  /** Beam softness 0 (hard spot) - 100 (full frost). Unset = guessed from the light's type. See diffusion.ts. */
  diffusion?: number;
}

export type OutputConfig =
  | { type: 'none' }
  | { type: 'sim' }
  | { type: 'enttec'; port: string }   // "auto" or e.g. /dev/ttyUSB0, COM3
  | { type: 'artnet'; host: string; portAddress: number }   // portAddress: 15-bit Net/SubNet/Universe, 0 = first
  | { type: 'sacn'; universe: number; host?: string };       // host omitted = multicast

export interface UniverseConfig {
  id: number;            // 1-based universe number inside piDMX
  name: string;
  outputs: OutputConfig[];
  enabled: boolean;
}

export interface Group {
  id: string;
  name: string;
  fixtureIds: string[];
  color?: string;
}

export interface SceneValue {
  fixtureId: string;
  channel: string;
  value: number;
}

export type SceneMode = 'toggle' | 'flash' | 'exclusive';

export interface Scene {
  id: string;
  name: string;
  values: SceneValue[];
  /** seconds */
  fadeIn: number;
  fadeOut: number;
  mode: SceneMode;
  /** Exclusive scenes turn off others in the same bank. */
  bank?: string;
  color?: string;
  icon?: string;
}

export interface ChaseStep {
  sceneId: string;
  /** seconds the step is held (ignored when the chase has a bpm) */
  hold: number;
  /** seconds of crossfade into this step */
  fade: number;
}

export interface Chase {
  id: string;
  name: string;
  steps: ChaseStep[];
  direction: 'forward' | 'reverse' | 'bounce' | 'random';
  /** If set, one step per beat. */
  bpm?: number;
  color?: string;
  /** 'beat' = step on the music beat (music sync), 'time' (default) = use hold times / bpm. */
  sync?: 'time' | 'beat';
  /** With sync 'beat': how many beats each step lasts (1, 2, 4 = one bar, 8...). */
  beatsPerStep?: number;
}

/** One step of a cue list: a look (scene) and how to get there. */
export interface Cue {
  id: string;
  name: string;
  /** The look for this cue. Empty = everything from this cue list fades out. */
  sceneId?: string;
  /** seconds to crossfade from the previous cue into this one */
  fade: number;
  /** If set, piDMX presses GO by itself this many seconds after this cue's fade ends. Unset = wait for GO. */
  follow?: number;
  /** A reminder for the operator, e.g. "when the last group is seated". */
  note?: string;
}

/** A planned sequence of looks run with GO / BACK, like a theatre lighting desk. */
export interface CueList {
  id: string;
  name: string;
  cues: Cue[];
  /** After the last cue, GO goes back to the first. */
  loop?: boolean;
  color?: string;
}

export interface PhonePad {
  sceneId?: string;
  chaseId?: string;
  /** A GO button for this cue list (with BACK and the next cue's name). */
  cueListId?: string;
}

export interface PhoneFader {
  groupId?: string;
  master?: boolean;
}

export interface PhonePage {
  name: string;
  pads: PhonePad[];
  faders: PhoneFader[];
}

export interface PhoneLayout {
  pages: PhonePage[];
  /** Show the Modes page (Open / Closed / Party...) on the phone. Default true. */
  showModes?: boolean;
  /** Show the Music page (beat, BPM, tap) on the phone. Default true. */
  showMusic?: boolean;
  /** Groups offered for live colour/intensity on the phone. */
  liveGroups: string[];
  /** Optional PIN. Stored on the Pi only. */
  pin?: string;
}

/** Music sync settings (stored in the show). Runtime state is in LiveState.music. */
export interface MusicSettings {
  /** Sound input on the engine computer: 'default' or an ALSA name such as 'plughw:1,0' (Pi), or a Windows device name. */
  device: string;
  /** 0-1: how easily a sound counts as a beat. */
  sensitivity: number;
  minBpm: number;
  maxBpm: number;
  /** When the music stops: 'hold' = stop stepping, 'freewheel' = keep going at the last tempo. */
  whenSilent: 'hold' | 'freewheel';
  /** ms: fire beats this much earlier (positive) to make up for sound/light delay. */
  offset: number;
  /** Groups that pulse on the beat when Pulse is on. Empty = every light. */
  pulseGroups: string[];
  /** 0-1: how far the lights dip between beats. */
  pulseDepth: number;
  /** ms for the lights to fall back after each beat. */
  pulseDecay: number;
}

/** A "mode" is a named look for the whole venue: Open, Closed, Party... Schedules switch between modes. */
export interface LightMode {
  id: string;
  name: string;
  color?: string;
  /** Scenes turned on. */
  scenes: string[];
  /** Chases started. */
  chases: string[];
  /** Turn off every other scene and chase first. */
  clearOthers: boolean;
  /** 0-1: set the master fader. Undefined = leave it. */
  master?: number;
  /** Turn music sync on / off, or leave it as it is. */
  music?: 'on' | 'off' | 'leave';
  /** Blackout (true) or make sure blackout is off (false, the default). */
  blackout?: boolean;
}

export interface ScheduleEvent {
  id: string;
  modeId: string;
  /** Days of the week, 0 = Sunday ... 6 = Saturday. */
  days: number[];
  /** Local time "HH:MM", 24-hour. */
  time: string;
  enabled: boolean;
}

export interface ScheduleSettings {
  /** Master switch for the schedule. */
  enabled: boolean;
  /** IANA time zone the times are in, e.g. America/Toronto. Used instead of the Pi's own clock zone. */
  timezone: string;
  events: ScheduleEvent[];
  /** Days the schedule is skipped (holidays, closed days), as YYYY-MM-DD. */
  skipDates: string[];
}

export interface ShowSettings {
  /** DMX frames per second (refresh). */
  fps: number;
  /** default fade in seconds */
  defaultFade: number;
}

export interface Show {
  format: 'pidmx-show';
  version: 1;
  name: string;
  /** Custom, wizard and imported profiles. Built-ins are always available and are not stored here. */
  profiles: FixtureProfile[];
  universes: UniverseConfig[];
  fixtures: PatchedFixture[];
  groups: Group[];
  scenes: Scene[];
  chases: Chase[];
  /** Cue lists (GO / BACK). Optional so older show files and code keep working. */
  cueLists?: CueList[];
  phone: PhoneLayout;
  /** The 3D stage layout (.pidmx-stage.json content). */
  stage?: unknown;
  /** Game-aware lighting: lanes, and what each scoring event does. */
  game: GameConfig;
  settings: ShowSettings;
  /** Stamped when the show file is downloaded: when, where from, and whether it was planned with no lights connected. */
  exportInfo?: { at: string; host?: string; engineVersion?: string; offline?: boolean };
  /** Open / Closed / Party... */
  modes: LightMode[];
  schedule: ScheduleSettings;
  music: MusicSettings;
  /** Custom boards: layouts, recordable keys, lane looks. Unset = the starting boards for this patch. */
  boards?: BoardsConfig;
}

/** Runtime state that is NOT the show itself: what is on right now. Saved so a reboot brings back the last look. */
export interface ActiveScene {
  id: string;
  /** ms epoch when it was turned on */
  on: number;
  /** ms epoch when it was released (fading out), else undefined */
  off?: number;
  /** level at the moment of release */
  offFrom?: number;
  /** activation order, for LTP */
  seq: number;
}

export interface RunningChase {
  id: string;
  started: number;
  seq: number;
  /** tap-tempo override */
  bpm?: number;
  /** 0.25-4 speed multiplier */
  speed: number;
  /** Music sync: beats counted since the chase started, the current step, and when that step began (ms). */
  beats?: number;
  beatStep?: number;
  beatAt?: number;
}

export type MusicSource = 'tap' | 'mic' | 'browser';

/** Music sync, right now. */
export interface MusicLive {
  /** Beat-synced chases and pulse follow the beat. */
  on: boolean;
  /** tap = tap tempo only; mic = the engine computer's sound input; browser = a PC browser's microphone. */
  source: MusicSource;
  bpm: number;
  /** ms epoch of the last beat. */
  lastBeat: number;
  beats: number;
  /** 0-1: how sure the detector is about the tempo. */
  confidence: number;
  /** 0-1 sound level. */
  level: number;
  /** Pulse the lights on the beat. */
  pulse: boolean;
  /** Is sound coming in? */
  listening: boolean;
  status: string;
}

export interface ModeLive {
  id: string;
  since: number;
  by: 'schedule' | 'manual' | 'startup';
}

export interface RunningCueList {
  id: string;
  /** cue now on (or fading in) */
  index: number;
  /** cue fading out, -1 = none */
  prev: number;
  /** ms epoch when the current fade began */
  started: number;
  /** seconds of the current fade */
  fade: number;
  seq: number;
  /** Release: fading out from `prev` to nothing; the list stops when that ends. */
  released?: boolean;
}

/** One fader on the control board (Console). */
export interface ConsoleFader {
  /** 0-1 */
  level: number;
  /** #rrggbb the light shows while its fader is up (default white) */
  color?: string;
}

/** The control board: faders that bring lights up on top of scenes, like the channel faders on an Obey 70. */
export interface ConsoleState {
  fixtures: Record<string, ConsoleFader>;
  groups: Record<string, ConsoleFader>;
  /** Flash buttons being held: "f:<fixtureId>" or "g:<groupId>". */
  flash: string[];
  /** Solo: only this light or group shows ("f:<id>" / "g:<id>"). */
  solo?: string;
}

export interface LiveGroupOverride {
  /** 0-1 or undefined to leave intensity alone */
  intensity?: number;
  /** #rrggbb or undefined */
  color?: string;
  /** engine strobe rate in Hz (0/undefined = off) */
  strobe?: number;
}

export interface LiveState {
  scenes: ActiveScene[];
  chases: RunningChase[];
  /** Cue lists that are running. Optional so older live.json files keep working. */
  cueLists?: RunningCueList[];
  master: number;              // 0-1
  groupLevels: Record<string, number>;   // 0-1, default 1
  blackout: boolean;
  flashAll: boolean;
  /** Control board faders, flash and solo. Optional so older live.json files keep working. */
  console?: ConsoleState;
  /** Phone live control per group, on top of running scenes. */
  groupOverrides: Record<string, LiveGroupOverride>;
  /** Setup programmer: fixtureId -> channel name -> value. Overrides everything except blackout. */
  programmer: Record<string, Record<string, number>>;
  /** Fixtures being highlighted (identify). */
  highlight: string[];
  /** Game effects playing now (bullseye flashes, held lane colours). */
  effects: ActiveEffect[];
  seqCounter: number;
  music: MusicLive;
  /** The current mode (Open, Party...) and who set it. */
  mode?: ModeLive;
  /** Hold the current mode: the schedule does nothing until released. */
  scheduleHold: boolean;
  /** Custom boards: lane sessions, party, faders. Unset until a board is used. */
  board?: BoardLive;
}

export interface OutputStatus {
  universe: number;
  type: OutputConfig['type'];
  label: string;
  ok: boolean;
  message: string;
  framesSent: number;
}
