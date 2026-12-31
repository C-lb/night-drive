// What each sign is doing: lit, dim, half dead, failing or out. One decision for the sign
// and for the light it throws, so that the two always agree. No three here.
//
// The shares are judged against photographs of streets in Shinjuku and Mong Kok, where 10
// to 25 of 100 signs are out, one or two own the view, and most of the rest are middling.

import { diceFor } from './dice.js';
import { linear } from './lightGrid.js';
import { boardsOf } from './signBoards.js';

// ---- What fails ----

// The numbers are part of the shader (signMaterial.js).
//   out     dark, with its tubes or panel still there
//   letter  one letter of a tall sign in tubes; `which` counts from the top
//   border  its frame; `which` 0 to 3 is a half, 4 is all of it
//   side    a box is dark on one side
//   ends    tubes only glow at their ends
//   lamp    one lamp behind a box is dead; `which` counts them
export const FAULT = { none: 0, out: 1, letter: 2, border: 3, side: 4, ends: 5, lamp: 6 };
export const lampsOf = ({ w, h }) => Math.min(8, Math.max(2, Math.round(Math.max(w, h) / 1.1)));

// The share of its light that a sign still gives: of its letters or panel, and of its frame
export function giving({ fault, which, letters }, sign) {
  if (fault === FAULT.out) return [0, 0];
  if (fault === FAULT.letter) return [1 - 1 / letters, 1];
  if (fault === FAULT.border) return [1, which === 4 ? 0 : 0.5];
  if (fault === FAULT.side) return [0.55, 0.55];
  if (fault === FAULT.ends) return [0.12, 0.12];
  if (fault === FAULT.lamp) return [1 - 0.85 / lampsOf(sign), 1 - 0.85 / lampsOf(sign)];
  return [1, 1];
}

// Letters that must not go out, as what is left would mean something else: the first of
// "medicine" leaves "pickpocket". Ask a speaker before adding a tall sign.
const STAYS = { くすり: [0], ラーメン: [0], 麻雀耍樂: [0, 1, 2, 3], 紙鳶酒樓: [1], 跌打中醫: [0, 1, 2, 3] };
const staying = text => Object.entries(STAYS).flatMap(([word, list]) => { const at = text.indexOf(word); return at < 0 ? [] : list.map(n => [...text.slice(0, at)].length + n); });
export const mayGo = ({ shape, text = '' }) => {
  const letters = [...text];
  return shape === 'up' && letters.length > 2 ? letters.flatMap((_, n) => (staying(text).includes(n) ? [] : [n])) : [];
};
// A box may lose a lamp or a side only where that leaves no bad word at either end of any
// word on it, in any script, and none of the letters above are on it. Each line it is drawn
// on counts by itself: with one side dark, まんぷく below 焼き鳥 reads まん.
const BAD = new Set('ASS ASSES ARSE HOE HOES TIT TITS CUM ANAL ANUS SEX RAPE SLUT SHIT PISS CRAP DICK COCK CUNT NIG HELL KILL DIE DEAD DAMN PEE POO POOP BUM RAT RATS FAT FART BUTT BUTTS DRUG DRUGS PAIN DUMP SLUR SOB ちん まん しり ばか くそ がき'.split(' '));
const linesOf = ({ text = '', sub = '', break: at = 0 }) => [...(at ? [[...text].slice(0, at).join(''), [...text].slice(at).join('')] : [text]), sub];
const leavesBad = line => line.toUpperCase().split(/[^\p{L}ー]+/u).some(word => { const all = [...word]; return all.some((_, n) => BAD.has(all.slice(0, n).join('')) || BAD.has(all.slice(n).join(''))); });
export const mayBreak = board => !(board.shape === 'up' && [...board.text].length < 3) && !staying(board.text ?? '').length && !linesOf(board).some(leavesBad);

// ---- What fails in time ----

// Every failing sign follows one of CHANNELS rhythms, each with a clock of its own. A piece
// deals out DEAL of them, and no piece beside it has the same, so no two signs near each
// other keep time. The numbers go to the shader as they are, and to the light grid.
export const CHANNELS = 64, DEAL = 16, KINDS = ['stutter', 'stutter', 'start', 'buzz', 'stutter', 'turns', 'start', 'buzz'];
export const LARGEST = 6;  // square metres: nothing larger flashes
const NOTICED = 1.5;       // square metres: large enough to be noticed from the car
export const SHORTEST = 0.21; // seconds between two changes, so at most 3 flashes a second
export const kindOf = channel => KINDS[channel % KINDS.length];
const STEP = 0.42;

