// A map that builds what it lacks and forgets what was used longest ago, so an
// endless world costs a fixed amount of memory. Only for values that can be
// rebuilt from their key, because anything may be forgotten at any time.
export function createCache(limit, build) {
  const kept = new Map();
  return {
    get(key) {
      let value = kept.get(key);
      if (value === undefined) {
        value = build(key);
        if (kept.size >= limit) kept.delete(kept.keys().next().value);
      } else {
        kept.delete(key);
      }
      kept.set(key, value); // a Map keeps insertion order, so this is now the newest
      return value;
    },
    has: key => kept.has(key),
    put(key, value) {
      if (kept.size >= limit) kept.delete(kept.keys().next().value);
      kept.set(key, value);
    },
    get size() { return kept.size; },
  };
}

// The same for what takes long to build. `grow` is a generator that stops now and then and
// returns the value, so it can be built a little at a time ahead of need. Asked for too soon, the rest
// is done at once, and counted as `rushed`; the value is the same either way.
export function createSlowCache(limit, grow) {
  const growing = new Map();
  let rushed = 0;
  const kept = createCache(limit, key => {
    const work = growing.get(key) ?? grow(key);
    growing.delete(key);
    rushed++;
    for (;;) { const { done, value } = work.next(); if (done) return value; }
  });
  return {
    get: kept.get, has: kept.has,
    // Does one more piece of the work. True when it's all done.
    step(key) {
      if (kept.has(key)) return true;
      if (!growing.has(key)) {
        if (growing.size >= 8) growing.delete(growing.keys().next().value);
        growing.set(key, grow(key));
      }
      const { done, value } = growing.get(key).next();
      if (!done) return false;
      growing.delete(key);
      kept.put(key, value);
      return true;
    },
    get size() { return kept.size; },
    get rushed() { return rushed; },
  };
}
