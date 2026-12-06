// Which parts may show: the body side setting, parts hidden with Hide, and Isolate.
// Layer visibility and peel are handled per layer; this is the per-part test.
import { sideAllows } from './layers.js'

/** Ghosted parts are drawn at this opacity, as a faint glass around the focused ones. */
export const GHOST_OPACITY = 0.12

/**
 * Returns a test `(id, side) => boolean` for the current state. Sets are built once, so the
 * test is cheap enough to run over every part.
 */
export function partTest({ side, hidden, focus }) {
  const hiddenSet = new Set(hidden)
  const isolated = focus?.mode === 'isolate' ? new Set(focus.ids) : null
  return (id, partSide) =>
    sideAllows(partSide, side) && !hiddenSet.has(id) && (!isolated || isolated.has(id))
}

/** The focused parts drawn on their own while the rest is ghosted. */
export function ghostedFocus(focus) {
  return focus?.mode === 'ghost' ? new Set(focus.ids) : null
}
