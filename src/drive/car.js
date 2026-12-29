// A calm road car. The rear wheels roll and never slide; the front ones point
// where it goes. That is the bicycle model without tyres: it can't spin or tip,
// and it goes exactly where it is steered.
//
// SIGNS. Heading 0 is +Z and rising heading turns LEFT, but steer is positive to
// the RIGHT, in Controls and in CarState alike.
//
// CarState
//   x, y, z    on the ground, midway between the axles
//   pitch      radians, positive nose up;  roll  positive left side up
//   speed      m/s, negative when backing up
//   steer      the front wheels' angle in radians, positive right
//   wheelSpin  how far the wheels have rolled, in radians
//   brake      0..1, for the brake lights: anything above 0.01 lights them
//
// THE BRAKE PEDAL stops the car and holds it for as long as it is down. Driven by
// hand, pressed again at a standstill after being up for a moment, it backs the
// car up, until the car stands still with it released. That is only a guess at
// what the driver means, so self-driving never leaves it to that: it always puts
// `reverse` in the controls, and then the car goes by it. False, and no brake ever
// backs it up. True, and the brake backs it up once it has stopped.

export const LENGTH = 4.3, WIDTH = 1.8, WHEEL_RADIUS = 0.33;
export const AXLE = 1.3;      // metres from the middle to either axle
const WHEELBASE = 2 * AXLE;
const STEP = 1 / 120;

// Pedals
const PULL = 3.8;             // m/s² at full throttle, from a standstill
const POWER = 72;             // and at speed, this over the speed
const BRAKES = 8;             // m/s² at full brake
const ROLLING = 0.35, AIR = 0.0009; // drag: at any real speed, and per (m/s)²
const REVERSE_PULL = 2, REVERSE_SPEED = 4;
const PEDAL_UP = 0.2;   // seconds of standing with the brake up before it can mean reverse
export const PEDAL_LAG = 0.12; // seconds for the car to answer the pedals

// Steering
export const LOCK = 0.55;     // radians
const SIDEWAYS = 3.8;         // m/s² at full steer; this is what shrinks the lock with speed
const STEER_RATE = 7;         // per second: how quickly the wheels follow, never overshooting
export const STEER_LAG = 2 / STEER_RATE; // seconds they trail a steady movement by

// The body on its springs
const DIVE = 0.0065, LEAN = 0.009; // radians per m/s²
const SPRING = 7, DAMPING = 0.75; // rad/s, and its share of critical

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const number = (v, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : 0);

const drag = speed => ROLLING * Math.min(1, Math.abs(speed) / 4) + AIR * speed * speed;
const pull = speed => Math.min(PULL, POWER / Math.max(1, Math.abs(speed)));
const lockAt = speed => Math.min(LOCK, Math.atan(WHEELBASE * SIDEWAYS / Math.max(0.01, speed * speed)));

// The pedals for an acceleration in m/s², going forwards.
export function pedalsFor(acceleration, speed) {
  const want = acceleration + drag(speed);
  return want >= 0 ? { throttle: Math.min(1, want / pull(speed)), brake: 0 } : { throttle: 0, brake: Math.min(1, -want / BRAKES) };
}
// The steer that, held, gives a curvature: 1 / radius at the rear axle, positive left.
export const steerFor = (curvature, speed) => clamp(-Math.atan(curvature * WHEELBASE) / lockAt(speed), -1, 1);
// The curvature it is turning with now.
export const curvatureOf = state => -Math.tan(state.steer) / WHEELBASE;

