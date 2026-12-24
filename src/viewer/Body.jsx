// The body: the batched parts of every visible layer, with hover, select (one or several)
// and double-tap fly-to. Parts that need their own look (highlighted, or kept solid while
// the rest is ghosted) are switched off in their batch and drawn by their own meshes.
import { useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { partAlpha } from './colours.js'
import { LAYERS, LAYER_BY_ID, layerOpacity } from './layers.js'
import { materialsFor } from './materials.js'
import { partMeshes, setBatchedPartVisible } from './models.js'
import { useViewer } from './store.js'
import { GHOST_OPACITY, ghostedFocus, partTest } from './visibility.js'

/** Parts drawn below half opacity are see-through for the pointer. */
const PICKABLE_OPACITY = 0.5
const DOUBLE_TAP_MS = 400
const TAP_SLOP_PX = 6
const FADE_IN_MS = 220

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function LayerView({ id }) {
  const system = LAYER_BY_ID.get(id).system
  const root = useViewer((state) => state.models[system]?.layers.get(id) ?? null)
  const opacity = useViewer((state) => layerOpacity(state.layers[id], state.peel))
  const ghosted = useViewer((state) => state.focus?.mode === 'ghost')
  const invalidate = useThree((state) => state.invalidate)
  const fade = useRef({ root: null, start: -1 })

  useLayoutEffect(() => {
    // A layer that has just arrived fades in instead of popping up.
    if (root && fade.current.root !== root) {
      fade.current = { root, start: prefersReducedMotion() ? -1 : performance.now() }
    }
    materialsFor(id).setOpacity(fade.current.start < 0 ? opacity : 0, ghosted)
    invalidate()
  }, [id, root, opacity, ghosted, invalidate])

  useFrame(() => {
    const { start } = fade.current
    if (start < 0) return
    const progress = Math.min(1, (performance.now() - start) / FADE_IN_MS)
    materialsFor(id).setOpacity(opacity * progress, ghosted)
    if (progress < 1) invalidate()
    else fade.current.start = -1
  })

  // A layer that is switched off or fully peeled is taken out of the scene, so it costs
  // nothing to draw or to pick.
  if (!root || opacity < 0.002) return null
  return <primitive object={root} />
}

/** The parts drawn by their own meshes, with the look of each: [id, look]. */
function useOwnMeshParts() {
  const selectedIds = useViewer((state) => state.selectedIds)
  const hoveredId = useViewer((state) => state.hoveredId)
  const focus = useViewer((state) => state.focus)
  const outlines = useViewer((state) => state.outlines)
  const looks = new Map()
  for (const id of ghostedFocus(focus) ?? []) looks.set(id, focus.marked ? 'marked' : 'focus')
  // With outlines on, hover is drawn as an outline, so the part keeps its plain colour.
  if (hoveredId) looks.set(hoveredId, outlines ? (looks.get(hoveredId) ?? 'focus') : 'hover')
  for (const id of selectedIds) looks.set(id, 'selected')
  return looks
}

/**
 * Switches each batched part on or off: off when the body side, Hide or Isolate leaves it
 * out, and off when it is drawn by its own meshes instead.
 */
function PartVisibility({ ownMeshIds }) {
  const parts = useViewer((state) => state.parts)
  const side = useViewer((state) => state.side)
  const hidden = useViewer((state) => state.hidden)
  const focus = useViewer((state) => state.focus)
  const invalidate = useThree((state) => state.invalidate)

  useLayoutEffect(() => {
    const allowed = partTest({ side, hidden, focus })
    const own = new Set(ownMeshIds.split(' '))
    for (const part of parts.values()) {
      setBatchedPartVisible(part, allowed(part.id, part.side) && !own.has(part.id))
    }
    invalidate()
  }, [parts, side, hidden, focus, ownMeshIds, invalidate])

  return null
}

function OwnMeshes({ looks }) {
  const parts = useViewer((state) => state.parts)
  const colours = useViewer((state) => state.index?.colours)
  const layers = useViewer((state) => state.layers)
  const peel = useViewer((state) => state.peel)
  const side = useViewer((state) => state.side)
  const hidden = useViewer((state) => state.hidden)
  const focus = useViewer((state) => state.focus)
  if (!colours) return null

  const allowed = partTest({ side, hidden, focus })
  const meshes = []
  for (const [id, look] of looks) {
    const part = parts.get(id)
    if (!part || !allowed(id, part.side)) continue
    if (layerOpacity(layers[part.layer], peel) < 0.002) continue
    const material = materialsFor(part.layer).get(colours.get(id), look)
    partMeshes(part).forEach((mesh, i) => {
      meshes.push(<primitive key={`${id}-${i}`} object={mesh} material={material} />)
    })
  }
  return meshes
}

function isShown(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false
  return true
}

/** The first part under the pointer that is drawn solid enough to pick. */
function pick(event) {
  const { index, layers, peel, focus } = useViewer.getState()
  for (const hit of event.intersections) {
    // Hits on a batch carry the part id; hits on a part's own mesh carry it on the mesh.
    const onBatch = Boolean(hit.partId)
    const id = hit.partId ?? hit.object.userData.partId
    const layer = id ? index.layers.get(id) : null
    if (!layer || !isShown(hit.object)) continue
    const ghost = onBatch && focus?.mode === 'ghost' ? GHOST_OPACITY : 1
    const opacity = layerOpacity(layers[layer], peel) * partAlpha(index.colours.get(id)) * ghost
    if (opacity >= PICKABLE_OPACITY) return id
  }
  return null
}

export default function Body() {
  const lastTap = useRef({ id: null, time: 0 })
  const looks = useOwnMeshParts()
  const ownMeshIds = [...looks.keys()].join(' ')

  const onPointerMove = (event) => {
    event.stopPropagation()
    if (event.pointerType !== 'mouse' || event.buttons) return
    useViewer.getState().hover(pick(event))
  }

  const onPointerOut = () => useViewer.getState().hover(null)

  const onClick = (event) => {
    event.stopPropagation()
    if (event.delta > TAP_SLOP_PX) return
    const id = pick(event)
    const viewer = useViewer.getState()
    const { shiftKey, ctrlKey, metaKey } = event.nativeEvent
    if (viewer.multiSelect || shiftKey || ctrlKey || metaKey) {
      viewer.toggleSelected(id)
      return
    }
    viewer.select(id)
    const now = performance.now()
    if (id && lastTap.current.id === id && now - lastTap.current.time < DOUBLE_TAP_MS) {
      viewer.flyTo(id)
    }
    lastTap.current = { id, time: now }
  }

  return (
    <group onPointerMove={onPointerMove} onPointerOut={onPointerOut} onClick={onClick}>
      {LAYERS.map((layer) => (
        <LayerView key={layer.id} id={layer.id} />
      ))}
      <PartVisibility ownMeshIds={ownMeshIds} />
      <OwnMeshes looks={looks} />
    </group>
  )
}
