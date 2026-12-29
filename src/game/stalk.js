// The indicator stalk, for driving by hand. It springs back after a turn.

const TURNED = 0.8;     // radians to have come round
const STRAIGHT = 0.06;  // radians of steer that count as straight on again
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createStalk() {
  let way = null, last = 0, turned = 0;
  return {
    set(to, heading) { way = to; last = heading; turned = 0; },
    press(to, heading) { this.set(way === to ? null : to, heading); },
    // Returns what is on now: 'left', 'right' or null.
    follow({ heading, steer }) {
      if (!way) return null;
      turned += wrap(heading - last);
      last = heading;
      const there = way === 'left' ? turned : -turned;
      if (there > TURNED && Math.abs(steer) < STRAIGHT) way = null;
      return way;
    },
  };
}
