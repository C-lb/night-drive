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
    get size() { return kept.size; },
  };
}
