// What is seen through shop windows. Each kind of shop has a back wall, and a display that
// stands nearer the glass and is cut out, so that the two slide past each other as the
// car goes by. materials.js adds the side walls, floor and lamps.
//
// Pictures are 4 by 4 in the order of the look's shops, drawn from 0 to 1 each way with y down.

import { makeRng } from '../../drive/rng.js';
import { shopsOf } from './shopNames.js';
import { createCanvas, css, grey, joined, layersOf, shade } from './paint.js';

const SIZE = 2048, CELLS = 4, CELL = SIZE / CELLS;
const BRIGHT = [0xd8402c, 0xe8a828, 0x2f8a5a, 0x2c62b0, 0xe8e2d0, 0xc84a80, 0x38a8b8, 0xf0d040, 0x8a4a28, 0xf4f4f0];

function pen(sheet, n, rng) {
  const { ink } = sheet, ox = (n % CELLS) * CELL, oy = Math.floor(n / CELLS) * CELL, X = x => ox + x * CELL, Y = y => oy + y * CELL;
  const any = list => list[Math.floor(rng() * list.length)];
  const box = (x, y, w, h, colour) => { ink.fillStyle = typeof colour === 'number' ? css(colour) : colour; ink.fillRect(X(x), Y(y), w * CELL, h * CELL); };
  const disc = (x, y, r, colour, ry = r) => { ink.fillStyle = typeof colour === 'number' ? css(colour) : colour; ink.beginPath(); ink.ellipse(X(x), Y(y), r * CELL, ry * CELL, 0, 0, 7); ink.fill(); };
  const line = (points, colour, w) => {
    Object.assign(ink, { strokeStyle: typeof colour === 'number' ? css(colour) : colour, lineWidth: w * CELL, lineCap: 'round', lineJoin: 'round' });
    ink.beginPath(); points.forEach(([x, y], k) => (k ? ink.lineTo(X(x), Y(y)) : ink.moveTo(X(x), Y(y)))); ink.stroke();
  };
  // Shelves of things, each row of one sort or mixed
  const shelves = (x, y, w, h, rows, { colours = BRIGHT, size = 0.03, wood = 0x8a7a62, mixed = 0.3 } = {}) => {
    box(x, y, w, h, shade(wood, 0.45));
    const step = h / rows;
    for (let r = 0; r < rows; r++) {
      let at = x + 0.006, colour = any(colours), high = step * (0.5 + rng() * 0.3);
      while (at < x + w - size) {
        const wide = size * (0.6 + rng() * 0.7);
        if (rng() < mixed) { colour = any(colours); high = step * (0.4 + rng() * 0.42); }
        const top = y + (r + 1) * step - high - step * 0.08;
        box(at, top, wide * 0.92, high, shade(colour, 0.75 + rng() * 0.4));
        box(at, top + high * 0.3, wide * 0.92, high * 0.25, shade(any(colours), 1.1));
        at += wide;
      }
      box(x, y + (r + 1) * step - step * 0.09, w, step * 0.09, wood);
    }
  };
  // Lines that pass for writing at this size
  const writing = (x, y, w, rows, colour, gap = 0.035) => { for (let r = 0; r < rows; r++) for (let a = 0; a < w; a += 0.022) if (rng() < 0.85) box(x + a, y + r * gap, 0.015, gap * 0.55, colour); };
  return { ink, box, disc, line, shelves, writing, any, rng, X, Y };
}

const wall = (p, colour) => { p.box(0, 0, 1, 1, colour); p.box(0, 0.8, 1, 0.2, shade(colour, 0.6)); };
const tiles = (p, colour, size = 0.05) => { for (let n = 0; n < 1; n += size) { p.box(0, n, 1, 0.003, colour); p.box(n, 0, 0.003, 1, colour); } };
const stool = (p, x, y, colour) => { p.disc(x, y, 0.045, colour, 0.014); for (const d of [-0.03, 0.03]) p.line([[x + d * 0.7, y], [x + d, y + 0.13]], 0x55504a, 0.007); };

