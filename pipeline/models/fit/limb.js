// Moves for the bones of a limb.
//
// A bone is moved as one stiff piece from one joint place to the next: turned, made as long as
// the way between the joints, and a little narrower. Where two bones of a joint must keep
// fitting each other (elbow, wrist, ankle), the whole joint is moved in one piece and the shaft
// of each bone passes smoothly from the move at its one end to the move at the other.
//
// How far a limb is turned about its own length cannot be seen from the joint places; that
// comes from the skin around it, whose points are the same on both bodies.

import { apart } from './match.js'
import { add, between, dot, frameMove, minus, movePlace, squareAxes, times, unit } from './moves.js'
import { ramp } from './spine.js'
import { smoothWarp } from './warp.js'

/** A frame at a place: the first axis runs `along`, the second as near `side` as it can. */
export const frameAt = (middle, along, side) => ({ middle, axes: squareAxes(along, side) })

/** Where a direction at a place points after a warp. */
export function carried(warp, place, direction, step) {
  const [a, b] = [1, -1].map((sign) => warp(...add(place, times(direction, sign * step))))
  return unit(minus(a, b))
}

/** A warp through skin points that start at least `gap` metres apart. */
export function skinWarp(pairs, gap, slack) {
  return smoothWarp(apart(pairs, gap), slack)
}

/**
 * The move of a stiff bone between two joint places.
 * @param {{ his: number[][], hers: number[][], side: number[], herSide: number[],
 *   across: number[] }} from `his` and `hers`: start and end; `side`: a direction square to
 *   the bone and `herSide` where it points in her; `across`: scales along that side and
 *   square to it
 * @returns {number[]} a 4 x 4 matrix that takes both ends of his exactly to hers
 */
export function segmentMove({ his: [a, b], hers: [c, d], side, herSide, across }) {
  const long = Math.hypot(...minus(d, c)) / Math.hypot(...minus(b, a))
  return frameMove(frameAt(a, minus(b, a), side), frameAt(c, minus(d, c), herSide), [
    long,
    ...across,
  ])
}

/** The move of a joint in one piece: its middle and the way the limb runs through it. */
export function jointMove({ his, hers, along, herAlong, side, herSide, scale }) {
  return frameMove(frameAt(his, along, side), frameAt(hers, herAlong, herSide), [
    scale,
    scale,
    scale,
  ])
}

/** Follows one move at the start of a bone and another at its end. */
export function blendMoves(first, last, [a, b], from = 0.2, to = 0.8) {
  const way = minus(b, a)
  const size = dot(way, way)
  return (x, y, z) => {
    const place = [x, y, z]
    const share = ramp(dot(minus(place, a), way) / size, from, to)
    return between(movePlace(first, place), movePlace(last, place), share)
  }
}

/** Several moves along one line of joints, for finding out where a place on the line goes. */
export const straight = (matrix) => (x, y, z) => movePlace(matrix, [x, y, z])

const lengthOf = (a, b) => Math.hypot(...minus(b, a))

/**
 * The joints of a finger or toe of hers. His line of joints is carried by the skin around it,
 * which gives the way her line runs; on it every bone takes the same share of the whole length
 * as in the man, because the skin does not show well where the joints are.
 * @param {number[][]} joints his places: base, joints, tip of the last bone
 * @param {(x: number, y: number, z: number) => number[]} warp from the skin
 * @param {number[]} [start] her base, when it is known
 * @returns {number[][]} her places
 */
export function rayPlaces(joints, warp, start = null) {
  const STEPS = 12
  const line = []
  joints.slice(1).forEach((end, i) => {
    for (let s = i ? 1 : 0; s <= STEPS; s += 1) {
      line.push(warp(...between(joints[i], end, s / STEPS)))
    }
  })
  if (start) {
    // The line is drawn over to the known base, less and less towards the tip.
    const off = minus(start, line[0])
    line.forEach((place, i) => {
      line[i] = add(place, times(off, 1 - ramp(i / (line.length - 1), 0, 0.45)))
    })
  }
  const upTo = [0]
  for (let i = 1; i < line.length; i += 1) upTo.push(upTo[i - 1] + lengthOf(line[i - 1], line[i]))
  const lengths = joints.slice(1).map((end, i) => lengthOf(joints[i], end))
  const whole = lengths.reduce((sum, length) => sum + length, 0)
  let gone = 0
  return joints.map((_, j) => {
    if (j) gone += lengths[j - 1]
    const at = (gone / whole) * upTo.at(-1)
    let i = 1
    while (i < line.length - 1 && upTo[i] < at) i += 1
    const share = (at - upTo[i - 1]) / (upTo[i] - upTo[i - 1] || 1)
    return between(line[i - 1], line[i], Math.min(1, share))
  })
}

/** The middles of the first and last tenth of a bone along a direction. */
export function boneEnds(places, along) {
  const reach = places.map((place) => dot(place, along))
  const [low, high] = [Math.min(...reach), Math.max(...reach)]
  const middle = (test) => {
    const some = places.filter((_, i) => test((reach[i] - low) / (high - low)))
    return some
      .reduce((sum, place) => add(sum, place), [0, 0, 0])
      .map((value) => value / some.length)
  }
  return [middle((share) => share < 0.1), middle((share) => share > 0.9)]
}
