// The pictures on signs, painted in code into one sheet. All the names are invented.

import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three/webgpu';
import { createCanvas } from '../city/paint.js';
import { SHEET, SIGNS } from './signList.js';

const FONT = '"Helvetica Neue", Arial, sans-serif';

const ways = {
  // A bend ahead, or a row of these round it
  bend(ink, { left }) {
    diamond(ink);
    ink.save();
    if (left) { ink.translate(256, 0); ink.scale(-1, 1); }
    Object.assign(ink, { strokeStyle: '#111', lineWidth: 24, lineJoin: 'round' });
    ink.beginPath(); ink.moveTo(108, 190); ink.lineTo(108, 142); ink.quadraticCurveTo(108, 104, 146, 98); ink.stroke();
    ink.fillStyle = '#111'; ink.beginPath(); ink.moveTo(134, 66); ink.lineTo(186, 94); ink.lineTo(138, 130); ink.fill();
    ink.restore();
  },
  chevron(ink, { left }) {
    ink.fillStyle = '#e8b414'; ink.fillRect(0, 0, 256, 256);
    ink.save();
    if (left) { ink.translate(256, 0); ink.scale(-1, 1); }
    ink.fillStyle = '#111'; ink.beginPath(); ink.moveTo(52, 22); ink.lineTo(128, 22); ink.lineTo(208, 128); ink.lineTo(128, 234); ink.lineTo(52, 234); ink.lineTo(132, 128); ink.fill();
    ink.restore();
  },
  // A stag, leaping
  stag(ink) {
    diamond(ink);
    ink.save(); ink.translate(128, 132); ink.rotate(-0.22);
    Object.assign(ink, { fillStyle: '#111', strokeStyle: '#111', lineCap: 'round', lineWidth: 8 });
    ink.beginPath(); ink.ellipse(-4, 0, 42, 17, 0, 0, 7); ink.fill();
    ink.beginPath(); ink.moveTo(24, -8); ink.lineTo(44, -44); ink.lineTo(66, -36); ink.lineTo(52, -26); ink.lineTo(38, 8); ink.fill();
    for (const [a, b, c, d, e, f] of [[30, 8, 54, 22, 66, 12], [26, 12, 42, 34, 58, 32], [-36, 6, -56, 26, -78, 24], [-34, 10, -46, 38, -66, 46]]) { ink.beginPath(); ink.moveTo(a, b); ink.lineTo(c, d); ink.lineTo(e, f); ink.stroke(); }
    ink.lineWidth = 5;
    for (const [a, b, c, d] of [[46, -44, 34, -72], [38, -60, 24, -64], [50, -44, 56, -72], [54, -60, 68, -66]]) { ink.beginPath(); ink.moveTo(a, b); ink.lineTo(c, d); ink.stroke(); }
    ink.restore();
  },
  limit(ink, { text }) {
    ink.fillStyle = '#eceee9'; ink.fillRect(0, 0, 256, 320);
    ink.strokeStyle = '#111'; ink.lineWidth = 7; ink.strokeRect(10, 10, 236, 300);
    write(ink, 'MAXIMUM', 128, 62, 42, '#111', 'center', 700);
    write(ink, text, 128, 178, 150, '#111', 'center', 700);
    write(ink, 'km/h', 128, 280, 40, '#111', 'center', 600);
  },
  // [name, km], one under the other
  towns(ink, { rows, back }, w, h) {
    board(ink, w, h, back);
    rows.forEach(([name, km], n) => { const y = h * (n + 0.5) / rows.length + (rows.length > 1 ? (rows.length - 1) / 2 - n : 0) * 10; write(ink, name, 34, y, 62, '#f2f4ee', 'left', 600); write(ink, km, w - 34, y, 62, '#f2f4ee', 'right', 600); });
  },
  notice(ink, { rows, back }, w, h) {
    board(ink, w, h, back);
    rows.forEach((text, n) => write(ink, text, w / 2, h * (n + 0.5) / rows.length, n ? 50 : 60, '#f2f0e4', 'center', 600));
  },
  prices(ink, { name, rows }, w, h) {
    ink.fillStyle = '#17423a'; ink.fillRect(0, 0, w, h);
    ink.fillStyle = '#e9e4d2'; ink.fillRect(0, 0, w, 118);
    write(ink, name, w / 2, 62, 62, '#17423a', 'center', 700);
    rows.forEach(([what, price], n) => { write(ink, what, 22, 172 + n * 88, 38, '#e9e4d2', 'left', 600); write(ink, price, w - 22, 172 + n * 88, 60, '#ffd98a', 'right', 700); });
  },
  fascia(ink, { name }, w, h) { ink.fillStyle = '#17423a'; ink.fillRect(0, 0, w, h); ink.fillStyle = '#e9e4d2'; ink.fillRect(0, h * 0.86, w, h * 0.14); write(ink, name, w / 2, h * 0.45, 70, '#e9e4d2', 'center', 700); },
  // What one looks at from a viewpoint
  board(ink, { title }, w, h) {
    board(ink, w, h, '#4a3a28');
    write(ink, title, w / 2, 40, 44, '#f2f0e4', 'center', 600);
    ink.fillStyle = '#c8d4d6'; ink.fillRect(24, 74, w - 48, h - 98);
    ink.fillStyle = '#6f7f86'; ink.beginPath(); ink.moveTo(24, h - 60); [[0.12, 0.62], [0.2, 0.7], [0.36, 0.3], [0.46, 0.5], [0.58, 0.2], [0.72, 0.56], [0.84, 0.42], [1, 0.7]].forEach(([x, y]) => ink.lineTo(24 + (w - 48) * x, 74 + (h - 98) * y)); ink.lineTo(w - 24, h - 24); ink.lineTo(24, h - 24); ink.fill();
    ink.fillStyle = '#3f8c86'; ink.fillRect(24, h - 62, w - 48, 38);
  },
};
function diamond(ink) {
  ink.save(); ink.translate(128, 128); ink.rotate(Math.PI / 4);
  ink.fillStyle = '#e8b414'; ink.beginPath(); ink.roundRect(-88, -88, 176, 176, 14); ink.fill();
  ink.strokeStyle = '#111'; ink.lineWidth = 5; ink.beginPath(); ink.roundRect(-80, -80, 160, 160, 10); ink.stroke();
  ink.restore();
}
function board(ink, w, h, back) {
  ink.fillStyle = back; ink.fillRect(0, 0, w, h);
  ink.strokeStyle = '#eef0ea'; ink.lineWidth = 6; ink.beginPath(); ink.roundRect(9, 9, w - 18, h - 18, 16); ink.stroke();
}
function write(ink, text, x, y, size, colour, align, weight) {
  Object.assign(ink, { font: `${weight} ${size}px ${FONT}`, fillStyle: colour, textAlign: align, textBaseline: 'middle' });
  ink.fillText(text, x, y);
}

export function createSigns() {
  const sheet = createCanvas(SHEET.width, SHEET.height), { ink } = sheet;
  for (const sign of Object.values(SIGNS)) {
    const [x, y, w, h] = sign.at;
    ink.save();
    ink.beginPath(); ink.rect(x, y, w, h); ink.clip();
    ink.translate(x, y);
    ways[sign.kind](ink, sign, w, h);
    ink.restore();
  }
  return Object.assign(new CanvasTexture(sheet.canvas), { name: 'signs', flipY: false, colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}
