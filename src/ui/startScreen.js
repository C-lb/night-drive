// The start screen, over the moving streets: a few questions and a button. It is built
// from QUESTIONS in game/settings.js. A question with one answer is only told.

import { asked, QUESTIONS } from '../game/settings.js';
import { element } from './dom.js';

// onPlace: another kind of drive or another city was picked
export function createStartScreen(root, { choices, onStart, onPlace }) {
  const fields = asked(choices.drive).map(({ name, label, answers }) => {
    if (answers.length === 1) return element('div', { class: 'question only' }, element('span', {}, label), element('span', {}, answers[0].label));
    const options = answers.map(({ value, label: text }) => element('label', { title: `${label}: ${text}` }, element('input', { type: 'radio', name, value, checked: choices[name] === value }), element('span', {}, text)));
    return element('fieldset', { class: 'question' }, element('legend', {}, label), element('div', { class: 'answers' }, ...options));
  });
  const button = element('button', { type: 'submit', class: 'press primary', title: 'Start the drive (Enter)' }, 'Start');
  const answered = () => { const answers = new FormData(form); return Object.fromEntries(QUESTIONS.map(q => [q.name, answers.get(q.name) ?? choices[q.name]])); };
  const form = element('form', { class: 'screen sheet start', 'aria-label': 'Start', hidden: true, onsubmit: event => {
    event.preventDefault();
    onStart(answered());
  }, onchange: event => { if (['drive', 'city'].includes(event.target.name)) onPlace(answered()); } }, element('h1', {}, 'Night Drive'), ...fields, button, element('p', {}, 'Esc pauses the drive and lists the keys.'));
  root.append(form);
  return {
    // choices: what to have chosen, as it may have changed since
    show(choices) {
      for (const input of form.querySelectorAll('input')) input.checked = choices[input.name] === input.value;
      form.hidden = false;
      button.focus();
    },
    hide() { form.hidden = true; },
  };
}
