// WebSocket protocol between the engine and every client (setup PC, phone, 3D view).
// The engine is the single source of truth: clients send commands, the engine applies them
// and broadcasts the new state to everyone.

import type { LiveGroupOverride, LiveState, MusicSource, OutputStatus, Show } from './types.js';
import type { WizardAnswer, WizardState } from './wizard.js';
import type { GameEvent } from './game.js';
import type { BoardCommand } from './boards.js';

/** 'game' = a scoring or booking system: it may only send game events. */
export type ClientRole = 'setup' | 'play' | 'viz' | 'game';

export type ShowKey = 'name' | 'profiles' | 'universes' | 'fixtures' | 'groups' | 'scenes' | 'chases' | 'cueLists' | 'phone' | 'stage' | 'game' | 'settings' | 'modes' | 'schedule' | 'music' | 'boards';

export type Command =
  | { op: 'scene.toggle'; id: string }
  | { op: 'scene.on'; id: string }
  | { op: 'scene.off'; id: string }
  | { op: 'scene.flash'; id: string; down: boolean }
  | { op: 'scenes.clear' }
  | { op: 'chase.toggle'; id: string }
  | { op: 'chase.tap'; id: string }
  | { op: 'chase.speed'; id: string; speed: number }
  | { op: 'cue.go'; id: string }
  | { op: 'cue.back'; id: string }
  | { op: 'cue.goto'; id: string; index: number }
  | { op: 'cue.release'; id: string }
  | { op: 'console.level'; kind: 'fixture' | 'group'; id: string; value: number }
  | { op: 'console.color'; kind: 'fixture' | 'group'; id: string; color: string }
  | { op: 'console.flash'; kind: 'fixture' | 'group'; id: string; down: boolean }
  | { op: 'console.solo'; kind?: 'fixture' | 'group'; id?: string }
  | { op: 'console.clear' }
  | { op: 'console.record'; name: string; color?: string }
  | { op: 'master'; value: number }
  | { op: 'group.level'; id: string; value: number }
  | { op: 'group.override'; id: string; value: LiveGroupOverride | null }
  | { op: 'overrides.clear' }
  | { op: 'blackout'; on: boolean }
  | { op: 'flashAll'; on: boolean }
  | { op: 'game.event'; event: GameEvent }
  | { op: 'game.clear'; lane?: number }
  // music sync (phone can use these)
  | { op: 'music.set'; on?: boolean; source?: MusicSource; pulse?: boolean; bpm?: number }
  | { op: 'music.tap' }
  | { op: 'music.resync' }
  | { op: 'music.scale'; factor: number }
  /** a browser listening with its microphone sends what it hears: hits as "ms ago", its tempo and level */
  | { op: 'music.feed'; onsetsAgo?: number[]; bpm?: number; confidence?: number; level?: number; silent?: boolean }
  // modes and schedule (phone can switch modes and hold / resume the schedule)
  // custom boards (phones may use all of these except board.record)
  | BoardCommand
  | { op: 'mode.apply'; id: string }
  | { op: 'schedule.hold'; on: boolean }
  | { op: 'schedule.resume' }
  // setup only below
  | { op: 'programmer.set'; fixtureIds: string[]; values: Record<string, number> }
  | { op: 'programmer.clear'; fixtureIds?: string[] }
  | { op: 'programmer.record'; sceneId?: string; name: string; color?: string; fadeIn?: number; fadeOut?: number; mode?: 'toggle' | 'flash' | 'exclusive'; bank?: string; merge?: boolean }
  | { op: 'highlight'; fixtureIds: string[] }
  | { op: 'raw.set'; universe: number; channel: number; value: number }
  | { op: 'raw.clear'; universe?: number }
  | { op: 'show.set'; key: ShowKey; value: unknown }
  | { op: 'show.replace'; show: Show }
  | { op: 'show.reset'; template: 'venue' | 'empty' }
  /** Check a show file against this venue before loading it (returns a ShowCheck). */
  | { op: 'show.check'; show: Show; keepOutputs?: boolean }
  /** Load a show file, keeping this venue's outputs and (optionally) its addresses. */
  | { op: 'show.import'; show: Show; keepOutputs?: boolean; keepPatch?: boolean }
  /** Planning mode: every output goes to the simulator, so a show can be programmed with no lights connected. */
  | { op: 'plan.set'; on: boolean }
  | { op: 'output.restart' }
  | { op: 'wizard.start'; universe: number; address?: number; channels?: number }
  | { op: 'wizard.answer'; answer: WizardAnswer; description?: string }
  | { op: 'wizard.mark'; label: string }
  | { op: 'wizard.renameMarker'; index: number; label: string }
  | { op: 'wizard.finishRanges' }
  | { op: 'wizard.lightBack' }
  | { op: 'wizard.replay' }
  | { op: 'wizard.hold'; value: number }
  | { op: 'wizard.footprint'; channels: number }
  | { op: 'wizard.stop' }
  | { op: 'wizard.resume' }
  | { op: 'wizard.save'; model: string; manufacturer?: string; shape?: string }
  | { op: 'wizard.cancel' }
  | { op: 'update.check' }
  | { op: 'update.download' }
  | { op: 'update.install'; when: 'now' | 'idle' }
  | { op: 'update.cancel' }
  | { op: 'update.rollback' }
  | { op: 'update.settings'; feed?: string; autoCheck?: boolean; autoInstall?: boolean }
  | { op: 'ofl.fetch'; key: string }
  | { op: 'library.search'; query: string }
  | { op: 'music.devices' };

