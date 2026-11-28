// Schedules: "switch to Open at 11:00 every day, Party at 20:00 Fri and Sat, Closed at 23:00".
// Times are in the show's time zone (e.g. America/Toronto), not the Pi's own clock zone,
// because a fresh Raspberry Pi is often set to UTC or London time.

import type { LightMode, ScheduleEvent, ScheduleSettings } from './types.js';

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface LocalParts {
  /** YYYY-MM-DD */
  date: string;
  /** 0 = Sunday */
  day: number;
  /** minutes since local midnight */
  minutes: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }); }
    catch { f = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }); }
    fmtCache.set(tz, f);
  }
  return f;
}

export function validTimeZone(tz: string) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/** The local date, weekday and minute of `ms` in time zone `tz`. */
export function localParts(ms: number, tz: string): LocalParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) parts[p.type] = p.value;
  const hour = Number(parts.hour) % 24;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, day: DAY_NAMES.indexOf(parts.weekday), minutes: hour * 60 + Number(parts.minute) };
}

export function parseTime(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return -1;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : -1;
}

export function formatTime(minutes: number, twelve = true) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (!twelve) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function live(s: ScheduleSettings, modes: LightMode[]) {
  return s.events.filter(e => e.enabled && e.days.length && parseTime(e.time) >= 0 && modes.some(m => m.id === e.modeId));
}

/** Events that fire exactly at this local minute. */
export function eventsAt(s: ScheduleSettings, modes: LightMode[], p: LocalParts): ScheduleEvent[] {
  if (s.skipDates.includes(p.date)) return [];
  return live(s, modes).filter(e => e.days.includes(p.day) && parseTime(e.time) === p.minutes);
}

export interface Occurrence {
  event: ScheduleEvent;
  /** approximate ms epoch of the occurrence */
  at: number;
  day: number;
  minutes: number;
}

/** Walk day by day (back or forward) through up to `days` days and return occurrences in order. */
function walk(s: ScheduleSettings, modes: LightMode[], now: number, dir: -1 | 1, days: number): Occurrence[] {
  const tz = s.timezone;
  const today = localParts(now, tz);
  const evs = live(s, modes);
  const out: Occurrence[] = [];
  for (let d = 0; d <= days; d++) {
    // noon of that day avoids daylight-saving edges when stepping by 24 h
    const noon = now + dir * d * 86_400_000 + (12 * 60 - today.minutes) * 60_000;
    const p = localParts(noon, tz);
    if (s.skipDates.includes(p.date)) continue;
    const todays = evs.filter(e => e.days.includes(p.day)).map(e => ({ e, m: parseTime(e.time) }))
      .filter(x => d > 0 || (dir < 0 ? x.m <= today.minutes : x.m > today.minutes))
      .sort((a, b) => dir * (a.m - b.m));
    for (const x of todays) out.push({ event: x.e, day: p.day, minutes: x.m, at: noon + (x.m - 12 * 60) * 60_000 });
  }
  return out;
}

/** The last event that should have fired at or before now (looks back a week). */
export function lastOccurrence(s: ScheduleSettings, modes: LightMode[], now: number): Occurrence | null {
  return walk(s, modes, now, -1, 7)[0] ?? null;
}

/** The next event after now (looks ahead 8 days). */
export function nextOccurrence(s: ScheduleSettings, modes: LightMode[], now: number): Occurrence | null {
  return walk(s, modes, now, 1, 8)[0] ?? null;
}

export interface WeekSegment { modeId: string; from: number; to: number }

/** For the week view: for each weekday 0-6, the mode segments in minutes (ignores skip dates). */
export function weekPlan(s: ScheduleSettings, modes: LightMode[]): WeekSegment[][] {
  const evs = live(s, modes).flatMap(e => e.days.map(d => ({ day: d, m: parseTime(e.time), modeId: e.modeId }))).sort((a, b) => a.day * 1440 + a.m - (b.day * 1440 + b.m));
  const week: WeekSegment[][] = [[], [], [], [], [], [], []];
  if (!evs.length) return week;
  // the mode running at Sunday 00:00 is the last event of the week before
  let cur = evs[evs.length - 1].modeId, at = 0;
  for (const e of evs) {
    const t = e.day * 1440 + e.m;
    if (t > at) push(week, cur, at, t);
    cur = e.modeId; at = t;
  }
  push(week, cur, at, 7 * 1440);
  return week;
}

function push(week: WeekSegment[][], modeId: string, from: number, to: number) {
  for (let d = Math.floor(from / 1440); d < 7 && d * 1440 < to; d++) {
    const a = Math.max(from, d * 1440) - d * 1440, b = Math.min(to, (d + 1) * 1440) - d * 1440;
    if (b > a) week[d].push({ modeId, from: a, to: b });
  }
}

export function describeDays(days: number[]) {
  const d = [...new Set(days)].sort();
  if (d.length === 7) return 'Every day';
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '0,6') return 'Weekends';
  return d.map(x => DAY_NAMES[x]).join(', ');
}
