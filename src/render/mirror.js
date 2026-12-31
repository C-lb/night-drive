// A picture of the city upside down, for the wet road. The only place that takes the
// ground to be flat, at y = 0. The road itself is on its own layer and left out.

import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, RenderTarget, Vector3 } from 'three/webgpu';

export const GROUND_LAYER = 1;
const MORE = 1.18; // how much more of the city it shows than the screen: rough road reflects what is beside it too

export function createMirror() {
  const target = new RenderTarget(2, 2, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  target.texture.name = 'output';
  const camera = new PerspectiveCamera(), at = new Vector3(), to = new Vector3(), seen = new Matrix4(); // seen: from the world to the picture
  camera.layers.set(0);

  return {
    texture: target.texture, target, camera, seen,
    setSize(width, height) { target.setSize(Math.max(2, Math.round(width)), Math.max(2, Math.round(height))); },
    // `eye` is the camera; `projection` is its matrix without jitter.
    render(renderer, scene, eye, projection) {
      at.setFromMatrixPosition(eye.matrixWorld);
      to.set(0, 0, -1).transformDirection(eye.matrixWorld).add(at);
      camera.up.set(0, 1, 0).transformDirection(eye.matrixWorld);
      camera.up.y *= -1;
      camera.position.set(at.x, -at.y, at.z);
      camera.near = eye.near;
      camera.far = eye.far;
      camera.lookAt(to.x, -to.y, to.z);
      camera.updateMatrixWorld();
      camera.projectionMatrix.copy(projection);
      camera.projectionMatrix.elements[0] /= MORE;
      camera.projectionMatrix.elements[5] /= MORE;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      renderer.setMRT(null);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    },
    dispose: () => target.dispose(),
  };
}
