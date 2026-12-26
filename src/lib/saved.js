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

/** Saves a value; false when the browser has no room or blocks storage. */
export function keepSaved(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
