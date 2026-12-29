// Coloured light in the streets, kept as a grid of cells round the car: how much light
// of each colour reaches a cell from every sign, lamp and shop window near it. Surfaces
// read the cell in front of them (shading.js), so thousands of lights cost one look-up.
//
// The grid repeats every PERIOD metres, and only the cells near the car are in use.
// Sums are kept in whole numbers, so that taking a light away leaves exactly nothing.
// This file has no three in it; lightTexture.js puts the grid on the graphics card.

export const CELL = 4, CELL_UP = 3.5, ACROSS = 384, UP = 14, PERIOD = CELL * ACROSS;
const ONE = 4096; // a light level of 1
export const SOFT = 2.2; // square metres: keeps a light from being endless close up
const FAINTEST = 0.022;

const channel = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const linear = hex => [channel(hex >> 16 & 255), channel(hex >> 8 & 255), channel(hex & 255)];
export const reachOf = power => Math.min(24, Math.sqrt(power / FAINTEST) * 0.62);
const wrap = n => ((n % ACROSS) + ACROSS) % ACROSS;

export function createLightGrid() {
  const cells = new Int32Array(ACROSS * UP * ACROSS * 3);

  // Adds lights to the grid, or takes the very same ones away with sign = -1. (x, z) is
  // where their coordinates start in the world. Returns the box of cells it changed.
  function add(lights, x, z, sign = 1) {
    const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const light of lights) {
      const reach = reachOf(light.power), lx = (x + light.x) / CELL - 0.5, ly = light.y / CELL_UP - 0.5, lz = (z + light.z) / CELL - 0.5;
      const across = reach / CELL, up = reach / CELL_UP, [r, g, b] = linear(light.colour), nx = Math.sin(light.yaw), nz = Math.cos(light.yaw);
      const x0 = Math.ceil(lx - across), x1 = Math.floor(lx + across), z0 = Math.ceil(lz - across), z1 = Math.floor(lz + across);
      const y0 = Math.max(0, Math.ceil(ly - up)), y1 = Math.min(UP - 2, Math.floor(ly + up)); // the top layer stays dark
      box.x0 = Math.min(box.x0, x0); box.x1 = Math.max(box.x1, x1); box.z0 = Math.min(box.z0, z0); box.z1 = Math.max(box.z1, z1);
      for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const dx = (i - lx) * CELL, dy = (j - ly) * CELL_UP, dz = (k - lz) * CELL, far = dx * dx + dy * dy + dz * dz, edge = 1 - far / (reach * reach);
        if (edge <= 0) continue;
        let level = light.power / (far + SOFT) * edge * edge;
        const front = (dx * nx + dz * nz) / Math.sqrt(far + 1);
        if (!light.wide) level *= Math.min(1, Math.max(0, front * 1.6 + 0.35)); // shines one way
        else if (light.lamp && dy > 0) level *= 0.25;                      // a street lamp has a hood
        const at = (wrap(i) + ACROSS * (j + UP * wrap(k))) * 3;
        cells[at] += sign * Math.round(level * r * ONE);
        cells[at + 1] += sign * Math.round(level * g * ONE);
        cells[at + 2] += sign * Math.round(level * b * ONE);
      }
    }
    return box;
  }

  return {
    cells, add,
    // The light in a cell, 0 to anything
    at(i, j, k) { const n = (wrap(i) + ACROSS * (j + UP * wrap(k))) * 3; return [cells[n] / ONE, cells[n + 1] / ONE, cells[n + 2] / ONE]; },
    get empty() { return cells.every(v => v === 0); },
  };
}

// The parts of a box of cells that lie together once it is wrapped round the grid
export function wrapped({ x0, x1, z0, z1 }) {
  const cut = (a, b) => {
    const from = wrap(a), count = Math.min(b - a + 1, ACROSS);
    return from + count <= ACROSS ? [[from, count]] : [[from, ACROSS - from], [0, from + count - ACROSS]];
  };
  return x1 < x0 ? [] : cut(x0, x1).flatMap(([x, w]) => cut(z0, z1).map(([z, d]) => ({ x, z, w, d })));
}
