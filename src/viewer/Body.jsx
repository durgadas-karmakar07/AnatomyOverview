// The body: the batched parts of every visible layer, with hover, select and double-tap
// fly-to, the body side filter and highlighted parts drawn on their own.
import { useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { partAlpha } from './colours.js'
import { LAYERS, LAYER_BY_ID, layerOpacity, sideAllows } from './layers.js'
import { materialsFor } from './materials.js'
import { partMeshes, setBatchedPartVisible } from './models.js'
import { useViewer } from './store.js'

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
  const invalidate = useThree((state) => state.invalidate)
  const fade = useRef({ root: null, start: -1 })

  useLayoutEffect(() => {
    // A layer that has just arrived fades in instead of popping up.
    if (root && fade.current.root !== root) {
      fade.current = { root, start: prefersReducedMotion() ? -1 : performance.now() }
    }
    materialsFor(id).setOpacity(fade.current.start < 0 ? opacity : 0)
    invalidate()
  }, [id, root, opacity, invalidate])

  useFrame(() => {
    const { start } = fade.current
    if (start < 0) return
    const progress = Math.min(1, (performance.now() - start) / FADE_IN_MS)
    materialsFor(id).setOpacity(opacity * progress)
    if (progress < 1) invalidate()
    else fade.current.start = -1
  })

  // A layer that is switched off or fully peeled is taken out of the scene, so it costs
  // nothing to draw or to pick.
  if (!root || opacity < 0.002) return null
  return <primitive object={root} />
}

/** Switches off the batched parts of the body side that is hidden. */
function SideFilter() {
  const parts = useViewer((state) => state.parts)
  const side = useViewer((state) => state.side)
  const invalidate = useThree((state) => state.invalidate)

  useLayoutEffect(() => {
    for (const part of parts.values()) setBatchedPartVisible(part, sideAllows(part.side, side))
    invalidate()
  }, [parts, side, invalidate])

  return null
}

/**
 * Highlighted parts are switched off in their batch and drawn by their own meshes, which
 * take the glow material and can carry an outline.
 */
function Highlights() {
  const parts = useViewer((state) => state.parts)
  const hoveredId = useViewer((state) => state.hoveredId)
  const selectedId = useViewer((state) => state.selectedId)
  const outlines = useViewer((state) => state.outlines)
  const colours = useViewer((state) => state.index?.colours)
  const layers = useViewer((state) => state.layers)
  const peel = useViewer((state) => state.peel)
  const side = useViewer((state) => state.side)
  const invalidate = useThree((state) => state.invalidate)
  const selected = parts.get(selectedId) ?? null
  const hovered = hoveredId !== selectedId ? (parts.get(hoveredId) ?? null) : null

  useLayoutEffect(() => {
    const highlighted = [selected, hovered].filter(Boolean)
    for (const part of highlighted) setBatchedPartVisible(part, false)
    invalidate()
    return () => {
      for (const part of highlighted) setBatchedPartVisible(part, sideAllows(part.side, side))
      invalidate()
    }
  }, [selected, hovered, side, invalidate])

  if (!colours) return null
  const draw = (part, look) => {
    if (!part || !sideAllows(part.side, side)) return null
    if (layerOpacity(layers[part.layer], peel) < 0.002) return null
    const material = materialsFor(part.layer).get(colours.get(part.id), look)
    return partMeshes(part).map((mesh, i) => (
      <primitive key={`${part.id}-${i}`} object={mesh} material={material} />
    ))
  }

  return (
    <>
      {draw(selected, 'selected')}
      {/* With outlines on, hover is drawn as an outline, so the part keeps its colour. */}
      {draw(hovered, outlines ? 'base' : 'hover')}
    </>
  )
}

function isShown(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false
  return true
}

/** The first part under the pointer that is drawn solid enough to pick. */
function pick(event) {
  const { index, layers, peel } = useViewer.getState()
  for (const hit of event.intersections) {
    const id = hit.partId ?? hit.object.userData.partId
    const layer = id ? index.layers.get(id) : null
    if (!layer || !isShown(hit.object)) continue
    const opacity = layerOpacity(layers[layer], peel) * partAlpha(index.colours.get(id))
    if (opacity >= PICKABLE_OPACITY) return id
  }
  return null
}

export default function Body() {
  const lastTap = useRef({ id: null, time: 0 })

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
      <SideFilter />
      <Highlights />
    </group>
  )
}
