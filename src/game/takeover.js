// When a person wants the wheel while FSD has it. One rule: braking or steering counts,
// unless it is the very press that was already down when FSD came on.

export function createTakeover() {
  let count = 0, mark = 0;                      // presses so far, and when FSD came on
  const stale = { brake: false, steer: false }; // the same for input that doesn't number its presses
  const isDown = { brake: input => input.brake > 0.01, steer: input => Math.abs(input.steer) > 0.01 };

  return {
    // FSD came on. Without input, nothing was held but what was seen last.
    begin(input) {
      count = input?.presses?.count ?? count;
      mark = count;
      for (const name in stale) stale[name] = Boolean(input) && isDown[name](input);
    },
    wanted(input) {
      if (input.presses) {
        count = input.presses.count;
        return input.presses.brake > mark || input.presses.steer > mark;
      }
      for (const name in stale) stale[name] &&= isDown[name](input);
      return Object.keys(stale).some(name => isDown[name](input) && !stale[name]);
    },
    // While driven by hand
    follow(input) { count = input.presses?.count ?? count; },
  };
}
