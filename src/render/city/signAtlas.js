// The faces of all signs, as shapes without colours, so that one design can hang in many:
//
//   red    the letters, filled        green  frame, drawing and second line
//   blue   tubes along the letters    alpha  the glow round all tubes
//
// Each sign brings its own colours (materials.js).

import { boardsOf, lengthOf } from './signBoards.js';
import { makeRng } from '../../drive/rng.js';
import { blurred, createCanvas, joined, layersOf } from './paint.js';

const SIZE = 2048, GAP = 6;
const RED = '#f00', GREEN = '#0f0', BLUE = '#00f';

// Drawings in tubes, each in a square from -1 to 1 with y down
const line = (ink, points, close) => { ink.beginPath(); points.forEach(([x, y], n) => (n ? ink.lineTo(x, y) : ink.moveTo(x, y))); if (close) ink.closePath(); ink.stroke(); };
const arc = (ink, x, y, r, a = 0, b = 2, ry = r) => { ink.beginPath(); ink.ellipse(x, y, r, ry, 0, a * Math.PI, b * Math.PI); ink.stroke(); };
const ICONS = {
  bowl(ink) { arc(ink, 0, 0.1, 0.8, 0, 1, 0.7); line(ink, [[-0.8, 0.1], [0.8, 0.1]]); line(ink, [[-0.3, 0.86], [0.3, 0.86]]); for (const x of [-0.35, 0, 0.35]) line(ink, [[x, -0.1], [x + 0.1, -0.3], [x - 0.05, -0.5], [x + 0.06, -0.75]]); },
  cup(ink) { line(ink, [[-0.6, -0.3], [-0.45, 0.7], [0.35, 0.7], [0.5, -0.3]], true); arc(ink, 0.58, 0.15, 0.25, -0.5, 0.5); line(ink, [[-0.1, -0.3], [0.2, -0.9]]); for (const y of [0, 0.3]) line(ink, [[-0.5, y], [0.42, y]]); },
  fish(ink) { arc(ink, -0.15, 0, 0.62, 0, 2, 0.38); line(ink, [[0.44, 0], [0.88, -0.4], [0.76, 0], [0.88, 0.4]], true); arc(ink, -0.5, -0.08, 0.06); for (const x of [-0.15, 0.1]) arc(ink, x - 0.1, 0, 0.2, -0.4, 0.4); },
  star(ink) { line(ink, Array.from({ length: 10 }, (_, n) => { const r = n % 2 ? 0.38 : 0.88, a = n * Math.PI / 5; return [Math.sin(a) * r, -Math.cos(a) * r]; }), true); },
  arrow(ink) { for (const s of [1, 0.72]) line(ink, [[-0.85, -0.25], [0.15, -0.25], [0.15, -0.7], [0.85, 0], [0.15, 0.7], [0.15, 0.25], [-0.85, 0.25]].map(([x, y]) => [x * s, y * s]), true); },
  tile(ink) { line(ink, [[-0.55, -0.8], [0.55, -0.8], [0.55, 0.8], [-0.55, 0.8]], true); for (const [x, y] of [[-0.25, -0.45], [0.25, -0.45], [0, 0], [-0.25, 0.45], [0.25, 0.45]]) arc(ink, x, y, 0.15); },
  // The old pawnshop sign: a bat over a coin
  pawn(ink) { line(ink, [[-0.95, -0.55], [-0.5, -0.88], [-0.18, -0.62], [0, -0.8], [0.18, -0.62], [0.5, -0.88], [0.95, -0.55], [0.6, -0.25], [0.3, -0.12], [-0.3, -0.12], [-0.6, -0.25]], true); arc(ink, 0, 0.4, 0.5); arc(ink, 0, 0.4, 0.36); },
  moon(ink) { arc(ink, 0, 0, 0.78, 0.3, 1.7); arc(ink, 0.32, 0, 0.66, 0.42, 1.58); },
  cross(ink) { line(ink, [[-0.25, -0.8], [0.25, -0.8], [0.25, -0.25], [0.8, -0.25], [0.8, 0.25], [0.25, 0.25], [0.25, 0.8], [-0.25, 0.8], [-0.25, 0.25], [-0.8, 0.25], [-0.8, -0.25], [-0.25, -0.25]], true); },
  rabbit(ink) { arc(ink, 0, 0.32, 0.5); arc(ink, -0.24, -0.45, 0.16, 0, 2, 0.42); arc(ink, 0.24, -0.45, 0.16, 0, 2, 0.42); arc(ink, -0.18, 0.25, 0.05); arc(ink, 0.18, 0.25, 0.05); line(ink, [[-0.1, 0.45], [0, 0.52], [0.1, 0.45]]); },
  rays(ink) { arc(ink, 0, 0.5, 0.3, 1, 2); for (let n = 0; n <= 8; n++) { const a = Math.PI * n / 8, c = Math.cos(a), s = -Math.sin(a); line(ink, [[c * 0.42, 0.5 + s * 0.42], [c * 0.9, 0.5 + s * (n % 2 ? 0.95 : 1.3)]]); } line(ink, [[-0.9, 0.62], [0.9, 0.62]]); },
  waves(ink) { for (const y of [-0.6, -0.2, 0.2, 0.6]) line(ink, Array.from({ length: 33 }, (_, n) => [-0.88 + n * 0.055, y + Math.sin(n * 0.59) * 0.14])); },
  bars(ink) { [0.35, 0.6, 0.85, 0.6, 0.35].forEach((h, n) => line(ink, [[(n - 2) * 0.38, -h], [(n - 2) * 0.38, h]])); },
  car(ink) { line(ink, [[-0.85, 0.35], [-0.85, 0], [-0.5, -0.08], [-0.28, -0.45], [0.36, -0.45], [0.6, -0.08], [0.85, 0.02], [0.85, 0.35]], true); for (const x of [-0.45, 0.45]) arc(ink, x, 0.36, 0.17); },
  rings(ink) { for (const r of [0.85, 0.62, 0.38, 0.14]) arc(ink, 0, 0, r); },
};

