// Where the 3D view and the page meet for the pinned labels: the page puts a handle for every
// label here, and the 3D view tells each one where to stand.

/**
 * `pills` holds a handle per part id: { width, height, show({ side, x, y, from, strength }),
 * hide() }.
 */
export const labelLayer = { pills: new Map() }

const listeners = new Set()

/** Calls back when labels were added, taken off or changed their size. */
export function onLabelsChanged(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setLabel(id, handle) {
  if (handle) labelLayer.pills.set(id, handle)
  else labelLayer.pills.delete(id)
  for (const listener of listeners) listener()
}
