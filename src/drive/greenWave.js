// Asking for green ahead of the player's car, whoever drives it.

import { NOTICE } from './cityNetwork.js';

export const ASK_EVERY = 0.5;        // seconds
export const ASK_AHEAD = NOTICE + 4; // seconds of driving within which every light is asked for
export const SLOW = 8;               // m/s, below which a person may stop, or turn round
const BY_HAND = { pull: 1.85, ahead: 16 }; // m/s², seconds (see askByHand)

// Asks for the light at the end of a lane, and those straight on from it. `etaAt` tells
// how many seconds away a place is, so many metres beyond that light.
export function askStraightOn(network, lane, etaAt, time, ahead = ASK_AHEAD) {
  for (let beyond = 0; lane?.light && etaAt(beyond, lane.limit) <= ahead;) {
    network.requestGreen(lane.light, etaAt(beyond, lane.limit), time);
    const over = lane.next.map(network.segment).find(way => way.turn === 'straight');
    if (!over) return;
    lane = network.segment(over.next[0]);
    beyond += over.length + lane.length;
  }
}

// For a person, who may stand still, crawl, or hand over to FSD at any moment: so the lights
// are asked for as if the car pulled away now. While it is slow, only the near ones, which FSD
// would reach before they could change. If the others stayed green all that time, the streets
// across would wait for nothing, and they would have had their turn when the car does come.
export function askByHand(network, lane, metres, speed, time) {
  const v = Math.max(0, speed);
  const etaAt = (beyond, limit) => {
    const d = metres + beyond, gaining = Math.max(0, (limit * limit - v * v) / (2 * BY_HAND.pull));
    if (d < gaining) return (Math.sqrt(v * v + 2 * BY_HAND.pull * d) - v) / BY_HAND.pull;
    return Math.max(0, limit - v) / BY_HAND.pull + (d - gaining) / Math.max(v, limit);
  };
  askStraightOn(network, lane, etaAt, time, v < SLOW ? BY_HAND.ahead : ASK_AHEAD);
}
