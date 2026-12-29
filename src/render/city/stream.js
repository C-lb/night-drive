// Keeps the pieces round the car built, a little work at a time. No three here: it is
// told how to build a piece, show it and take it away.
//
//   build(i, j)    a generator that does the work and returns what show() needs
//   show(place)    place: {i, j, key, made}. Called once, when a piece is ready.
//   hide(place)    Called once for every shown piece that is no longer wanted.

import { wantedPieces } from './pieces.js';

export function createStream(plan, { build, show, hide, most = 100, clock = () => performance.now() }) {
  const shown = new Map(); // key to place
  let job = null, wanted = [], since = Infinity, longest = 0;

  function choose(eye) {
    wanted = wantedPieces(plan, eye, new Set(shown.keys())).slice(0, most);
    const keep = new Set(wanted.map(w => w.key));
    for (const [key, place] of shown) if (!keep.has(key)) { shown.delete(key); hide(place); }
    if (job && !keep.has(job.key)) job = null;
  }

  // Works for up to `budget` ms. `fresh`: at least one step, however short the budget.
  function work(budget) {
    const start = clock();
    for (;;) {
      if (!job) {
        const next = shown.size < most ? wanted.find(w => !shown.has(w.key)) : undefined;
        if (!next) break;
        job = { ...next, steps: build(next.i, next.j) };
      }
      const before = clock(), { done, value } = job.steps.next();
      if (done) {
        const place = { i: job.i, j: job.j, key: job.key, made: value };
        shown.set(place.key, place);
        job = null;
        show(place);
      }
      const now = clock();
      longest = Math.max(longest, now - before);
      if (now - start >= budget) break;
    }
    return clock() - start;
  }

  return {
    shown,
    // eye: {x, z, heading}
    update(eye, budget) {
      if (++since > 12) { choose(eye); since = 0; }
      return work(budget);
    },
    // Builds everything wanted, yielding a share from 0 to 1 now and then.
    *fill(eye) {
      choose(eye);
      since = 0;
      while (job || (shown.size < most && wanted.some(w => !shown.has(w.key)))) {
        work(12);
        yield Math.min(1, shown.size / wanted.length);
      }
    },
    get waiting() { return wanted.filter(w => !shown.has(w.key)).length; },
    get longestStep() { return longest; },
    clear() {
      for (const place of shown.values()) hide(place);
      shown.clear();
      job = null;
      wanted = [];
      since = Infinity;
    },
  };
}
