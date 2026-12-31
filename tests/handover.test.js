// Handing over to FSD after a person has stood still, crawled or turned round: it never has
// to stop at a red light, and never crosses on one.
import { describe, expect, test } from 'vitest';
import { LENGTH } from '../src/drive/car.js';
import { createCityPlan } from '../src/drive/cityPlan.js';
import { createSession } from '../src/game/session.js';

const STYLES = ['hongkong', 'newyork', 'tokyo', 'chongqing', 'sanfrancisco'], DT = 1 / 120;
const none = { throttle: 0, brake: 0, steer: 0 }, brake = { ...none, brake: 1 };

const go = (session, seconds, input = none, each) => {
  for (let t = 0; t < seconds; t += DT) { session.step(DT, typeof input === 'function' ? input(session.state) : input); each?.(); }
};
const place = ({ network, state }) => { const spot = network.nearest(state.x, state.z, state.heading); return { spot, seg: network.segment(spot.id) }; };
function drivenFor(style, seed, seconds) {
  const session = createSession({ plan: createCityPlan(seed, style), seed });
  go(session, seconds);
  // Not half way through a change of lanes: nobody here steers.
  while (place(session).seg.turn !== 'straight' || session.state.indicator || Math.abs(place(session).spot.offset) > 0.1) session.step(DT, none);
  session.setFsd(false);
  return session;
}
const halt = session => { while (session.state.speed > 0.01) session.step(DT, brake); };

// A minute of FSD: seconds spent waiting at a light, stops once it was moving, lines crossed on red
function handOver(session) {
  const { state } = session, seen = { waited: 0, stops: 0, red: 0 };
  let moving = false, over = null;
  session.setFsd(true);
  go(session, 60, none, () => {
    if (state.speed > 1) moving = true;
    if (Math.abs(state.speed) < 0.3) {
      if (/light/.test(session.reason)) seen.waited += DT;
      if (moving) { seen.stops++; moving = false; }
    }
    const { spot, seg } = place(session);
    if (seg.light && spot.s + LENGTH / 2 > seg.length && over !== seg.id && Math.abs(spot.offset) < 4.5) {
      over = seg.id;
      if (state.speed > 0.05 && session.network.lightState(seg.light, session.time) === 'red') seen.red++;
    }
  });
  return seen;
}

describe.each(STYLES)('handing over in %s', style => {
  test.each([30, 45, 60, 90, 180])('after standing for %i seconds, near a light or far from it', seconds => {
    const rooms = [];
    for (let k = 0; k < 6; k++) {
      const session = drivenFor(style, `stand${k}`, 25 + k * 1.3);
      halt(session);
      go(session, seconds, brake);
      const { spot, seg } = place(session);
      rooms.push(seg.length - spot.s);
      expect(handOver(session), `${k}, ${rooms.at(-1).toFixed(0)}m before the line`).toEqual({ waited: 0, stops: 0, red: 0 });
    }
    expect(Math.max(...rooms) - Math.min(...rooms)).toBeGreaterThan(20);
  }, 60000);

  test('after crawling, and after stopping again and again', () => {
    for (const [k, kmh] of [5, 10, 15].entries()) {
      const session = drivenFor(style, `crawl${k}`, 25 + k * 2), v = kmh / 3.6;
      go(session, 60 + k * 17, ({ speed }) => ({ ...none, throttle: speed < v ? 0.4 : 0, brake: speed > v + 0.5 ? 0.4 : 0 }));
      expect(session.state.speed).toBeGreaterThan(v * 0.6);
      expect(handOver(session), `${kmh}km/h`).toEqual({ waited: 0, stops: 0, red: 0 });
    }
    const session = drivenFor(style, 'again', 27);
    for (let n = 0; n < 5; n++) { halt(session); go(session, 25, brake); go(session, 3, { ...none, throttle: 0.5 }); }
    halt(session);
    expect(handOver(session)).toEqual({ waited: 0, stops: 0, red: 0 });
  }, 60000);

  // Away from the kerb, at walking pace, until it faces back the way it came on the wrong side.
  test.each([['standing', 0, 6], ['rolling', 0, 6], ['at speed', 3, 12]])('after turning round by hand, %s', (how, seconds, cases) => {
    const away = style === 'hongkong' || style === 'tokyo' ? 1 : -1;
    for (let k = 0; k < cases; k++) {
      const session = drivenFor(style, `round${k}`, 25 + k * 2.3), { state } = session;
      while (state.speed > 5) session.step(DT, brake);
      const { heading } = state;
      for (let t = 0; t < 30 && Math.cos(state.heading - heading) > -0.93; t += DT) session.step(DT, { throttle: state.speed < 4 ? 0.4 : 0, brake: 0, steer: away });
      expect(Math.cos(state.heading - heading)).toBeLessThan(-0.9);
      if (how === 'standing') { halt(session); go(session, 2 + k * 8, brake); } else go(session, seconds, { ...none, throttle: 1 });
      const { waited, stops, red } = handOver(session);
      expect(red, `${k}`).toBe(0);
      expect(waited, `${k}`).toBe(0);
      expect(stops, `${k}`).toBeLessThan(2); // it may stop to line up
    }
  }, 60000);
});