function drawIcon(ink, name, x, y, r, w) {
  ink.save();
  ink.translate(x, y);
  ink.scale(r, r);
  Object.assign(ink, { strokeStyle: GREEN, lineWidth: w / r, lineJoin: 'round', lineCap: 'round' });
  ICONS[name](ink);
  ink.restore();
}

function letters(ink, text, x, y, size, font, { solid = RED, tube = BLUE, tubes = true, most = Infinity } = {}) {
  ink.font = `700 ${size}px ${font}`;
  Object.assign(ink, { textAlign: 'center', textBaseline: 'middle', fillStyle: solid, strokeStyle: tube, lineJoin: 'round', lineWidth: Math.max(2, size * 0.032) });
  const squeeze = Math.min(1, most / ink.measureText(text).width);
  ink.save();
  ink.translate(x, y);
  ink.scale(squeeze, 1);
  ink.fillText(text, 0, 0);
  if (tubes) ink.strokeText(text, 0, 0);
  ink.restore();
}

// Letters above one another: a long vowel's bar stands up, and small letters sit up to the right.
const SMALL = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/;
function upright(ink, letter, x, y, size, font) {
  if (letter !== 'ー') { const by = SMALL.test(letter) ? size * 0.1 : 0; letters(ink, letter, x + by, y - by, size, font); return; }
  ink.save();
  ink.translate(x, y);
  ink.rotate(Math.PI / 2);
  letters(ink, letter, 0, 0, size, font);
  ink.restore();
}

function border(ink, w, h, inset, thick, radius) {
  ink.beginPath();
  ink.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, radius);
  Object.assign(ink, { strokeStyle: GREEN, lineWidth: thick });
  ink.stroke();
}

