import { describe, expect, it, vi } from 'vitest';
import { LENGTH } from '../src/drive/car.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { boxAt, solidOf } from '../src/game/hits.js';
import { createSession } from '../src/game/session.js';

const DT = 1 / 120, plan = createCityPlan('1', 'hongkong');
const none = { throttle: 0, brake: 0, steer: 0 }, brake = { ...none, brake: 1 }, throttle = { ...none, throttle: 1 };
function make(options = {}) {
  const onEvent = vi.fn(), session = createSession({ plan, seed: '1', onEvent, ...options });
  onEvent.mockClear();
  const run = (seconds, input = none, each = () => {}) => { for (let t = 0; t < seconds; t += DT) { session.step(DT, input); each(session); } return session.state; };
  const events = () => onEvent.mock.calls.map(c => c[0]);
  return { session, run, events, state: session.state };
}

describe('who drives', () => {
  it('starts with FSD, which drives off', () => {
    const { run, session } = make();
    expect(run(12).speed).toBeGreaterThan(5);
    expect(session.fsd).toBe(true);
    expect(session.limit).toBeCloseTo(80 / 3.6);
  });
  it.each([['steering', { ...none, steer: 0.2 }], ['braking', brake]])('%s switches FSD off, once', (_, input) => {
    const { run, session, events } = make();
    run(5); run(0.5, input);
    expect(session.fsd).toBe(false);
    expect(events()).toEqual(['hand']);
  });
  it('the throttle alone does not', () => {
    const { run, session } = make();
    run(2, throttle);
    expect(session.fsd).toBe(true);
  });
  it('what is still held when FSD is switched on counts only after it was let go of', () => {
    const { run, session } = make(), left = { ...none, steer: -1 };
    run(4); session.setFsd(false); run(0.5, left);
    session.setFsd(true, left); run(1, left);
    expect(session.fsd).toBe(true);
    run(0.1); run(0.1, left);
    expect(session.fsd).toBe(false);
  });
  it('goes on driving on the same planner, moving, after FSD is switched on again', () => {
    const { run, session } = make(), { planner } = session;
    run(8); session.setFsd(false); run(1, throttle); session.setFsd(true);
    const from = session.counts.metres;
    run(40);
    expect(session.planner).toBe(planner);
    expect(session.counts.metres - from).toBeGreaterThan(60);
  });
});

describe('at 80km/h', () => {
  const fast = 80 / 3.6 - 0.05;
  it('a person may brake to a stop, and handing over then pulls away at once, wherever it stands', () => {
    const { run, session, state } = make();
    for (let k = 0; k < 12; k++) {
      session.setFsd(true); run(18 + k * 1.7);
      run(9, brake);
      expect(state.speed, `stop ${k}`).toBe(0);
      expect(session.fsd).toBe(false);
      run(k * 1.5);
      session.setFsd(true); run(1.5);
      expect(state.speed, `stop ${k}`).toBeGreaterThan(0.8);
      let slowest = Infinity;
      run(6, none, s => { slowest = Math.min(slowest, s.state.speed); });
      expect(slowest, `stop ${k}`).toBeGreaterThan(0.8);
    }
  });
  it('switched off and on again at speed it goes on as it was, and the lights are green for a person, however long', () => {
    const { run, session, state } = make({ plan: createCityPlan('hand', 'hongkong') });
    run(17);
    expect(state.speed).toBeGreaterThan(fast);
    session.setFsd(false);
    let light = null, passed = 0;
    // Long enough to be past every light that FSD had asked for.
    run(60, { ...none, throttle: 0.35 }, s => {
      const at = s.network.segment(s.network.nearest(state.x, state.z, state.heading).id).light;
      if (light && at !== light) { passed++; expect(s.network.lightState(light, s.time)).toBe('green'); }
      light = at;
    });
    expect(passed).toBeGreaterThan(8);
    expect(session.fsd).toBe(false);
    session.setFsd(true);
    let slowest = Infinity;
    run(5, none, () => { slowest = Math.min(slowest, state.speed); });
    expect(slowest).toBeGreaterThan(75 / 3.6);
  });
  it('put back in the lane, it is up to speed again without a stop', () => {
    const { run, session, state } = make();
    run(20);
    session.toLane();
    run(1.5);
    expect(state.speed).toBeGreaterThan(0.8);
    let slowest = Infinity;
    run(15, none, () => { slowest = Math.min(slowest, state.speed); });
    expect(slowest).toBeGreaterThan(0.8);
  });
});

describe('taking over while FSD backs up', () => {
  // Nose against a wall across the road, so that it has to back up
  function backing() {
    const made = make(), { session, run, state } = made, spot = session.network.nearest(state.x, state.z, state.heading), p = session.network.segment(spot.id).points[8];
    session.put({ x: p.x, z: p.z, heading: p.heading + Math.PI * 0.8 });
    let t = 0;
    while (state.speed > -0.8 && (t += DT) < 40) session.step(DT, none);
    expect(state.speed).toBeLessThan(-0.7);
    return { ...made, run };
  }
  it.each([['braking', brake], ['steering', { ...none, steer: 1 }], ['F', null]])('%s brings the car to rest and holds it', (_, input) => {
    const { session, run, state } = backing();
    if (!input) session.setFsd(false);
    const from = { x: state.x, z: state.z };
    let fastest = 0, last = state.speed;
    run(3, input ?? brake, () => { fastest = Math.min(fastest, state.speed - last); last = state.speed; });
    expect(session.fsd).toBe(false);
    expect(state.speed).toBe(0);
    expect(Math.hypot(state.x - from.x, state.z - from.z)).toBeLessThan(0.6);
    expect(fastest).toBeGreaterThan(-0.02);
  });
  it('holds even the throttle until the pedals are let go of, and then drives as ever', () => {
    const { session, run, state } = backing();
    run(2, brake);
    expect(session.holding).toBe(true);
    run(1, throttle);
    expect(state.speed).toBe(0);
    run(0.3);
    expect(session.holding).toBe(false);
    expect(run(1, throttle).speed).toBeGreaterThan(1);
    run(4, brake); run(0.4); // stop, let go, and the brake means reverse again
    expect(run(1, brake).speed).toBeLessThan(-0.5);
  });
});

