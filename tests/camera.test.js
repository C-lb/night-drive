import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { overlap, solidOf, boxAt } from '../src/game/hits.js';
import { createCamera } from '../src/render/camera.js';

const DT = 1 / 60, origin = { x: 0, z: 0 };
const state = more => ({ x: 0, y: 0, z: 0, heading: 0, speed: 0, steer: 0, ...more });
const headingOf = view => { view.camera.updateMatrixWorld(); const v = new Vector3(0, 0, -1).transformDirection(view.camera.matrixWorld); return Math.atan2(v.x, v.z); };
const settle = (view, s, solids) => { for (let n = 0; n < 200; n++) view.update(s, origin, DT, solids); return view.camera.position; };

describe('the camera', () => {
  it('is behind the car and looks a little into a turn, more to the left with rising heading', () => {
    const view = createCamera();
    settle(view, state({ speed: 6 }));
    expect(view.camera.position.z).toBeLessThan(-6);
    expect(headingOf(view)).toBeCloseTo(0);
    settle(view, state({ speed: 6, steer: -0.3 })); // steer is positive to the right
    expect(headingOf(view)).toBeGreaterThan(0.08);
    settle(view, state({ speed: 6, steer: 0.3 }));
    expect(headingOf(view)).toBeLessThan(-0.08);
  });
  it.each([0, 4, 14, 25])('shows the whole back of the car at %i m/s', speed => {
    const view = createCamera();
    settle(view, state({ speed }));
    view.camera.updateProjectionMatrix();
    view.camera.updateMatrixWorld();
    expect(new Vector3(0, 0, -2.2).project(view.camera).y).toBeGreaterThan(-0.97); // where the bumper stands over the road
  });
  it.each(['chase', 'low'])('%s stays out of a building and a column behind the car', mode => {
    const view = createCamera();
    view.setMode(mode);
    for (const solid of [solidOf([[-30, -3], [30, -3], [30, -40], [-30, -40]]), boxAt(0.2, -6.4, 0, 1, 1.2), boxAt(-1.4, -5, 0, 1, 1.2)]) {
      const { x, z } = settle(view, state(), [solid]);
      expect(overlap(boxAt(x, z, 0, 0.5, 0.5), solid)).toBeNull();
    }
  });
  it('goes by the drawn world’s origin', () => {
    const view = createCamera();
    view.update(state({ x: 5000, z: 7000 }), { x: 5000, z: 7000 }, DT, [boxAt(5000, 6993.4, 0, 2, 2)]);
    expect(Math.hypot(view.camera.position.x, view.camera.position.z)).toBeLessThan(12);
  });
});
