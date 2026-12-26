// Small things kept in this browser. Each has one key in localStorage and a function that reads
// only what it knows, so that broken or old data never stops the app.

/** Reads a saved value through `read`, which gets null when there is none. */
export function loadSaved(key, read) {
  try {
    return read(JSON.parse(window.localStorage.getItem(key)))
  } catch {
    return read(null)
  }
}

/**
 * Calls `take` with the saved value when another page of the site may have changed it: in
 * another tab, or while this one was asleep and came back with the Back button.
 */
export function onSavedElsewhere(key, read, take) {
  if (typeof window === 'undefined') return
  const again = () => take(loadSaved(key, read))
  window.addEventListener('storage', (event) => {
    // Without a key everything was cleared.
    if (event.key === key || event.key === null) again()
  })
  window.addEventListener('pageshow', (event) => event.persisted && again())
}

/** Saves a value; false when the browser has no room or blocks storage. */
export function keepSaved(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function forgetSaved(key) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // A browser that blocks storage holds nothing to forget.
  }
}
