// What the driving display says, and when it is there to be seen.

export const BLINK = 0.72, LIT = 0.38; // seconds of one blink, and lit for the first of them; as in carModel.js
export const blinking = (indicator, time) => (indicator && time % BLINK < LIT ? indicator : null);

const FADE_AFTER = 6; // seconds without input

// When the interface shows. Times are in seconds, on any clock.
export function createFade(after = FADE_AFTER) {
  let last = 0;
  return {
    touch(now) { last = now; },
    // keep: something that must stay, such as a field being typed in
    shown(now, keep = false) { if (keep) last = now; return now - last < after; },
  };
}

const TURNS = { left: 'Turn left', right: 'Turn right' };
// Far off in tens, and near in fives. Never 0 before it is there.
const metres = d => `${d > 100 ? Math.round(d / 10) * 10 : Math.max(5, Math.round(d / 5) * 5)} m`;

// session: what createSession() returns; units: {unit, per} from settings.js
export function displayOf({ state, fsd, limit, reason, nextTurn, time, holding }, { unit, per }) {
  const speed = Math.round(Math.abs(state.speed) * per);
  const turn = fsd && nextTurn && TURNS[nextTurn.turn] ? nextTurn : null;
  return {
    speed, unit,
    limit: limit ? Math.round(limit * per / 5) * 5 : null,
    fsd,
    blinker: state.indicator,
    lit: blinking(state.indicator, time),
    doing: fsd ? reason : holding ? 'Stopping. Let go of the pedals to drive' : 'Driving yourself',
    turn: turn?.turn ?? null,
    next: !turn?.distance ? '' : `${TURNS[turn.turn]} in ${metres(turn.distance)}`,
  };
}
