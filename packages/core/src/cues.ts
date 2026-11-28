// Cue lists: GO / BACK through a planned sequence of looks (walk-in, game time, party, closing...).
// Each cue points at a scene. GO crossfades from the current cue's look to the next one over the
// next cue's fade time. A cue with "follow" fires the next GO by itself, so a list can run on its own.
// These functions change a LiveState in place and return true when something changed.

import type { CueList, LiveState, RunningCueList, Show } from './types.js';

const lists = (show: Show) => show.cueLists ?? [];
const running = (live: LiveState) => (live.cueLists ??= []);
export const findRunning = (live: LiveState, id: string) => (live.cueLists ?? []).find(c => c.id === id);

function start(live: LiveState, list: CueList, rc: RunningCueList | undefined, index: number, fade: number, now: number): RunningCueList {
  const prev = rc && !rc.released ? rc.index : -1;
  const next: RunningCueList = { id: list.id, index, prev, started: now, fade: Math.max(0, fade), seq: ++live.seqCounter };
  live.cueLists = [...running(live).filter(c => c.id !== list.id), next];
  return next;
}

/** GO: the next cue (or the first one if the list isn't running). */
export function cueGo(show: Show, live: LiveState, id: string, now: number): boolean {
  const list = lists(show).find(l => l.id === id);
  if (!list?.cues.length) return false;
  const rc = findRunning(live, id);
  let next = !rc || rc.released ? 0 : rc.index + 1;
  if (next >= list.cues.length) { if (!list.loop) return false; next = 0; }
  start(live, list, rc, next, list.cues[next].fade, now);
  return true;
}

/** BACK: the previous cue, quickly (at most 1 second). */
export function cueBack(show: Show, live: LiveState, id: string, now: number): boolean {
  const list = lists(show).find(l => l.id === id);
  const rc = findRunning(live, id);
  if (!list?.cues.length || !rc || rc.released || rc.index <= 0) return false;
  start(live, list, rc, rc.index - 1, Math.min(list.cues[rc.index - 1].fade, 1), now);
  return true;
}

/** Jump straight to a cue, using that cue's fade time. */
export function cueGoto(show: Show, live: LiveState, id: string, index: number, now: number): boolean {
  const list = lists(show).find(l => l.id === id);
  if (!list || index < 0 || index >= list.cues.length) return false;
  start(live, list, findRunning(live, id), index, list.cues[index].fade, now);
  return true;
}

/** Release: fade this list's look out (over `fade` seconds, default the current cue's fade) and stop it. */
export function cueRelease(show: Show, live: LiveState, id: string, now: number, fade?: number): boolean {
  const rc = findRunning(live, id);
  if (!rc || rc.released) return false;
  const list = lists(show).find(l => l.id === id);
  const f = fade ?? list?.cues[rc.index]?.fade ?? 2;
  live.cueLists = running(live).map(c => (c.id === id ? { ...c, prev: c.index, started: now, fade: Math.max(0, f), released: true } : c));
  return true;
}

/** Called every frame: fires the GO for cues with an auto-follow, and drops lists whose release has finished. */
export function cueTick(show: Show, live: LiveState, now: number): boolean {
  if (!live.cueLists?.length) return false;
  let changed = false;
  for (const rc of [...live.cueLists]) {
    const list = lists(show).find(l => l.id === rc.id);
    const done = now - rc.started >= rc.fade * 1000;
    if (!list || (rc.released && done)) { live.cueLists = live.cueLists.filter(c => c !== rc); changed = true; continue; }
    const cue = list.cues[rc.index];
    if (!rc.released && cue?.follow !== undefined && now - rc.started >= (rc.fade + Math.max(0, cue.follow)) * 1000) {
      if (rc.index + 1 < list.cues.length || list.loop) changed = cueGo(show, live, rc.id, now) || changed;
    }
  }
  return changed;
}

/** For screens: the cue now on and the cue GO will run next. */
export function cueStatus(show: Show, live: LiveState | null | undefined, id: string, now = Date.now()) {
  const list = lists(show).find(l => l.id === id);
  const rc = live ? findRunning(live, id) : undefined;
  const on = rc && !rc.released ? rc.index : -1;
  const nextIndex = !list?.cues.length ? -1 : on < 0 ? 0 : on + 1 < list.cues.length ? on + 1 : list.loop ? 0 : -1;
  const progress = rc ? (rc.fade > 0 ? Math.min(1, (now - rc.started) / (rc.fade * 1000)) : 1) : 0;
  const cue = list && on >= 0 ? list.cues[on] : undefined;
  const followIn = cue?.follow !== undefined && rc && nextIndex >= 0 ? Math.max(0, (rc.fade + cue.follow) - (now - rc.started) / 1000) : undefined;
  return { list, running: !!rc && !rc.released, index: on, current: cue, nextIndex, next: list && nextIndex >= 0 ? list.cues[nextIndex] : undefined, progress, followIn };
}
