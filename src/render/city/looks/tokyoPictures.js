// Tokyo's own drawings: fronts of buildings (as in facades.js) and shops (interiors.js).

import { css, grey, shade } from '../paint.js';

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

// A sash window with a thin dark frame. `film` is how often a pane is papered over from inside.
function sash(p, x, y, w, h, panes, frame) {
  p.paint(x - 0.012, y - 0.012, w + 0.024, h + 0.024, grey(84));
  p.pane(x, y, w, h);
  for (let n = 0; n <= panes; n++) p.solid(x + w * n / panes - 0.007, y, 0.014, h, frame);
  for (const at of [y, y + h - 0.012]) p.solid(x, at, w, 0.012, frame);
  p.fade(x, y, w, 0.035, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)');
  // What rain has washed down from the sill, most at its ends
  for (let n = 0; n < 11; n++) { const at = n < 2 ? n * 0.97 : p.stain(n); p.fade(x + at * w, y + h + 0.012, 0.01 + p.stain(n + 20) * 0.028, 0.1 + p.stain(n + 40) * 0.24, `rgba(44,40,34,${0.14 + p.stain(n + 60) * 0.3})`, 'rgba(44,40,34,0)'); }
}

export const faces = {
  // Narrow buildings of small tenants: a band of windows from side to side, tiles below
  zakkyo: Object.assign((p, rng) => {
    const frame = pick(rng, [grey(64), grey(176), css(0x5a4a3c)]);
    sash(p, 0.03, 0.2, 0.94, 0.46, 3, frame);
    p.solid(0.03, 0.31, 0.94, 0.01, frame);
    const film = rng();
    if (film < 0.42) { // letters and paper stuck on the glass
      const colour = pick(rng, [0xc8402c, 0x2c62b0, 0xe0b030, 0xe8e6dc, 0x2f8a5a]);
      for (let n = 0; n < 3; n++) if (rng() < 0.7) { p.solid(0.06 + n * 0.313, 0.38, 0.24, 0.2, css(colour)); p.paint(0.09 + n * 0.313, 0.43, 0.18, 0.035, css(0xf4f0e4)); p.paint(0.09 + n * 0.313, 0.5, 0.12, 0.025, css(0xf4f0e4)); }
    } else if (film < 0.55) p.solid(0.03, 0.2, 0.94, 0.46, css(0xb9bcb8));
    p.paint(0, 0.68, 1, 0.025, grey(232));
    p.fade(0, 0.705, 1, 0.05, 'rgba(0,0,0,.4)', 'rgba(0,0,0,0)');
  }, { tiled: true }),

  // The same with one big window and a thin upright of another colour
  tiled: Object.assign((p, rng) => {
    p.paint(0, 0, 0.07, 1, grey(150)); p.paint(0.93, 0, 0.07, 1, grey(150));
    sash(p, 0.12, 0.17, 0.76, 0.55, 2, grey(70));
    if (rng() < 0.3) { p.solid(0.12, 0.17, 0.38, 0.55, css(pick(rng, [0xd8d4c4, 0x9fb0b8, 0xc8b89a]))); }
    p.solid(0.12, 0.6, 0.76, 0.012, grey(70));
  }, { tiled: true }),

  // Flats: a balcony all the way along, with sliding doors behind it
  mansion: Object.assign((p, rng) => {
    p.paint(0, 0.04, 1, 0.92, grey(78));
    p.fade(0, 0.04, 1, 0.22, grey(26), grey(84));
    p.pane(0.1, 0.14, 0.52, 0.6);
    p.solid(0.352, 0.14, 0.016, 0.6, grey(196)); p.solid(0.1, 0.14, 0.52, 0.014, grey(196));
    if (rng() < 0.6) { p.paint(0.72, 0.42, 0.16, 0.15, grey(206)); p.paint(0.735, 0.44, 0.09, 0.11, grey(60)); } // the unit outside
    if (rng() < 0.4) for (let n = 0; n < 5; n++) p.solid(0.16 + n * 0.08, 0.27, 0.06, 0.2 + rng() * 0.12, css(pick(rng, [0xd8dce0, 0x8aa0b8, 0xb86a5a, 0xd8c890]))); // washing
    p.solid(0.955, 0.04, 0.03, 0.62, grey(226)); // the board between two flats
    const bars = rng() < 0.3;
    if (bars) for (let n = 0; n < 24; n++) p.solid(n / 24, 0.62, 0.012, 0.34, grey(168)); else { p.solid(0, 0.62, 1, 0.34, grey(222)); p.fade(0, 0.62, 1, 0.34, 'rgba(0,0,0,0)', 'rgba(60,54,44,.28)'); }
    p.solid(0, 0.6, 1, 0.028, grey(238));
    p.paint(0, 0.96, 1, 0.04, grey(184));
  }, { tiled: true }),

  // A house: siding, and small windows with a box for the rain shutters
  house(p, rng) {
    for (let y = 0; y < 1; y += 0.052) { p.paint(0, y, 1, 0.006, grey(150)); p.paint(0, y + 0.006, 1, 0.004, grey(216)); }
    const wide = rng() < 0.6;
    if (wide) { sash(p, 0.14, 0.22, 0.52, 0.42, 2, grey(190)); p.solid(0.68, 0.2, 0.14, 0.46, grey(176)); p.paint(0.68, 0.2, 0.006, 0.46, grey(110)); } else { sash(p, 0.34, 0.26, 0.26, 0.26, 2, grey(190)); for (let n = 0; n < 8; n++) p.solid(0.33 + n * 0.04, 0.25, 0.006, 0.28, grey(150)); }
    if (rng() < 0.4) { p.solid(0.08, 0.56, 0.8, 0.02, grey(120)); for (let n = 0; n < 17; n++) p.solid(0.08 + n * 0.049, 0.56, 0.01, 0.22, grey(130)); }
  },

  // Cheap flats: a walk along the outside with doors on to it
  aparto(p, rng) {
    p.paint(0, 0.05, 1, 0.9, grey(150));
    p.fade(0, 0.05, 1, 0.24, grey(56), grey(150));
    p.paint(0.1, 0.18, 0.27, 0.76, css(pick(rng, [0x8a9a8c, 0xa89a80, 0x7f8c9a]))); p.paint(0.33, 0.55, 0.02, 0.04, grey(60));
    sash(p, 0.5, 0.3, 0.3, 0.24, 2, grey(180));
    for (let n = 0; n < 7; n++) p.solid(0.5 + n * 0.048, 0.29, 0.007, 0.26, grey(170));
    p.paint(0.9, 0.24, 0.05, 0.1, css(0xfff2d0));
    for (let n = 0; n < 16; n++) p.solid(n / 16, 0.66, 0.012, 0.3, grey(110));
    p.solid(0, 0.64, 1, 0.022, grey(120)); p.solid(0, 0.95, 1, 0.05, grey(140));
  },

  // Shops of several floors behind plain glass
  glazed: Object.assign(p => {
    p.pane(0, 0.02, 1, 0.86);
    p.solid(0, 0.88, 1, 0.12, grey(214));
    p.solid(0, 0, 0.012, 1, grey(200)); p.solid(0.5, 0, 0.008, 0.88, grey(150));
  }, { clean: true }),
};