export function createCar(heightAt = () => 0) {
  const state = {
    x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, steer: 0, wheelSpin: 0, brake: 0, indicator: null,
  };
  let force = 0;                    // m/s² from the pedals, after their lag
  let steerRate = 0;
  let dive = 0, diveRate = 0, lean = 0, leanRate = 0;
  let backing = false, rested = 0; // and how long it has stood with the brake up

  // place: {x, z, heading, speed?}. Stands the car there with everything settled.
  function reset({ x, z, heading, speed = 0 }) {
    Object.assign(state, { x, z, heading, speed, steer: 0, wheelSpin: 0, brake: 0, indicator: null });
    force = steerRate = dive = diveRate = lean = leanRate = 0;
    backing = false;
    rested = 0;
    standOnGround();
  }

  function standOnGround() {
    const { x, z } = state, sin = Math.sin(state.heading), cos = Math.cos(state.heading), e = AXLE, w = WIDTH / 2;
    state.y = heightAt(x, z);
    state.pitch = dive + Math.atan((heightAt(x + sin * e, z + cos * e) - heightAt(x - sin * e, z - cos * e)) / (2 * e));
    state.roll = lean + Math.atan((heightAt(x + cos * w, z - sin * w) - heightAt(x - cos * w, z + sin * w)) / (2 * w));
  }

  // Hills don't change how it pulls or brakes: it holds what the pedals ask for.
  function advance(throttle, brake, steer, reverse, dt) {
    const v = state.speed, standing = Math.abs(v) < 0.004;
    const pressed = brake > 0.01;
    if (standing && pressed && rested >= PEDAL_UP && throttle === 0) backing = true;
    if (backing && ((standing && !pressed) || v > 0.05)) backing = false;
    rested = standing && !pressed ? rested + dt : 0;
    if (reverse !== null) backing = reverse && pressed && v < 0.05;

    let asked = throttle * (v < 0 ? BRAKES / 2 : pull(v));
    if (backing) asked -= brake * REVERSE_PULL * clamp((v + REVERSE_SPEED) * 2, 0, 1);
    else asked -= brake * BRAKES * (v < 0 ? -1 : 1);
    force += (asked - force) * (1 - Math.exp(-dt / PEDAL_LAG));

    let speed = v + (force - Math.sign(v) * drag(v)) * dt;
    // Braking and drag end at a standstill; only the throttle or reverse go through it.
    const through = (throttle > 0 && force > 0) || (backing && force < 0);
    if (!through && (speed * v < 0 || standing)) speed = 0;
    if (speed === 0 && throttle === 0 && !backing) force = 0;
    const along = (speed - v) / dt;
    state.speed = speed;
    state.brake = backing ? 0 : brake;

    // Critically damped, stepped exactly, so a key press is a smooth swing of the wheel.
    const target = steer * lockAt(speed), off = state.steer - target, fade = Math.exp(-STEER_RATE * dt);
    const drift = steerRate + STEER_RATE * off;
    state.steer = target + (off + drift * dt) * fade;
    steerRate = (steerRate - STEER_RATE * drift * dt) * fade;
    const lock = lockAt(speed); // it shrinks while speeding up with the wheel turned
    if (Math.abs(state.steer) > lock) { state.steer = Math.sign(state.steer) * lock; steerRate = 0; }

    // The rear axle moves straight ahead while the car turns about it.
    const move = (v + speed) / 2 * dt, turned = move * curvatureOf(state);
    const x = state.x - AXLE * Math.sin(state.heading), z = state.z - AXLE * Math.cos(state.heading);
    const mid = state.heading + turned / 2;
    state.heading += turned;
    if (Math.abs(state.heading) > Math.PI) state.heading -= 2 * Math.PI * Math.sign(state.heading);
    state.x = x + move * Math.sin(mid) + AXLE * Math.sin(state.heading);
    state.z = z + move * Math.cos(mid) + AXLE * Math.cos(state.heading);
    state.wheelSpin += move / WHEEL_RADIUS;

    const across = speed * speed * curvatureOf(state); // positive to the left
    diveRate += (SPRING * SPRING * (DIVE * clamp(along, -9, 9) - dive) - 2 * DAMPING * SPRING * diveRate) * dt;
    leanRate += (SPRING * SPRING * (LEAN * across - lean) - 2 * DAMPING * SPRING * leanRate) * dt;
    dive += diveRate * dt;
    lean += leanRate * dt;
  }

  // Any dt will do; inside, steps are never longer than 1/120s.
  function step(controls, dt) {
    const throttle = number(controls.throttle, 0, 1), brake = number(controls.brake, 0, 1);
    const steer = number(controls.steer, -1, 1), parts = Math.ceil(dt / STEP - 1e-6);
    const reverse = typeof controls.reverse === 'boolean' ? controls.reverse : null;
    for (let n = 0; n < parts; n++) advance(throttle, brake, steer, reverse, dt / parts);
    state.indicator = controls.indicator ?? null;
    standOnGround();
  }

  // Becomes just like another car, down to its springs, to try out what that would do.
  const inside = () => ({ force, steerRate, dive, diveRate, lean, leanRate, backing, rested });
  function follow(other) {
    Object.assign(state, other.state);
    ({ force, steerRate, dive, diveRate, lean, leanRate, backing, rested } = other.inside());
  }

  reset({ x: 0, z: 0, heading: 0 });
  return { state, step, reset, inside, follow };
}
