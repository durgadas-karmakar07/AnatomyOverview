// Moves the pinned labels with the body: works out where each part is on the screen, finds
// room for its label and writes both into the elements of components/PinnedLabels.jsx. It runs
// only when the view is drawn, and never re-renders React.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { anchorOf, facing } from './anchors.js'
import { labelLayer, onLabelsChanged } from './labelLayer.js'
import { placeLabels } from './labelLayout.js'
import { isCut, isEdges, layerOpacity } from './layers.js'
import { useViewer } from './store.js'
import { partTest } from './visibility.js'

/** Room for the labels: the view without the panels that float over it. */
function roomIn(width, height) {
  const phone = !window.matchMedia('(min-width: 768px)').matches
  if (phone) return { left: 8, right: width - 72, top: 136, bottom: height - 150 }
  return { left: 138, right: width - 92, top: 72, bottom: height - 84 }
}

const point = new Vector3()

/** The pinned parts that can be seen now, with their anchors. */
function shownParts(state) {
  const { pinned, labelsShown, parts, layers, peel, peelStyle, index } = state
  if (!labelsShown || !index || !pinned.length) return []
  const allowed = partTest(state)
  return pinned.flatMap((id) => {
    const part = parts.get(id)
    if (!part || !allowed(id, part.side)) return []
    if (layerOpacity(layers[part.layer], peel, peelStyle) < 0.05 || isEdges(part.layer, state)) {
      return []
    }
    const anchor = anchorOf(part)
    if (isCut(part.layer, state) && anchor.place.x > 0) return []
    return [{ id, ...anchor }]
  })
}

export default function LabelRig() {
  const state = useViewer()
  const shown = useMemo(() => shownParts(state), [state])
  const camera = useThree((three) => three.camera)
  const invalidate = useThree((three) => three.invalidate)
  const sides = useRef(new Map())

  useEffect(() => onLabelsChanged(invalidate), [invalidate])
  useEffect(invalidate, [shown, invalidate])

  useFrame(({ size }) => {
    const { pills } = labelLayer
    if (!pills.size) return
    const items = []
    for (const anchor of shown) {
      const { id, place } = anchor
      const pill = pills.get(id)
      if (!pill) continue
      point.copy(place).project(camera)
      if (point.z > 1 || Math.abs(point.x) > 1.02 || Math.abs(point.y) > 1.02) continue
      items.push({
        id,
        x: ((point.x + 1) / 2) * size.width,
        y: ((1 - point.y) / 2) * size.height,
        width: pill.width,
        height: pill.height,
        facing: facing(anchor, camera.position),
      })
    }
    const places = placeLabels(items, roomIn(size.width, size.height), { before: sides.current })
    const points = new Map(items.map((item) => [item.id, item]))
    for (const [id, pill] of pills) {
      const at = places.get(id)
      const from = points.get(id)
      if (!at) {
        pill.hide()
        continue
      }
      sides.current.set(id, at.side)
      // Turned away: the label stays readable but steps back.
      pill.show({ ...at, from, strength: 0.3 + 0.7 * from.facing })
    }
  })

  return null
}
