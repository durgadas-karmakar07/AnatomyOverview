// Lets squeezed spots of the skin spread out again.
//
// Where the clean mesh has more skin than the body it is laid on (a finger that is shorter, for
// example), the points crowd together and the surface can fold. Such spots are found by their
// size compared with the mesh before it was laid on, and spread out along the body.

import { Vector3 } from 'three'
import { surfaceTree } from '../fit/joints.js'

const at = (points, v) => [points[v * 3], points[v * 3 + 1], points[v * 3 + 2]]
const between = (points, a, b) =>
  Math.hypot(
    points[a * 3] - points[b * 3],
    points[a * 3 + 1] - points[b * 3 + 1],
    points[a * 3 + 2] - points[b * 3 + 2],
  )

/** The area of a quad as a vector along its normal. */
function areaOf(points, quads, q) {
  const [a, b, c, d] = [0, 1, 2, 3].map((k) => at(points, quads[q + k]))
  const u = c.map((value, axis) => value - a[axis])
  const v = d.map((value, axis) => value - b[axis])
  return [
    (u[1] * v[2] - u[2] * v[1]) / 2,
    (u[2] * v[0] - u[0] * v[2]) / 2,
    (u[0] * v[1] - u[1] * v[0]) / 2,
  ]
}

/**
 * Points of quads that shrank to less than a share of their size or turned over.
 * @param {Float64Array} points
 * @param {Float64Array} rest the same points before
 * @param {Uint32Array} quads
 * @param {number} share
 * @returns {Set<number>}
 */
export function squeezedPoints(points, rest, quads, share) {
  const count = rest.length / 3
  const normals = new Float64Array(count * 3)
  const areas = []
  for (let q = 0; q < quads.length; q += 4) {
    const area = areaOf(points, quads, q)
    areas.push(area)
    for (let k = 0; k < 4; k += 1) {
      for (let axis = 0; axis < 3; axis += 1) normals[quads[q + k] * 3 + axis] += area[axis]
    }
  }
  const out = new Set()
  for (let q = 0; q < quads.length; q += 4) {
    const around = [0, 0, 0]
    for (let k = 0; k < 4; k += 1) {
      const normal = at(normals, quads[q + k])
      const length = Math.hypot(...normal) || 1
      normal.forEach((value, axis) => (around[axis] += value / length / 4))
    }
    const now = areas[q / 4].reduce((sum, value, axis) => sum + value * around[axis], 0)
    if (now < share * Math.hypot(...areaOf(rest, quads, q))) {
      for (let k = 0; k < 4; k += 1) out.add(quads[q + k])
    }
  }
  return out
}

/**
 * @param {object} options
 * @param {Float64Array} options.points of the laid-on skin; changed in place
 * @param {Float64Array} options.rest the same points before
 * @param {Uint32Array} options.quads
 * @param {object} options.target the body's own skin
 * @param {(point: number) => boolean} options.free points that may move
 * @returns {number} how many points were spread out
 */
export function relaxSqueezed({ points, rest, quads, target, free }) {
  const next = new Map()
  const link = (a, b) => {
    if (!next.has(a)) next.set(a, new Map())
    // Close neighbours pull harder, so the spacing of the clean mesh comes back.
    next.get(a).set(b, 1 / Math.max(1e-4, between(rest, a, b)) ** 2)
  }
  for (let q = 0; q < quads.length; q += 4) {
    for (let k = 0; k < 4; k += 1) {
      const [a, b] = [quads[q + k], quads[q + ((k + 1) % 4)]]
      if (a !== b) {
        link(a, b)
        link(b, a)
      }
    }
  }
  const tree = surfaceTree(target)
  const probe = new Vector3()
  const hit = { point: new Vector3() }
  const moved = new Set()
  for (let round = 0; round < 4; round += 1) {
    let ring = [...squeezedPoints(points, rest, quads, 0.4)].filter(free)
    if (!ring.length) break
    const area = new Set(ring)
    for (let i = 0; i < 5; i += 1) {
      ring = ring.flatMap((v) => [...next.get(v).keys()]).filter((v) => !area.has(v) && free(v))
      ring.forEach((v) => area.add(v))
    }
    for (let step = 0; step < 60; step += 1) {
      for (const v of area) {
        const middle = [0, 0, 0]
        let total = 0
        for (const [other, weight] of next.get(v)) {
          total += weight
          for (let axis = 0; axis < 3; axis += 1) middle[axis] += weight * points[other * 3 + axis]
        }
        probe.set(...middle).divideScalar(total)
        if (tree.closestPointToPoint(probe, hit, 0, 0.006)) probe.copy(hit.point)
        probe.toArray(points, v * 3)
      }
    }
    area.forEach((v) => moved.add(v))
  }
  return moved.size
}
