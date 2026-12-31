// Pictures of building fronts. Each is four bays by four floors, repeating, painted in
// pale colours for the building's own to be laid over. Alpha is 1 where there is glass:
// materials.js puts a room, a curtain or a dark reflection there.
//
// Rows of pixels run down from the top, so within a cell y = 0 is the ceiling.

import { makeRng } from '../../drive/rng.js';
import { createCanvas, css, grey, joined, layersOf, speckle } from './paint.js';

const SIZE = 1024, CELLS = 4, CELL = SIZE / CELLS;

// Draws in a cell, 0 to 1 each way.
function pen(wall, glass, cx, cy) {
  const ox = cx * CELL, oy = cy * CELL;
  const box = (ink, x, y, w, h, fill) => { ink.fillStyle = fill; ink.fillRect(ox + x * CELL, oy + y * CELL, w * CELL, h * CELL); };
  const paint = (x, y, w, h, fill) => box(wall.ink, x, y, w, h, fill);
  const fade = (x, y, w, h, from, to, sideways = false) => {
    const g = wall.ink.createLinearGradient(ox + x * CELL, oy + y * CELL, ox + (sideways ? x + w : x) * CELL, oy + (sideways ? y : y + h) * CELL);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    paint(x, y, w, h, g);
  };
  return {
    paint, fade,
    stain: n => { const v = Math.sin(n * 12.9898 + cx * 78.233 + cy * 37.719) * 43758.5453; return v - Math.floor(v); }, // the same for the same cell, without taking from its dice
    pane: (x, y, w, h) => { paint(x, y, w, h, grey(30)); box(glass.ink, x, y, w, h, '#fff'); },
    solid: (x, y, w, h, fill) => { paint(x, y, w, h, fill); box(glass.ink, x, y, w, h, '#000'); },
  };
}

// A window of panes in a metal frame, set back from the wall
function casement(p, rng, x, y, w, h, across, down, frame) {
  p.paint(x - 0.02, y - 0.02, w + 0.04, h + 0.04, grey(70));
  p.pane(x, y, w, h);
  const t = 0.014;
  for (let n = 0; n <= across; n++) p.solid(x + w * n / across - t / 2, y, t, h, frame);
  for (let n = 0; n <= down; n++) p.solid(x, y + h * (n === 1 && down === 2 ? 0.3 : n / down) - t / 2, w, t, frame);
  p.fade(x, y, w, 0.05, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)');
  p.paint(x - 0.03, y + h, w + 0.06, 0.028, grey(214)); // the sill
  p.fade(x - 0.03, y + h + 0.028, w + 0.06, 0.05, 'rgba(0,0,0,.45)', 'rgba(0,0,0,0)');
  // Rain has washed the dirt down from it.
  for (let n = 0; n < 9; n++) p.fade(x + rng() * w, y + h + 0.03, 0.008 + rng() * 0.03, 0.1 + rng() * 0.25, `rgba(45,38,28,${0.1 + rng() * 0.3})`, 'rgba(45,38,28,0)');
}

const frames = rng => [grey(168), css(0x6f8f84), css(0x8a8f96), css(0x9a7f5e), grey(200)][Math.floor(rng() * 5)];

