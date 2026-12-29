// Small helpers for building the interface. Text always goes in as text, never as
// HTML, since titles come from outside.

// element('button', {type: 'button', onclick: fn}, 'Open', icon). Children are nodes or strings.
export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (typeof value === 'boolean') node.toggleAttribute(name, value);
    else node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

// From the Feather set, drawn with 2 pixel lines on a 24 pixel square.
const ICONS = {
  play: 'M5 3l14 9-14 9z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  previous: 'M19 20 9 12l10-8zM5 19V5',
  next: 'M5 4l10 8-10 8zM19 5v14',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  left: 'M19 12H5M12 19l-7-7 7-7',
  right: 'M5 12h14M12 5l7 7-7 7',
  turnLeft: 'M9 14 4 9l5-5M20 20v-7a4 4 0 0 0-4-4H4',
  turnRight: 'M15 14l5-5-5-5M4 20v-7a4 4 0 0 1 4-4h12',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
};
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const node = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
  for (const [key, value] of Object.entries({ class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' })) node.setAttribute(key, value);
  path.setAttribute('d', ICONS[name]);
  node.append(path);
  return node;
}

// A function that puts a value somewhere, but only when it is a new one.
export function onChange(put) {
  let last;
  return value => {
    if (value === last) return;
    last = value;
    put(value);
  };
}
