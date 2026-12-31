// Number plates, painted in code. No office ever gave one of these out: the places don't
// exist, and the letters and noughts are ones that real plates leave out.

import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three/webgpu';
import { createCanvas, css } from './city/paint.js';

const SANS = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", Arial, sans-serif';
// size in metres. firm and light: the colours for those who drive for a living and for the
// smallest cars, where they differ. `lines` are [text, height, across, up, squeeze], as parts of the plate.
export const PLATES = {
  tokyo: { size: [0.33, 0.165], back: 0xe8ebe4, front: 0xe8ebe4, ink: 0x1c5434, bolts: true, firm: { back: 0x1c5434, ink: 0xe8ebe4 }, light: { back: 0xe0ae1c, ink: 0x16181a }, lines: ([place, group, kana, number]) => [[`${place} ${group}`, 0.27, 0.5, 0.8, 1], [kana, 0.24, 0.11, 0.34, 1], [number, 0.56, 0.585, 0.35, 0.76]] },
  silverpine: { size: [0.305, 0.152], back: 0xe9ece8, front: 0xe9ece8, ink: 0x1f3f63, bolts: true, lines: ([place, number]) => [[place, 0.17, 0.5, 0.84, 1], [number, 0.6, 0.5, 0.42, 0.82]] },
  hongkong: { size: [0.46, 0.105], back: 0xe2b423, front: 0xe9e9e2, ink: 0x101010, lines: ([letters, number]) => [[`${letters} ${number}`, 0.86, 0.5, 0.5, 1]] },
};
// The first is the red car's own
export const NUMBERS = {
  tokyo: [['夜道', '000', 'ん', '00-04'], ['月影', '000', 'へ', '00-17'], ['雨町', '000', 'し', '00-62'], ['灯台', '000', 'お', '00-35'], ['宵坂', '000', 'ん', '00-88'], ['霧浜', '000', 'へ', '00-09'], ['星見', '000', 'し', '00-71'], ['夢野', '000', 'お', '00-26'], ['鈴蘭', '000', 'お', '00-26'], ['夜霧', '000', 'ん', '00-53'], ['波音', '000', 'へ', '00-40'], ['銀杏坂', '000', 'し', '00-97'], ['雪灯', '000', 'お', '00-12'], ['猫町', '000', 'ん', '00-79'], ['風待', '000', 'へ', '00-31']],
  silverpine: [['SILVERPINE', 'QO 017'], ['SILVERPINE', 'IO 204'], ['SILVERPINE', 'OI 062'], ['SILVERPINE', 'QI 350'], ['SILVERPINE', 'IQ 088'], ['SILVERPINE', 'OQ 109'], ['SILVERPINE', 'QQ 071'], ['SILVERPINE', 'II 426'], ['SILVERPINE', 'OO 053'], ['SILVERPINE', 'QO 240'], ['SILVERPINE', 'IQ 197'], ['SILVERPINE', 'OI 512'], ['SILVERPINE', 'QQ 379'], ['SILVERPINE', 'IO 031'], ['SILVERPINE', 'OQ 066']],
  hongkong: [['QO', '004'], ['IQ', '017'], ['OI', '062'], ['QQ', '035'], ['IO', '088'], ['OQ', '009'], ['QI', '071'], ['II', '026'], ['OO', '053'], ['QO', '040'], ['IQ', '097'], ['OI', '012'], ['QQ', '079'], ['IO', '031'], ['OQ', '066']],
};
export const plateOf = look => PLATES[look.vehicles.plate] ?? PLATES.hongkong;

export function drawPlate(ink, x, y, w, h, { back, front, ink: colour, bolts, lines }, number, ahead = false) {
  ink.fillStyle = css(ahead ? front : back);
  ink.fillRect(x, y, w, h);
  ink.strokeStyle = css(colour, 0.5);
  ink.lineWidth = h * 0.02;
  ink.strokeRect(x + h * 0.03, y + h * 0.03, w - h * 0.06, h * 0.94);
  Object.assign(ink, { fillStyle: css(colour), textAlign: 'center', textBaseline: 'middle' });
  for (const [text, high, across, up, squeeze] of lines(number)) {
    ink.save();
    ink.font = `600 ${h * high}px ${SANS}`;
    ink.translate(x + w * across, y + h * (1 - up));
    ink.scale(squeeze, 1);
    ink.fillText(text, 0, h * high * 0.04);
    ink.restore();
  }
  if (bolts) for (const at of [0.2, 0.8]) { ink.fillStyle = css(0x8d918c); ink.beginPath(); ink.arc(x + w * at, y + h * 0.13, h * 0.035, 0, 7); ink.fill(); }
}

export function pictureOf({ canvas }, name) {
  const texture = new CanvasTexture(canvas);
  return Object.assign(texture, { name, colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}

// The red car's two, side by side: the back one, then the front one
export function createPlates(look) {
  const plate = plateOf(look), [w, h] = plate.size, high = 256, wide = Math.round(high * w / h), sheet = createCanvas(wide * 2, high), [number] = NUMBERS[look.vehicles.plate] ?? NUMBERS.hongkong;
  drawPlate(sheet.ink, 0, 0, wide, high, plate, number);
  drawPlate(sheet.ink, wide, 0, wide, high, plate, number, true);
  return pictureOf(sheet, 'plates');
}