const draw = (channel, n) => { // 0 to 1, always the same for the same two numbers
  let h = Math.imul(channel + 1, 0x9e3779b1) ^ Math.imul(n + 0x5bd1, 0x85ebca6b);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
};

// How bright a channel is at `time`, from 0 to 1; for `turns`, a count that goes up by one
// for each letter.
export function beatOf(channel, time) {
  const kind = kindOf(channel), own = n => draw(channel, -1 - n), t = time + 1000 * own(0);
  if (kind === 'turns') return Math.floor(t / (STEP * (0.9 + own(1) * 0.5))) % 27720;
  if (kind === 'buzz') return 0.93 + 0.07 * draw(channel, Math.floor(t * (17 + own(1) * 9)));
  const each = SHORTEST + 0.14 * own(1), long = 5 + 6 * own(2), spell = Math.floor(t / long), into = t - spell * long, roll = draw(channel, spell * 64), bad = 1 + 2.4 * draw(channel, spell * 64 + 1), slot = Math.floor(into / each);
  if (kind === 'stutter') {
    if (roll < 0.4 || into > bad) return 1;
    return roll > 0.85 || draw(channel, spell * 64 + 2 + slot) < 0.55 ? 0.08 : 1;
  }
  if (into < bad) return slot && draw(channel, spell * 64 + 2 + slot) < 0.4 ? 0.55 : 0.05;
  return roll < 0.25 ? 0.9 : 0.05; // sometimes it stays on for a while
}

// Keeps what failing signs throw on the street in step with them. `light` takes lights as
// createLightGrid does, and `beats` holds how bright each channel is now.
const FOLLOWED = 4;    // lights that change in one frame
const WATCHED = 130;   // metres from the car
const DARK = 0.001;    // the light of a sign that is out for now
export function createFollower(light, beats) {
  const at = (full, beat) => ({ ...full, power: Math.max(DARK, full.power * beat) });
  const every = ({ steady, failing }) => [...steady, ...failing.map(f => f.now)];
  return {
    show(lights, x, z) {
      const failing = lights.filter(l => l.channel !== undefined).map(full => ({ full, beat: beats[full.channel], now: at(full, beats[full.channel]) }));
      const shining = { x, z, failing, steady: lights.filter(l => l.channel === undefined) };
      light.add(every(shining), x, z, 1);
      return shining;
    },
    hide(shining) { light.add(every(shining), shining.x, shining.z, -1); },
    follow(all, eye) {
      let left = FOLLOWED;
      for (const { x, z, failing } of all) for (const f of failing) {
        const beat = beats[f.full.channel];
        if (Math.abs(beat - f.beat) < 0.02 || Math.hypot(x + f.full.x - eye.x, z + f.full.z - eye.z) > WATCHED) continue;
        if (!left--) return;
        light.add([f.now], x, z, -1);
        Object.assign(f, { beat, now: at(f.full, beat) });
        light.add([f.now], x, z, 1);
      }
    },
  };
}

// ---- Screens ----

// What a big screen is doing: {byte, power, plain}. `byte` tells the shader (screen in
// boxExtras.js), and `power` is what it gives against one that works. None of them flash.
// look.signs.life.screens gives the share of each.
export const SCREENS = { off: { byte: 0, power: 0 }, dim: { byte: 64, power: 0.22 }, stuck: { byte: 128, power: 0.55, plain: true }, on: { byte: 192, power: 0.85 }, bright: { byte: 255, power: 1.4 } };
export function screenLife({ rng }, shares) {
  let left = rng() * Object.values(shares).reduce((sum, v) => sum + v, 0);
  return SCREENS[Object.keys(shares).find(name => (left -= shares[name]) < 0) ?? 'on'];
}

// ---- Where signs crowd ----

