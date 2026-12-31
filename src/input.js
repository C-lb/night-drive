// The keyboard. Driving is polled with read(); everything else calls back through
// onAction(name, fn), and onAny(fn) hears of every key.
//
// setDriving(false) stops the driving keys while a screen is open. Which of them are down
// is still followed, so that what is held when driving goes on counts.
//
// Actions while driving: fsd, camera, lane, time, indicate ('left' or 'right') and hideUi.
// Always: pause, mute, play, previous and next.
//
// It listens on window as keys come back up from the page, so that what is typed in a
// field can be kept from getting here.

// These go by position, so they work on any keyboard layout.
const DRIVE = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
const INDICATE = { KeyQ: 'left', KeyE: 'right' };
const ALWAYS = { Escape: 'pause', Space: 'play', Comma: 'previous', Period: 'next' };
// And these by what is printed on them.
const LETTERS = { f: 'fsd', c: 'camera', r: 'lane', h: 'hideUi', m: 'mute', t: 'time' };
const WHILE_DRIVING = new Set(['fsd', 'camera', 'lane', 'hideUi', 'time']);

// Full steer per second while a key is held, and faster back to the middle.
const STEER_IN = 2.2, STEER_OUT = 4;
export function easeSteering(current, target, dt) {
  const rate = (target === 0 || target * current < 0 ? STEER_OUT : STEER_IN) * dt;
  return current + Math.max(-rate, Math.min(rate, target - current));
}

const typing = target => Boolean(target?.closest?.('input:not([type=radio]), textarea, select, [contenteditable]'));
const radio = target => Boolean(target?.closest?.('input[type=radio]'));
const pressable = target => Boolean(target?.closest?.('button, a[href], summary'));

export function createInput(window) {
  const held = new Map(), listeners = new Map(), any = [];
  let steer = 0, driving = false;
  // Every press of a driving key gets a number, and held has those that are down. A key that
  // repeats is still the same press. `presses` has how many there were, and the newest to
  // brake and to steer that counts: made while driving, or still down when driving goes on.
  const numbers = new Map(), presses = { count: 0, brake: 0, steer: 0 };

  const fire = (name, value) => listeners.get(name)?.(value);
  function hold(code) {
    held.set(code, numbers.get(code));
    const name = DRIVE[code] === 'down' ? 'brake' : 'steer';
    if (driving && DRIVE[code] !== 'up') presses[name] = Math.max(presses[name], held.get(code));
  }
  // What happens to the keys out of sight isn't known, so one that is down after it is a new press.
  function clear() { held.clear(); numbers.clear(); steer = 0; }

  function onKeyDown(event) {
    for (const fn of any) fn();
    if (DRIVE[event.code] && !event.repeat) numbers.delete(event.code);
    if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
    const { code, target } = event;
    if (DRIVE[code]) {
      if (code.startsWith('Arrow') && radio(target)) return;
      if (driving) event.preventDefault(); // or the arrows would scroll
      if (!numbers.has(code)) numbers.set(code, ++presses.count);
      hold(code);
      return;
    }
    if (code === 'Space' && (pressable(target) || radio(target))) return;
    const name = INDICATE[code] ? 'indicate' : ALWAYS[code] ?? LETTERS[event.key?.toLowerCase()];
    if (!name || (!driving && (name === 'indicate' || WHILE_DRIVING.has(name)))) return;
    event.preventDefault();
    if (!event.repeat) fire(name, INDICATE[code]);
  }
  function onKeyUp(event) {
    held.delete(event.code);
    numbers.delete(event.code);
    if (event.key === 'Meta') held.clear(); // macOS sends no keyup for keys let go of while Cmd is down
  }
  const { document } = window;
  const onHidden = () => { if (document.hidden) clear(); };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', onHidden);

  return {
    clear,
    onAction(name, fn) { listeners.set(name, fn); },
    onAny(fn) { any.push(fn); },
    setDriving(on) { driving = on; steer = 0; for (const code of held.keys()) hold(code); },
    // {throttle, brake, steer} for the next dt seconds. The wheel turns a little each time.
    // `presses` as above, by which a key let go of again at once counts too.
    read(dt) {
      if (!driving) return { throttle: 0, brake: 0, steer: 0, presses: { ...presses } };
      const down = name => ([...held.keys()].some(code => DRIVE[code] === name) ? 1 : 0);
      steer = easeSteering(steer, down('right') - down('left'), dt);
      return { throttle: down('up'), brake: down('down'), steer, presses: { ...presses } };
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onHidden);
    },
  };
}
