// From the scene to the screen, a step at a time:
//
//   mirror   the city upside down, for the wet road (mirror.js)
//   scene    light, and how far each pixel moved since the last frame
//   corners  the soft dark where surfaces meet
//   steady   blends in the frames before, which smooths edges and grain
//   bloom    the glow round bright things: ever smaller copies, added up again
//   finish   tone mapping, a little colour grading, a vignette, a softer distance, and grain
//   rain     on top of it all (rain.js)

import { createRain } from './rain.js';
import { DepthTexture, HalfFloatType, LinearFilter, LinearSRGBColorSpace, Matrix4, NoToneMapping, NodeMaterial, QuadMesh, RenderTarget, RGFormat, Vector2, Vector4 } from 'three/webgpu';
import { Fn, If, abs, agxToneMapping, cos, cross, float, normalize, select, sin, dot, interleavedGradientNoise, max, min, mix, mrt, output, sRGBTransferOETF, saturate, screenCoordinate, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';

const BLOOM = { strength: 0.06, threshold: 0.6, most: 24, wide: 0.8 };
const GRADE = { exposure: 1.15, contrast: 1.19, saturation: 1.2, vignette: 0.24 };
const CORNERS = { reach: 1.5, looks: 8, strength: 2.1 }; // metres
const SOFT = { from: 40, full: 200, much: 0.7 }; // metres, and how much of a pixel's edge is lost there
const GRAIN = 1.6 / 255;
const JITTERS = 16;
const luminance = c => dot(c, vec3(0.2126, 0.7152, 0.0722));

const halton = (n, base) => { let f = 1, r = 0; for (; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };

function pass(name, fragment, extra) {
  const material = new NodeMaterial();
  Object.assign(material, { name, depthTest: false, depthWrite: false, fog: false, lights: false }, extra);
  material.outputNode = Fn(fragment)();
  const quad = new QuadMesh(material);
  quad.name = name;
  return quad;
}
const target = (name, options) => {
  const t = new RenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, ...options });
  t.texture.name = 'output';
  return t;
};