const BACK = {
  cafe(p) {
    wall(p, 0xd8cfae); tiles(p, 'rgba(90,110,90,.25)');
    p.box(0, 0.52, 1, 0.3, 0x6f9a86);
    for (const x of [0.05, 0.29, 0.53, 0.77]) { p.box(x, 0.1, 0.19, 0.28, 0xf4eed8); p.writing(x + 0.015, 0.13, 0.15, 6, css(p.any([0xb02a1c, 0x1f3f8a]))); }
    p.disc(0.5, 0.05, 0.04, 0xf4f4f0);
  },
  roast(p) {
    wall(p, 0xe8e4d6); tiles(p, 'rgba(120,110,90,.35)', 0.04);
    p.box(0.08, 0.08, 0.84, 0.2, 0xc02818); p.writing(0.12, 0.12, 0.76, 3, '#ffe9a0', 0.05);
    p.shelves(0.1, 0.36, 0.8, 0.3, 2, { colours: [0xf4f4f0, 0xc9c4b4, 0x9a9a92], size: 0.06 });
  },
  noodles(p) {
    wall(p, 0xc8b48c);
    p.box(0, 0.08, 1, 0.16, 0x9c1f16); for (let x = 0.04; x < 0.95; x += 0.12) { p.box(x, 0.1, 0.09, 0.12, 0xf0dfa8); p.writing(x + 0.02, 0.115, 0.05, 3, '#8a1a10', 0.03); }
    p.box(0.08, 0.32, 0.84, 0.3, 0x4a3a2a); p.box(0.1, 0.34, 0.8, 0.26, 0xf0e2b8);
    for (let n = 0; n < 7; n++) p.disc(0.18 + n * 0.11, 0.56, 0.04, 0xe8e6e0, 0.03);
  },
  pharmacy(p) { wall(p, 0xeef4ee); p.shelves(0.02, 0.08, 0.96, 0.66, 7, { colours: [0xf4f4f0, 0x3a9a6a, 0xd8d4c0, 0xc8402c, 0xe8c860, 0x4a7ab8, 0x8a5a30], size: 0.026, wood: 0xc9c4b0 }); },
  grocer(p) { wall(p, 0xcabf9c); p.shelves(0, 0.06, 1, 0.7, 5, { colours: [0xc88a4a, 0xe0b878, 0x9a5a30, 0xd8c8a0, 0xb03a28, 0xe8d8a8], size: 0.05, mixed: 0.6 }); },
  fruit(p) { wall(p, 0xb8c0a0); p.shelves(0.02, 0.08, 0.96, 0.45, 3, { colours: [0xe87820, 0xd83028, 0x7ab038, 0xf0d048], size: 0.05 }); for (const x of [0.25, 0.7]) { p.disc(x, 0.06, 0.03, 0xfff0c0); } },
  store(p) {
    wall(p, 0xf0f4f4); p.box(0.03, 0.1, 0.46, 0.66, 0xdff2f8);
    p.shelves(0.05, 0.12, 0.2, 0.6, 5, { size: 0.022, mixed: 0.12, wood: 0xd0dce0 }); p.shelves(0.27, 0.12, 0.2, 0.6, 5, { size: 0.022, mixed: 0.12, wood: 0xd0dce0 });
    p.shelves(0.54, 0.1, 0.43, 0.66, 6, { size: 0.03, mixed: 0.25, wood: 0xc8c8c4 });
  },
  electrics(p) {
    wall(p, 0xa8b0b8);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) { p.box(0.04 + x * 0.24, 0.08 + y * 0.23, 0.21, 0.18, 0x121418); p.box(0.05 + x * 0.24, 0.09 + y * 0.23, 0.19, 0.145, p.any([0x3a8ad8, 0x58c0a8, 0xd86a3a, 0x7a58c8, 0xe0d890, 0x3858a0])); p.disc(0.1 + x * 0.24 + p.rng() * 0.09, 0.17 + y * 0.23, 0.03, 'rgba(255,255,255,.4)'); }
  },
  jewel(p) { wall(p, 0x6a1a1c); p.box(0.06, 0.1, 0.88, 0.6, 0xe8d8b0); for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) { p.box(0.09 + x * 0.104, 0.14 + y * 0.14, 0.085, 0.11, 0x7a1c20); p.disc(0.132 + x * 0.104, 0.19 + y * 0.14, 0.022, 0xf8d060); p.disc(0.132 + x * 0.104, 0.19 + y * 0.14, 0.012, 0x7a1c20); } },
  clothes(p) { wall(p, 0xd8d0c4); for (const y of [0.16, 0.46]) { p.line([[0.05, y], [0.95, y]], 0x504a44, 0.008); for (let x = 0.07; x < 0.93; x += 0.03) { const h = 0.19 + p.rng() * 0.06; p.box(x, y + 0.01, 0.027, h, shade(p.any(BRIGHT), 0.5 + p.rng() * 0.5)); } } },
  books(p) { wall(p, 0xa88a60); p.shelves(0.01, 0.04, 0.98, 0.74, 7, { size: 0.016, mixed: 0.85, wood: 0x7a5434, colours: [...BRIGHT, 0x5a3a28, 0x28384a, 0x8a8070] }); },
  laundry(p) {
    wall(p, 0xd4e4ec); p.box(0, 0.05, 1, 0.08, 0x3a7ab8);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 5; x++) { p.box(0.02 + x * 0.195, 0.18 + y * 0.31, 0.185, 0.3, 0xf0f2f2); p.disc(0.112 + x * 0.195, 0.35 + y * 0.31, 0.072, 0x9aa4aa); p.disc(0.112 + x * 0.195, 0.35 + y * 0.31, 0.056, 0x283440); p.disc(0.1 + x * 0.195, 0.37 + y * 0.31, 0.03, p.any(BRIGHT)); }
  },
  hardware(p) { wall(p, 0x9a9484); p.shelves(0, 0.05, 1, 0.72, 6, { colours: [0x707880, 0xc84a28, 0xd8a028, 0x3a5a8a, 0x4a4a48, 0xa8a8a0], size: 0.034, mixed: 0.75, wood: 0x5a554c }); for (let x = 0.05; x < 1; x += 0.07) p.line([[x, 0.02], [x, 0.12 + p.rng() * 0.1]], p.any([0xd8a028, 0x707880, 0xc84a28]), 0.012); },
  bakery(p) { wall(p, 0xf0dcb0); p.shelves(0.03, 0.2, 0.94, 0.5, 4, { colours: [0xd89040, 0xc87830, 0xe8b868, 0xa85c24], size: 0.05, wood: 0xb08048 }); p.box(0.1, 0.05, 0.8, 0.1, 0x8a3a20); p.writing(0.15, 0.075, 0.7, 1, '#ffe9a0', 0.06); },
  barber(p) { wall(p, 0xc8dcd8); for (const x of [0.06, 0.38, 0.7]) { p.box(x, 0.14, 0.24, 0.38, 0x506068); p.box(x + 0.01, 0.15, 0.22, 0.36, 0xb8d0d8); p.box(x + 0.04, 0.2, 0.06, 0.25, 'rgba(255,255,255,.35)'); } p.box(0, 0.56, 1, 0.05, 0x8a7a62); },
  lobby(p) {
    p.box(0, 0, 1, 1, 0xb8a88c); for (let x = 0; x < 1; x += 0.125) p.box(x, 0, 0.003, 1, 0x7a6c56); for (let y = 0; y < 1; y += 0.2) p.box(0, y, 1, 0.003, 0x7a6c56);
    p.box(0.08, 0.38, 0.5, 0.18, 0x6a5238); p.box(0.08, 0.36, 0.5, 0.02, 0xe8dcc0);
    for (const x of [0.66, 0.82]) { p.box(x, 0.24, 0.13, 0.6, 0x8a9094); p.box(x + 0.064, 0.24, 0.004, 0.6, 0x404448); p.box(x + 0.04, 0.2, 0.05, 0.02, 0xff6030); }
    p.box(0.12, 0.08, 0.42, 0.2, p.any([0x3a5a6a, 0x7a3a30]));
  },
};

