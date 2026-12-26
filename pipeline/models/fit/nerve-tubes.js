// Carries a nerve as a tube: its middle line follows the move, its thickness stays his.
//
// `tubeMiddles` of body.js evens the middle line out over neighbouring vertices. Where a nerve
// is drawn with long triangles, as at its ends and forks, that slides the middle along the nerve
// by up to 30 mm, and the branch would leave its nerve. Here such a middle is replaced by the
// one straight under the vertex.

import { changeAt, pushSoftly, tubeMiddles, turnOf } from './body.js'
import { add, dot, minus, placesOf, times, withPositions } from './moves.js'

/** The widest half thickness of a nerve that is still carried as a tube, in metres. */
const WIDEST = 0.006

const turned = (rows, v) => rows.map((row) => dot(row, v))

/** The middle of the nerve under every vertex, and its half thickness there. */
export function nerveMiddles(shape) {
  const { middles, widths } = tubeMiddles(shape, WIDEST)
  const normals = placesOf(shape.normals)
  const straight = placesOf(shape.positions).map((place, i) =>
    add(place, times(normals[i], -widths[i])),
  )
  return {
    widths,
    middles: middles.map((middle, i) =>
      Math.hypot(...minus(middle, straight[i])) > widths[i] ? straight[i] : middle,
    ),
  }
}

/** Moves a nerve; parts too thick for a tube follow the move point by point. */
export function carryNerveTube(shape, move, { middles, widths } = nerveMiddles(shape)) {
  const positions = new Float32Array(shape.positions.length)
  placesOf(shape.positions).forEach((place, i) => {
    const thin = Math.min(1, Math.max(0, (WIDEST - widths[i]) / (WIDEST / 3)))
    const turn = turnOf(changeAt(move, middles[i], Math.max(0.0005, widths[i])))
    const tube = add(move(...middles[i]), turned(turn, minus(place, middles[i])))
    const to = thin < 1 ? add(times(tube, thin), times(move(...place), 1 - thin)) : tube
    positions.set(to, i * 3)
  })
  return withPositions(shape, positions)
}

/** Middles nearer to each other than this belong to one ring of the tube, in metres. */
const RING = 0.0015

/** For every vertex the vertices of its ring: those whose middles lie close to its own. */
export function ringsOf(middles) {
  const cell = (value) => Math.floor(value / RING)
  const cells = new Map()
  middles.forEach((middle, i) => {
    const key = middle.map(cell).join()
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(i)
  })
  const steps = [-1, 0, 1]
  const around = steps.flatMap((x) => steps.flatMap((y) => steps.map((z) => [x, y, z])))
  return middles.map((middle) =>
    around
      .flatMap((step) => cells.get(add(middle.map(cell), step).join()) ?? [])
      .filter((j) => Math.hypot(...minus(middles[j], middle)) < RING),
  )
}

/** Pushes the middle line; every ring of the tube goes with its middle. */
export function pushNerve(shape, pushAt, { reach = 0.012, rounds = 4 } = {}) {
  const { middles, widths } = nerveMiddles(shape)
  const line = {
    positions: Float32Array.from(middles.flat()),
    normals: shape.normals,
    indices: shape.indices,
  }
  const moved = pushSoftly(line, (place, i) => pushAt(place, widths[i], i), { reach, rounds })
  if (moved === line) return shape
  const shifts = placesOf(moved.positions).map((place, i) => minus(place, middles[i]))
  // The mean over the ring, or a ring would be torn between two obstacles.
  const even = ringsOf(middles).map((ring) =>
    times(ring.map((j) => shifts[j]).reduce(add, [0, 0, 0]), 1 / ring.length),
  )
  return withPositions(
    shape,
    shape.positions.map((value, i) => value + even[Math.floor(i / 3)][i % 3]),
  )
}