const DRAW = {
  up(ink, b, w, h, font, { latin }, rng) {
    const unit = w, thick = w * 0.022;
    border(ink, w, h, w * 0.055, thick, w * 0.08);
    if (rng() < 0.5) border(ink, w, h, w * 0.1, thick * 0.7, w * 0.06);
    let y = unit * 0.18;
    if (b.icon) { drawIcon(ink, b.icon, w / 2, y + unit * 0.44, unit * 0.36, thick * 1.2); y += unit * 0.95; }
    for (const letter of b.text) { upright(ink, letter, w / 2, y + unit * 0.5, unit * 0.76, font); y += unit * 0.96; }
    if (b.sub) letters(ink, b.sub, w / 2, y + unit * 0.36, unit * 0.66, latin, { solid: GREEN, tubes: false });
  },
  across(ink, b, w, h, font, { latin }, rng) {
    const main = h / (1.42 + (b.sub ? 0.5 : 0)), thick = main * 0.03;
    border(ink, w, h, main * 0.07, thick, main * 0.14);
    if (rng() < 0.5) border(ink, w, h, main * 0.13, thick * 0.7, main * 0.1);
    let x = w / 2, room = w - main * 0.4;
    if (b.icon) { drawIcon(ink, b.icon, main * 0.8, main * 0.71, main * 0.46, thick * 1.1); x += main * 0.55; room -= main * 1.1; }
    letters(ink, b.text, x, main * 0.72, main * 0.94, /[a-z]/i.test(b.text) ? latin : font, { most: room });
    if (b.sub) letters(ink, b.sub, w / 2, main * 1.5, main * 0.36, /[a-z]/i.test(b.sub) ? latin : font, { solid: GREEN, tubes: false, most: w - main * 0.6 });
  },
  // One floor of a stack: a name in one line, or in two if it has a `break`, and a line below
  tenant(ink, b, w, h, font, { latin }, rng) {
    const all = [...b.text], split = b.break ?? 0, lines = split ? [all.slice(0, split).join(''), all.slice(split).join('')] : [b.text];
    const room = b.sub ? h * 0.74 : h * 0.94, most = w * 0.88, long = Math.max(...lines.map(lengthOf)), size = Math.min(room / lines.length * 0.88, most / long * 1.02);
    if (rng() < 0.35) border(ink, w, h, h * 0.05, h * 0.02, h * 0.04);
    lines.forEach((text, n) => letters(ink, text, w / 2, (h - room) * (b.sub ? 0.25 : 0.5) + room * (n + 0.5) / lines.length, size, font, { most, tubes: false }));
    if (b.sub) letters(ink, b.sub, w / 2, h * 0.86, h * 0.15, latin, { solid: GREEN, tubes: false, most });
  },
  drawing(ink, b, w, h) { border(ink, w, h, w * 0.05, w * 0.022, w * 0.1); drawIcon(ink, b.icon, w / 2, h / 2, w * 0.36, w * 0.028); },
  shop(ink, b, w, h, font, { latin }) {
    const wide = lengthOf(b.text) * h * 0.6;
    letters(ink, b.text, w * 0.5, h * 0.4, h * 0.58, font, { most: w * 0.9 });
    letters(ink, b.sub, w * 0.5, h * 0.84, h * 0.2, latin, { solid: GREEN, tubes: false, most: w * 0.9 });
    ink.fillStyle = GREEN;
    for (const side of [-1, 1]) if (wide < w * 0.7) ink.fillRect(w / 2 + side * (wide / 2 + h * 0.35) - h * 0.12, h * 0.38, h * 0.24, h * 0.05);
  },
  plate(ink, b, w, h, font, { latin }) {
    border(ink, w, h, h * 0.03, h * 0.03, h * 0.05);
    letters(ink, b.text, w / 2, h * 0.36, h * 0.5, font, { tubes: false });
    letters(ink, b.sub, w / 2, h * 0.79, h * 0.23, latin, { tubes: false, most: w * 0.9 });
  },
  way(ink, b, w, h, font, { latin }) {
    border(ink, w, h, h * 0.06, h * 0.035, h * 0.1);
    letters(ink, b.text, w * 0.56, h * 0.37, h * 0.46, font, { tubes: false, most: w * 0.7 });
    letters(ink, b.sub, w * 0.56, h * 0.75, h * 0.24, latin, { tubes: false, most: w * 0.7 });
    Object.assign(ink, { strokeStyle: RED, lineWidth: h * 0.08, lineCap: 'butt', lineJoin: 'miter' });
    line(ink, [[h * 0.45, h * 0.82], [h * 0.45, h * 0.24]]);
    line(ink, [[h * 0.22, h * 0.48], [h * 0.45, h * 0.22], [h * 0.68, h * 0.48]]);
  },
  ban(ink, { turn }, w) { // a ring and a bar over a turning arrow
    const m = w / 2;
    ink.save();
    ink.translate(m, m);
    ink.scale(turn, 1);
    Object.assign(ink, { strokeStyle: RED, fillStyle: RED, lineWidth: w * 0.09 });
    line(ink, [[-w * 0.12, w * 0.26], [-w * 0.12, -w * 0.06], [w * 0.1, -w * 0.06]]);
    ink.beginPath(); ink.moveTo(w * 0.08, -w * 0.2); ink.lineTo(w * 0.27, -w * 0.06); ink.lineTo(w * 0.08, w * 0.08); ink.fill();
    Object.assign(ink, { strokeStyle: GREEN, lineWidth: w * 0.085 });
    ink.beginPath(); ink.arc(0, 0, w * 0.43, 0, 2 * Math.PI); ink.stroke();
    ink.globalCompositeOperation = 'source-over';
    line(ink, [[-w * 0.3, -w * 0.3], [w * 0.3, w * 0.3]]);
    ink.restore();
  },
};

