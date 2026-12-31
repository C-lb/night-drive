// All the boards of a look in one order, with the shape each is painted in. No canvas
// here: signs.js needs the shapes to hang them.

const CJK = /[\u2e80-\u9fff]/;
// How wide a word is, in heights of a letter.
export const lengthOf = text => [...text].reduce((sum, letter) => sum + (CJK.test(letter) ? 1.04 : 0.66), 0);

export function boardsOf(look) {
  const { signs } = look;
  return [
    ...signs.boards.map(b => ({ ...b })), ...signs.shops.map(b => ({ ...b, aspect: 4.6 })),
    ...signs.streets.map(([text, sub]) => ({ shape: 'plate', text, sub, aspect: 3.1 })),
    ...signs.directions.map(([text, sub]) => ({ shape: 'way', text, sub, aspect: 4.2 })),
    { id: 'station', shape: 'way', text: signs.station[0], sub: signs.station[1], aspect: 5.5 },
    { id: 'noRight', shape: 'ban', turn: 1, aspect: 1 }, { id: 'noLeft', shape: 'ban', turn: -1, aspect: 1 },
    ...(signs.symbols ?? []).map(icon => ({ id: `symbol/${icon}`, shape: 'drawing', icon, aspect: 1 })),
    ...signs.drawings.map(icon => ({ id: `drawing/${icon}`, shape: 'drawing', icon, aspect: 1 })),
  ].map(b => ({ ...b, aspect: b.aspect ?? aspectOf(b) }));
}

export const TENANT = 1.45; // width over height of one floor's sign in a stack

// Width over height
export function aspectOf({ shape, text, sub, icon }) {
  if (shape === 'tenant') return TENANT;
  if (shape === 'up') return 1 / ([...text].length * 0.96 + 0.36 + (icon ? 0.95 : 0) + (sub ? 0.8 : 0));
  return (lengthOf(text) + 0.5 + (icon ? 1.15 : 0)) / (1.42 + (sub ? 0.5 : 0));
}
