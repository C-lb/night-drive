// The choices of the start screen. A question with only one answer still shows what it is.
// A city that is added to CITIES appears there by itself.

export const CITIES = [
  { value: 'hongkong', label: 'Hong Kong', speed: { unit: 'km/h', per: 3.6 } },
  { value: 'tokyo', label: 'Tokyo', speed: { unit: 'km/h', per: 3.6 } },
];

export const QUESTIONS = [
  { name: 'city', label: 'City', answers: CITIES, first: 'hongkong' },
  { name: 'driver', label: 'Driver', answers: [{ value: 'fsd', label: 'Self-driving (FSD)' }, { value: 'hand', label: 'Me' }], first: 'fsd' },
  { name: 'streets', label: 'Streets', answers: [{ value: 'empty', label: 'Empty' }, { value: 'light', label: 'Light traffic' }], first: 'empty' },
  { name: 'quality', label: 'Quality', answers: [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }], first: 'medium' },
];

const KEY = 'night-drive';

// Anything missing or unknown becomes the first choice.
export function settle(choices) {
  return Object.fromEntries(QUESTIONS.map(({ name, answers, first }) => [name, answers.some(a => a.value === choices?.[name]) ? choices[name] : first]));
}

// getStorage: () => localStorage. Browsers may refuse it, even just to look at it.
export function loadSettings(getStorage) {
  try { return settle(JSON.parse(getStorage().getItem(KEY))); } catch { return settle(null); }
}
// What to start with: the city in the address, where picking one puts it, and the rest as it was saved
export const choicesFor = (getStorage, address) => { const saved = loadSettings(getStorage), city = new URL(address).searchParams.get('city'); return settle({ ...saved, city: CITIES.some(c => c.value === city) ? city : saved.city }); };
export function addressFor(address, city) { const url = new URL(address); url.searchParams.set('city', city); return url.href; }
export function saveSettings(getStorage, choices) {
  try { getStorage().setItem(KEY, JSON.stringify(settle(choices))); return true; } catch { return false; }
}
