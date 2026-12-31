// The arrows and words painted on the road, white on black, in rows of four in
// the order of wordsOf in streets.js. Each is stretched along the road when it is used.

import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace } from 'three/webgpu';
import { createCanvas } from './paint.js';
import { wordsOf } from './streets.js';

const CELL = 256;

export function paintRoadWords(look) {
  const words = wordsOf(look), rows = Math.ceil(words.length / 4), { canvas, ink } = createCanvas(CELL * 4, CELL * rows);
  ink.fillStyle = '#000';
  ink.fillRect(0, 0, CELL * 4, CELL * rows);
  Object.assign(ink, { fillStyle: '#fff', strokeStyle: '#fff', textAlign: 'center', textBaseline: 'middle' });
  const han = look.signs.fonts[1], latin = look.signs.latin;
  const stem = () => ink.fillRect(112, 60, 32, 190);
  const head = (points) => { ink.beginPath(); points.forEach(([x, y], n) => (n ? ink.lineTo(x, y) : ink.moveTo(x, y))); ink.fill(); };
  const up = () => head([[128, 6], [196, 80], [60, 80]]);
  const side = s => { // towards the left for s = -1
    ink.fillRect(s < 0 ? 62 : 128, 138, 66, 20);
    head([[128 + s * 62, 108], [128 + s * 62, 188], [128 + s * 122, 148]]);
  };
  // Two lines, for the words that a look brings itself in streets.paint
  const text = (a, b) => {
    const fit = (words, size, font, y, most) => { ink.font = `700 ${size}px ${font}`; ink.save(); ink.translate(128, y); ink.scale(Math.min(1, most / ink.measureText(words).width), 1); ink.fillText(words, 0, 0); ink.restore(); };
    fit(a, 150, han, 82, 236);
    fit(b, 76, latin, 208, 240);
  };
  const draw = {
    ahead() { stem(); up(); }, left() { ink.fillRect(112, 138, 32, 112); side(-1); }, right() { ink.fillRect(112, 138, 32, 112); side(1); },
    aheadLeft() { stem(); up(); side(-1); }, aheadRight() { stem(); up(); side(1); },
  };
  const number = n => { ink.font = `700 250px ${latin}`; ink.save(); ink.translate(128, 138); ink.scale(Math.min(0.92, 236 / ink.measureText(n).width), 1); ink.fillText(n, 0, 0); ink.restore(); };
  words.forEach((word, n) => {
    ink.save();
    ink.translate((n % 4) * CELL, Math.floor(n / 4) * CELL);
    ink.beginPath(); ink.rect(0, 0, CELL, CELL); ink.clip();
    const own = look.streets.paint?.[word];
    if (own === 'number') number(word); else (own ? () => own(ink, text) : draw[word])?.();
    ink.restore();
  });
  const texture = new CanvasTexture(canvas);
  Object.assign(texture, { name: 'road words', colorSpace: NoColorSpace, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, flipY: false });
  return texture;
}
