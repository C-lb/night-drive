// The radio's window: a panel of small dots that light up to make two lines of text, the
// time, and a line for how far the song is.
//
// The letters are drawn with the system's fonts on a canvas with one pixel for each dot,
// so anything the system can write, the radio can show.

const REST = 4000;       // ms that a long line waits before it goes by, and after
const STEP = 1000 / 30;  // ms for it to move by one dot
const GAP = 22;          // dots between the end of a long line and its beginning
const LONGEST = 200;     // characters
const DARKEST = 0.25;    // a picture with nothing lighter than this is drawn as a dark one
const LEAST = 50;        // ms between two looks at the time
const STRENGTH = [0, 0.34, 0.68, 1]; // how bright a dot is at each level
const DIM = 0.45;        // the lines, while the next song is on its way

// ---- What to show, and when ----

// RGBA pixels to levels, 0 to 3. White letters go by how much of a dot they cover. Emoji are
// solid, so they go by how light each part is, next to the lightest colour there.
export function toDots(pixels) {
  const dots = new Uint8Array(pixels.length / 4), light = new Float32Array(dots.length).fill(-1); // -1: a letter
  let lightest = DARKEST;
  for (let n = 0, p = 0; n < dots.length; n++, p += 4) {
    const [red, green, blue, cover] = [pixels[p], pixels[p + 1], pixels[p + 2], pixels[p + 3]];
    if (cover < 100 || Math.min(red, green, blue) > 225) continue; // white, or too thin to tell
    light[n] = (0.3 * red + 0.59 * green + 0.11 * blue) / 255;
    lightest = Math.max(lightest, light[n]);
  }
  for (let n = 0; n < dots.length; n++) {
    const cover = pixels[n * 4 + 3] / 255;
    if (light[n] >= 0) dots[n] = Math.max(1, levelOf(cover * light[n] / lightest));
    else dots[n] = levelOf(cover);
  }
  return dots;
}
const levelOf = share => share > 0.66 ? 3 : share > 0.42 ? 2 : share > 0.2 ? 1 : 0;

