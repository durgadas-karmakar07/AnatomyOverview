/** Runs `onKey(event)` for keys that are not typed into a field; it says whether it used one. */
export function onPlainKey(onKey) {
  const listen = (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.target.closest?.('input, textarea, select, dialog')) return
    if (onKey(event)) event.preventDefault()
  }
  window.addEventListener('keydown', listen)
  return () => window.removeEventListener('keydown', listen)
}