const HEIGHTS = { shop: 136, plate: 128, way: 150, ban: 192, drawing: 200, tenant: 132 };

// Returns {texture, places, find}. A place is {layer, u0, v0, u1, v1, aspect}, v down.
export function* paintSigns(look) {
  const boards = boardsOf(look), sized = boards.map((b, index) => {
    const h = b.shape === 'up' ? 164 / b.aspect : b.shape === 'across' ? 168 * (1.42 + (b.sub ? 0.5 : 0)) : HEIGHTS[b.shape];
    return { b, index, w: Math.round(Math.min(SIZE - 2 * GAP, h * b.aspect)), h: Math.round(h) };
  }).sort((p, q) => q.h - p.h);

  const pages = [], places = [];
  let page, x, y, row;
  const turn = () => { page = createCanvas(SIZE); if (look.signs.lang) page.canvas.lang = look.signs.lang; page.ink.fillStyle = '#000'; page.ink.fillRect(0, 0, SIZE, SIZE); page.ink.globalCompositeOperation = 'lighter'; pages.push(page); x = y = GAP; row = 0; };
  turn();
  for (const { b, index, w, h } of sized) {
    if (x + w + GAP > SIZE) { x = GAP; y += row + GAP; row = 0; }
    if (y + h + GAP > SIZE) turn();
    const rng = makeRng(`board/${index}`), { ink } = page, font = look.signs.fonts[Math.floor(rng() * (b.shape === 'plate' || b.shape === 'way' ? 1 : look.signs.fonts.length)) + (b.shape === 'plate' || b.shape === 'way' ? 1 : 0)];
    ink.save();
    ink.translate(x, y);
    ink.beginPath(); ink.rect(0, 0, w, h); ink.clip();
    DRAW[b.shape](ink, b, w, h, font, look.signs, rng);
    ink.restore();
    places[index] = { layer: pages.length - 1, u0: x / SIZE, v0: y / SIZE, u1: (x + w) / SIZE, v1: (y + h) / SIZE, aspect: w / h };
    x += w + GAP;
    row = Math.max(row, h);
  }
  yield;

  const pictures = [];
  for (const sheet of pages) {
    // The glow is a blur of all the tubes, near and far.
    const tubes = createCanvas(SIZE), glow = createCanvas(SIZE);
    const from = sheet.ink.getImageData(0, 0, SIZE, SIZE), to = tubes.ink.createImageData(SIZE, SIZE);
    for (let n = 0; n < from.data.length; n += 4) { to.data[n] = Math.max(from.data[n + 1], from.data[n + 2]); to.data[n + 3] = 255; }
    tubes.ink.putImageData(to, 0, 0);
    glow.ink.globalCompositeOperation = 'lighter';
    for (const [factor, times] of [[8, 1], [24, 2]]) { const soft = blurred(tubes, factor); for (let n = 0; n < times; n++) glow.ink.drawImage(soft.canvas, 0, 0); }
    yield;
    pictures.push(joined(sheet, glow));
    yield;
  }
  const names = new Map(boards.flatMap((b, n) => (b.id ? [[b.id, n]] : [])));
  return { texture: layersOf(pictures, SIZE, { srgb: false, repeat: false, name: 'signs' }), places, find: board => places[typeof board === 'string' ? names.get(board) : board] };
}
