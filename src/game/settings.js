// The choices of the start screen. A question with only one answer still shows what it is.
// A city that is added to CITIES appears there by itself.

export const CITIES = [
  { value: 'hongkong', label: 'Hong Kong', speed: { unit: 'km/h', per: 3.6 } },
  { value: 'tokyo', label: 'Tokyo', speed: { unit: 'km/h', per: 3.6 } },
];

export const LANDSCAPES = [{ value: 'rockies', label: 'Rockies park' }];
export const ROADTRIP = { unit: 'km/h', per: 3.6 }; // its speeds

// `on`: the kind of drive that it is asked for
export const QUESTIONS = [
  { name: 'drive', label: 'Drive', answers: [{ value: 'city', label: 'City' }, { value: 'trip', label: 'Roadtrip' }], first: 'city' },
  { name: 'city', label: 'City', answers: CITIES, first: 'hongkong', on: 'city' },
  { name: 'landscape', label: 'Landscape', answers: LANDSCAPES, first: 'rockies', on: 'trip' },
  { name: 'driver', label: 'Driver', answers: [{ value: 'fsd', label: 'Self-driving (FSD)' }, { value: 'hand', label: 'Me' }], first: 'fsd' },
  { name: 'streets', label: 'Streets', answers: [{ value: 'empty', label: 'Empty' }, { value: 'light', label: 'Light traffic' }], first: 'empty', on: 'city' },
  { name: 'quality', label: 'Quality', answers: [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }], first: 'medium' },
];

export const asked = drive => QUESTIONS.filter(q => !q.on || q.on === drive);

const KEY = 'night-drive';

// Anything missing or unknown becomes the first choice.
export function settle(choices) {
  return Object.fromEntries(QUESTIONS.map(({ name, answers, first }) => [name, answers.some(a => a.value === choices?.[name]) ? choices[name] : first]));
}

// getStorage: () => localStorage. Browsers may refuse it, even just to look at it.
export function loadSettings(getStorage) {
  try { return settle(JSON.parse(getStorage().getItem(KEY))); } catch { return settle(null); }
}
// What to start with: the drive and the city in the address, where picking one puts them, and the rest as it was saved
export function choicesFor(getStorage, address) {
  const saved = loadSettings(getStorage), { searchParams } = new URL(address), city = searchParams.get('city'), named = CITIES.some(c => c.value === city);
  return settle({ ...saved, drive: searchParams.get('drive') ?? (named ? 'city' : saved.drive), city: named ? city : saved.city });
}
export function addressFor(address, city, drive = 'city') {
  const url = new URL(address);
  url.searchParams.set('city', city);
  if (drive === 'city') url.searchParams.delete('drive'); else url.searchParams.set('drive', drive);
  return url.href;
}
export function saveSettings(getStorage, choices) {
  try { getStorage().setItem(KEY, JSON.stringify(settle(choices))); return true; } catch { return false; }
}