const wall = (p, colour) => { p.box(0, 0, 1, 1, colour); p.box(0, 0.8, 1, 0.2, shade(colour, 0.6)); };
const counter = (p, colour, top, y = 0.72) => { p.box(0, y, 1, 1 - y, colour); p.box(0, y - 0.025, 1, 0.03, top); };
const menus = (p, y, n, papers = [0xf4e8c4, 0xf0dca0, 0xf4f0e0]) => { for (let k = 0; k < n; k++) { const x = 0.03 + k * 0.94 / n; p.box(x, y, 0.62 / n, 0.17, p.any(papers)); p.writing(x + 0.12 / n, y + 0.015, 0.32 / n, 4, css(p.any([0x1c1814, 0x1c1814, 0xb02418])), 0.036); } };
const BOTTLES = [0x2a5a3a, 0x6a3a1c, 0xe8e4d4, 0x3a5a8a, 0x8a2a1c, 0xd8d0b8];

export const shopBacks = {
  ramen(p) { wall(p, 0xc89868); p.box(0, 0.05, 1, 0.05, 0x8a1c12); menus(p, 0.12, 12); p.box(0, 0.36, 1, 0.26, 0xb8bcbc); for (let n = 0; n < 5; n++) { p.disc(0.14 + n * 0.18, 0.56, 0.06, 0x8a9094, 0.05); p.disc(0.14 + n * 0.18, 0.46, 0.07, 'rgba(255,255,255,.22)', 0.07); } p.box(0, 0.62, 1, 0.03, 0x5a3420); },
  izakaya(p) { wall(p, 0x8a5a34); for (let x = 0; x < 1; x += 0.11) p.box(x, 0, 0.004, 0.8, 0x4a2c18); menus(p, 0.08, 14); p.shelves(0.04, 0.3, 0.92, 0.3, 2, { colours: BOTTLES, size: 0.032, mixed: 0.8, wood: 0x5a3820 }); p.box(0, 0.63, 1, 0.03, 0xb07a48); for (const x of [0.2, 0.55, 0.85]) p.disc(x, 0.05, 0.035, 0xff7a38, 0.045); },
  flowers(p) { wall(p, 0xb8c4a8); for (let n = 0; n < 220; n++) p.disc(p.rng(), 0.08 + p.rng() * 0.62, 0.012 + p.rng() * 0.02, p.any([0xe85a7a, 0xf0c040, 0xf4f0f0, 0xb060c0, 0x4a8a3c, 0x3a6a34, 0x5a9a48, 0xe87a3a])); },
  drugstore(p) { wall(p, 0xf4f8f4); p.shelves(0.01, 0.16, 0.98, 0.6, 7, { colours: [0xf4f4f0, 0xe8489a, 0x38a0d8, 0xf0d030, 0x58b058, 0xe85030, 0xf8f8f4], size: 0.022, mixed: 0.3, wood: 0xe0e4e0 }); p.box(0, 0.03, 1, 0.1, 0xf0d020); p.writing(0.04, 0.05, 0.9, 2, '#c8201c', 0.036); },
  arcade(p) { wall(p, 0x3a2a5a); for (let x = 0; x < 5; x++) for (let y = 0; y < 2; y++) { p.box(0.015 + x * 0.197, 0.06 + y * 0.36, 0.182, 0.34, p.any([0xf04a9a, 0x38b8e8, 0xf0c838, 0xa060e8])); p.box(0.03 + x * 0.197, 0.1 + y * 0.36, 0.152, 0.2, 0xfff4fc); for (let k = 0; k < 9; k++) p.disc(0.045 + x * 0.197 + p.rng() * 0.12, 0.29 + y * 0.36 - p.rng() * 0.05, 0.018, p.any([0xf0a0c0, 0x90c8f0, 0xf4e090, 0xb8e0a0, 0xd8b090])); } },
  konbini(p) { wall(p, 0xf8fcfc); p.box(0, 0.04, 1, 0.05, 0xffffff); p.shelves(0, 0.14, 0.42, 0.62, 5, { size: 0.02, mixed: 0.1, wood: 0xe4f0f4, colours: [0x3a9a4a, 0xf4f4f0, 0xd84030, 0x3868b8, 0xf0d060, 0x9a5a2c] }); for (let n = 1; n < 4; n++) p.box(n * 0.105, 0.12, 0.006, 0.64, 0xb8c4c8); p.shelves(0.46, 0.2, 0.52, 0.56, 6, { size: 0.026, mixed: 0.22, wood: 0xe8e8e4 }); p.box(0.46, 0.1, 0.52, 0.07, 0xe87830); p.writing(0.5, 0.115, 0.44, 1, '#fff', 0.06); },
  cafe(p) { wall(p, 0x7a4c30); p.box(0, 0.5, 1, 0.3, 0x4a2c1c); p.shelves(0.52, 0.12, 0.42, 0.3, 3, { colours: [0xf0e8d8, 0xc8d8dc, 0xb87848, 0x8a3a24], size: 0.04, mixed: 0.7, wood: 0x5a3420 }); p.box(0.08, 0.14, 0.32, 0.24, 0xe8d8a8); p.box(0.1, 0.16, 0.28, 0.2, 0x5a7a6a); for (const x of [0.2, 0.5, 0.8]) { p.box(x - 0.003, 0, 0.006, 0.06, 0x2a1a10); p.disc(x, 0.08, 0.055, 0xffc070, 0.03); } },
};
export const shopFronts = {
  ramen(p) { counter(p, 0x8a5230, 0xd8b07c, 0.7); for (let x = 0.1; x < 0.95; x += 0.16) { p.disc(x, 0.67, 0.036, 0xf0ece0, 0.022); p.disc(x, 0.83, 0.05, 0xb02a1c, 0.016); p.line([[x, 0.84], [x, 0.99]], 0x8a8e90, 0.012); } },
  izakaya(p) { counter(p, 0x5a3420, 0xb88450, 0.74); for (let x = 0.08; x < 0.96; x += 0.11) p.box(x, 0.6 + p.rng() * 0.03, 0.026, 0.12, p.any(BOTTLES)); for (const x of [0.2, 0.5, 0.8]) p.box(x - 0.07, 0.86, 0.14, 0.14, p.any([0xc8a020, 0xb02a1c])); },
  flowers(p) { for (let r = 0; r < 3; r++) for (let n = 0; n < 8; n++) { const x = 0.06 + n * 0.125 + (r % 2) * 0.03, y = 0.6 + r * 0.14, c = p.any([0xe85a7a, 0xf0c040, 0xf4f0f0, 0xb060c0, 0xe87a3a, 0xf0a0b8]); p.box(x - 0.035, y + 0.03, 0.07, 0.12, p.any([0x8a9498, 0x5a6a70, 0xc8c4b8])); for (let k = 0; k < 16; k++) p.disc(x + (p.rng() - 0.5) * 0.11, y - p.rng() * 0.11, 0.013, k % 3 ? shade(c, 0.7 + p.rng() * 0.4) : 0x4a7a3c); } },
  drugstore(p) { for (let n = 0; n < 4; n++) { const x = 0.02 + n * 0.25; p.shelves(x, 0.56, 0.22, 0.42, 4, { size: 0.026, mixed: 0.2, wood: 0xf0f0ec, colours: [0xf0d030, 0xe8489a, 0x38a0d8, 0x58b058, 0xf4f4f0, 0xe85030] }); p.box(x + 0.02, 0.46, 0.18, 0.08, 0xf8e020); p.writing(x + 0.03, 0.475, 0.15, 1, '#d01818', 0.07); } },
  arcade(p) { for (const x of [0.02, 0.52]) { p.box(x, 0.24, 0.42, 0.76, p.any([0xf04a9a, 0x38b8e8])); p.box(x + 0.03, 0.3, 0.36, 0.38, 'rgba(255,250,255,.92)'); for (let k = 0; k < 26; k++) p.disc(x + 0.05 + p.rng() * 0.32, 0.67 - p.rng() * 0.12, 0.028, p.any([0xf0a0c0, 0x90c8f0, 0xf4e090, 0xb8e0a0, 0xd8b090])); p.line([[x + 0.2, 0.3], [x + 0.2, 0.42]], 0x808488, 0.012); p.box(x + 0.06, 0.74, 0.3, 0.05, 0xf8e060); } },
  konbini(p) { p.shelves(0.02, 0.6, 0.6, 0.36, 3, { size: 0.02, mixed: 0.8, wood: 0xe8ecec }); for (const x of [0.7, 0.84]) p.box(x, 0.14, 0.11, 0.16, p.any([0xe84a38, 0x38a0d8, 0xf0c838])); },
  cafe(p) { for (const x of [0.22, 0.72]) { p.box(x - 0.14, 0.76, 0.28, 0.025, 0xb88858); p.box(x - 0.01, 0.78, 0.02, 0.2, 0x2a2018); p.box(x - 0.24, 0.68, 0.08, 0.3, 0x8a2a24); p.box(x + 0.16, 0.68, 0.08, 0.3, 0x8a2a24); p.disc(x - 0.05, 0.74, 0.02, 0xf4f0e4, 0.014); p.disc(x + 0.05, 0.72, 0.018, 0xf0c040, 0.026); } },
};

// Painted on the road, on a square of 256
export function bicycle(ink) {
  Object.assign(ink, { strokeStyle: '#fff', lineWidth: 13, lineCap: 'round', lineJoin: 'round' });
  for (const x of [66, 190]) { ink.beginPath(); ink.arc(x, 160, 44, 0, 7); ink.stroke(); }
  for (const points of [[[66, 160], [112, 92], [168, 92], [122, 160], [66, 160]], [[122, 160], [104, 72]], [[88, 70], [120, 70]], [[190, 160], [162, 64], [190, 60]]]) { ink.beginPath(); points.forEach(([x, y], n) => (n ? ink.lineTo(x, y) : ink.moveTo(x, y))); ink.stroke(); }
}
