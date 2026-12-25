// Curt's axe-throwing venue, from his patch sheet (stage-builder/venue-dmx-patch.md, 2026-11-27).
// Used as the starting show the first time the engine runs.

import { colorToChannelValues } from './color.js';
import { defaultGameConfig, emptyGameConfig } from './game.js';
import { ProfileRegistry } from './profiles.js';
import type { FixtureProfile, Group, MusicSettings, PatchedFixture, ScheduleSettings, Scene, SceneValue, Show } from './types.js';

export const WALL_LIGHT_PROFILE: FixtureProfile = {
  id: 'venue-wall-light-12led-8ch',
  manufacturer: 'Generic',
  model: '12 LED wall light 8ch (order to confirm)',
  source: 'custom',
  channels: {
    Dimmer: { name: 'Dimmer', type: 'intensity', default: 0, highlight: 255 },
    Red: { name: 'Red', type: 'red', default: 0, highlight: 255 },
    Green: { name: 'Green', type: 'green', default: 0, highlight: 255 },
    Blue: { name: 'Blue', type: 'blue', default: 0, highlight: 255 },
    'Ch 5': { name: 'Ch 5', type: 'generic', default: 0 },
    'Ch 6': { name: 'Ch 6', type: 'generic', default: 0 },
    Strobe: { name: 'Strobe', type: 'strobe', default: 0, ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 255, label: 'Flash slow to fast' }] },
    'Ch 8': { name: 'Ch 8', type: 'generic', default: 0 },
  },
  modes: [{ name: '8ch', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Ch 5', 'Ch 6', 'Strobe', 'Ch 8'] }],
  physical: { shape: 'par', beamAngle: 30 },
  notes: 'Curt\'s Obey 70 uses ch 1, 5, 6, 7, 8 on these, with flash on ch 7. Channels 2-6 and 8 are guesses: confirm with Channel test or the "What is this light?" wizard.',
};

/** The party light in the reception ceiling. Channel chart from the Open Fixture Library (chauvet-dj/kinta-x, 2 channel mode). */
export const KINTA_PROFILE: FixtureProfile = {
  id: 'venue-chauvet-kinta-x',
  manufacturer: 'Chauvet DJ',
  model: 'Kinta X (check the label: X or FX)',
  source: 'custom',
  channels: {
    Mode: { name: 'Mode', type: 'program', default: 0, highlight: 60, ranges: [{ from: 0, to: 14, label: 'Off' }, { from: 15, to: 100, label: 'LEDs on' }, { from: 101, to: 255, label: 'Auto program' }] },
    Rotation: { name: 'Rotation', type: 'goboRotation', default: 0, ranges: [{ from: 0, to: 85, label: 'Counter-clockwise, slow to fast' }, { from: 86, to: 170, label: 'Clockwise, slow to fast' }, { from: 171, to: 255, label: 'Bounce, slow to fast' }] },
  },
  modes: [{ name: '2ch', channels: ['Mode', 'Rotation'] }],
  physical: { shape: 'other', beamAngle: 60 },
  notes: 'Assumed Kinta X in 2-channel mode. If the label says something else, import that model and re-patch.',
};

const fx = (id: string, name: string, address: number, profileId = 'generic-rgb', mode = '4ch', notes?: string): PatchedFixture =>
  ({ id, name, profileId, mode, universe: 1, address, notes });

export function venueFixtures(): PatchedFixture[] {
  const list: PatchedFixture[] = [];
  for (let n = 1; n <= 8; n++) {
    const base = 1 + 32 * (n - 1);
    list.push(fx(`lane${n}-seat`, `Lane ${n} RGB Seating`, base));
    list.push(fx(`lane${n}-lane`, `Lane ${n} RGB Lane`, base + 8));
    list.push(fx(`lane${n}-uv`, `Lane ${n} UV / White`, base + 16, 'generic-rgb', '4ch', 'Assumed 4ch Dimmer/R/G/B like the others. Confirm what each channel does.'));
  }
  list.push(fx('ceiling', 'Ceiling RGB', 289, 'generic-rgb', '4ch', '8 heads over reception share this address.'));
  list.push(fx('party', 'Party light', 305, KINTA_PROFILE.id, '2ch', 'Chauvet Kinta, assumed Kinta X in 2-channel mode.'));
  list.push(fx('wall-desk', 'Wall desk', 340, WALL_LIGHT_PROFILE.id, '8ch', 'Group D on the Obey. Two lights each side of the TV share this address.'));
  list.push(fx('wall-lights', 'Wall lights', 353, WALL_LIGHT_PROFILE.id, '8ch', '10 lights on top of the brick wall share this address.'));
  return list;
}

function colorScene(reg: ProfileRegistry, fixtures: PatchedFixture[], ids: string[], color: string, dimmer = 1): SceneValue[] {
  const out: SceneValue[] = [];
  for (const id of ids) {
    const f = fixtures.find(x => x.id === id);
    const p = f && reg.get(f.profileId);
    const m = p?.modes.find(x => x.name === f!.mode);
    if (!f || !p || !m) continue;
    const chans = m.channels.filter((c): c is string => !!c).map(n => ({ name: n, type: p.channels[n]?.type ?? 'generic' as const }));
    const vals = colorToChannelValues(color, chans);
    for (const c of chans) {
      if (c.type === 'intensity') out.push({ fixtureId: id, channel: c.name, value: Math.round(255 * dimmer) });
      else if (c.name in vals) out.push({ fixtureId: id, channel: c.name, value: vals[c.name] });
    }
  }
  return out;
}

export function venueShow(): Show {
  const fixtures = venueFixtures();
  const reg = new ProfileRegistry([WALL_LIGHT_PROFILE, KINTA_PROFILE]);
  const lanes = [1, 2, 3, 4, 5, 6, 7, 8];
  const ids = (suffix: string, which = lanes) => which.map(n => `lane${n}-${suffix}`);
  const groups: Group[] = [
    { id: 'g-lane-lights', name: 'Lane lights (targets)', fixtureIds: ids('lane'), color: '#ffb347' },
    { id: 'g-seating', name: 'Seating', fixtureIds: ids('seat'), color: '#ff6b5a' },
    { id: 'g-uv', name: 'UV / White', fixtureIds: ids('uv'), color: '#9b7bff' },
    { id: 'g-left', name: 'Lanes 1-4', fixtureIds: [...ids('seat', [1, 2, 3, 4]), ...ids('lane', [1, 2, 3, 4]), ...ids('uv', [1, 2, 3, 4])], color: '#5cc8ff' },
    { id: 'g-right', name: 'Lanes 5-8', fixtureIds: [...ids('seat', [5, 6, 7, 8]), ...ids('lane', [5, 6, 7, 8]), ...ids('uv', [5, 6, 7, 8])], color: '#6fd49a' },
    { id: 'g-reception', name: 'Reception', fixtureIds: ['ceiling', 'wall-desk'], color: '#ffd9a0' },
    { id: 'g-wall', name: 'Wall lights', fixtureIds: ['wall-lights'], color: '#c070ff' },
    ...lanes.map(n => ({ id: `g-lane${n}`, name: `Lane ${n}`, fixtureIds: [`lane${n}-seat`, `lane${n}-lane`, `lane${n}-uv`] })),
  ];
  const everything = fixtures.filter(f => f.id !== 'party').map(f => f.id);
  const scene = (id: string, name: string, values: SceneValue[], color: string, extra: Partial<Scene> = {}): Scene =>
    ({ id, name, values, fadeIn: 2, fadeOut: 2, mode: 'exclusive', bank: 'look', color, ...extra });
  const scenes: Scene[] = [
    scene('s-house', 'House (warm)', colorScene(reg, fixtures, everything, '#ffd9a0', 0.85), '#ffd9a0'),
    scene('s-lanes-white', 'Lanes bright', [
      ...colorScene(reg, fixtures, ids('lane'), '#ffffff', 1),
      ...colorScene(reg, fixtures, ids('seat'), '#ffb070', 0.4),
      ...colorScene(reg, fixtures, ['ceiling', 'wall-desk', 'wall-lights'], '#ffd9a0', 0.6),
    ], '#ffffff'),
    scene('s-blue', 'Blue night', colorScene(reg, fixtures, everything, '#1f4dff', 0.9), '#1f4dff'),
    scene('s-red', 'Red', colorScene(reg, fixtures, everything, '#ff1a10', 0.9), '#ff3020'),
    scene('s-party', 'Party', [
      ...colorScene(reg, fixtures, ids('lane', [1, 3, 5, 7]), '#ff00c8'),
      ...colorScene(reg, fixtures, ids('lane', [2, 4, 6, 8]), '#00e0ff'),
      ...colorScene(reg, fixtures, ids('seat'), '#7a00ff', 0.7),
      ...colorScene(reg, fixtures, ids('uv'), '#5a00ff', 1),
      ...colorScene(reg, fixtures, ['wall-lights', 'wall-desk', 'ceiling'], '#ff00c8', 0.8),
      { fixtureId: 'party', channel: 'Mode', value: 255 }, { fixtureId: 'party', channel: 'Rotation', value: 120 },
    ], '#ff00c8', { fadeIn: 0.5, fadeOut: 0.5 }),
    ...lanes.map(n => scene(`s-celebrate-${n}`, `Lane ${n} bullseye`, colorScene(reg, fixtures, [`lane${n}-lane`, `lane${n}-seat`], '#00ff40', 1), '#00ff40',
      { mode: 'flash', bank: undefined, fadeIn: 0, fadeOut: 0 })),
  ];
  return {
    format: 'pidmx-show', version: 1, name: 'Axe venue',
    profiles: [WALL_LIGHT_PROFILE, KINTA_PROFILE],
    universes: [{ id: 1, name: 'Universe 1', outputs: [{ type: 'sim' }], enabled: true }],
    fixtures, groups, scenes,
    chases: [{ id: 'c-rainbow', name: 'Rainbow lanes', direction: 'forward', color: '#ffb347',
      steps: ['s-red', 's-party', 's-blue'].map(sceneId => ({ sceneId, hold: 2, fade: 1 })) },
      // steps on the music beat (one step per bar of 4 beats)
      { id: 'c-beat', name: 'Party to the beat', direction: 'forward', color: '#ff00c8', sync: 'beat', beatsPerStep: 4,
        steps: ['s-party', 's-blue', 's-red', 's-party'].map(sceneId => ({ sceneId, hold: 2, fade: 0.15 })) }],
    cueLists: [{ id: 'q-evening', name: 'Evening', color: '#ffb347', cues: [
      { id: 'q1', name: 'Doors open', sceneId: 's-house', fade: 3 },
      { id: 'q2', name: 'Game time', sceneId: 's-lanes-white', fade: 2, note: 'When everyone is at their lane' },
      { id: 'q3', name: 'Party', sceneId: 's-party', fade: 1 },
      { id: 'q4', name: 'Blue cool-down', sceneId: 's-blue', fade: 4 },
      { id: 'q5', name: 'Closing', sceneId: 's-house', fade: 5, note: 'Last call' },
      { id: 'q6', name: 'Lights out', fade: 10 },
    ] }],
    phone: {
      pages: [
        { name: 'Looks', pads: [...scenes.slice(0, 5).map(s => ({ sceneId: s.id })), { chaseId: 'c-rainbow' }, { chaseId: 'c-beat' }, { cueListId: 'q-evening' }],
          faders: [{ master: true }, { groupId: 'g-lane-lights' }, { groupId: 'g-seating' }, { groupId: 'g-reception' }, { groupId: 'g-wall' }] },
        { name: 'Bullseye', pads: lanes.map(n => ({ sceneId: `s-celebrate-${n}` })), faders: [{ master: true }] },
      ],
      liveGroups: ['g-lane-lights', 'g-seating', 'g-uv', 'g-reception', 'g-wall', ...lanes.map(n => `g-lane${n}`)],
    },
    game: defaultGameConfig({ fixtures }),
    settings: { fps: 40, defaultFade: 2 },
    // Open / Closed / Party, and a starting schedule that is OFF until the hours are confirmed
    modes: [
      { id: 'm-open', name: 'Open', color: '#ffd9a0', scenes: ['s-lanes-white'], chases: [], clearOthers: true, master: 1, music: 'off' },
      { id: 'm-party', name: 'Party', color: '#ff00c8', scenes: [], chases: ['c-beat'], clearOthers: true, master: 1, music: 'on' },
      { id: 'm-closed', name: 'Closed', color: '#555b66', scenes: [], chases: [], clearOthers: true, music: 'off' },
    ],
    schedule: { ...defaultSchedule(), events: [
      { id: 'e-open', modeId: 'm-open', days: [0, 1, 2, 3, 4, 5, 6], time: '11:00', enabled: true },
      { id: 'e-party', modeId: 'm-party', days: [5, 6], time: '20:00', enabled: true },
      { id: 'e-close', modeId: 'm-closed', days: [0, 1, 2, 3, 4, 5, 6], time: '23:30', enabled: true },
    ] },
    music: { ...defaultMusic(), pulseGroups: ['g-lane-lights'] },
  };
}

export function defaultMusic(): MusicSettings {
  return { device: 'default', sensitivity: 0.5, minBpm: 70, maxBpm: 180, whenSilent: 'hold', offset: 0, pulseGroups: [], pulseDepth: 0.6, pulseDecay: 180 };
}

export function defaultSchedule(): ScheduleSettings {
  return { enabled: false, timezone: 'America/Toronto', events: [], skipDates: [] };
}

export function emptyShow(name = 'New show'): Show {
  return {
    modes: [], schedule: defaultSchedule(), music: defaultMusic(),
    format: 'pidmx-show', version: 1, name, profiles: [],
    universes: [{ id: 1, name: 'Universe 1', outputs: [{ type: 'sim' }], enabled: true }],
    fixtures: [], groups: [], scenes: [], chases: [], cueLists: [],
    phone: { pages: [{ name: 'Page 1', pads: [], faders: [{ master: true }] }], liveGroups: [] },
    game: emptyGameConfig(),
    settings: { fps: 40, defaultFade: 2 },
  };
}