const counter = (p, colour, top, y = 0.72) => { p.box(0, y, 1, 1 - y, colour); p.box(0, y - 0.025, 1, 0.03, top); };
const FRONT = {
  cafe(p) { for (const x of [0.2, 0.62]) { p.box(x - 0.13, 0.74, 0.3, 0.03, 0xe0d8c4); p.box(x, 0.77, 0.03, 0.23, 0x4a4844); stool(p, x - 0.13, 0.84, 0xb8302a); stool(p, x + 0.16, 0.84, 0xb8302a); p.box(x - 0.03, 0.69, 0.02, 0.05, 0xd84030); p.box(x + 0.01, 0.68, 0.02, 0.06, 0xf0e0a0); } },
  roast(p) {
    p.line([[0.05, 0.18], [0.95, 0.18]], 0xc8ccd0, 0.012);
    for (let x = 0.1; x < 0.92; x += 0.095) {
      p.line([[x, 0.18], [x, 0.24]], 0xa0a4a8, 0.006);
      if (p.rng() < 0.65) { const c = p.any([0xa84a14, 0x8a3410, 0xc06420]); p.line([[x, 0.24], [x - 0.008, 0.3]], c, 0.02); p.disc(x, 0.4, 0.036, c, 0.09); p.disc(x - 0.012, 0.37, 0.01, 'rgba(255,210,140,.55)', 0.04); } else { p.box(x - 0.028, 0.24, 0.056, 0.23, 0x9a2a18); p.box(x - 0.02, 0.24, 0.014, 0.23, 0xc8502c); }
    }
    counter(p, 0xa8b0b4, 0xe0e4e6, 0.66);
  },
  noodles(p) { counter(p, 0x7a3a22, 0xc8a878, 0.7); for (const x of [0.18, 0.4]) { p.box(x - 0.08, 0.55, 0.16, 0.13, 0xa8acb0); p.disc(x, 0.55, 0.08, 0xd8dcde, 0.018); } for (let n = 0; n < 5; n++) p.disc(0.62 + n * 0.07, 0.68 - n % 2 * 0.02, 0.035, 0xf0f0ea, 0.022); },
  pharmacy(p) { counter(p, 0xe4ece8, 0x3a9a6a); p.shelves(0.05, 0.5, 0.35, 0.2, 2, { colours: BRIGHT, size: 0.03, wood: 0xe0e4e0 }); },
  grocer(p) { for (let n = 0; n < 6; n++) { const x = 0.02 + n * 0.165; p.box(x, 0.68, 0.15, 0.32, 0x8a6a42); const c = p.any([0xd8b070, 0xb86a38, 0xe8d8a8, 0x8a4a28, 0x6a3420]); for (let k = 0; k < 40; k++) p.disc(x + 0.015 + p.rng() * 0.12, 0.69 - p.rng() * 0.05, 0.014, shade(c, 0.7 + p.rng() * 0.5)); } for (let x = 0.08; x < 1; x += 0.11) { p.line([[x, 0], [x, 0.12]], 0xa08a60, 0.005); p.disc(x, 0.19, 0.03, p.any([0xd8b070, 0xb07038]), 0.07); } },
  fruit(p) { for (let r = 0; r < 3; r++) for (let n = 0; n < 6; n++) { const x = 0.01 + n * 0.165, y = 0.55 + r * 0.14, c = p.any([0xe87820, 0xd83028, 0x7ab038, 0xf0d048, 0x9a3a8a, 0xf0a030]); p.box(x, y + 0.03, 0.155, 0.12, 0xb09060); for (let k = 0; k < 26; k++) { const px = x + 0.015 + p.rng() * 0.125, py = y + 0.035 - p.rng() * 0.05; p.disc(px, py, 0.016, shade(c, 0.6 + p.rng() * 0.5)); p.disc(px - 0.004, py - 0.005, 0.005, 'rgba(255,255,255,.4)'); } } },
  store(p) { p.shelves(0.3, 0.58, 0.66, 0.4, 3, { size: 0.03, mixed: 0.3, wood: 0xd0d0cc }); for (const x of [0.06, 0.18]) p.box(x, 0.2, 0.09, 0.14, p.any(BRIGHT)); },
  electrics(p) { p.shelves(0, 0.74, 1, 0.26, 2, { colours: [0x20242a, 0x484c54, 0xb8bcc0, 0x3060a0], size: 0.07, wood: 0x606468 }); },
  jewel(p) { counter(p, 0x5a1a1c, 0xf4e4b0, 0.7); for (let x = 0.06; x < 0.96; x += 0.06) p.disc(x, 0.675, 0.012, p.any([0xffe080, 0xffffff, 0xffd050])); },
  clothes(p) { for (const x of [0.18, 0.5, 0.82]) { const c = shade(p.any(BRIGHT), 0.8), low = 0.95; p.disc(x, 0.36, 0.028, 0xd8c8b4, 0.036); p.box(x - 0.055, 0.41, 0.11, 0.25, c); p.box(x - 0.045, 0.66, 0.09, 0.18, shade(c, 0.55)); p.box(x - 0.006, 0.84, 0.012, low - 0.84, 0x606060); p.disc(x, low, 0.05, 0x505050, 0.012); } },
  books(p) { p.box(0.08, 0.76, 0.84, 0.24, 0x6a4a2c); for (let n = 0; n < 12; n++) { const x = 0.1 + n * 0.068; for (let k = 0; k < 2 + p.rng() * 5; k++) p.box(x, 0.745 - k * 0.018, 0.058, 0.016, shade(p.any(BRIGHT), 0.85)); } },
  laundry(p) { p.box(0.1, 0.82, 0.8, 0.05, 0x8a9094); for (const x of [0.14, 0.86]) p.box(x, 0.86, 0.02, 0.14, 0x606468); p.box(0.4, 0.72, 0.16, 0.1, 0x3a7ab8); },
  hardware(p) { for (let n = 0; n < 9; n++) { const x = 0.05 + p.rng() * 0.85, h = 0.3 + p.rng() * 0.4; p.box(x, 1 - h, 0.03, h, p.any([0x707880, 0xd8a028, 0x9a6a3a, 0x3a6a4a])); } p.box(0.3, 0.78, 0.3, 0.22, 0xa83a28); },
  bakery(p) { counter(p, 0xc89858, 0xf0d8a0, 0.78); p.box(0.04, 0.5, 0.92, 0.26, 'rgba(255,240,200,.25)'); for (let r = 0; r < 2; r++) for (let x = 0.08; x < 0.93; x += 0.06) p.disc(x, 0.61 + r * 0.13, 0.026, shade(p.any([0xd89040, 0xe8b868, 0xb86c28]), 0.8 + p.rng() * 0.4), 0.02); },
  barber(p) { for (const x of [0.2, 0.52, 0.84]) { p.box(x - 0.07, 0.58, 0.14, 0.2, 0x8a2a24); p.box(x - 0.085, 0.76, 0.17, 0.045, 0xa83a30); p.box(x - 0.015, 0.8, 0.03, 0.17, 0xa0a4a8); p.disc(x, 0.97, 0.07, 0x707478, 0.015); } },
  lobby(p) { for (const x of [0.12, 0.88]) { p.box(x - 0.05, 0.82, 0.1, 0.18, 0x504840); for (let k = 0; k < 30; k++) p.disc(x + (p.rng() - 0.5) * 0.16, 0.7 + (p.rng() - 0.5) * 0.22, 0.02, p.any([0x3a6a34, 0x4a7a3c, 0x2a5028])); } },
};

