// The driving display and the music card, which come and go together, and short notes.

import { createFade } from '../game/displayState.js';
import { element, icon, onChange } from './dom.js';

const NOTE = 2.6; // seconds

// onFsd and onPause: what its two buttons do.
export function createDisplay(root, { onFsd, onPause }) {
  const fade = createFade(), driving = element('div', { class: 'driving', hidden: true }), note = element('div', { class: 'toast', role: 'status' });
  const speed = element('b'), unit = element('small'), limit = element('span', { class: 'display-limit', title: 'Speed limit' }), doing = element('span');
  const blinkers = { left: element('span', { class: 'blinker', title: 'Left indicator (Q)' }, icon('left')), right: element('span', { class: 'blinker', title: 'Right indicator (E)' }, icon('right')) };
  const turns = { left: icon('turnLeft'), right: icon('turnRight') };
  const fsd = element('button', { type: 'button', class: 'press', onclick: onFsd }), pause = element('button', { type: 'button', class: 'press', title: 'Pause the drive (Esc)', onclick: onPause }, 'Pause');
  driving.append(element('section', { class: 'display sheet', 'aria-label': 'Driving' },
    element('div', { class: 'display-speed' }, blinkers.left, speed, unit, blinkers.right, limit),
    element('div', { class: 'display-doing' }, turns.left, turns.right, doing),
    element('div', { class: 'display-buttons' }, fsd, pause)));
  root.append(driving, note);

  const show = {
    speed: onChange(v => { speed.textContent = v; }),
    unit: onChange(v => { unit.textContent = v; }),
    limit: onChange(v => { limit.textContent = v ? `Limit ${v}` : ''; }),
    doing: onChange(v => { doing.textContent = v; doing.title = v; }),
    lit: onChange(v => { for (const way of ['left', 'right']) blinkers[way].toggleAttribute('data-lit', v === way); }),
    turn: onChange(v => { for (const way of ['left', 'right']) turns[way].toggleAttribute('hidden', v !== way); }),
    fsd: onChange(v => { fsd.textContent = v ? 'FSD on' : 'FSD off'; fsd.title = v ? 'Take the wheel (F)' : 'Let the car drive (F)'; fsd.setAttribute('aria-pressed', v); }),
    faded: onChange(v => { driving.toggleAttribute('data-faded', v); document.body.toggleAttribute('data-faded', v); }),
  };
  let away = false, noteEnds = 0, now = 0;

  // A button that was clicked would keep the focus, and with it the space bar. So would the
  // link button, which gets it from the field that a click on it opened.
  let clicking = false;
  driving.addEventListener('pointerdown', () => { clicking = true; });
  driving.addEventListener('keydown', event => { if (event.key === 'Tab') clicking = false; }, true);
  driving.addEventListener('click', event => { if (event.detail > 0) event.target.closest?.('button')?.blur(); });
  driving.addEventListener('focusin', event => { if (clicking && event.relatedTarget?.matches?.('input')) event.target.closest('button')?.blur(); });

  return {
    cards: driving, // where the music card goes
    get faded() { return driving.hasAttribute('data-faded'); },
    show() { driving.hidden = false; },
    hide() { driving.hidden = true; show.faded(false); },
    // There was input.
    touch() { fade.touch(now); if (!away) show.faded(false); },
    // Out of the way until asked for again
    setAway(on) { away = on; fade.touch(now); },
    get away() { return away; },
    say(text) { note.textContent = text; note.toggleAttribute('data-shown', true); noteEnds = now + NOTE; },
    // Once a frame. shown: from displayOf(); time: seconds on the page's clock; keep: don't
    // fade, or hide, as a screen is open
    update(shown, time, keep) {
      now = time;
      if (now > noteEnds) note.toggleAttribute('data-shown', false);
      const typing = document.activeElement?.matches('input:not([type=radio])') && driving.contains(document.activeElement);
      show.faded(!fade.shown(now, keep || typing) || (away && !keep));
      if (driving.hidden || this.faded) return;
      show.speed(shown.speed); show.unit(shown.unit); show.limit(shown.limit); show.lit(shown.lit); show.fsd(shown.fsd);
      show.turn(shown.turn); show.doing(shown.next && shown.doing === 'Driving' ? shown.next : shown.doing);
    },
  };
}
