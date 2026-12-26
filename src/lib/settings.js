// Settings of the interface, remembered in this browser: theme, size of the labels in the 3D
// view, and motion. 3D quality, study mode and skin tone are kept by the viewer itself.
import { create } from 'zustand'
import { onSavedElsewhere } from './saved.js'

const STORAGE_KEY = 'ao.settings'

export const THEMES = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'system', label: 'System' },
]
export const LABEL_SIZES = [
  { id: 'small', label: 'Small' },
  { id: 'normal', label: 'Normal' },
  { id: 'large', label: 'Large' },
]
export const MOTIONS = [
  { id: 'system', label: 'System' },
  { id: 'less', label: 'Less' },
]

const CHOICES = { theme: THEMES, labels: LABEL_SIZES, motion: MOTIONS }
const DEFAULTS = { theme: 'dark', labels: 'normal', motion: 'system' }

/** The known settings in `saved`; everything else keeps its default. */
export function readSettings(saved) {
  const known = Object.entries(CHOICES).filter(([key, options]) =>
    options.some(({ id }) => id === saved?.[key]),
  )
  return { ...DEFAULTS, ...Object.fromEntries(known.map(([key]) => [key, saved[key]])) }
}

export function loadSettings() {
  try {
    return readSettings(JSON.parse(window.localStorage.getItem(STORAGE_KEY)))
  } catch {
    return { ...DEFAULTS }
  }
}

const matches = (query) =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches)

export const useSettings = create((set, get) => ({
  ...loadSettings(),
  change(key, value) {
    set(readSettings({ ...get(), [key]: value }))
    const { theme, labels, motion } = get()
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme, labels, motion }))
    } catch {
      // Private browsing can block storage; the setting then lasts for this visit only.
    }
    applySettings()
  },
}))

/** Whether the page is light now: chosen, or the choice of the system. */
export function isLight() {
  const { theme } = useSettings.getState()
  return theme === 'light' || (theme === 'system' && matches('(prefers-color-scheme: light)'))
}

/** Whether to leave out movement: chosen here, or in the settings of the device. */
export function lessMotion() {
  return useSettings.getState().motion === 'less' || matches('(prefers-reduced-motion: reduce)')
}

/** Writes the settings onto the page, where the style sheet reads them. */
export function applySettings() {
  const { labels } = useSettings.getState()
  const { dataset } = document.documentElement
  dataset.theme = isLight() ? 'light' : 'dark'
  dataset.labels = labels
  dataset.motion = lessMotion() ? 'less' : 'full'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', isLight() ? '#F7F6F2' : '#090C11')
  for (const listener of listeners) listener()
}

const listeners = new Set()

/** Calls back after every change of a setting. */
export function onSettings(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Paper is white, so pages are printed in the light theme. */
function printInLight() {
  const { dataset } = document.documentElement
  window.addEventListener('beforeprint', () => {
    dataset.theme = 'light'
  })
  window.addEventListener('afterprint', () => {
    dataset.theme = isLight() ? 'light' : 'dark'
  })
}

/** Applies the settings, now and whenever the system changes its theme or motion. */
export function startSettings() {
  applySettings()
  printInLight()
  onSavedElsewhere(STORAGE_KEY, readSettings, (saved) => {
    useSettings.setState(saved)
    applySettings()
  })
  for (const query of ['(prefers-color-scheme: light)', '(prefers-reduced-motion: reduce)']) {
    window.matchMedia(query).addEventListener('change', applySettings)
  }
}
