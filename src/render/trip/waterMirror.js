// The country upside down, for the water. Like ../mirror.js, but the water may lie at any
// height, and what is under it must not show: the near side of the view is cut along its surface.

import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Plane, RenderTarget, Vector3, Vector4 } from 'three/webgpu';

const MORE = 1.08; // how much more it shows than the screen, for what waves reflect from beside it

// trim(camera) leaves out what `camera` can't see.
export function createWaterMirror(trim) {
  const target = new RenderTarget(2, 2, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  target.texture.name = 'output';
  const camera = new PerspectiveCamera(), at = new Vector3(), to = new Vector3(), seen = new Matrix4(), plane = new Plane(), cut = new Vector4();
  camera.layers.set(0);

  return {
    texture: target.texture, target, camera, seen, level: null, // the water's height, or null while there is none to see
    drawn: false,
    setSize(width, height) { target.setSize(Math.max(2, Math.round(width)), Math.max(2, Math.round(height))); },
    render(renderer, scene, eye, projection) {
      const { level } = this;
      at.setFromMatrixPosition(eye.matrixWorld);
      this.drawn = level !== null && at.y > level + 0.2;
      if (!this.drawn) return;
      to.set(0, 0, -1).transformDirection(eye.matrixWorld).add(at);
      camera.up.set(0, 1, 0).transformDirection(eye.matrixWorld);
      camera.up.y *= -1;
      camera.position.set(at.x, 2 * level - at.y, at.z);
      camera.near = eye.near;
      camera.far = eye.far;
      camera.coordinateSystem = eye.coordinateSystem;
      camera.lookAt(to.x, 2 * level - to.y, to.z);
      camera.updateMatrixWorld();
      const { projectionMatrix } = camera, m = projectionMatrix.copy(projection).elements;
      m[0] /= MORE;
      m[5] /= MORE;
      camera.projectionMatrixInverse.copy(projectionMatrix).invert();
      seen.multiplyMatrices(projectionMatrix, camera.matrixWorldInverse);
      trim(camera);
      // Eric Lengyel's way to put the near side of a view along any plane
      plane.set(to.set(0, 1, 0), 0.05 - level).applyMatrix4(camera.matrixWorldInverse);
      cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      cut.multiplyScalar(1 / cut.dot({ x: (Math.sign(cut.x) + m[8]) / m[0], y: (Math.sign(cut.y) + m[9]) / m[5], z: -1, w: (1 + m[10]) / m[14] }));
      [m[2], m[6], m[10], m[14]] = [cut.x, cut.y, cut.z, cut.w];
      renderer.setMRT(null);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
    dispose: () => target.dispose(),
  };
}
