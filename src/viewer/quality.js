// Quality setting: Auto, High or Low. It picks the model version (desktop or phone)
// and the range of pixel ratios the frame-rate guard may use.

export const QUALITY_OPTIONS = [
  { id: 'auto', label: 'Auto' },
  { id: 'high', label: 'High' },
  { id: 'low', label: 'Low' },
]

const STORAGE_KEY = 'ao.quality'

/**
 * Touch-first or phone-sized screens get the light phone models on Auto. Laptops at 150%
 * scaling report 1280×720, so the cut-off is the phone range, not the tablet range.
 */
export function isPhoneLike(env) {
  const shortSide = Math.min(env.screenWidth, env.screenHeight)
  // Some embedded browsers report a screen of 0 × 0; that says nothing about the device.
  return env.coarsePointer || (shortSide > 0 && shortSide < 600)
}

export function modelVariant(quality, env) {
  if (quality === 'high') return 'desktop'
  if (quality === 'low') return 'phone'
  return isPhoneLike(env) ? 'phone' : 'desktop'
}

/** Smallest and largest pixel ratio; the frame-rate guard moves between them on Auto. */
export function pixelRatioRange(quality, devicePixelRatio) {
  const top = Math.min(devicePixelRatio || 1, 2)
  if (quality === 'high') return [top, top]
  if (quality === 'low') return [Math.min(1, top), Math.min(1, top)]
  return [Math.min(1, top), top]
}

/**
 * Outlines redraw the scene once more for depth, so Low quality and phones on Auto go
 * without them and show hover and selection as a colour glow instead.
 */
export function outlinesEnabled(quality, env) {
  if (quality === 'high') return true
  if (quality === 'low') return false
  return !isPhoneLike(env)
}

export function browserEnv() {
  return {
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  }
}

export function loadQuality() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return QUALITY_OPTIONS.some((option) => option.id === saved) ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

export function saveQuality(quality) {
  try {
    window.localStorage.setItem(STORAGE_KEY, quality)
  } catch {
    // Private browsing can block storage; the setting then lasts for this visit only.
  }
}
