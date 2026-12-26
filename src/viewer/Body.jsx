// The body: the batched parts of every visible layer, with hover, select (one or several)
// and double-tap fly-to. Parts that need their own look (highlighted, or kept solid while
// the rest is ghosted) are switched off in their batch and drawn by their own meshes.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { lessMotion } from '../lib/settings.js'
import { stainedMaterial } from './diseaseStain.js'
import { LAYERS, LAYER_BY_ID, isCut, isEdges, layerOpacity } from './layers.js'
import { applySkinTone, carriedBy, materialsFor } from './materials.js'
import { partMeshes, setBatchedPartVisible } from './models.js'
import { firstPart } from './picking.js'
import { useViewer } from './store.js'
import { crowdShade } from './tissues/shader.js'
import { ghostedFocus, partTest } from './visibility.js'

const DOUBLE_TAP_MS = 400
const TAP_SLOP_PX = 6
const FADE_IN_MS = 220

function LayerView({ id }) {
  const system = LAYER_BY_ID.get(id).system
  const root = useViewer((state) => state.models[system]?.layers.get(id) ?? null)
  const opacity = useViewer((state) => layerOpacity(state.layers[id], state.peel, state.peelStyle))
  const ghosted = useViewer((state) => state.focus?.mode === 'ghost')
  const half = useViewer((state) => state.peelStyle === 'half')
  const cut = useViewer((state) => isCut(id, state))
  const edges = useViewer((state) => isEdges(id, state))
  const invalidate = useThree((state) => state.invalidate)
  const fade = useRef({ root: null, start: -1 })

  useLayoutEffect(() => {
    // A layer that has just arrived fades in instead of popping up. One that takes the place of
    // another (the other body, a finer model) is there at once, or the view would go blank.
    const before = fade.current.root
    if (before !== root) {
      const atOnce = !root || before || lessMotion()
      fade.current = { root, start: atOnce ? -1 : performance.now() }
    }
    materialsFor(id).setOpacity(fade.current.start < 0 ? opacity : 0, ghosted)
    invalidate()
  }, [id, root, opacity, ghosted, invalidate])

  useLayoutEffect(() => {
    materialsFor(id).setPeelStyle({ half, cut, edges })
    invalidate()
  }, [id, half, cut, edges, invalidate])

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
  for (const id of ghostedFocus(focus) ?? []) {
    looks.set(id, focus.marked ? 'marked' : (focus.looks?.[id] ?? 'focus'))
  }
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
    // Parts keep the shade of their neighbours only while all of those are there.
    crowdShade.value = hidden.length || focus || side !== 'both' ? 0 : 1
    invalidate()
  }, [parts, side, hidden, focus, ownMeshIds, invalidate])

  return null
}

function OwnMeshes({ looks }) {
  const parts = useViewer((state) => state.parts)
  const colours = useViewer((state) => state.index?.colours)
  const layers = useViewer((state) => state.layers)
  const peel = useViewer((state) => state.peel)
  const peelStyle = useViewer((state) => state.peelStyle)
  const side = useViewer((state) => state.side)
  const hidden = useViewer((state) => state.hidden)
  const focus = useViewer((state) => state.focus)
  const plan = useViewer((state) => (state.focus?.story ? state.diseasePlan : null))
  // For a step of a disease page: the named group each part belongs to, which stains it.
  const stainOf = useMemo(
    () => new Map((plan?.groups ?? []).flatMap(({ parts: ids }, i) => ids.map((id) => [id, i]))),
    [plan],
  )
  if (!colours) return null

  const allowed = partTest({ side, hidden, focus })
  const meshes = []
  for (const [id, look] of looks) {
    const part = parts.get(id)
    if (!part || !allowed(id, part.side)) continue
    if (layerOpacity(layers[part.layer], peel, peelStyle) < 0.002) continue
    partMeshes(part).forEach((mesh, i) => {
      const stained = look === 'marked' && stainOf.has(id)
      const plain = materialsFor(part.layer).get(
        colours.get(id),
        stained ? 'focus' : look,
        carriedBy(mesh.geometry),
      )
      const group = stainOf.get(id)
      const material = stained ? stainedMaterial(plain, group, plan.groups[group].glass) : plain
      meshes.push(<primitive key={`${id}-${i}`} object={mesh} material={material} />)
    })
  }
  return meshes
}

/** The first part under the pointer that is drawn solid enough to pick. */
const pick = (event) => firstPart(event.intersections, useViewer.getState())

/** Gives the skin its tone, before the first picture and after every change. */
function SkinTone() {
  const tone = useViewer((state) => state.skinTone)
  const invalidate = useThree((state) => state.invalidate)
  useLayoutEffect(() => {
    applySkinTone(tone)
    invalidate()
  }, [tone, invalidate])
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
    <group name="body" onPointerMove={onPointerMove} onPointerOut={onPointerOut} onClick={onClick}>
      {LAYERS.map((layer) => (
        <LayerView key={layer.id} id={layer.id} />
      ))}
      <SkinTone />
      <PartVisibility ownMeshIds={ownMeshIds} />
      <OwnMeshes looks={looks} />
    </group>
  )
}
