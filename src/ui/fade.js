// Takes the picture to black for a moment, under the interface, while the car is put somewhere else.

import { element } from './dom.js';

export function createFade(root) {
  const cover = element('div', { class: 'fade', 'aria-hidden': 'true' });
  root.prepend(cover);
  return { get shown() { return cover.hasAttribute('data-shown'); }, out() { cover.toggleAttribute('data-shown', true); }, in() { cover.toggleAttribute('data-shown', false); } };
}
