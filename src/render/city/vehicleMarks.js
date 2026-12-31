// What is written on the other cars, in one picture for each look: number plates, the signs
// on taxis and buses, and the names of whoever owns the vans. All of it is made up.
//
//   0-128    plates, eight across: how they look behind, and under that in front
//   128-384  lit signs: a taxi's, and where a bus is going
//   384-864  names, six of them, with what isn't lettering left clear
//   864-992  the rest of the plates

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from 'three/webgpu';
import { floor, mod, step, vec2 } from 'three/tsl';
import { drawPlate, NUMBERS, plateOf } from '../plates.js';
import { createCanvas, css, joined } from './paint.js';

const SIZE = 1024, SANS = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "PingFang HK", "Noto Sans TC", Arial, sans-serif';

// Little drawings beside the names, in a square of 1 round the middle
const DRAWINGS = {
  drop: ink => { ink.moveTo(0, -0.46); ink.bezierCurveTo(0.1, -0.2, 0.34, 0, 0.34, 0.16); ink.arc(0, 0.16, 0.34, 0, Math.PI); ink.bezierCurveTo(-0.34, 0, -0.1, -0.2, 0, -0.46); },
  bulb: ink => { ink.arc(0, -0.1, 0.32, 0.75 * Math.PI, 0.25 * Math.PI); ink.lineTo(0.13, 0.26); ink.lineTo(-0.13, 0.26); ink.closePath(); ink.rect(-0.13, 0.31, 0.26, 0.06); ink.rect(-0.08, 0.41, 0.16, 0.05); },
  whale: ink => { ink.moveTo(-0.46, 0.08); ink.bezierCurveTo(-0.44, -0.3, 0.1, -0.32, 0.26, 0); ink.lineTo(0.36, -0.12); ink.lineTo(0.28, -0.3); ink.lineTo(0.42, -0.2); ink.lineTo(0.5, -0.32); ink.bezierCurveTo(0.5, 0.05, 0.36, 0.3, 0, 0.3); ink.bezierCurveTo(-0.3, 0.3, -0.46, 0.24, -0.46, 0.08); },
  cat: ink => { ink.moveTo(-0.34, -0.36); ink.lineTo(-0.14, -0.2); ink.lineTo(0.14, -0.2); ink.lineTo(0.34, -0.36); ink.bezierCurveTo(0.5, 0.2, 0.26, 0.38, 0, 0.38); ink.bezierCurveTo(-0.26, 0.38, -0.5, 0.2, -0.34, -0.36); },
  button: ink => { ink.arc(0, 0, 0.4, 0, 2 * Math.PI); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ink.moveTo(x * 0.13 + 0.065, y * 0.13); ink.arc(x * 0.13, y * 0.13, 0.065, 0, 2 * Math.PI, true); } },
  sock: ink => { ink.rect(-0.14, -0.44, 0.34, 0.1); ink.moveTo(-0.12, -0.3); ink.lineTo(0.18, -0.3); ink.lineTo(0.18, 0.16); ink.bezierCurveTo(0.18, 0.4, -0.1, 0.42, -0.28, 0.42); ink.bezierCurveTo(-0.48, 0.42, -0.46, 0.16, -0.28, 0.14); ink.bezierCurveTo(-0.16, 0.12, -0.12, 0.06, -0.12, -0.04); ink.closePath(); },
  teapot: ink => { ink.ellipse(-0.02, 0.1, 0.27, 0.23, 0, 0, 2 * Math.PI); ink.closePath(); ink.moveTo(0.2, 0.12); ink.lineTo(0.46, -0.14); ink.lineTo(0.38, -0.18); ink.lineTo(0.16, -0.02); ink.closePath(); ink.rect(-0.16, -0.19, 0.28, 0.04); ink.rect(-0.055, -0.28, 0.07, 0.06); ink.moveTo(-0.24, -0.06); ink.bezierCurveTo(-0.56, -0.16, -0.54, 0.32, -0.22, 0.22); ink.lineTo(-0.24, 0.15); ink.bezierCurveTo(-0.44, 0.2, -0.46, -0.04, -0.27, 0.01); ink.closePath(); },
};