// `shading` is what createShading() returns, and `mirror` what createMirror() does: the road
// needs the mirror's picture before there is anything to draw.
// `own`: what of GRADE it wants otherwise, and `soft`, how soft the distance is.
export function createPost(renderer, scene, camera, shading, mirror, own = {}) {
  const grade = { ...GRADE, soft: SOFT.much, ...own };
  Object.assign(renderer, { toneMapping: NoToneMapping, outputColorSpace: LinearSRGBColorSpace });
  const sceneMrt = mrt({ output, velocity: shading.motion });
  const drawn = target('scene', { depthBuffer: true, count: 2 });
  drawn.depthTexture = new DepthTexture(2, 2);
  drawn.textures[0].name = 'output';
  Object.assign(drawn.textures[1], { name: 'velocity', format: RGFormat });
  const cornered = target('corners');
  const history = [target('steady a'), target('steady b')], levels = Array.from({ length: 6 }, (_, n) => ({ down: target(`down ${n}`), up: target(`up ${n}`) }));

  // ---- Corners ----
  const light = texture(drawn.textures[0]), depth = texture(drawn.depthTexture), lens = uniform(new Vector4()), turn = uniform(0), dark = uniform(1); // lens: half width and height at 1 m, near, far
  const farAt = q => lens.z.mul(lens.w).div(lens.w.sub(depth.sample(q).level(0).x.mul(lens.w.sub(lens.z))));
  const corners = pass('corners', () => {
    const at = uv();
    const placeAt = q => { const z = farAt(q).toVar(); return vec3(q.x.mul(2).sub(1).mul(lens.x).mul(z), q.y.mul(-2).add(1).mul(lens.y).mul(z), z.negate()); };
    const here = light.sample(at).level(0).toVar(), p = placeAt(at).toVar(), far = p.z.negate(), open = float(0).toVar();
    If(far.lessThan(150), () => {
      const nearer = (a, b) => select(abs(a.z).lessThan(abs(b.z)), a, b), dx = vec2(texel.x, 0), dy = vec2(0, texel.y);
      const across = nearer(placeAt(at.add(dx)).sub(p).toVar(), p.sub(placeAt(at.sub(dx))).toVar()).toVar(), down = nearer(placeAt(at.add(dy)).sub(p).toVar(), p.sub(placeAt(at.sub(dy))).toVar()).toVar();
      const n = normalize(cross(down, across)).toVar(), wide = min(float(CORNERS.reach).div(far.mul(lens.y).mul(2)), 0.16), spin = interleavedGradientNoise(screenCoordinate.xy.add(turn.mul(5.588238))).mul(6.2832).toVar();
      for (let k = 0; k < CORNERS.looks; k++) {
        const r = Math.sqrt((k + 0.5) / CORNERS.looks), angle = spin.add(k * 2.39996), q = at.add(vec2(cos(angle).mul(texel.x.div(texel.y)), sin(angle)).mul(wide.mul(r)));
        const v = placeAt(q).sub(p).toVar(), d = v.dot(v).toVar();
        open.addAssign(v.dot(n).sub(far.mul(0.0025).add(0.015)).max(0).div(d.add(0.08)).mul(saturate(float(1).sub(d.div(CORNERS.reach ** 2 * 1.6)))));
      }
    });
    // Lamps and signs shine whatever stands near them.
    const kept = saturate(luminance(here.rgb).sub(0.35).mul(1.6)), shade = open.mul(CORNERS.strength / CORNERS.looks).oneMinus().max(0.25);
    return vec4(here.rgb.mul(mix(mix(1, shade, dark), 1, kept)), 1);
  });

  // ---- Steady ----
  const now = texture(cornered.texture), moved = texture(drawn.textures[1]), past = texture(history[0].texture), texel = uniform(new Vector2()), fresh = uniform(1);
  const squash = c => c.div(luminance(c).add(1)), expand = c => c.div(luminance(c).oneMinus().max(0.02));
  const toY = c => vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25)));
  const toRgb = c => vec3(c.x.add(c.y).sub(c.z), c.x.add(c.z), c.x.sub(c.y).sub(c.z));
  // Sharper than a plain look-up: five bilinear ones for a Catmull-Rom curve
  const sharp = Fn(([at]) => {
    const size = texel.reciprocal(), place = at.mul(size), centre = place.sub(0.5).floor().add(0.5).toVar(), f = place.sub(centre).toVar();
    const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5));
    const w12 = w1.add(w2).toVar(), t0 = centre.sub(1).mul(texel).toVar(), t3 = centre.add(2).mul(texel).toVar(), t12 = centre.add(w2.div(w12)).mul(texel).toVar();
    const look = (x, y, w) => vec4(past.sample(vec2(x, y)).level(0).rgb, 1).mul(w);
    const sum = look(t12.x, t0.y, w12.x.mul(w0.y)).add(look(t0.x, t12.y, w0.x.mul(w12.y))).add(look(t12.x, t12.y, w12.x.mul(w12.y))).add(look(t3.x, t12.y, w3.x.mul(w12.y))).add(look(t12.x, t3.y, w12.x.mul(w3.y))).toVar();
    return sum.rgb.div(sum.a).max(0);
  });
  const steady = pass('steady', () => {
    const at = uv(), here = squash(now.sample(at).level(0).rgb.min(vec3(60))).toVar(), sum = vec3(0).toVar(), square = vec3(0).toVar(), motion = moved.sample(at).level(0).xy.toVar(), own = motion.div(texel).length().toVar();
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
      const near = at.add(vec2(x, y).mul(texel)), c = toY(squash(now.sample(near).level(0).rgb.min(vec3(60)))).toVar();
      sum.addAssign(c);
      square.addAssign(c.mul(c));
      if (x && y) { const m = moved.sample(near).level(0).xy.toVar(); motion.assign(m.dot(m).greaterThan(motion.dot(motion)).select(m, motion)); }
    }
    const mean = sum.div(9).toVar(), spread = square.div(9).sub(mean.mul(mean)).max(0).sqrt().mul(1.25).add(0.002).toVar();
    const from = at.sub(motion).toVar(), before = toY(squash(sharp(from))).toVar();
    const off = abs(before.sub(mean).div(spread)), most = max(off.x, max(off.y, off.z)), held = mean.add(before.sub(mean).div(max(most, 1)));
    const inside = step(0, from.x).mul(step(from.x, 1)).mul(step(0, from.y)).mul(step(from.y, 1)), speed = motion.div(texel).length();
    const share = max(mix(0.06, 0.14, saturate(speed.div(24))), max(fresh, inside.oneMinus()));
    // The alpha holds how fast a place moved across the picture, in pixels. Road that moves,
    // where something nearly still was a frame ago, has just come out from behind the car.
    // What was there before is the car, and would trail after it.
    const pastSpeed = [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]].map(([x, y]) => past.sample(from.add(vec2(x, y).mul(texel))).level(0).a).reduce((a, b) => min(a, b));
    const uncovered = saturate(own.sub(pastSpeed).div(own.add(0.01)).sub(0.3).mul(4)).mul(saturate(own.sub(1).div(2)));
    return vec4(expand(mix(toRgb(mix(held, mean, uncovered)), here, max(share, uncovered.mul(0.4)))).max(0), own);
  });

  // ---- Bloom ----
  const from = texture(history[0].texture), cell = uniform(new Vector2()), first = uniform(1);
  const down = pass('bloom down', () => {
    const at = uv(), get = (x, y) => from.sample(at.add(vec2(x, y).mul(cell))).level(0).rgb;
    const bright = c => { const l = luminance(c).toVar(), k = l.sub(BLOOM.threshold).max(0).div(l.max(0.001)); return mix(c, c.mul(k).min(vec3(BLOOM.most)), first); };
    const calm = c => c.div(mix(1, luminance(c).mul(0.25).add(1), first)); // or one bright dot would flash
    let sum = calm(bright(get(0, 0))).mul(0.25);
    for (const [x, y, w] of [[-1, -1, 0.125], [1, -1, 0.125], [-1, 1, 0.125], [1, 1, 0.125], [-2, 0, 0.0625], [2, 0, 0.0625], [0, -2, 0.0625], [0, 2, 0.0625]]) sum = sum.add(calm(bright(get(x, y))).mul(w));
    return vec4(sum, 1);
  });
  const small = texture(levels[1].up.texture), same = texture(levels[0].down.texture), smallCell = uniform(new Vector2());
  const up = pass('bloom up', () => {
    const at = uv(), get = (x, y) => small.sample(at.add(vec2(x, y).mul(smallCell))).level(0).rgb;
    let sum = get(0, 0).mul(4);
    for (const [x, y, w] of [[-1, 0, 2], [1, 0, 2], [0, -1, 2], [0, 1, 2], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]]) sum = sum.add(get(x, y).mul(w));
    return vec4(same.sample(at).level(0).rgb.add(sum.div(16).mul(BLOOM.wide)), 1);
  });

  // ---- Finish ----
  const picture = texture(history[0].texture), glow = texture(levels[0].up.texture), fade = uniform(1), exposure = uniform(grade.exposure), strength = uniform(BLOOM.strength), sharpen = uniform(0.18);
  const finish = pass('finish', () => {
    const at = uv(), get = (x, y) => picture.sample(at.add(vec2(x, y).mul(texel))).level(0).rgb.min(vec3(30));
    const middle = get(0, 0).toVar(), round = get(1, 0).add(get(-1, 0)).add(get(0, 1)).add(get(0, -1)).mul(0.25), edge = middle.sub(round).mul(mix(sharpen, float(grade.soft).negate(), smoothstep(SOFT.from, SOFT.full, farAt(at))));
    const light = middle.add(edge.clamp(middle.mul(-0.4), middle.mul(0.4))).max(0).add(glow.sample(at).level(0).rgb.mul(strength));
    const off = at.sub(0.5), dim = smoothstep(0.18, 0.62, off.dot(off).mul(1.25)).mul(grade.vignette).oneMinus();
    const toned = agxToneMapping(light.mul(dim), exposure).toVar();
    const shown = sRGBTransferOETF(toned).toVar(), grey = luminance(shown);
    const rich = mix(vec3(grey), shown, grade.saturation), deep = rich.sub(0.42).mul(grade.contrast).add(0.42);
    return vec4(saturate(deep.sub(0.012)).mul(fade).add(interleavedGradientNoise(screenCoordinate.xy.add(turn.mul(7.238))).sub(0.5).mul(2 * GRAIN)), 1);
  });

  const rain = createRain(shading, farAt);
  const size = new Vector2(), full = new Matrix4(), view = new Matrix4();
  let frame = 0, ping = 0, w = 0, h = 0, wasFull = null, cut = true;

  function resize(settings, scale) {
    renderer.getDrawingBufferSize(size);
    const nw = Math.max(2, Math.round(size.x * scale)), nh = Math.max(2, Math.round(size.y * scale));
    const mw = Math.round(nw * settings.mirrorScale), mh = Math.round(nh * settings.mirrorScale);
    if (mirror.target.width !== mw || mirror.target.height !== mh) mirror.setSize(mw, mh);
    if (nw === w && nh === h) return;
    [w, h] = [nw, nh];
    drawn.setSize(w, h);
    for (const t of [cornered, ...history]) t.setSize(w, h);
    levels.forEach(({ down: d, up: s }, n) => { const lw = Math.max(1, w >> n + 1), lh = Math.max(1, h >> n + 1); d.setSize(lw, lh); s.setSize(lw, lh); });
    texel.value.set(1 / w, 1 / h);
    cut = true;
  }

  return {
    fade, dark, sharpen, exposure, strength, targets: { drawn, history, levels },
    // The next frame starts afresh, for when the camera has jumped
    cut() { cut = true; },
    // `moved`: how far the origin went, so that the last frame can still be used
    shift({ x, z }) { wasFull?.multiply(new Matrix4().makeTranslation(x, 0, z)); },
    render(settings, scale, { trim }) {
      resize(settings, scale);
      const { u } = shading;
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      const plain = camera.projectionMatrix.clone();
      full.copy(plain).multiply(view.copy(camera.matrixWorld).invert());
      u.projection.value.copy(full);
      u.before.value.copy(wasFull ?? full);
      u.frame.value = frame % 64;
      u.taps.value = settings.taps;

      renderer.autoClear = true;
      u.mirror.value = 1;
      u.inscatter.value = 0;
      trim(settings.mirrorShare);
      mirror.render(renderer, scene, camera, plain);
      u.mirrorView.value.copy(mirror.seen);
      u.mirror.value = 0;
      u.inscatter.value = settings.inscatter;
      trim(settings.sceneShare);

      const n = frame % JITTERS + 1;
      camera.projectionMatrix.elements[8] += (halton(n, 2) - 0.5) * 2 / w;
      camera.projectionMatrix.elements[9] += (halton(n, 3) - 0.5) * 2 / h;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.setMRT(sceneMrt);
      renderer.setRenderTarget(drawn);
      renderer.render(scene, camera);
      renderer.setMRT(null);
      camera.projectionMatrix.copy(plain);
      camera.projectionMatrixInverse.copy(plain).invert();

      lens.value.set(1 / plain.elements[0], 1 / plain.elements[5], camera.near, camera.far);
      turn.value = frame % 64;
      renderer.setRenderTarget(cornered);
      corners.render(renderer);

      const next = history[ping], last = history[ping ^= 1];
      past.value = last.texture;
      fresh.value = cut ? 1 : 0;
      renderer.setRenderTarget(next);
      steady.render(renderer);

      const count = settings.bloomLevels;
      for (let k = 0; k < count; k++) {
        const source = k ? levels[k - 1].down : next;
        from.value = source.texture;
        cell.value.set(1 / source.width, 1 / source.height);
        first.value = k ? 0 : 1;
        renderer.setRenderTarget(levels[k].down);
        down.render(renderer);
      }
      for (let k = count - 2; k >= 0; k--) {
        const source = k === count - 2 ? levels[k + 1].down : levels[k + 1].up;
        small.value = source.texture;
        same.value = levels[k].down.texture;
        smallCell.value.set(1 / source.width, 1 / source.height);
        renderer.setRenderTarget(levels[k].up);
        up.render(renderer);
      }
      picture.value = next.texture;
      renderer.setRenderTarget(null);
      finish.render(renderer);
      rain.render(renderer, camera, settings.rain, size.x, size.y);

      (wasFull ??= new Matrix4()).copy(full);
      cut = false;
      frame++;
    },
    dispose() {
      for (const t of [drawn, cornered, ...history, ...levels.flatMap(l => [l.down, l.up])]) t.dispose();
      rain.dispose();
    },
  };
}
