// Which signs there are, how large, and where each lies in the sheet that signs.js paints.
// No three in here. `size` in metres; `at` is [x, y, width, height] in the sheet's pixels. `shape`: 'diamond' has no corners.

export const SHEET = { width: 2048, height: 1536 };
const GREEN = '#1b5a3c', BROWN = '#5a3d22';
const yellow = (kind, x, y, more = {}) => ({ kind, at: [x, y, 256, 256], ...more });
const list = {
  left: yellow('bend', 0, 0, { left: true, shape: 'diamond', size: [1.05, 1.05] }), right: yellow('bend', 256, 0, { shape: 'diamond', size: [1.05, 1.05] }), stag: yellow('stag', 512, 0, { shape: 'diamond', size: [1.05, 1.05] }),
  chevronLeft: yellow('chevron', 768, 0, { left: true, size: [0.6, 0.6] }), chevronRight: yellow('chevron', 1024, 0, { size: [0.6, 0.6] }),
  prices: { kind: 'prices', at: [1280, 0, 384, 512], size: [2.4, 3.2], name: 'LARCHLINE', rows: [['Regular', '148.9'], ['Premium', '169.9'], ['Diesel', '161.9'], ['Coffee', 'hot']] },
  limit110: { kind: 'limit', at: [1664, 0, 256, 320], size: [0.75, 0.94], text: '110' }, limit90: { kind: 'limit', at: [1664, 320, 256, 320], size: [0.75, 0.94], text: '90' },
  fascia: { kind: 'fascia', at: [0, 256, 1024, 128], size: [9, 1.125], name: 'LARCHLINE' },
  view: { kind: 'notice', at: [0, 384, 640, 200], size: [2.6, 0.81], back: BROWN, rows: ['VIEWPOINT', '400 m'] }, petrol: { kind: 'notice', at: [640, 384, 640, 200], size: [2.6, 0.81], back: '#22497a', rows: ['PETROL', '500 m'] },
  park: { kind: 'notice', at: [0, 584, 896, 256], size: [4.2, 1.2], back: BROWN, rows: ['SILVERPINE', 'National Park Reserve'] },
  board: { kind: 'board', at: [896, 584, 640, 300], size: [1.5, 0.7], title: 'Averin Range' },
  town: { kind: 'notice', at: [1280, 512, 384, 72], size: [2.6, 0.49], back: GREEN, rows: ['Hollin'] },
};
[[['Silverpine', '18'], ['Elk Hollow', '43']], [['Lake Averin', '9'], ['Corrow Pass', '37']], [['Hollin', '26'], ['Three Larches', '71']], [['Tamsin Creek', '12'], ['Silverpine', '54']], [['Marrow Lake', '21'], ['Hollin', '48']], [['Elk Hollow', '15'], ['Lake Averin', '62']]]
  .forEach((rows, n) => { list[`towns${n}`] = { kind: 'towns', at: [n % 2 * 832, 900 + Math.floor(n / 2) * 200, 832, 196], size: [4.4, 1.04], back: GREEN, rows }; });
export const SIGNS = list;
export const TOWNS = 6;
