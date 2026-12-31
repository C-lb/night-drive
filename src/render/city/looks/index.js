// The looks that are finished, by the id of the style in drive/cityStyles.js.

import { hongkong } from './hongkong.js';
import { tokyo } from './tokyo.js';

const LOOKS = { hongkong, tokyo };

export const finishedLooks = Object.keys(LOOKS);
export function lookOf(styleId) {
  const look = LOOKS[styleId];
  if (!look) throw new Error(`The look of ${styleId} has not been made yet.`);
  return look;
}