const PAINTERS = {
  shophouse(p, rng) {
    const two = rng() < 0.4, frame = frames(rng), y = 0.2, h = 0.44;
    if (two) { casement(p, rng, 0.09, y, 0.34, h, 2, 2, frame); casement(p, rng, 0.56, y, 0.34, h, 2, 2, frame); } else casement(p, rng, 0.12, y, 0.76, h, 4, 2, frame);
    if (rng() < 0.4) p.paint(0.06, 0.12, 0.88, 0.05, grey(150)); // a concrete hood
    if (rng() < 0.3) p.solid(0.12, y, 0.19, h, css([0x7f8f88, 0x9c8a70, 0xa7a9a6][Math.floor(rng() * 3)])); // boarded up
  },
  shophouseBalcony(p, rng) {
    p.paint(0.03, 0.06, 0.94, 0.9, grey(52));
    p.fade(0.03, 0.06, 0.94, 0.3, grey(20), grey(70));
    casement(p, rng, 0.12, 0.16, 0.42, 0.5, 2, 2, frames(rng));
    p.pane(0.62, 0.16, 0.22, 0.55);
    p.solid(0.72, 0.16, 0.014, 0.55, grey(160));
    p.solid(0.03, 0.66, 0.94, 0.3, grey(196)); // the parapet
    p.fade(0.03, 0.66, 0.94, 0.3, 'rgba(0,0,0,0)', 'rgba(40,34,26,.4)');
    p.paint(0.03, 0.645, 0.94, 0.03, grey(224));
    const slots = rng() < 0.5;
    for (let n = 0; n < (slots ? 9 : 0); n++) p.paint(0.1 + n * 0.093, 0.73, 0.045, 0.15, grey(66));
    p.solid(0, 0.02, 0.045, 0.98, grey(208)); // the pier between two
  },
  caged(p, rng) {
    casement(p, rng, 0.08, 0.18, 0.84, 0.5, 4, 2, frames(rng));
    const bar = css([0x9ba29e, 0x7c857f, 0xa8a090][Math.floor(rng() * 3)]);
    if (rng() < 0.75) { // window bars
      for (let n = 0; n <= 15; n++) p.solid(0.06 + n * 0.0585, 0.16, 0.007, 0.56, bar);
      for (let n = 0; n <= 5; n++) p.solid(0.06, 0.16 + n * 0.11, 0.885, 0.007, bar);
    }
    if (rng() < 0.35) p.solid(0.08, 0.18, 0.21, 0.5, css([0x8b9a92, 0xb3a88e, 0x7a8894][Math.floor(rng() * 3)]));
  },
  flats(p, rng) {
    casement(p, rng, 0.1, 0.24, 0.46, 0.42, 3, 1, grey(188));
    casement(p, rng, 0.7, 0.24, 0.15, 0.24, 1, 1, grey(188));
    p.paint(0.635, 0, 0.012, 1, grey(120)); // a pipe
    p.paint(0.88, 0, 0.012, 1, grey(135));
  },
  bayWindow(p, rng) {
    p.fade(0.1, 0.08, 0.1, 0.8, grey(120), grey(190), true);
    p.fade(0.8, 0.08, 0.1, 0.8, grey(176), grey(96), true);
    p.paint(0.17, 0.08, 0.66, 0.8, grey(222));
    casement(p, rng, 0.2, 0.18, 0.6, 0.45, 3, 1, grey(206));
    p.paint(0.12, 0.05, 0.76, 0.035, grey(236));
    p.fade(0.12, 0.88, 0.76, 0.09, 'rgba(0,0,0,.6)', 'rgba(0,0,0,0)');
  },
  ribbon(p, rng) {
    p.pane(0, 0.2, 1, 0.48);
    for (let n = 0; n < 3; n++) p.solid(n / 3, 0.2, 0.012, 0.48, grey(150));
    p.solid(0, 0.32, 1, 0.01, grey(130));
    p.paint(0, 0.16, 1, 0.04, grey(230));
    p.paint(0, 0.68, 1, 0.03, grey(236));
    p.fade(0, 0.71, 1, 0.09, 'rgba(0,0,0,.5)', 'rgba(0,0,0,0)');
    for (let n = 0; n < 7; n++) p.fade(rng(), 0.71, 0.01 + rng() * 0.02, 0.2, 'rgba(50,44,36,.35)', 'rgba(50,44,36,0)');
  },
  grid(p, rng) {
    p.paint(0.1, 0.13, 0.8, 0.74, grey(58));
    p.fade(0.1, 0.13, 0.08, 0.74, grey(24), grey(90), true);
    p.pane(0.17, 0.2, 0.68, 0.62);
    p.solid(0.5, 0.2, 0.014, 0.62, grey(140));
    p.solid(0.17, 0.66, 0.68, 0.014, grey(140));
    p.paint(0.1, 0.87, 0.8, 0.02, grey(236));
    if (rng() < 0.2) p.solid(0.17, 0.2, 0.33, 0.46, grey(150));
  },
  curtain(p) {
    p.paint(0, 0, 1, 1, grey(70));
    p.pane(0.02, 0.05, 0.96, 0.66);
    p.solid(0, 0.71, 1, 0.29, grey(96)); // the panel over the floor's edge
    p.fade(0, 0.71, 1, 0.29, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.25)');
    for (const y of [0.04, 0.71]) p.solid(0, y, 1, 0.012, grey(176));
    p.solid(0, 0, 0.022, 1, grey(186));
  },
  fins(p) {
    p.pane(0, 0.03, 1, 0.8);
    p.solid(0, 0.83, 1, 0.17, grey(110));
    p.solid(0, 0, 0.16, 1, grey(222));
    p.fade(0.16, 0, 0.1, 1, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)', true);
    p.solid(0.58, 0, 0.014, 1, grey(150));
  },
  party(p, rng) {
    if (rng() < 0.2) casement(p, rng, 0.35, 0.3, 0.2, 0.24, 1, 1, grey(160));
    if (rng() < 0.3) p.paint(rng() * 0.7, rng() * 0.7, 0.1 + rng() * 0.2, 0.1 + rng() * 0.2, grey(150 + rng() * 70, 0.5));
    if (rng() < 0.4) p.paint(rng(), 0, 0.02, 1, grey(110));
  },
};

