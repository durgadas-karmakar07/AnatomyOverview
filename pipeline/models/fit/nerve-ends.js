// Where the nerves of the head begin and end on her own scanned parts: the back of the eyeball,
// the crossing of the optic nerves, the olfactory bulb and the surface of the brainstem.

import { joinShapes } from '../mesh.js'
import { surfaceTree } from './joints.js'
import { apart, boxMove } from './match.js'
import { add, middleOf, minus, movePlace, placesOf, times } from './moves.js'
import { touching } from './tube-lines.js'
import { Vector3 } from 'three'

const SIDES = ['left', 'right']
const STEM = ['pons', 'medulla-oblongata', 'base-of-peduncle', 'tegmentum-of-midbrain', 'olive']
/** Nerves that leave the brainstem. */
const FROM_STEM =
  /^(oculomotor|trochlear|trigeminal|abducens|facial|vestibulocochlear|glossopharyngeal|vagus|accessory|hypoglossal)-nerve-[ivx]+-|^(sensory|motor)-root-of-trigeminal/

const bare = (shape) => ({ ...shape, detail: null, pattern: null })
const joined = (shapes, ids) => {
  const list = ids.filter((id) => shapes.has(id)).map((id) => bare(shapes.get(id)))
  return list.length ? joinShapes(list) : null
}
const bothSides = (names) => names.flatMap((name) => [name, ...SIDES.map((s) => `${name}-${s}`)])

const probe = new Vector3()
/** The place of a surface nearest to a place, and how far it is. */
export const nearest = (tree, place) => {
  const hit = tree.closestPointToPoint(probe.fromArray(place), {})
  return { place: hit.point.toArray(), distance: hit.distance }
}

/** Pairs that lay one small part on another, box on box. */
function boxPairs(from, to, gap) {
  const matrix = boxMove(from, to)
  return apart(
    placesOf(from.positions).map((place) => ({ from: place, to: movePlace(matrix, place) })),
    gap,
  )
}

/** Within the first distance, in metres, the optic nerve keeps to its eyeball; beyond the second not. */
const AT_EYE = [0.004, 0.022]

/** Where the optic nerve enters the eyeball of both bodies: his nerve's end, her optic disc. */
function opticEnds({ his, hers, side }) {
  const from = touching(his.get(`optic-nerve-ii-${side}`), his.get(`sclera-${side}`), 0.0015).middle
  const disc = middleOf(placesOf(hers.get(`optic-disc-${side}`).positions))
  return { from, to: nearest(surfaceTree(hers.get(`sclera-${side}`)), disc).place }
}

/**
 * The move for one optic nerve. A smooth move of space cannot take the end of the nerve through
 * the wall of the eyeball exactly to her optic disc, so its last part is laid there.
 */
export function opticMove({ his, hers, side, move }) {
  const { from, to } = opticEnds({ his, hers, side })
  return (x, y, z) => {
    const way = minus([x, y, z], from)
    const far = way[2] > 0 ? 0 : Math.hypot(...way)
    const left = Math.min(1, Math.max(0, (AT_EYE[1] - far) / (AT_EYE[1] - AT_EYE[0])))
    const share = left * left * (3 - 2 * left)
    const free = share < 1 ? move(x, y, z) : [0, 0, 0]
    return add(times(add(to, way), share), times(free, 1 - share))
  }
}

/**
 * @param {{ his: Map<string, object>, hers: Map<string, object>, eyes: Map<string, object[]>,
 *   at: Function }} options parts of the nervous system of both, the pairs of both eyeballs by
 *   side, and the move so far
 */
export function cranialPairs({ his, hers, eyes, at }) {
  const pairs = []
  for (const side of SIDES) {
    // The nerve ends where her optic disc lies, not where the round eyeball alone would put it.
    const end = opticEnds({ his, hers, side })
    pairs.push(end)
    const far = ({ from }) => Math.hypot(...minus(from, end.from)) > 0.007
    pairs.push(...apart(eyes.get(side).filter(far), 0.004))
    const bulb = [his, hers].map((body) => body.get(`olfactory-bulb-${side}`))
    if (bulb.every(Boolean)) pairs.push(...boxPairs(...bulb, 0.004))
  }
  const crossing = [his, hers].map((body) => joined(body, bothSides(['optic-chiasm'])))
  pairs.push(...boxPairs(...crossing, 0.004))

  const [stem, target] = [his, hers].map((body) => joined(body, bothSides(STEM)))
  const [hisTree, herTree] = [stem, target].map(surfaceTree)
  for (const [id, shape] of his) {
    if (!FROM_STEM.test(id)) continue
    const places = placesOf(shape.positions).map((place) => ({ place, ...near(hisTree, place) }))
    const least = Math.min(...places.map(({ distance }) => distance))
    if (least > 0.006) continue
    const from = middleOf(
      places.filter(({ distance }) => distance < least + 0.0008).map(({ from: p }) => p),
    )
    const gap = minus(from, nearest(hisTree, from).place)
    pairs.push({ from, to: add(nearest(herTree, at(...from)).place, gap) })
  }
  return pairs
}
const near = (tree, place) => ({ from: place, distance: nearest(tree, place).distance })