// How many signs there are along a street, against what is usual there: from 0, where
// there is hardly one, to 2.6. Each side of a street goes its own way.
const STRETCH = 13;
export function crowdOf(plan, i, j, { side, sides, frame, from, to }) {
  const s = side ?? sides[0], { x, z } = plan.junction(i, j), at = frame.at((from + to) / 2, 0), alongZ = s[1] === 'x';
  const { rng } = diceFor(plan, `crowd/${s}/${alongZ ? i : j}/${Math.floor((alongZ ? z + at[2] : x + at[0]) / STRETCH)}`), roll = rng();
  return roll < 0.23 ? 0 : roll < 0.45 ? 0.45 : roll < 0.7 ? 1 : 2.6;
}

// ---- Deciding ----

// look.signs.life: {out, partly, failing} are shares of the signs that light up, and `levels`
// lists [share, least, most] of how bright they are against their like. On top of that
// one sign in each `strong.every` metres of a side is far brighter than the rest.
export const BRIGHTEST = 40; // power of a sign: it is packed as the root of its share of this, as dim ones need finer steps
const levelFrom = (levels, rng) => {
  let left = rng() * levels.reduce((sum, [share]) => sum + share, 0);
  const [, least, most] = levels.find(([share]) => (left -= share) < 0) ?? levels.at(-1);
  return least + (most - least) * rng();
};
const all = new WeakMap(), boardOf = (look, n) => { if (!all.has(look)) all.set(look, boardsOf(look)); return typeof n === 'number' ? all.get(look)[n] : { shape: 'drawing' }; };

// The brightest of each stretch of a side
function strongOnes(hung, look, rng) {
  const { every } = look.signs.life.strong, best = new Set();
  for (const side of new Set(hung.map(h => h.side))) {
    const list = hung.filter(h => h.side === side && h.lit && !h.kept && !h.stacked && h.sign.y < 18).map(h => ({ h, at: side[1] === 'x' ? h.sign.z : h.sign.x, score: Math.sqrt(h.sign.w * h.sign.h) * (0.4 + rng()) }));
    const end = Math.max(...list.map(({ at }) => at));
    for (let from = Math.min(...list.map(({ at }) => at)); from <= end;) {
      const to = from + every * (0.55 + rng() * 0.9), here = list.filter(({ at }) => at >= from && at < to).sort((p, q) => q.score - p.score);
      if (here.length > 1) best.add(here[0].h);
      from = to;
    }
  }
  return best;
}

