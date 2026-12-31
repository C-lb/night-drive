// What Esc brings up: that the drive is paused, the way back, and the keys.

import { element } from './dom.js';

const keysOf = trip => [
  ['Throttle and brake', 'W S or up, down'], ['Steer', 'A D or left, right'], ['Indicate', 'Q E'], ['FSD on or off', 'F'], ['Camera', 'C'], ...(trip ? [['Hold the time of day', 'T']] : []), ['Back to the lane', 'R'],
  ['Play or pause music', 'Space'], ['Previous, next track', 'Comma, full stop'], ['Mute the car', 'M'], ['Hide the display', 'H'],
];

export function createPauseScreen(root, { onResume, onLeave, trip = false }) {
  const resume = element('button', { type: 'button', class: 'press primary', title: 'Go on driving (Esc)', onclick: onResume }, 'Resume');
  const leave = element('button', { type: 'button', class: 'press', title: 'Back to the start screen', onclick: onLeave }, 'Change settings');
  const screen = element('section', { class: 'screen sheet', role: 'dialog', 'aria-labelledby': 'paused', hidden: true },
    element('h2', { id: 'paused' }, 'Paused'), element('div', { class: 'row' }, resume, leave),
    element('dl', { class: 'keys' }, ...keysOf(trip).flatMap(([what, keys]) => [element('dt', {}, what), element('dd', {}, keys)])));
  root.append(screen);
  return {
    show() { screen.hidden = false; resume.focus(); },
    hide() { screen.hidden = true; },
  };
}
