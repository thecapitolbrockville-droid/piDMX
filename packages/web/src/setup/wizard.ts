// "What is this light?" wizard screen (spec 4.4). The engine plays the test patterns;
// this screen shows the question and sends the answers.

import { ANSWER_GROUPS, SWEEP_STEPS, type WizardAnswer } from '@pidmx/core';
import type { WizardView } from '../client.js';
import { h, toast } from '../ui.js';
import { field } from './patch.js';
import { client, refresh, run, show } from './state.js';

let safetyOk = false;

export function wizardTab(): Node {
  const w = client.wizard;
  if (!w) return startScreen();
  return h('div', { class: 'col', style: 'max-width:980px' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'What is this light?'),
      h('button', { class: 'stop', id: 'wizStop', onclick: () => client.fire({ op: 'wizard.stop' }) }, 'STOP / BLACKOUT (Space)'),
      h('button', { onclick: () => { if (confirm('Cancel the wizard? Answers so far are lost.')) client.fire({ op: 'wizard.cancel' }); } }, 'Cancel')),
    h('div', { class: 'card col', id: 'wizBody' }, body(w)));
}

function startScreen(): Node {
  const s = show();
  const universe = h('select', null, s.universes.map(u => h('option', { value: u.id }, u.name)));
  const address = h('input', { type: 'number', min: 1, max: 512, value: 1, style: 'width:90px' });
  const count = h('input', { type: 'number', min: 1, max: 64, placeholder: "I don't know", style: 'width:140px' });
  return h('div', { class: 'col', style: 'max-width:760px' },
    h('h2', null, 'What is this light?'),
    h('p', null, 'For lights with no manual. piDMX changes one channel at a time and asks what you see. Your answers become a new fixture profile.'),
    h('div', { class: 'card col' }, h('b', null, 'Before you start'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: safetyOk, onchange: (e: Event) => { safetyOk = (e.target as HTMLInputElement).checked; refresh(); } }),
        h('span', null, 'I have turned off any fog, haze, bubble, spark or pyro machines on this DMX line. Moving lights have room to move. Nobody nearby is sensitive to flashing light.'))),
    h('div', { class: 'card col' },
      h('p', null, '1. Set the light to DMX mode at address 1 (on most lights, use the menu to choose ', h('span', { class: 'mono' }, 'd001'), ' or ', h('span', { class: 'mono' }, 'A001'), '). If it has several modes, pick the biggest one.'),
      h('p', { class: 'muted' }, 'Tip: unplug the other lights, or set them to a different address, so only this light reacts.'),
      field('2. Universe', universe), field('Light\'s address', address), field('3. How many channels?', count),
      h('div', { class: 'row end' }, h('button', { class: 'primary', disabled: !safetyOk, onclick: () => run(client.cmd({ op: 'wizard.start', universe: Number(universe.value), address: Number(address.value) || 1, channels: Number(count.value) || undefined })) }, 'Start'))),
    h('p', { class: 'muted' }, 'During the test you can answer from your phone too: it shows the answer buttons while the wizard runs.'));
}

