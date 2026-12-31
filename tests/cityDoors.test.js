// Nothing hangs on a door or stands right against it

import { describe, expect, it } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { wholePiece } from '../src/render/city/block.js';
import { KIND } from '../src/render/city/content.js';
import { lookOf } from '../src/render/city/looks/index.js';

const REACH = 0.4, TALL = 2.3; // metres in front of the wall, and up from the ground

// Where shopMaterial.js draws the door of a front, as [metres from its middle, half its width].
// That of a house is on the one side or the other.
const doorsOf = ({ state, w }) => (state === 'door' ? [[0, 0.62]] : state === 'home' ? [[-0.26 * w, 0.54], [0.26 * w, 0.54]] : []);

describe.each(['hongkong', 'tokyo'])('the doors of %s', name => {
  const plan = createCityPlan('kestrel', name), look = lookOf(name), pieces = Array.from({ length: 64 }, (_, n) => wholePiece(plan, (n % 8) - 4, Math.floor(n / 8) - 4, look));

  it('have nothing in front of them', () => {
    let doors = 0;
    const covered = [];
    for (const content of pieces) for (const shop of content.shops) for (const [middle, half] of doorsOf(shop)) {
      doors++;
      const sin = Math.sin(shop.yaw), cos = Math.cos(shop.yaw);
      for (const box of content.boxes) {
        const dx = box.x - shop.x, dz = box.z - shop.z;
        if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || box.sx > 6 || box.sz > 6) continue;
        const { y, sy } = content.levelOf(box), turn = box.yaw - shop.yaw, c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn)), side = dx * cos - dz * sin - middle, out = dx * sin + dz * cos;
        if (Math.abs(side) > half - 0.02 + (box.sx * c + box.sz * s) / 2 || out < 0 || out - (box.sx * s + box.sz * c) / 2 > REACH) continue;
        if (y - sy / 2 > TALL || y + sy / 2 < 0.35 || y + sy / 2 > 3 && box.sx < 0.13) continue; // rain pipes and scaffolding go all the way up
        if (shop.state === 'home' && (out > 0.16 || ![KIND.enamel, KIND.metal, KIND.dark].includes(box.kind))) continue; // pots by houses may be under the window
        covered.push(`${shop.state} ${shop.w.toFixed(2)}: ${box.kind} ${box.sx.toFixed(2)} x ${sy.toFixed(2)} x ${box.sz.toFixed(2)} at ${side.toFixed(2)}, ${y.toFixed(2)}, ${out.toFixed(2)}`);
      }
    }
    expect(doors).toBeGreaterThan(40);
    expect(covered).toEqual([]);
  });

  it('still have meters beside them or on shutters here and there', () => {
    const boxes = pieces.flatMap(content => content.boxes).filter(b => Math.abs(b.sx - 0.22) < 1e-6 && Math.abs(b.sy - 0.32) < 1e-6);
    expect(boxes.length / pieces.length).toBeGreaterThan(0.5);
  });
});