export function clockOf(seconds) {
  const all = Math.max(0, Math.floor(seconds || 0)), two = n => String(n).padStart(2, '0');
  const hours = Math.floor(all / 3600), minutes = Math.floor(all / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(all % 60)}` : `${minutes}:${two(all % 60)}`;
}

export const segmentsLit = (position, duration, count) => duration ? Math.min(count, Math.floor(position / duration * count)) : 0;

const timeFor = travel => travel ? REST + travel * STEP : 0;
// ms until every long line has gone by once
export const firstRound = travels => travels.reduce((sum, travel) => sum + timeFor(travel), 0);

// How far each line has moved after so many ms, in dots, and how long until that changes
// (0 while one is moving). travels: how far each has to go, 0 for one that fits. They take turns.
export function scrollAt(ms, travels) {
  const offsets = travels.map(() => 0), round = firstRound(travels);
  if (!round) return { offsets, wait: Infinity };
  let left = ms % round;
  for (const [n, travel] of travels.entries()) {
    if (!travel) continue;
    if (left < REST) return { offsets, wait: REST - left };
    left -= REST;
    if (left < travel * STEP) {
      offsets[n] = Math.floor(left / STEP);
      return { offsets, wait: 0 };
    }
    left -= travel * STEP;
  }
  return { offsets, wait: REST };
}

export function shorten(text, fits) {
  if (fits(text)) return text;
  const letters = [...new Intl.Segmenter().segment(text)].map(part => part.segment);
  while (letters.length) {
    letters.pop();
    const shorter = `${letters.join('').trimEnd()}…`;
    if (fits(shorter)) return shorter;
  }
  return '';
}

// By the first letter that has a direction
export const isRightToLeft = text => /^[^\p{L}]*[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u.test(text);

// Decides when the screen is drawn: only when something on it is different, and never
// while nobody can see it. screen: {segments, write(lines, widest time, settled) → travels,
// draw(frame)}. A long title goes by again and again. A long artist does so once for each song,
// and is settled after that: the screen shortens it.
export function createReadout(screen, { position }) {
  let face = null, seen = true, stopped = false, settled = false, widest = '', travels = null, since = 0, drawn = '', timer = null, moving = null;

  function rest() {
    clearTimeout(timer);
    if (moving !== null) cancelAnimationFrame(moving);
    timer = moving = null;
  }
  function tick() {
    rest();
    if (!face || !seen || stopped) return;
    const at = position(), room = face.timed ? clockOf(Math.max(face.duration || 0, at)).replace(/\d/g, '0') : '', now = performance.now();
    if (travels?.[1] && now - since >= firstRound(travels)) { settled = true; travels = null; }
    if (!travels || room !== widest) {
      widest = room;
      travels = screen.write(face.lines, room, settled);
      since = now;
    }
    const { offsets, wait } = scrollAt(now - since, travels);
    const frame = { offsets, playing: face.playing, dim: face.dim, clock: face.timed ? clockOf(at) : '', lit: face.timed ? segmentsLit(at, face.duration, screen.segments) : null };
    const key = JSON.stringify(frame);
    if (key !== drawn) {
      drawn = key;
      screen.draw(frame);
    }
    if (wait === 0) moving = requestAnimationFrame(tick);
    else {
      const goesOn = face.timed && face.playing && !(face.duration && at >= face.duration);
      const next = Math.min(wait, goesOn ? (1 - at % 1) * 1000 : Infinity);
      if (next < Infinity) timer = setTimeout(tick, Math.max(LEAST, Math.ceil(next) + 1));
    }
  }
  function refresh() {
    travels = null;
    drawn = '';
    tick();
  }

  return {
    tick,
    // The lines have to be written again, as there is more or less room for them
    refresh,
    // {lines: [string, string], timed, playing, dim, duration}
    show(next) {
      const same = face && next.lines.every((line, n) => line === face.lines[n]);
      face = next;
      if (same) return tick();
      settled = false;
      refresh();
    },
    setSeen(on) {
      if (on === seen) return;
      seen = on;
      if (on) refresh(); else rest();
    },
    stop() { stopped = true; rest(); },
  };
}

// ---- The panel ----

const ROWS = 34, LINE_ROWS = 17;
// Where each line's letters stand, and the canvas the line is drawn on
const LINES = [{ font: 14, weight: 500, top: 0, baseline: 13 }, { font: 11, weight: 500, top: 15, baseline: 13 }];
const BAR = { top: 32, rows: 2, dots: 3, pitch: 4 };
const SIGNS = {
  playing: ['1000', '1100', '1110', '1111', '1110', '1100', '1000'],
  paused: ['11011', '11011', '11011', '11011', '11011', '11011', '11011'],
};
const FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif';

const surface = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

// canvas: its size on the page is set here, from the room given to fit(). colour, faint: CSS colours
// of a lit and an unlit dot. size: CSS pixels from one dot to the next, rounded to whole pixels of
// the display. still(): true to shorten a long line and not move it.
export function createDotScreen(canvas, { colour, faint, size, still }) {
  const pen = canvas.getContext('2d'), panel = surface(1, ROWS), dots = panel.getContext('2d');
  const sheet = surface(1, LINE_ROWS), ink = sheet.getContext('2d', { willReadFrequently: true });
  let columns = 0, cell = 0, gaps = null, unlit = null, strips = [null, null], clockRoom = 0;

  const fontOf = line => `${line.weight} ${line.font}px ${FAMILY}`;
  function widthOf(text, line) {
    ink.font = fontOf(line);
    return Math.ceil(ink.measureText(text).width);
  }
  // One line of text as a strip of lit dots
  function strip(text, line) {
    const width = Math.max(1, widthOf(text, line)), rightToLeft = isRightToLeft(text);
    sheet.width = width; // also clears it
    Object.assign(ink, { font: fontOf(line), fillStyle: '#fff', textBaseline: 'alphabetic', direction: rightToLeft ? 'rtl' : 'ltr' });
    ink.fillText(text, rightToLeft ? width : 0, line.baseline);
    const image = ink.getImageData(0, 0, width, LINE_ROWS);
    toDots(image.data).forEach((level, n) => { image.data.set([255, 255, 255, STRENGTH[level] * 255], n * 4); });
    const picture = surface(width, LINE_ROWS);
    picture.getContext('2d').putImageData(image, 0, 0);
    return { picture, width, rightToLeft };
  }
  const clocks = new Map(); // the ten digits and the colon, as they change every second
  const digit = character => clocks.get(character) ?? clocks.set(character, strip(character, LINES[1])).get(character);

  const slotOf = character => digit(character === ':' ? ':' : '0').width;
  const clockWidth = text => [...text].reduce((sum, character) => sum + slotOf(character), 0);

  const roomOf = n => columns - (n === 1 ? clockRoom : 0);

  function drawLine(n, offset) {
    const { picture, width, rightToLeft } = strips[n], room = roomOf(n), { top } = LINES[n];
    dots.save();
    dots.beginPath();
    dots.rect(0, top, room, LINE_ROWS);
    dots.clip();
    const way = rightToLeft ? 1 : -1, from = rightToLeft ? room - width : 0;
    dots.drawImage(picture, from + way * offset, top);
    if (offset) dots.drawImage(picture, from + way * (offset - width - GAP), top);
    dots.restore();
  }
  function drawClock(text, playing) {
    const { top, baseline } = LINES[1];
    let x = columns;
    for (const character of [...text].reverse()) {
      const { picture, width } = digit(character), slot = slotOf(character);
      x -= slot;
      dots.drawImage(picture, x + Math.floor((slot - width) / 2), top);
    }
    const sign = SIGNS[playing ? 'playing' : 'paused'];
    x -= sign[0].length + 5;
    sign.forEach((row, y) => [...row].forEach((on, n) => { if (on === '1') dots.fillRect(x + n, top + baseline - sign.length + y, 1, 1); }));
  }

  return {
    get segments() { return Math.floor((columns + 1) / BAR.pitch); },
    // room: CSS pixels across. Returns true if that changes anything.
    fit(room, ratio) {
      const nextCell = Math.max(2, Math.round(size * ratio)), next = Math.floor(room * ratio / nextCell);
      if (next < 40 || (next === columns && nextCell === cell)) return false;
      columns = next; cell = nextCell;
      const width = canvas.width = columns * cell, height = canvas.height = ROWS * cell;
      canvas.style.width = `${width / ratio}px`;
      canvas.style.height = `${height / ratio}px`;
      panel.width = columns;
      const lit = cell < 3 ? 1 : Math.round(cell * 0.75);
      gaps = surface(width, height);
      const cut = gaps.getContext('2d');
      cut.fillStyle = cell < 3 ? 'rgb(0 0 0 / .5)' : '#000';
      for (let x = 0; x < columns; x++) cut.fillRect(x * cell + lit, 0, cell - lit, height);
      for (let y = 0; y < ROWS; y++) cut.fillRect(0, y * cell + lit, width, cell - lit);
      unlit = surface(width, height);
      const off = unlit.getContext('2d');
      off.fillStyle = faint;
      for (let x = 0; x < columns; x++) for (let y = 0; y < ROWS; y++) off.fillRect(x * cell, y * cell, lit, lit);
      return true;
    },
    // Returns how far each line has to scroll to go by once
    write(lines, widest, settled) {
      clockRoom = widest ? clockWidth(widest) + SIGNS.playing[0].length + 12 : 0;
      return LINES.map((line, n) => {
        const text = lines[n].length > LONGEST ? shorten(lines[n], shorter => shorter.length <= LONGEST) : lines[n];
        const fits = some => widthOf(some, line) <= roomOf(n);
        strips[n] = strip(still() || (settled && n === 1) ? shorten(text, fits) : text, line);
        return strips[n].width > roomOf(n) ? strips[n].width + GAP : 0;
      });
    },
    draw({ offsets, clock, playing, dim, lit }) {
      if (!columns) return;
      dots.globalCompositeOperation = 'source-over';
      dots.clearRect(0, 0, columns, ROWS);
      dots.fillStyle = '#fff';
      dots.globalAlpha = dim ? DIM : 1;
      drawLine(0, offsets[0]);
      drawLine(1, offsets[1]);
      dots.globalAlpha = 1;
      if (clock) drawClock(clock, playing);
      if (lit !== null) {
        for (let n = 0; n < this.segments; n++) {
          dots.globalAlpha = n < lit ? 1 : 0.16;
          dots.fillRect(n * BAR.pitch, BAR.top, BAR.dots, BAR.rows);
        }
        dots.globalAlpha = 1;
      }
      dots.globalCompositeOperation = 'source-in';
      dots.fillStyle = colour;
      dots.fillRect(0, 0, columns, ROWS);

      const { width, height } = canvas;
      pen.globalCompositeOperation = 'source-over';
      pen.clearRect(0, 0, width, height);
      pen.imageSmoothingEnabled = false;
      pen.drawImage(panel, 0, 0, width, height);
      pen.globalCompositeOperation = 'destination-out';
      pen.drawImage(gaps, 0, 0);
      pen.globalCompositeOperation = 'destination-over';
      pen.drawImage(unlit, 0, 0);
      // The light spreads a little between the dots.
      pen.globalCompositeOperation = 'source-over';
      pen.imageSmoothingEnabled = true;
      pen.globalAlpha = 0.45;
      pen.drawImage(panel, 0, 0, width, height);
      pen.globalAlpha = 1;
    },
  };
}
