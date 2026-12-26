// Which part a ray meets first, by the same rules for the pointer, the quiz and the diagram.
import { partAlpha } from './colours.js'
import { isCut, isEdges, layerOpacity } from './layers.js'
import { GHOST_OPACITY } from './visibility.js'

/** Parts drawn below half opacity are see-through for the pointer. */
const PICKABLE_OPACITY = 0.5

function isShown(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false
  return true
}

/** The first part along a ray that is drawn solid enough to pick, from its sorted hits. */
export function firstPart(hits, state) {
  const { index, layers, peel, peelStyle, focus } = state
  for (const hit of hits) {
    // Hits on a batch carry the part id; hits on a part's own mesh carry it on the mesh.
    const onBatch = Boolean(hit.partId)
    const id = hit.partId ?? hit.object.userData.partId
    const layer = id ? index.layers.get(id) : null
    if (!layer || !isShown(hit.object)) continue
    // The half that is cut away and the edges of an X-ray let the pointer through.
    if (isEdges(layer, state) || (hit.point.x > 0 && isCut(layer, state))) continue
    const ghost = onBatch && focus?.mode === 'ghost' ? GHOST_OPACITY : 1
    const shown = layerOpacity(layers[layer], peel, peelStyle)
    if (shown * partAlpha(index.colours.get(id)) * ghost >= PICKABLE_OPACITY) return id
  }
  return null
}
