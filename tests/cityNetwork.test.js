import { describe, expect, test } from 'vitest';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createCityNetwork, NOTICE } from '../src/drive/cityNetwork.js';
import { makeRng } from '../src/drive/rng.js';

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => from + k);
const HOME = range(-4, 4);
const OUT = 900; // junctions; at least 100km in every style
const FAR = range(OUT - 2, OUT + 2);
const HEADINGS = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 };
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const first = seg => seg.points[0];
const last = seg => seg.points[seg.points.length - 1];
// Both driving sides in full. The other styles differ only in sizes; add one here after changing its numbers.
describe.each([['hongkong', 'left', 'right'], ['newyork', 'right', 'left'], ['chongqing', 'right', 'left']])('%s, keeping %s', (styleId, side, across) => {
  const plan = createCityPlan('network test', styleId);
  const net = createCityNetwork(plan);
  const lanesOf = (dir, i, j) => (dir[1] === 'z' ? plan.streetX(i) : plan.streetZ(j)).lanes;

  // Every lane that leads into junction i, j, then everything reachable across it.
  function lanesInto(network, i, j) {
    const lanes = [];
    for (const dir of Object.keys(HEADINGS)) {
      for (let k = 0; k < lanesOf(dir, i, j); k++) lanes.push(network.segment(`lane/${i}/${j}/${dir}/${k}`));
    }
    return lanes;
  }
  function patch(network, at, atZ = at) {
    const lanes = at.flatMap(i => atZ.flatMap(j => lanesInto(network, i, j)));
    const crossings = lanes.flatMap(lane => lane.next.map(id => ({ from: lane, seg: network.segment(id) })));
    return { lanes, crossings, all: [...lanes, ...crossings.map(c => c.seg)] };
  }
  const home = patch(net, HOME), far = patch(net, FAR);
  const farOut = patch(net, FAR, range(-OUT - 2, -OUT + 2));

  test('the same seed gives the same roads', () => {
    const again = patch(createCityNetwork(createCityPlan('network test', styleId)), HOME);
    expect(again.all).toEqual(home.all);
    const other = createCityNetwork(createCityPlan('another', styleId));
    expect(other.segment('lane/0/0/+z/0').points).not.toEqual(net.segment('lane/0/0/+z/0').points);
  });

  test(`a driver heading along +Z has +X on their left, so keeping ${side} puts them on the ${side === 'left' ? '+X' : '-X'} side`, () => {
    const { lanes, halfWidth, centre } = plan.streetX(0);
    const seg = net.segment(`lane/0/0/+z/${lanes - 1}`);
    expect(first(seg).heading).toBe(0);
    expect(last(seg).z).toBeGreaterThan(first(seg).z);
    if (side === 'left') {
      expect(first(seg).x).toBeGreaterThan(centre);
      expect(first(seg).x).toBeLessThan(centre + halfWidth);
    } else {
      expect(first(seg).x).toBeLessThan(centre);
      expect(first(seg).x).toBeGreaterThan(centre - halfWidth);
    }
    // Turning left takes them to +X, turning right to -X.
    const left = home.crossings.find(c => c.seg.turn === 'left' && first(c.seg).heading === 0).seg;
    expect(last(left).x).toBeGreaterThan(first(left).x);
    expect(last(left).heading).toBeCloseTo(Math.PI / 2, 9);
    const right = home.crossings.find(c => c.seg.turn === 'right' && first(c.seg).heading === 0).seg;
    expect(last(right).x).toBeLessThan(first(right).x);
    expect(last(right).heading).toBeCloseTo(-Math.PI / 2, 9);
  });

  for (const [name, area] of [['at home', home], ['100km out', far], ['100km out the other way', farOut]]) {
    describe(name, () => {
      test('points are at most 2m apart, and s, heading and length agree with them', () => {
        for (const seg of area.all) {
          expect(first(seg).s).toBe(0);
          expect(last(seg).s).toBe(seg.length);
          for (let n = 1; n < seg.points.length; n++) {
            const a = seg.points[n - 1], b = seg.points[n];
            const step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
            expect(step).toBeGreaterThan(0.05);
            expect(step).toBeLessThanOrEqual(2 + 1e-9);
            expect(Math.abs(b.s - a.s - step)).toBeLessThan(0.02);
            const chord = Math.atan2(b.x - a.x, b.z - a.z);
            expect(Math.abs(angle(chord - (a.heading + b.heading) / 2))).toBeLessThan(0.02);
            // Never jumps by a full turn inside a segment.
            expect(Math.abs(b.heading - a.heading)).toBeLessThan(0.5);
          }
        }
      });

      test('every next segment exists and starts where this one ends', () => {
        for (const seg of area.all) {
          expect(seg.next.length).toBeGreaterThan(0);
          for (const id of seg.next) {
            const to = net.segment(id);
            expect(to.id).toBe(id);
            expect(to.kind).not.toBe(seg.kind);
            expect(Math.hypot(first(to).x - last(seg).x, first(to).z - last(seg).z)).toBeLessThan(0.01);
            expect(Math.abs(angle(first(to).heading - last(seg).heading))).toBeLessThan(Math.PI / 180);
          }
        }
      });

      test('lanes keep to their side, and neighbours are the same-direction lanes beside them', () => {
        for (const seg of area.lanes) {
          const [, i, j, dir, k] = seg.id.split('/');
          const street = dir[1] === 'z' ? plan.streetX(+i) : plan.streetZ(+j);
          const h = HEADINGS[dir];
          for (const p of seg.points) {
            expect(Math.abs(angle(p.heading - h))).toBeLessThan(1e-9);
            const off = dir[1] === 'z' ? p.x - street.centre : p.z - street.centre;
            const left = off * (dir[1] === 'z' ? Math.cos(h) : -Math.sin(h));
            const keep = side === 'left' ? left : -left;
            expect(keep).toBeGreaterThan(street.laneWidth / 2 - 1e-6);
            expect(keep).toBeLessThan(street.halfWidth - street.laneWidth / 2);
          }
          // Lane 0 is the one by the kerb.
          expect(seg.beside[side] === null).toBe(+k === 0);
          expect(seg.beside[across] === null).toBe(+k === street.lanes - 1);
          for (const to of ['left', 'right']) {
            if (!seg.beside[to]) continue;
            const other = net.segment(seg.beside[to]);
            expect(other.beside[to === 'left' ? 'right' : 'left']).toBe(seg.id);
            expect(other.length).toBe(seg.length);
            const a = first(seg), b = first(other), sign = to === 'left' ? 1 : -1;
            expect(b.x - a.x).toBeCloseTo(sign * street.laneWidth * Math.cos(h), 6);
            expect(b.z - a.z).toBeCloseTo(-sign * street.laneWidth * Math.sin(h), 6);
          }
        }
        for (const { seg } of area.crossings) expect(seg.beside).toEqual({ left: null, right: null });
      });

      test('lefts leave the leftmost lane, rights the rightmost, straight on from any', () => {
        const count = { left: 0, right: 0, straight: 0 };
        for (const lane of area.lanes) {
          const [, i, j, , k] = lane.id.split('/').map((t, n) => (n === 3 ? t : +t));
          const turns = lane.next.map(id => net.segment(id).turn).sort();
          const lanes = lanesOf(lane.id.split('/')[3], i, j);
          const want = ['straight'];
          if (k === 0) want.push(side);
          if (k === lanes - 1 && plan.junction(i, j).crossTurns) want.push(across);
          expect(turns).toEqual(want.sort());
        }
        for (const { from, seg } of area.crossings) {
          count[seg.turn]++;
          const to = net.segment(seg.next[0]);
          expect(seg.next).toHaveLength(1);
          const change = angle(last(seg).heading - first(seg).heading);
          expect(change).toBeCloseTo({ left: 1, right: -1, straight: 0 }[seg.turn] * Math.PI / 2, 6);
          // Into the usual lane, or into one further over that makes the bend wider.
          if (seg.turn !== 'straight') {
            const size = a => { // of the bend that would end in that lane
              const p = first(seg), q = first(a);
              return Math.min(Math.abs((q.x - p.x) * Math.sin(p.heading) + (q.z - p.z) * Math.cos(p.heading)), Math.abs((q.x - p.x) * Math.cos(p.heading) - (q.z - p.z) * Math.sin(p.heading)));
            };
            const all = range(0, lanesOf(to.id.split('/')[3], +to.id.split('/')[1], +to.id.split('/')[2]) - 1).map(n => net.segment(to.id.replace(/\d+$/, n)));
            const usual = all.find(a => a.beside[seg.turn] === null);
            const widest = Math.max(...all.map(size));
            expect(size(to)).toBeGreaterThan(widest - 0.02);
            if (size(usual) > widest - 0.005) expect(to.id).toBe(usual.id);
          }
          if (seg.turn === 'straight') expect(to.id.split('/')[4]).toBe(from.id.split('/')[4]);
        }
        for (const turn in count) expect(count[turn]).toBeGreaterThan(3);
      });

      test('turns are taken as fast as 3 m/s² sideways allows, and never under 20km/h', () => {
        for (const { from, seg } of area.crossings) {
          if (seg.turn === 'straight') {
            expect(seg.limit).toBe(from.limit);
            continue;
          }
          expect(seg.limit * 3.6).toBeGreaterThan(20.4); // the car keeps to 98% of it
          let widest = 0;
          for (let n = 1; n < seg.points.length; n++) {
            const a = seg.points[n - 1], b = seg.points[n];
            const bend = Math.abs(b.heading - a.heading) / (b.s - a.s);
            expect(bend * seg.limit ** 2).toBeLessThanOrEqual(3);
            widest = Math.max(widest, bend);
          }
          expect(widest * seg.limit ** 2).toBeGreaterThan(2.7);
          // The wheel is straight at both ends, so nothing has to jerk.
          const [a, b] = seg.points, [y, z] = seg.points.slice(-2);
          expect(Math.abs(b.heading - a.heading) / b.s).toBeLessThan(widest * 0.6);
          expect(Math.abs(z.heading - y.heading) / (z.s - y.s)).toBeLessThan(widest * 0.6);
        }
      });

      test('the turn next to the kerb clears its rounded corner', () => {
        for (const { from, seg } of area.crossings) {
          if (seg.turn !== side) continue;
          const [, i, j] = from.id.split('/').map(Number);
          const a = first(seg), b = last(seg);
          const { x, z } = plan.junction(i, j);
          // The corner of the block that the turn goes round, and the way into that block.
          const sx = Math.sign(a.x - x) === Math.sign(b.x - x) ? Math.sign(a.x - x) : 0;
          const sz = Math.sign(a.z - z) === Math.sign(b.z - z) ? Math.sign(a.z - z) : 0;
          expect(sx * sz).not.toBe(0);
          const r = plan.junction(i, j).cornerRadius;
          const cx = x + sx * (plan.streetX(i).halfWidth + r), cz = z + sz * (plan.streetZ(j).halfWidth + r);
          for (const p of seg.points) {
            const inX = (cx - p.x) * sx, inZ = (cz - p.z) * sz;
            const gap = inX > 0 && inZ > 0 ? Math.hypot(inX, inZ) - r : Math.max(inX, inZ) - r;
            expect(gap).toBeGreaterThan(1.6);
          }
        }
      });
    });
  }

  test('no dead ends within 200 random walks of 50 junctions', () => {
    const rng = makeRng('walks');
    const network = createCityNetwork(createCityPlan('walks', styleId));
    const turns = { left: 0, right: 0, straight: 0 };
    for (let walk = 0; walk < 200; walk++) {
      let seg = walk ? network.segment(`lane/${walk * 7}/${-walk * 5}/+x/0`) : network.segment(network.start().id);
      for (let crossed = 0; crossed < 50;) {
        // It changes lanes at times: a turn may end in any lane, and not every lane has a turn.
        const beside = [seg.beside.left, seg.beside.right].filter(Boolean);
        if (beside.length && rng() < 0.5) seg = network.segment(beside[Math.floor(rng() * beside.length)]);
        const to = network.segment(seg.next[Math.floor(rng() * seg.next.length)]);
        const a = last(seg), b = first(to);
        if (!(Math.hypot(a.x - b.x, a.z - b.z) < 0.01)) throw new Error(`${seg.id} does not meet ${to.id}`);
        if (to.kind === 'junction') { crossed++; turns[to.turn]++; }
        seg = to;
      }
    }
    expect(turns.left + turns.right + turns.straight).toBe(10000);
    expect(Math.min(...Object.values(turns))).toBeGreaterThan(300);
  });

  test('a drive starts on a lane', () => {
    const { id, s } = net.start();
    const seg = net.segment(id);
    expect(seg.kind).toBe('lane');
    expect(s).toBeGreaterThanOrEqual(0);
    expect(seg.length - s).toBeGreaterThan(40);
  });

  describe('traffic lights', () => {
    const DIRS = Object.keys(HEADINGS);
    const lights = (i, j) => DIRS.map(dir => `light/${i}/${j}/${dir}`);
    const JUNCTIONS = [...HOME.flatMap(i => HOME.map(j => [i, j])), ...FAR.map(i => [i, -i])];
    // Phases repeat every 48s; half seconds land inside every phase.
    const TIMES = range(-100, 400).map(t => t / 2 + 0.25);

    test('every lane has the light of its own approach; nothing inside a junction has one', () => {
      for (const area of [home, far]) {
        for (const seg of area.lanes) {
          const [, i, j, dir] = seg.id.split('/');
          expect(seg.light).toBe(`light/${i}/${j}/${dir}`);
        }
        for (const { seg } of area.crossings) expect(seg.light).toBe(null);
      }
    });

    test('approaches that share a phase have paths that never meet', () => {
      const near = (a, b) => a.points.some(p => b.points.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 2.6));
      let pairs = 0;
      for (const [i, j] of JUNCTIONS) {
        const ids = lights(i, j), lanes = lanesInto(net, i, j);
        const together = (a, b) => TIMES.some(t => net.lightState(a, t) !== 'red' && net.lightState(b, t) !== 'red');
        for (const a of ids) for (const b of ids) {
          if (a >= b || !together(a, b)) continue;
          pairs++;
          for (const p of lanes.filter(l => l.light === a)) for (const q of lanes.filter(l => l.light === b)) {
            for (const m of p.next) for (const n of q.next) {
              expect(near(net.segment(m), net.segment(n)), `${m} and ${n}`).toBe(false);
            }
          }
        }
      }
      expect(pairs).toBeGreaterThan(50);
    });

    // Called with rising times, throws as soon as the lights do something illegal.
    function legalWatcher(network, ids, greens = new Map()) {
      const was = new Map();
      let ambersOver = null;
      return t => {
        const open = new Set();
        for (const id of ids) {
          const state = network.lightState(id, t), before = was.get(id);
          if (state !== 'red') open.add(id.slice(-1));
          if (!before) { was.set(id, { state, since: null }); continue; }
          if (state === before.state) continue;
          const change = `${id}: ${before.state} to ${state} at ${t}`;
          if (!/: (green to amber|amber to red|red to green) at/.test(change)) throw new Error(change);
          if (before.state === 'amber') {
            if (before.since !== null && Math.abs(t - before.since - 3) > 0.06) throw new Error(`${change}, amber lasted ${t - before.since}`);
            ambersOver = t;
          }
          if (state === 'green') {
            if (ambersOver !== null && t - ambersOver < 1) throw new Error(`${change}, too soon after amber`);
            greens.set(id, (greens.get(id) ?? 0) + 1);
          }
          was.set(id, { state, since: t });
        }
        if (open.size > 1) throw new Error(`crossing directions both open at ${t}: ${ids}`);
      };
    }

    test('crossing directions are never green together; amber is 3s and all red at least 1s', () => {
      for (const [i, j] of JUNCTIONS.filter((_, n) => n % 5 === 0)) {
        const greens = new Map(), watch = legalWatcher(net, lights(i, j), greens);
        for (let t = 0; t < 100; t += 0.05) watch(t);
        // Everyone gets a turn, so nobody can wait for ever.
        for (const id of lights(i, j)) expect(greens.get(id)).toBeGreaterThanOrEqual(2);
      }
    });

    describe('coming up to a light', () => {
      const EVERY = JUNCTIONS.flatMap(([i, j]) => DIRS.map(dir => ({ i, j, id: `light/${i}/${j}/${dir}` })));

      // Drives up to each light in turn, asking 20 times a second, with an eta that wanders.
      // `far` is how long before arriving the car first asks.
      function arrive(network, { id }, at, far, watch = () => {}) {
        let state;
        for (let n = 0; n <= far * 20; n++) {
          const time = at + n / 20;
          const eta = Math.max(0, (far - n / 20) * (1 + 0.1 * Math.sin(n / 9)));
          network.requestGreen(id, eta, time);
          state = network.lightState(id, time);
          watch(time);
        }
        return state;
      }

      test('every one is green in time, 15 seconds before the car is there if it asks 31 ahead', () => {
        const network = createCityNetwork(createCityPlan('one', styleId)), rng = makeRng('arrive');
        // Asked at four times, so that being green anyway doesn't pass for being served.
        for (const [n, light] of EVERY.entries()) for (let k = 0; k < 4; k++) {
          const at = n * 2000 + k * 500 + rng() * 48;
          expect(arrive(network, light, at, 10), light.id).toBe('green');
          arrive(network, light, at + 250, 31, time => {
            if (time > at + 266) expect(network.lightState(light.id, time), light.id).toBe('green');
          });
        }
      });

      test('a light stays green until the car is through, however slow it is', () => {
        const network = createCityNetwork(createCityPlan('one', styleId));
        for (const [n, light] of EVERY.entries()) {
          const at = n * 1000 + n * 1.7;
          expect(arrive(network, light, at, 10), light.id).toBe('green');
          for (const k of range(1, 20)) {
            const time = at + 10 + k;
            network.requestGreen(light.id, 1, time);
            expect(network.lightState(light.id, time), `${light.id}, ${k}s later`).toBe('green');
          }
        }
      });

      test('every light at the junction keeps to legal changes before, during and after', () => {
        const network = createCityNetwork(createCityPlan('legal', styleId)), rng = makeRng('legal');
        for (const [n, light] of EVERY.entries()) {
          if (n % 2) continue;
          const at = n * 1000 + rng() * 48, ids = lights(light.i, light.j);
          const watch = legalWatcher(network, ids);
          for (let t = at - 30; t < at; t += 0.05) watch(t);
          const far = 2 + rng() * 14;
          arrive(network, light, at, far, watch);
          // Gone: nobody asks for this light any more.
          for (let t = at + far + 0.05; t < at + far + 120; t += 0.05) watch(t);
          // Back on the normal cycle.
          for (const id of ids) expect(network.lightState(id, at + far + 100)).toBe(net0.lightState(id, at + far + 100));
        }
      });
      const net0 = createCityNetwork(createCityPlan('legal', styleId));

      test('a car that never leaves cannot hold the others up for ever', () => {
        const network = createCityNetwork(createCityPlan('one', styleId));
        for (const { i, j, id } of EVERY.slice(0, 24)) {
          const ids = lights(i, j), wait = new Map(ids.map(x => [x, 0]));
          for (let t = 0; t < 1200; t += 0.25) {
            network.requestGreen(id, 0, t);
            for (const x of ids) {
              const state = network.lightState(x, t);
              wait.set(x, state === 'green' ? 0 : wait.get(x) + 0.25);
              expect(wait.get(x)).toBeLessThan(420); // five minutes, for a person who has stopped there
            }
          }
        }
      });

      test('asking once is enough, from near or far', () => {
        const network = createCityNetwork(createCityPlan('one', styleId)), rng = makeRng('once');
        const plain = createCityNetwork(createCityPlan('one', styleId));
        for (const [n, { id }] of EVERY.entries()) {
          const at = n * 1000 + rng() * 48, eta = 9 + rng() * 40;
          network.requestGreen(id, eta, at);
          // From a second before the car is due to a little after.
          for (const d of [-1, 0, 1, 2]) expect(network.lightState(id, at + eta + d)).toBe('green');
          // Nobody else is held up for a car that is still far off.
          for (let t = at; t < at + eta - NOTICE; t++) expect(network.lightState(id, t)).toBe(plain.lightState(id, t));
        }
      });

      test('an eta that means nothing changes nothing', () => {
        const network = createCityNetwork(createCityPlan('one', styleId));
        const plain = createCityNetwork(createCityPlan('one', styleId));
        for (const { id } of EVERY) for (const eta of [600, -5, Infinity, NaN, undefined]) {
          network.requestGreen(id, eta, 3);
          for (let t = 0; t < 48; t += 5) expect(network.lightState(id, t)).toBe(plain.lightState(id, t));
        }
      });

      test('a request without a proper time is ignored, and later ones still work', () => {
        for (const bad of [NaN, undefined, Infinity, -Infinity]) {
          const network = createCityNetwork(createCityPlan('one', styleId));
          const fresh = createCityNetwork(createCityPlan('one', styleId));
          const { id } = EVERY[0];
          const at = range(5, 60).find(t => fresh.lightState(id, t + 10) === 'red');
          network.requestGreen(id, 10, bad);
          for (let t = 0; t < 48; t += 1) expect(network.lightState(id, t)).toBe(fresh.lightState(id, t));
          network.requestGreen(id, 10, at);
          expect(network.lightState(id, at + 10), `after ${bad}`).toBe('green');
        }
      });

      test('reading another time, past or future, never disturbs the present', () => {
        const network = createCityNetwork(createCityPlan('one', styleId)), rng = makeRng('scan');
        for (const [n, { i, j, id }] of EVERY.entries()) {
          const at = n * 1000 + rng() * 48, ids = lights(i, j), watch = legalWatcher(network, ids);
          let atArrival;
          for (let k = -200; k < 1600; k++) {
            const time = at + k / 20;
            if (k >= 0 && k <= 200) network.requestGreen(id, 10 - k / 20, time);
            for (const x of ids) for (const away of [60, 35, -15]) network.lightState(x, time + away);
            watch(time);
            if (k === 200) atArrival = network.lightState(id, time);
          }
          expect(atArrival).toBe('green');
        }
      });

      test('a read ahead is what will show, if nobody asks again', () => {
        const network = createCityNetwork(createCityPlan('one', styleId)), rng = makeRng('ahead');
        for (const [n, { i, j, id }] of EVERY.entries()) {
          const at = n * 1000 + rng() * 48;
          network.requestGreen(id, rng() * 40, at);
          const times = range(0, 300).map(k => at + k / 3), ids = lights(i, j);
          const told = ids.map(x => times.map(t => network.lightState(x, t)));
          const seen = ids.map(() => []);
          for (const t of times) ids.forEach((x, m) => seen[m].push(network.lightState(x, t)));
          expect(seen).toEqual(told);
          const watch = legalWatcher(network, ids);
          for (let t = at - 20; t < at + 120; t += 0.05) watch(t);
        }
      });

      test('a green that its car has left is cut short for the next one, but by the rules', () => {
        const network = createCityNetwork(createCityPlan('one', styleId));
        for (const [n, { i, j, id }] of EVERY.entries()) {
          const at = n * 1000 + n * 1.7, ids = lights(i, j), watch = legalWatcher(network, ids), next = ids.find(x => x.at(-1) !== id.at(-1)); // the street across
          let green = null;
          for (let k = 0; k < 20 * 90; k++) {
            const time = at + k / 20, gone = k >= 20 * 60;
            if (k % 10 === 0) network.requestGreen(gone ? next : id, gone ? 5 : 1, time);
            watch(time);
            if (gone && green === null && network.lightState(next, time) === 'green') green = time - at - 60;
          }
          expect(green, `${id}, then ${next}`).toBeLessThan(12);
        }
      });

      test('several approaches asking at one junction', () => {
        const rng = makeRng('several');
        for (const [n, [i, j]] of JUNCTIONS.entries()) {
          const network = createCityNetwork(createCityPlan('one', styleId));
          const ids = lights(i, j), watch = legalWatcher(network, ids);
          // Cars turn up on every side every few seconds; half ask once, half keep asking.
          const cars = [];
          for (let k = 0; k < 6000; k++) {
            const time = n * 37 + k / 20;
            if (rng() < 0.01) {
              const car = { id: ids[Math.floor(rng() * 4)], due: time + rng() * 35, keeps: rng() < 0.5 };
              cars.push(car);
              if (!car.keeps) network.requestGreen(car.id, car.due - time, time);
            }
            for (const car of cars) {
              if (car.keeps && car.due > time) network.requestGreen(car.id, (car.due - time) * (1 + 0.2 * Math.sin(k)), time);
            }
            watch(time);
          }
        }
      });

      test('a crowd of requests elsewhere never drops a hold that is still on', () => {
        const network = createCityNetwork(createCityPlan('one', styleId));
        for (const [n, { i, j, id }] of EVERY.filter((_, m) => m % 10 === 0).entries()) {
          const at = 1000 * n + 5 * n, ids = lights(i, j), watch = legalWatcher(network, ids);
          let atArrival;
          for (let k = 0; k <= 1200; k++) {
            const time = at + k / 20;
            if (k === 0) network.requestGreen(id, 12, time);
            // 200 other junctions, all at once, while the light is changing and again while it is held.
            if (k === 100 || k === 220) {
              for (let m = 0; m < 200; m++) network.requestGreen(`light/${50 + m}/${n}/+z`, 12, time);
            }
            watch(time);
            if (k === 240) atArrival = network.lightState(id, time);
          }
          expect(atArrival).toBe('green');
        }
      });

      test('a clock that starts again is no trouble', () => {
        const network = createCityNetwork(createCityPlan('one', styleId));
        const plain = createCityNetwork(createCityPlan('one', styleId));
        arrive(network, EVERY[0], 500, 10);
        for (const id of lights(EVERY[0].i, EVERY[0].j)) {
          for (let t = 0; t < 48; t += 1) expect(network.lightState(id, t)).toBe(plain.lightState(id, t));
        }
        // A junction asked twice, and as many as it can remember, all left behind by the restart.
        const { id } = EVERY[0], full = createCityNetwork(createCityPlan('one', styleId));
        full.requestGreen(id, 5, 500);
        full.requestGreen(id, 5, 600);
        for (let m = 0; m < 200; m++) full.requestGreen(`light/${50 + m}/0/+z`, 12, 600);
        const at = range(5, 60).find(t => plain.lightState(id, t + 10) === 'red');
        full.requestGreen(id, 10, at);
        expect(full.lightState(id, at + 10)).toBe('green');
        // Nor does the old favour stand in the way of new ones.
        for (const light of EVERY.filter((_, n) => n % 5 === 0)) { // one to a junction
          arrive(network, light, 500, 10);
          for (const at of [100, 7]) {
            const fresh = createCityNetwork(createCityPlan('one', styleId));
            expect(arrive(network, light, at, 10)).toBe(arrive(fresh, light, at, 10));
          }
        }
      });
    });

    test('a light that does not exist is an error, not a green', () => {
      for (const id of ['light/0/0/up', 'nonsense', null]) {
        expect(() => net.lightState(id, 0)).toThrow(/light/);
        expect(() => net.requestGreen(id, 5, 0)).toThrow(/light/);
      }
    });
  });

  test('ids that are not on the map are refused', () => {
    const no = range(0, 9).map(i => i).find(i => !plan.junction(i, 0).crossTurns);
    for (const id of ['', 'lane/0/0/+z/9', 'lane/0.5/0/+z/0', 'lane/0/0/up/0', `cross/${no}/0/+z/${across}/0`, 'cross/0/0/+z/straight/7', 'lane/00/0/+z/0']) {
      expect(() => net.segment(id), id).toThrow(/segment/);
    }
  });

  describe('nearest', () => {
    // The slow and obvious way: every chord of every segment around the point.
    // Going another way than the heading costs 8m at right angles, 16m if opposite.
    function brute(area, x, z, heading) {
      let best = null;
      for (const seg of area) {
        for (let n = 1; n < seg.points.length; n++) {
          const a = seg.points[n - 1], b = seg.points[n];
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
          const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / d2));
          const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
          const h = a.heading + (b.heading - a.heading) * t;
          const cost = d + (heading === undefined ? 0 : 8 * (1 - Math.cos(h - heading)));
          if (!best || cost < best.cost) best = { cost, d, id: seg.id };
        }
      }
      return best;
    }
    function poseAt(seg, s) {
      const n = Math.max(1, seg.points.findIndex(p => p.s >= s));
      const a = seg.points[n - 1], b = seg.points[n], t = (s - a.s) / (b.s - a.s);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: a.heading + (b.heading - a.heading) * t };
    }

    for (const [name, area, i0, j0] of [['at home', home, 0, 0], ['100km out', far, OUT, OUT]]) {
      test(`agrees with looking at every lane, ${name}`, () => {
        const rng = makeRng(`near ${name}`);
        const segs = [...new Map(area.all.map(s => [s.id, s])).values()];
        const cx = plan.streetX(i0).centre, cz = plan.streetZ(j0).centre;
        for (let n = 0; n < 1000; n++) {
          // A third close to the junction, where turns and lanes overlap.
          const spread = n % 3 ? 300 : 40;
          const x = cx + (rng() - 0.5) * spread, z = cz + (rng() - 0.5) * spread;
          const got = net.nearest(x, z), want = brute(segs, x, z);
          expect(Math.abs(Math.abs(got.offset) - want.d), `${got.id} or ${want.id}`).toBeLessThan(0.02);
          const at = poseAt(net.segment(got.id), got.s);
          expect(Math.abs(Math.hypot(x - at.x, z - at.z) - want.d)).toBeLessThan(0.02);
        }
      });
    }

    test('a point on a lane finds that lane, and offset is positive to the right', () => {
      const rng = makeRng('own lane');
      for (const seg of home.lanes.filter((_, n) => n % 7 === 0)) {
        const s = 5 + rng() * (seg.length - 10), off = (rng() - 0.5) * 3;
        const p = poseAt(seg, s);
        // Right of the way it faces: -X when heading along +Z.
        const x = p.x - Math.cos(p.h) * off, z = p.z + Math.sin(p.h) * off;
        for (const got of [net.nearest(x, z), net.nearest(x, z, p.h + 0.3)]) {
          expect(got.id).toBe(seg.id);
          expect(got.s).toBeCloseTo(s, 6);
          expect(got.offset).toBeCloseTo(off, 6);
        }
      }
    });

    test('with a heading it weighs direction against distance', () => {
      const rng = makeRng('headings');
      for (let n = 0; n < 1000; n++) {
        const spread = n % 3 ? 220 : 50;
        const x = (rng() - 0.5) * spread, z = (rng() - 0.5) * spread, h = (rng() - 0.5) * 20;
        const got = net.nearest(x, z, h), want = brute(home.all, x, z, h);
        const at = poseAt(net.segment(got.id), got.s);
        const cost = Math.hypot(x - at.x, z - at.z) + 8 * (1 - Math.cos(at.h - h));
        expect(cost, `${got.id} or ${want.id}`).toBeLessThan(want.cost + 0.02);
      }
    });

    test('a car facing the wrong way gets the other side of its street; one across the road stays on it', () => {
      for (const seg of home.lanes) {
        const p = poseAt(seg, seg.length / 2), [, , , dir] = seg.id.split('/');
        const back = net.nearest(p.x, p.z, p.h + Math.PI);
        const other = poseAt(net.segment(back.id), back.s);
        expect(Math.cos(other.h - p.h)).toBeCloseTo(-1, 6);
        expect(Math.hypot(other.x - p.x, other.z - p.z)).toBeLessThan(16);
        for (const turned of [Math.PI / 2, -Math.PI / 2]) {
          expect(net.nearest(p.x, p.z, p.h + turned).id.split('/')[3][1]).toBe(dir[1]);
        }
      }
    });

    test('on a turn too, offset is positive to the right', () => {
      for (const { seg } of home.crossings.filter(c => c.seg.turn !== 'straight')) {
        const p = poseAt(seg, seg.length / 2);
        for (const off of [0.3, -0.3]) {
          const got = net.nearest(p.x - Math.cos(p.h) * off, p.z + Math.sin(p.h) * off, p.h);
          expect(got.id).toBe(seg.id);
          expect(got.offset).toBeCloseTo(off, 1);
        }
      }
    });

    test('mid-junction, the heading picks the path being driven', () => {
      for (const { seg } of home.crossings.filter((_, n) => n % 5 === 0)) {
        const p = poseAt(seg, seg.length / 2);
        const got = net.nearest(p.x, p.z, p.h);
        expect(Math.abs(got.offset)).toBeLessThan(0.05);
        const at = poseAt(net.segment(got.id), got.s);
        expect(Math.abs(angle(at.h - p.h))).toBeLessThan(0.35);
      }
    });

    test('is quick', () => {
      const rng = makeRng('quick');
      const at = Array.from({ length: 5000 }, () => [(rng() - 0.5) * 3000, (rng() - 0.5) * 3000, rng() * 6]);
      const timings = [false, true].map(withHeading => {
        const from = performance.now();
        for (const [x, z, h] of at) net.nearest(x, z, withHeading ? h : undefined);
        return (performance.now() - from) / at.length;
      });
      console.log(`nearest: ${timings.map(t => (t * 1000).toFixed(1)).join(' and ')} microseconds without and with a heading`);
      // The goal is 0.1ms. The bound is loose so a busy machine doesn't fail the suite.
      for (const t of timings) expect(t).toBeLessThan(1);
    });
  });

  test('hours of driving do not grow what the network keeps, and forgotten segments come back the same', () => {
    const network = createCityNetwork(createCityPlan('long', styleId));
    let seg = network.segment(network.start().id);
    const start = seg;
    for (let n = 0; n < 8000; n++) seg = network.segment(seg.next[0]);
    expect(network.cached()).toBeLessThanOrEqual(1024);
    const again = network.segment(start.id);
    expect(again).not.toBe(start);
    expect(again).toEqual(start);
  });

  test('callers cannot damage a shared segment', () => {
    const seg = net.segment('lane/0/0/+z/0');
    expect(() => { seg.points[0].x = 0; }).toThrow();
    expect(() => { seg.next.push('x'); }).toThrow();
    expect(() => { seg.limit = 1; }).toThrow();
  });
});
