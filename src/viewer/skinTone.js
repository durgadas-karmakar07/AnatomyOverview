// The skin tone of both bodies, remembered in this browser.
import { FIRST_TONE, SKIN_TONES } from './colours.js'

const STORAGE_KEY = 'ao.skin'

export function loadSkinTone() {
  try {
    const saved = Number.parseInt(window.localStorage.getItem(STORAGE_KEY), 10)
    return SKIN_TONES[saved] ? saved : FIRST_TONE
  } catch {
    return FIRST_TONE
  }
}

export function saveSkinTone(tone) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(tone))
  } catch {
    // Private browsing can block storage; the tone then lasts for this visit only.
  }
}