function write(ink, text, x, y, high, most, weight = 700) {
  ink.font = `${weight} ${high}px ${SANS}`;
  const wide = ink.measureText(text).width;
  ink.save();
  ink.translate(x, y);
  ink.scale(Math.min(1, most / wide), 1);
  ink.fillText(text, 0, 0);
  ink.restore();
}

// look.vehicles: {plate, signs: [taxi, bus], names: [{text, small, ink, drawing}]}
export function paintMarks(look) {
  const { plate, signs = [], names = [] } = look.vehicles, colour = createCanvas(SIZE), clear = createCanvas(SIZE), { ink } = colour, drawn = NUMBERS[plate] ?? NUMBERS.hongkong;
  clear.ink.fillStyle = '#fff';
  clear.ink.fillRect(0, 0, SIZE, 384);
  clear.ink.fillRect(0, 864, SIZE, 128);
  const shape = plateOf(look), wide = 64 * shape.size[0] / shape.size[1];
  drawn.forEach((number, n) => {
    for (const front of [0, 1]) {
      ink.save();
      ink.translate(n % 8 * 128, (n < 8 ? 0 : 864) + front * 64);
      ink.scale(128 / wide, 1); // a long plate is squeezed to fit, and drawn out again on the car
      drawPlate(ink, 0, 0, wide, 64, shape, number, !!front);
      ink.restore();
    }
  });
  signs.forEach(({ text, small, back, ink: tint }, n) => {
    ink.fillStyle = css(back);
    ink.fillRect(n * 512, 128, 512, 256);
    Object.assign(ink, { fillStyle: css(tint), textAlign: 'center', textBaseline: 'middle' });
    write(ink, text, n * 512 + 256, small ? 230 : 262, small ? 130 : 170, 460);
    if (small) write(ink, small, n * 512 + 256, 340, 56, 440);
  });
  names.forEach(({ text, small, ink: tint, drawing }, n) => {
    const x = n % 2 * 512, y = 384 + Math.floor(n / 2) * 160;
    ink.fillStyle = css(tint);
    ink.fillRect(x, y, 512, 160);
    const mask = clear.ink;
    Object.assign(mask, { fillStyle: '#fff', textAlign: 'left', textBaseline: 'middle' });
    mask.save();
    mask.translate(x + 78, y + 78);
    mask.scale(128, 128);
    mask.beginPath();
    DRAWINGS[drawing](mask);
    mask.fill();
    mask.restore();
    write(mask, text, x + 158, y + 62, 72, 336);
    write(mask, small, x + 160, y + 124, 30, 330, 600);
  });
  // joined() takes the mask's red, which is 0 where nothing was drawn
  const texture = new DataTexture(joined(colour, clear), SIZE, SIZE, RGBAFormat);
  return Object.assign(texture, { name: 'vehicle marks', colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
}

// Places in the picture, for marks [across, up] on a shape
const place = (x, y, w, h, at) => vec2(at.x.mul(w).add(x), at.y.oneMinus().mul(h).add(y)).div(SIZE);
export const plateIn = (at, number) => { const front = floor(at.x.div(2)); return place(mod(number, 8).mul(128), front.mul(64).add(step(7.5, number).mul(864)), 128, 64, vec2(at.x.sub(front.mul(2)), at.y)); };
export const signIn = at => { const bus = floor(at.x.div(2)); return place(bus.mul(512), 128, 512, 256, vec2(at.x.sub(bus.mul(2)), at.y)); };
export const nameIn = (at, n) => place(mod(n, 2).mul(512), floor(n.div(2)).mul(160).add(384), 512, 160, at);