export function* paintInteriors(look) {
  const pictures = [];
  for (const [painters, cut] of [[{ ...BACK, ...look.draw.shopBacks }, false], [{ ...FRONT, ...look.draw.shopFronts }, true]]) {
    const sheet = createCanvas(SIZE), solid = createCanvas(SIZE);
    if (!cut) { sheet.ink.fillStyle = grey(120); sheet.ink.fillRect(0, 0, SIZE, SIZE); }
    for (const [n, name] of shopsOf(look).entries()) {
      sheet.ink.save();
      sheet.ink.beginPath(); sheet.ink.rect((n % CELLS) * CELL, Math.floor(n / CELLS) * CELL, CELL, CELL); sheet.ink.clip();
      painters[name](pen(sheet, n, makeRng(`shop/${name}/${cut}`)));
      sheet.ink.restore();
      if (n % 4 === 3) yield;
    }
    // Where a cut-out picture has nothing, alpha is 0.
    const pixels = sheet.ink.getImageData(0, 0, SIZE, SIZE), to = solid.ink.createImageData(SIZE, SIZE);
    for (let n = 0; n < to.data.length; n += 4) { to.data[n] = cut ? pixels.data[n + 3] : 255; to.data[n + 3] = 255; }
    solid.ink.putImageData(to, 0, 0);
    pictures.push(joined(sheet, solid));
    yield;
  }
  return layersOf(pictures, SIZE, { repeat: false, name: 'interiors' });
}