describe('hitting things', () => {
  function towards(solid, extra = {}) {
    const made = make({ solidsNear: () => [solid(made0.state)], ...extra });
    return made;
  }
  const made0 = make();
  const wallAhead = ({ x, z }) => solidOf([[x - 30, z + 20], [x + 30, z + 20], [x + 30, z + 40], [x - 30, z + 40]]);

  it('stops a person at a wall, short of it, and counts one hit while they lean on it', () => {
    const { session, run, state, events } = towards(wallAhead);
    session.put({ x: state.x, z: state.z, heading: 0 });
    session.setFsd(false);
    run(8, throttle);
    expect(state.speed).toBeLessThan(0.2);
    expect(state.z + LENGTH / 2).toBeLessThanOrEqual(made0.state.z + 20 + 1e-6);
    expect(state.z + LENGTH / 2).toBeGreaterThan(made0.state.z + 19.5);
    expect(session.counts).toMatchObject({ handHits: 1, fsdHits: 0 });
    expect(events().filter(e => e === 'hit')).toHaveLength(1);
    run(0.5); run(2, brake);
    expect(state.speed).toBeLessThan(-1);
  });
  it('counts what FSD hits by itself, and puts the car back in the lane when it is stuck there', () => {
    const { session, run } = towards(({ x, z }) => boxAt(x, z + 20, 0, 3, 1));
    run(8);
    expect(session.counts.fsdHits).toBe(1);
    run(5);
    expect(session.counts.puts).toBeGreaterThan(0);
    const from = session.counts.metres;
    run(20);
    expect(session.counts).toMatchObject({ fsdHits: 1, puts: 1 });
    expect(session.counts.metres - from).toBeGreaterThan(40);
    expect(session.fsd).toBe(true);
  });
  it('stops at another car', () => {
    const other = { ...made0.state, z: made0.state.z + 15, speed: 0 };
    const { session, run, state } = make({ makeTraffic: () => ({ cars: [other], update() {} }) });
    session.setStreets('light');
    session.setFsd(false);
    run(6, throttle);
    expect(session.counts.handHits).toBe(1);
    expect(state.z).toBeLessThanOrEqual(other.z - LENGTH + 1e-6);
    expect(state.z).toBeGreaterThan(other.z - LENGTH - 0.3);
  });
});

describe('back to the lane', () => {
  it('stands the car in the nearest lane, facing along it, from a pavement', () => {
    const { session, state, run, events } = make();
    session.setFsd(false);
    const { x, z, heading } = state;
    session.put({ x: x - 5, z: z + 15, heading: heading + 1 });
    session.toLane();
    const spot = session.network.nearest(state.x, state.z, state.heading);
    expect(Math.abs(spot.offset)).toBeLessThan(0.05);
    expect(state.speed).toBe(0);
    expect(session.fsd).toBe(false);
    expect(events()).toContain('moved');
    run(1);
  });
  it('and FSD drives on from there', () => {
    const { session, state, run } = make();
    session.put({ x: state.x - 5, z: state.z + 15, heading: state.heading + 1 });
    session.toLane();
    expect(run(8).speed).toBeGreaterThan(3);
  });
  it('never puts it in what stands there', () => {
    let solids = [];
    const { session, state } = make({ solidsNear: () => solids }), { x, z } = state;
    solids = [boxAt(x, z + 6, 0, 2, 12)];
    session.toLane();
    expect(state.z).toBeGreaterThan(z + 12);
  });
});

describe('what it says', () => {
  it('is that it gets back in lane only when it is out of it', () => {
    const { session, state, run } = make(), said = new Set();
    run(6, none, s => said.add(s.reason));
    expect(said.has('Getting back in lane')).toBe(false);
    session.put({ x: state.x - 3, z: state.z, heading: state.heading + 0.3 });
    run(0.5);
    expect(session.reason).toBe('Getting back in lane');
  });
});

describe('the clock', () => {
  it('brings new lights, planner and traffic when it goes back', () => {
    const { session, run } = make();
    session.setStreets('light');
    run(5);
    const { network, planner, cars } = session;
    session.time = 0;
    expect(session.network).not.toBe(network);
    expect(session.planner).not.toBe(planner);
    expect(session.cars).not.toBe(cars);
    expect(run(8).speed).toBeGreaterThan(1);
  });
  it('a long drive among other cars has no hits', () => {
    const { session, run } = make();
    session.setStreets('light');
    run(120);
    expect(session.counts).toMatchObject({ fsdHits: 0, stuck: 0 });
    expect(session.counts.metres).toBeGreaterThan(400);
  }, 30000);
});
