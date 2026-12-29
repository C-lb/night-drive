// Puts the light grid on the graphics card, a changed part at a time.

import { ClampToEdgeWrapping, Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat } from 'three/webgpu';
import { ACROSS, createLightGrid, UP, wrapped } from './lightGrid.js';

const SCALE = 1 / 4096, ONE = DataUtils.toHalfFloat(1);

export function createLightTexture(renderer) {
  const grid = createLightGrid(), texture = new Data3DTexture(new Uint16Array(ACROSS * UP * ACROSS * 4), ACROSS, UP, ACROSS);
  Object.assign(texture, {
    name: 'light', format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false,
    wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, wrapR: RepeatWrapping, unpackAlignment: 1, needsUpdate: true,
  });
  renderer.initTexture(texture);
  texture.image.data = null;
  const { device } = renderer.backend, { texture: gpu } = renderer.backend.get(texture);
  let room = new Uint16Array(0);

  function send(box) {
    for (const { x, z, w, d } of wrapped(box)) {
      const size = w * UP * d * 4;
      if (room.length < size) room = new Uint16Array(size);
      let to = 0;
      for (let k = 0; k < d; k++) for (let j = 0; j < UP; j++) {
        let from = (x + ACROSS * (j + UP * (z + k))) * 3;
        for (let i = 0; i < w; i++) {
          for (let c = 0; c < 3; c++, from++) { const v = grid.cells[from]; room[to++] = v ? DataUtils.toHalfFloat(v * SCALE) : 0; }
          room[to++] = ONE;
        }
      }
      device.queue.writeTexture({ texture: gpu, origin: [x, 0, z] }, room, { bytesPerRow: w * 8, rowsPerImage: UP }, [w, UP, d]);
    }
  }

  return {
    texture, grid,
    add(lights, x, z, sign) { send(grid.add(lights, x, z, sign)); },
    dispose: () => texture.dispose(),
  };
}