// hung: [{sign, dress, side, crowd, lit, kept, stack, stacked, strength, lamps, glow}], where `kept` signs are
// looked after, as at a convenience store, `stack` names a stack and `stacked` the neighbours in it that
// share a light, and `glow` {x, z, wide, yaw, share} is where the light comes from. Sets
// `power`, `fault`, `which` and `channel` of each sign, and adds the lights.
export function enliven(plan, i, j, look, content, hung, thrown) {
  const { rng, chance, pick, whole } = diceFor(plan, `life/${i}/${j}`), { life } = look.signs, strong = strongOnes(hung, look, rng);
  const first = ((((i + 2 * j) % 4) + 4) % 4) * DEAL, free = Array.from({ length: DEAL }, (_, n) => first + n);
  const groups = new Map(), stacks = new Map();
  const stackOf = key => { if (!stacks.has(key)) stacks.set(key, chance(life.out * 0.6) ? 0 : chance(0.08) ? 2 : levelFrom(life.levels, rng)); return stacks.get(key); };
  for (const h of hung) {
    const { sign, dress, kept, crowd } = h, board = boardOf(look, sign.board), { tubes } = sign, tall = board.shape === 'up', letters = mayGo(board), count = tall ? [...board.text].length : 0, icon = board.icon ? 1 : 0, big = sign.w * sign.h > LARGEST;
    let level = kept ? 0.85 + rng() * 0.4 : strong.has(h) ? life.strong.least + rng() * (life.strong.most - life.strong.least) : levelFrom(life.levels, rng), fault = FAULT.none, which = 0, channel = -1;
    // The floors of a stack were lit by one landlord: as a whole it is dim, middling or strong, or out.
    if (h.stacked && !kept && !(life.floors && chance(life.floors.own))) level = stackOf(h.stack) * (0.6 + rng() * 0.8);
    if (!tubes) level **= 1.5; // to the eye, lit paper differs less than tubes do
    if (!h.lit || level === 0 || (!kept && !strong.has(h) && chance(life.out * ((h.stacked && life.floors?.out) || 1) * (crowd === 0 ? 2 : crowd > 1 ? 0.8 : 1)))) { fault = FAULT.out; level = 0; }
    else if (!kept && chance(strong.has(h) ? life.partly / 2 : life.partly)) {
      const broken = tubes ? [...(letters.length ? ['letter', 'letter', 'letter'] : []), ...(board.shape === 'shop' ? [] : ['border', 'border']), ...(strong.has(h) ? [] : ['ends'])] : [...(mayBreak(board) ? ['side', 'side', 'lamp', 'lamp'] : []), ...(strong.has(h) ? [] : ['ends'])];
      if (broken.length) fault = FAULT[pick(broken)];
      which = fault === FAULT.letter ? pick(letters) + icon : fault === FAULT.border ? whole([0, 4]) : fault === FAULT.side ? whole([0, 1]) : fault === FAULT.lamp ? whole([0, lampsOf(sign) - 1]) : 0;
    } else if (!kept && !big && sign.y < 14 && !strong.has(h) && chance(life.failing * ((sign.over && sign.w * sign.h > NOTICED && life.noticed) || 1))) {
      const fit = free.filter(c => kindOf(c) !== 'turns' || (tubes && count > 2 && !board.sub));
      if (fit.length) [channel] = free.splice(free.indexOf(pick(fit)), 1);
      if (channel >= 0 && kindOf(channel) === 'turns') which = count + icon;
      if (channel >= 0) level = Math.max(level, 0.7);
    }
    const old = 1 - 0.4 * (sign.wear ?? 0) ** 2, full = dress.power * (h.lamps ?? 1), bright = Math.min(h.strength * level * old, BRIGHTEST / full);
    Object.assign(sign, { power: full * bright, fault, which, channel });
    const [main, frame] = giving({ fault, which, letters: count }, sign), mean = channel >= 0 && kindOf(channel) === 'turns' ? 0.6 : 1;
    if (!main) continue;
    const size = Math.sqrt(sign.w * sign.h), power = size * (tubes ? 4.4 : 4.6) * bright * main * mean * (h.glow.share ?? 1);
    if (h.stacked && channel < 0) { // neighbours in a stack throw one light together
      const key = h.stacked, group = groups.get(key) ?? { at: [], power: 0, rgb: [0, 0, 0], yaw: h.glow.yaw ?? sign.yaw };
      group.at.push(sign); group.power += power * power; linear(thrown(dress.glow, dress.pale)).forEach((v, n) => { group.rgb[n] += v * power; });
      groups.set(key, group);
      continue;
    }
    const lights = [lightAt(content, h.glow, sign, 0, thrown(dress.glow, dress.pale), power)];
    if (dress.second !== undefined && dress.second !== dress.glow && frame) lights.push(lightAt(content, h.glow, sign, -0.3 * sign.h, thrown(dress.second, dress.pale), power / main * frame * 0.4));
    if (channel >= 0 && ['stutter', 'start'].includes(kindOf(channel))) for (const light of lights) light.channel = channel;
    content.lights.push(...lights.filter(l => l.power > 0.02));
  }
  for (const { at, power, rgb, yaw } of groups.values()) {
    const most = Math.max(...rgb), hex = rgb.reduce((n, v) => n * 256 + Math.round(255 * (v / most) ** (1 / 2.2)), 0), y = at.reduce((sum, s) => sum + s.y, 0) / at.length;
    content.lights.push(lightAt(content, { yaw }, { ...at[0], y }, 0, hex, Math.sqrt(power)));
  }
}
function lightAt(content, { x, z, yaw, wide = true }, sign, up, colour, power) {
  const light = { x: x ?? sign.x, y: sign.y + up, z: z ?? sign.z, colour, power, yaw: yaw ?? sign.yaw, wide };
  if (content.sloping) { light.ground = content.heightAt(light.x, light.z); light.y = Math.max(0.3, light.y - light.ground); }
  return light;
}

// Old brackets give: a few signs hang a little askew. From -8 to 8, for the shader.
export const TILT = 0.045 / 8;
export const askew = ({ rng }) => (rng() < 0.4 ? Math.round((rng() * 2 - 1) * 7) : 0);