function body(w: NonNullable<WizardView>): Node[] {
  const nodes: Node[] = [h('p', { style: 'font-size:18px' }, w.prompt)];
  if (w.phase === 'channel') {
    nodes.push(
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Value now'), h('span', { class: 'bigval', id: 'wizVal' }, String(w.value)),
        h('span', { class: 'grow' }),
        h('button', { onclick: () => client.fire({ op: 'wizard.replay' }) }, 'Replay'),
        h('label', { class: 'row' }, 'Hold at', h('input', { type: 'range', min: 0, max: 255, value: w.pattern === 'hold' ? w.holdValue : 128, oninput: (e: Event) => client.fire({ op: 'wizard.hold', value: Number((e.target as HTMLInputElement).value) }) }))),
      ...ANSWER_GROUPS.map(g => h('div', null, h('h3', null, g.group), h('div', { class: 'wizard-answers' }, g.answers.map(a => h('button', { onclick: () => answer(a.a) }, a.label))))));
  } else if (w.phase === 'ranges') {
    const label = h('input', { placeholder: 'What does it do now? e.g. "Red", "Colour jump"', class: 'grow' });
    nodes.push(
      h('div', { class: 'row' }, h('span', { class: 'muted', id: 'wizStep' }, `Step ${w.sweepStep + 1} of ${SWEEP_STEPS}, value`), h('span', { class: 'bigval', id: 'wizVal' }, String(w.value))),
      h('div', { class: 'row' }, label, h('button', { class: 'primary', onclick: () => { client.fire({ op: 'wizard.mark', label: label.value }); label.value = ''; } }, 'Changed!')),
      h('div', { class: 'col' }, w.markers.map((m, i) => h('div', { class: 'row' }, h('span', { class: 'mono', style: 'width:50px' }, String(m.value)),
        h('input', { value: m.label, onchange: (e: Event) => client.fire({ op: 'wizard.renameMarker', index: i, label: (e.target as HTMLInputElement).value }) })))),
      h('div', { class: 'row end' }, h('button', { onclick: () => client.fire({ op: 'wizard.replay' }) }, 'Start the sweep again'), h('button', { class: 'primary', onclick: () => client.fire({ op: 'wizard.finishRanges' }) }, 'Done with this channel')));
  } else if (w.phase === 'recover') {
    nodes.push(h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: () => client.fire({ op: 'wizard.lightBack' }) }, 'Light is back')));
  } else if (w.phase === 'confirmFootprint') {
    const n = h('input', { type: 'number', min: 1, max: 64, value: w.suggestedFootprint ?? w.channels.length, style: 'width:90px' });
    nodes.push(h('div', { class: 'row' }, 'Channels:', n, h('button', { class: 'primary', onclick: () => client.fire({ op: 'wizard.footprint', channels: Number(n.value) }) }, 'Confirm')));
  } else if (w.phase === 'stopped') {
    nodes.push(h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: () => client.fire({ op: 'wizard.resume' }) }, 'Carry on')));
  } else if (w.phase === 'summary') {
    const model = h('input', { placeholder: 'e.g. Old blue par, 7ch' });
    const maker = h('input', { placeholder: 'If known' });
    const shape = h('select', null, ['par', 'wash', 'bar', 'spot', 'strobe', 'scanner', 'other'].map(s => h('option', { value: s }, s)));
    nodes.push(h('p', { class: 'mono' }, w.summary),
      field('Name', model), field('Manufacturer', maker), field('3D shape', shape),
      h('div', { class: 'row end' }, h('button', { class: 'primary', onclick: async () => {
        const p = await run(client.cmd({ op: 'wizard.save', model: model.value || 'Learned light', manufacturer: maker.value, shape: shape.value }), 'Saved. Find it in Fixtures, tagged "learned by wizard".');
        if (p) { location.hash = '#fixtures'; refresh(); }
      } }, 'Save profile')));
  }
  if (w.channels.length) nodes.push(h('details', null, h('summary', { class: 'muted' }, 'Answers so far'), h('p', { class: 'mono' }, w.summary)));
  return nodes;
}

function answer(a: WizardAnswer) {
  if (a === 'other') {
    const d = prompt('Describe what the light does on this channel:');
    if (d === null) return;
    return client.fire({ op: 'wizard.answer', answer: a, description: d });
  }
  client.fire({ op: 'wizard.answer', answer: a });
}

/** Called on every wizard update: redraw only when the question changes, else just the value readout. */
let lastKey = '';
export function updateWizard(root: HTMLElement) {
  const w = client.wizard;
  const key = w ? `${w.phase}|${w.current}|${w.markers.length}|${w.channels.length}|${w.pattern}` : 'none';
  if (key !== lastKey) { lastKey = key; refresh(); return; }
  const v = root.querySelector('#wizVal'); if (v && w) v.textContent = String(w.value);
  const st = root.querySelector('#wizStep'); if (st && w) st.textContent = `Step ${w.sweepStep + 1} of ${SWEEP_STEPS}, value`;
}

document.addEventListener('keydown', e => {
  if (e.code === 'Space' && client.wizard && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
    e.preventDefault(); client.fire({ op: 'wizard.stop' }); toast('Stopped: every channel at 0');
  }
});