export type ClientMessage =
  | { t: 'hello'; role: ClientRole; pin?: string; key?: string; dmx?: boolean; fps?: number }
  | { t: 'event'; id?: number; event: GameEvent | GameEvent[] }
  | { t: 'cmd'; id?: number; cmd: Command }
  | { t: 'ping'; ts: number };

/** What the updater is doing (shown on the Updates screen). */
export interface UpdateStatus {
  /** false when piDMX was started from source (npm start), so it can check but not install */
  managed: boolean;
  feed: string;
  autoCheck: boolean;
  /** Install by itself once the lights have been idle for a while */
  autoInstall: boolean;
  state: 'idle' | 'checking' | 'downloading' | 'ready' | 'waiting-idle' | 'installing' | 'error';
  lastCheck?: number;
  latest?: { version: string; date?: string; notes?: string };
  /** 0-1 while downloading */
  progress?: number;
  message?: string;
  /** the version this one replaced, if an update can be undone */
  previous?: string;
  /** set right after an update was rolled back because the new version failed to start */
  rolledBack?: string;
}

export interface EngineInfo {
  version: string;
  update?: UpdateStatus;
  host: string;
  uptime: number;
  fps: number;
  outputs: OutputStatus[];
  dataDir: string;
  /** Planning mode is on: nothing is sent to real lights, the 3D view shows the show. */
  planning?: boolean;
  serialPorts?: { path: string; manufacturer?: string; vendorId?: string; productId?: string }[];
  /** engine clock as ms epoch, so screens can show the schedule's "now" */
  now?: number;
  /** the time zone the engine computer itself is set to */
  systemTimeZone?: string;
}

export type ServerMessage =
  | { t: 'welcome'; role: ClientRole; needPin: boolean; ok: boolean; info: EngineInfo }
  | { t: 'show'; show: Show }
  | { t: 'live'; live: LiveState; now: number }
  | { t: 'dmx'; u: number; data: string /* base64 of 512 bytes */ }
  | { t: 'info'; info: EngineInfo }
  | { t: 'wizard'; wizard: (WizardState & { summary: string; value: number; sweepStep: number }) | null }
  | { t: 'ack'; id?: number; ok: boolean; error?: string; result?: unknown }
  | { t: 'pong'; ts: number; now: number }
  | { t: 'toast'; message: string }
  | { t: 'gameEvent'; entry: GameLogEntry }
  | { t: 'gameLog'; log: GameLogEntry[] };

/** One line of the event log on the setup screen. */
export interface GameLogEntry {
  at: number;
  event: GameEvent;
  /** What piDMX did, in plain words. Empty = no rule matched. */
  did: string[];
  /** Set when the event was refused or ignored. */
  note?: string;
}

export const SETUP_ONLY: ReadonlySet<Command['op']> = new Set([
  'programmer.set', 'programmer.clear', 'programmer.record', 'console.record', 'board.record', 'highlight', 'raw.set', 'raw.clear', 'show.set', 'show.replace', 'show.reset', 'show.check', 'show.import', 'plan.set',
  'output.restart', 'update.check', 'update.download', 'update.install', 'update.cancel', 'update.rollback', 'update.settings', 'wizard.start', 'wizard.save', 'wizard.cancel', 'wizard.footprint', 'wizard.renameMarker', 'ofl.fetch', 'library.search', 'game.event', 'music.devices',
]);
/** The phone may answer the wizard (spec 4.4, "answer from phone") but nothing else in setup. */
export const WIZARD_PHONE_OPS: ReadonlySet<Command['op']> = new Set(['wizard.answer', 'wizard.mark', 'wizard.finishRanges', 'wizard.lightBack', 'wizard.replay', 'wizard.hold', 'wizard.stop', 'wizard.resume']);

export function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
export function unb64(str: string): Uint8Array {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
