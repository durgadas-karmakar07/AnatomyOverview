// Places the man's foot bones in the woman's feet.
//
// Heel, tarsus and metatarsus are moved as one stiff block. It hangs on the ankle, whose place
// her scanned shin bones give, and stands on the skin of her sole; the skin around the ankle
// itself does not show where the bones lie. The toes follow bone by bone (limb.js).
//
// Her ankle is turned further outwards than his, while her feet point straight ahead. The
// talus takes up the difference: it turns with the shin bones above and with the foot below.

import { SIDES, skinPairs } from './bodies.js'
import { contactCenter } from './joints.js'
import { FINGERS as TOES, moveRay } from './arm.js'
import { skinWarp, straight } from './limb.js'
import { apart } from './match.js'
import { bestMove, dot, frameMove, middleOf, minus, movePlace, times, unit } from './moves.js'

const TARSALS = [
  ...['talus', 'calcaneus', 'navicular-bone', 'cuboid-bone'],
  ...['medial', 'intermediate', 'lateral'].map((name) => `${name}-cuneiform-bone`),
]

/** Along, across and up a foot that stands flat. */
const FOOT_AXES = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
]

/** Skin below this height on his foot (metres) lies on the sole or its rim. */
const SOLE = 0.03
/** This share of the turn between her ankle and her foot is taken by the talus. */
const TALUS_TURN = 0.6

/**
 * @param {{ side: string, bones: Map, skin: object, joints: Map, carryOf: Function }} body
 *   `joints`: where his bones meet (settle.js); `carryOf(id)`: the move of a scanned bone
 * @returns {{ moves: Map<string, { carry: Function }>, block: object, turn: number }} `turn`:
 *   how far her ankle is turned against her foot, in degrees
 */
export function fitFoot({ side, bones, skin, joints, carryOf }) {
  const { letter, sign } = SIDES.find((each) => each.side === side)
  const zone = (names) => {
    const weight = skin.zone(new RegExp(`^(${names}).*\\.${letter.toUpperCase()}$`))
    return skinPairs(skin, (point) => weight[point] > 0.5)
  }
  const sole = apart(
    zone('foot|toe').filter(({ from }) => from[1] < SOLE),
    0.008,
  )
  const ankle = joints
    .get(`talus-${side}`)
    .filter(({ other }) => /^(tibia|fibula)/.test(other))
    .flatMap(({ other, places }) => places.map((from) => ({ from, to: carryOf(other)(...from) })))
  const [middle, herMiddle] = ['from', 'to'].map((key) => middleOf(ankle.map((pair) => pair[key])))
  const block = bestMove([...sole, { from: middle, to: herMiddle, weight: sole.length * 3 }], {
    frame: FOOT_AXES,
    low: [0.95, 0.9, 0.88],
    high: [1.04, 0.98, 0.96],
  })
  const moves = new Map()
  const metatarsals = TOES.map((toe) => `${toe}-metatarsal-bone-${side}`)
  const ids = [...TARSALS.map((name) => `${name}-${side}`), ...metatarsals]
  for (const id of ids) moves.set(id, { carry: straight(block.matrix) })
  moves.set(`sesamoid-bones-of-foot-${side}`, { carry: straight(block.matrix) })

  const socket = bestMove(ankle, { low: 0.9, high: 1.02 })
  const turn = outwards(socket.matrix, sign) - outwards(block.matrix, sign)
  moves.set(`talus-${side}`, {
    carry: straight(turned(block, middle, herMiddle, turn * TALUS_TURN * sign)),
  })

  const toes = skinWarp(
    zone('foot|toe').filter(({ from }) => from[2] > 0.02),
    0.0045,
    0.0015,
  )
  TOES.forEach((toe, k) => {
    const part = (name) => `${name}-phalanx-of-${toe}-finger-of-foot-${side}`
    const ray = [metatarsals[k], part('proximal'), ...(k ? [part('middle')] : []), part('distal')]
    const contacts = ray.slice(1).map((id, j) => contactCenter(bones.get(id), bones.get(ray[j])))
    const own = new Map()
    moveRay({
      ids: ray,
      contacts,
      bones,
      warp: toes,
      base: block.matrix,
      side: [1, 0, 0],
      moves: own,
      slim: 0.92,
    })
    for (const [id, move] of own) moves.set(id, move)
  })
  return { moves, block, turn: (turn * 180) / Math.PI }
}

/** How far outwards a move turns the way ahead, in radians. */
const outwards = (matrix, sign) => Math.atan2(matrix[8] * sign, matrix[10])

/** The move of the foot, turned about the upright axis through the ankle. */
function turned({ matrix, scales }, middle, herMiddle, angle) {
  const axes = FOOT_AXES.map((axis) =>
    unit(minus(movePlace(matrix, axis), movePlace(matrix, [0, 0, 0]))),
  )
  const up = axes[2]
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const spun = axes.map((axis) => {
    const flat = minus(axis, times(up, dot(axis, up)))
    const beside = [
      up[1] * flat[2] - up[2] * flat[1],
      up[2] * flat[0] - up[0] * flat[2],
      up[0] * flat[1] - up[1] * flat[0],
    ]
    return axis.map((_, k) => up[k] * dot(axis, up) + flat[k] * c + beside[k] * s)
  })
  return frameMove({ middle, axes: FOOT_AXES }, { middle: herMiddle, axes: spun }, scales)
}
