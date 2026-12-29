// Pictures made with a 2D canvas, and turned into textures. Loading time only.

import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three/webgpu';

export function createCanvas(width, height = width) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const ink = canvas.getContext('2d', { willReadFrequently: true });
  if (!ink) throw new Error('This browser gave no 2D canvas to paint on.');
  return { canvas, ink, width, height };
}

export const css = (hex, alpha = 1) => `rgba(${hex >> 16 & 255},${hex >> 8 & 255},${hex & 255},${alpha})`;
export const grey = (level, alpha = 1) => `rgba(${level},${level},${level},${alpha})`;
export const shade = (hex, by) => [16, 8, 0].reduce((sum, bit) => sum | Math.max(0, Math.min(255, Math.round((hex >> bit & 255) * by))) << bit, 0);

// A soft copy: shrunk and drawn large again. canvas filters don't work in every browser.
export function blurred({ canvas, width, height }, factor) {
  const small = createCanvas(Math.max(1, Math.round(width / factor)), Math.max(1, Math.round(height / factor))), large = createCanvas(width, height);
  small.ink.imageSmoothingQuality = 'high';
  small.ink.drawImage(canvas, 0, 0, small.width, small.height);
  large.ink.imageSmoothingEnabled = true;
  large.ink.imageSmoothingQuality = 'high';
  large.ink.drawImage(small.canvas, 0, 0, width, height);
  return large;
}

export function speckle(ink, rng, x, y, w, h, count, size, colours) {
  for (let n = 0; n < count; n++) {
    ink.fillStyle = colours[Math.floor(rng() * colours.length)];
    const s = size * (0.4 + rng());
    ink.fillRect(x + rng() * w, y + rng() * h, s, s);
  }
}

// Pixels of a colour picture with another picture's red as alpha.
export function joined(colour, alpha) {
  const { width, height } = colour, out = colour.ink.getImageData(0, 0, width, height).data;
  const from = alpha.ink.getImageData(0, 0, width, height).data;
  for (let n = 3; n < out.length; n += 4) out[n] = from[n - 3];
  return out;
}

export function layersOf(pictures, size, { srgb = true, repeat = true, name } = {}) {
  const data = new Uint8Array(size * size * 4 * pictures.length);
  pictures.forEach((picture, n) => data.set(picture, n * size * size * 4));
  const texture = new DataArrayTexture(data, size, size, pictures.length);
  Object.assign(texture, {
    name, format: RGBAFormat, type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : NoColorSpace,
    magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true,
  });
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.onUpdate = () => { texture.image.data = null; }; // the graphics card has it now
  return texture;
}