// Walls of small tiles, and walls of glass and metal that rain leaves clean
const TILED = ['flats', 'bayWindow', 'ribbon', 'grid'], CLEAN = ['curtain', 'fins'];

// A look's own drawing is a function like those above, with `tiled` or `clean` set on it if it is.
export function* paintFacades(look) {
  const pictures = [], painters = { ...PAINTERS, ...look.draw.faces };
  for (const name of look.faces) {
    const rng = makeRng(`facade/${name}`), wall = createCanvas(SIZE), glass = createCanvas(SIZE), { ink } = wall;
    ink.fillStyle = grey(202);
    ink.fillRect(0, 0, SIZE, SIZE);
    glass.ink.fillStyle = '#000';
    glass.ink.fillRect(0, 0, SIZE, SIZE);
    speckle(ink, rng, 0, 0, SIZE, SIZE, 26000, 1.8, [grey(180, 0.22), grey(225, 0.22), grey(150, 0.16), 'rgba(110,96,74,.14)']);
    if (TILED.includes(name) || painters[name].tiled) { // small tiles
      ink.fillStyle = grey(140, 0.3);
      for (let n = 0; n < SIZE; n += 10.6666) { ink.fillRect(0, n, SIZE, 1.2); ink.fillRect(n, 0, 1.2, SIZE); }
      for (let n = 0; n < 700; n++) { ink.fillStyle = grey(120 + rng() * 120, 0.22); ink.fillRect(Math.floor(rng() * 96) * 10.6666, Math.floor(rng() * 96) * 10.6666, 10, 10); }
    }
    for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) painters[name](pen(wall, glass, x, y), rng);
    if (!CLEAN.includes(name) && !painters[name].clean) { // damp, soot and patched plaster
      for (let n = 0; n < 60; n++) {
        const x = rng() * SIZE, y = rng() * SIZE, long = 60 + rng() * 260, wide = 4 + rng() * 22, g = ink.createLinearGradient(0, y, 0, y + long);
        g.addColorStop(0, `rgba(48,42,32,${rng() * 0.28})`);
        g.addColorStop(1, 'rgba(48,42,32,0)');
        ink.fillStyle = g;
        ink.fillRect(x, y, wide, long);
      }
    }
    pictures.push(joined(wall, glass));
    yield;
  }
  return layersOf(pictures, SIZE, { name: 'facades' });
}
