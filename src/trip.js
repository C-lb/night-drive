// Opens a roadtrip: its plan, its roads and land, and the stage that draws them. main.js asks
// for this instead of a city. Everything the drive needs of a place is in what it returns.

import { createLand } from './drive/land.js';
import { createTripNetwork } from './drive/tripNetwork.js';
import { createTripPlan } from './drive/tripPlan.js';
import { rockies } from './render/trip/looks/rockies.js';
import { createTripStage } from './render/trip/stage.js';

const LOOKS = { rockies };

// Which side of the first road the sun starts on: where fewer mountains stand in its way
function brightest(land, { x, y, z, heading }, off) {
  const open = turn => { let least = Infinity; for (let far = 200; far < 9000; far *= 1.15) least = Math.min(least, 0.36 - (land.farHeightAt(x + Math.sin(heading + turn) * far, z + Math.cos(heading + turn) * far) - y) / far); return least; };
  return [off, -off, off * 1.35, -off * 1.35, off * 0.6, -off * 0.6].map((turn, n) => ({ turn, open: Math.min(0.12, open(turn)) - n * 0.001 })).sort((a, b) => b.open - a.open)[0].turn;
}

export function* openTrip({ renderer, seed, landscape, quality, fixedScale }) {
  const plan = createTripPlan(seed, landscape), land = createLand(plan), look = LOOKS[landscape];
  yield 0;
  const network = createTripNetwork(plan), first = network.start(), from = network.segment(first.id).points.find(p => p.s >= first.s);
  let end = 0;
  // The land close by comes first, then the rest behind it (see land.js).
  while (!land.prepare(from.x, from.z, { reach: 4000, close: 1000, enough: () => performance.now() > end })) { end = performance.now() + 12; yield 0; }
  while (!land.prepare(from.x, from.z, { reach: 9000, close: 1000, enough: () => performance.now() > end })) { end = performance.now() + 12; yield 0; }
  const stage = createTripStage({ renderer, plan, land, look, quality, fixedScale, bearing: from.heading + brightest(land, from, look.sun) });
  return { plan, land, stage, start: first, makeNetwork: () => createTripNetwork(plan), heightAt: stage.floorAt, solids: stage.solidsNear };
}
