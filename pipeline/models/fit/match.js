// Finds which place on the man's bone or organ is which on the woman's, when both have it as
// two different meshes. The man's surface is laid on hers in one piece first (nearest places,
// again and again), then bent gently until it lies on it everywhere. Both directions count:
// his places look for hers and hers for his, so no knob of either bone is left out.

import { Vector3 } from 'three'
import { bounds, smoothNormals } from '../mesh.js'
import { surfaceTree } from './joints.js'
import { dot, minus, movePlace, unit } from './moves.js'
import { smoothWarp } from './warp.js'

/** Surfaces agree when their normals differ by less than this (as a cosine). */
const SAME_WAY = 0.4

/** Size of a shape: the diagonal of its box. */
export const sizeOf = ({ positions }) => {
  const { min, max } = bounds(positions)
  return Math.hypot(...minus(max, min))
}

const corner = (shape, i, list = shape.positions) => {
  const v = shape.indices[i] * 3
  return [list[v], list[v + 1], list[v + 2]]
}

/** The place in a triangle that three shares of its corners describe. */
export function placeIn(shape, triangle, shares, list = shape.positions) {
  const out = [0, 0, 0]
  for (let k = 0; k < 3; k += 1) {
    const at = corner(shape, triangle * 3 + k, list)
    for (let axis = 0; axis < 3; axis += 1) out[axis] += at[axis] * shares[k]
  }
  return out
}

/**
 * About `count` places spread evenly over a surface, always the same ones for the same shape.
 * @returns {{ place: number[], normal: number[], triangle: number, shares: number[] }[]}
 */
export function spreadPlaces(shape, count) {
  const triangles = shape.indices.length / 3
  const upTo = new Float64Array(triangles)
  let area = 0
  for (let t = 0; t < triangles; t += 1) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(shape, t * 3 + k))
    const [u, v] = [minus(b, a), minus(c, a)]
    area +=
      Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2
    upTo[t] = area
  }
  const tries = count * 12
  const candidates = []
  let t = 0
  for (let i = 0; i < tries; i += 1) {
    const at = ((i + 0.5) / tries) * area
    while (upTo[t] < at && t < triangles - 1) t += 1
    // Two numbers that fill a square evenly, folded into the triangle.
    let [r, s] = [(0.5 + i * 0.7548776662466927) % 1, (0.5 + i * 0.5698402909980532) % 1]
    if (r + s > 1) [r, s] = [1 - r, 1 - s]
    const shares = [1 - r - s, r, s]
    candidates.push({ place: placeIn(shape, t, shares), triangle: t, shares })
  }
  // A fixed shuffle, so that the thinning below does not follow the order of the triangles.
  const order = candidates.map((_, i) => i).sort((a, b) => hash(a) - hash(b))
  const thinned = (gap) => {
    const cells = new Map()
    const kept = []
    for (const i of order) {
      const { place } = candidates[i]
      const cell = place.map((value) => Math.floor(value / gap))
      if (crowded(cells, cell, place, gap)) continue
      const key = cell.join()
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(place)
      kept.push(candidates[i])
    }
    return kept
  }
  let [low, high] = [0, Math.sqrt((area / count) * 2)]
  let best = candidates
  for (let round = 0; round < 12; round += 1) {
    const gap = (low + high) / 2 || 1e-6
    best = thinned(gap)
    if (Math.abs(best.length - count) <= count * 0.03) break
    if (best.length > count) low = gap
    else high = gap
  }
  return best.map((one) => ({
    ...one,
    normal: unit(placeIn(shape, one.triangle, one.shares, shape.normals)),
  }))
}

const hash = (i) => ((i + 1) * 0.6180339887498949) % 1

function crowded(cells, [i, j, k], place, gap) {
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const other of cells.get(`${i + dx},${j + dy},${k + dz}`) ?? []) {
          if (Math.hypot(...minus(other, place)) < gap) return true
        }
      }
    }
  }
  return false
}

const probe = new Vector3()
const touch = new Vector3()
const facing = new Vector3()

/**
 * The nearest place on a surface that faces about the same way as `normal`: the two sides of a
 * thin bone are not mixed up.
 * @returns {{ place: number[], normal: number[], distance: number, triangle: number } | null}
 */
export function nearestFacing(tree, place, normal, reach = Infinity, agree = SAME_WAY) {
  probe.fromArray(place)
  let best = null
  let limit = reach
  tree.shapecast({
    boundsTraverseOrder: (box) => box.distanceToPoint(probe),
    intersectsBounds: (_, __, distance) => distance < limit,
    intersectsTriangle: (triangle, index) => {
      triangle.closestPointToPoint(probe, touch)
      const distance = touch.distanceTo(probe)
      if (distance >= limit) return false
      triangle.getNormal(facing)
      if (facing.x * normal[0] + facing.y * normal[1] + facing.z * normal[2] < agree) return false
      limit = distance
      best = { place: touch.toArray(), normal: facing.toArray(), distance, triangle: index }
      return false
    },
  })
  return best
}

/** The shares of its corners that describe a place in a triangle. */
export function sharesOf(shape, triangle, place, list = shape.positions) {
  const [a, b, c] = [0, 1, 2].map((k) => corner(shape, triangle * 3 + k, list))
  const [u, v, w] = [minus(b, a), minus(c, a), minus(place, a)]
  const [uu, uv, vv, wu, wv] = [dot(u, u), dot(u, v), dot(v, v), dot(w, u), dot(w, v)]
  const size = uu * vv - uv * uv
  if (!(size > 0)) return [1, 0, 0]
  const r = Math.min(1, Math.max(0, (vv * wu - uv * wv) / size))
  const s = Math.min(1 - r, Math.max(0, (uu * wv - uv * wu) / size))
  return [1 - r - s, r, s]
}

/** The straight move (with scale and shear) that carries the pairs best, as a 4 x 4 matrix. */
export function straightMove(pairs) {
  const m = Array.from({ length: 4 }, () => new Float64Array(7))
  for (const { from, to, weight = 1 } of pairs) {
    const row = [...from, 1]
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) m[i][j] += weight * row[i] * row[j]
      for (let k = 0; k < 3; k += 1) m[i][4 + k] += weight * row[i] * to[k]
    }
  }
  for (let i = 0; i < 4; i += 1) {
    let pivot = i
    for (let r = i + 1; r < 4; r += 1) if (Math.abs(m[r][i]) > Math.abs(m[pivot][i])) pivot = r
    ;[m[i], m[pivot]] = [m[pivot], m[i]]
    for (let r = 0; r < 4; r += 1) {
      if (r === i) continue
      const factor = m[r][i] / m[i][i]
      for (let c = i; c < 7; c += 1) m[r][c] -= factor * m[i][c]
    }
  }
  const at = (row, k) => m[row][4 + k] / m[row][row]
  return [0, 1, 2, 3].flatMap((c) => [at(c, 0), at(c, 1), at(c, 2), c === 3 ? 1 : 0])
}

/** The move that lays one box on another. */
export function boxMove(from, to) {
  const [a, b] = [bounds(from.positions), bounds(to.positions)]
  const scale = [0, 1, 2].map((k) => (b.max[k] - b.min[k]) / (a.max[k] - a.min[k] || 1))
  const shift = [0, 1, 2].map((k) => b.min[k] - a.min[k] * scale[k])
  return [scale[0], 0, 0, 0, 0, scale[1], 0, 0, 0, 0, scale[2], 0, ...shift, 1]
}

/** A shape with every vertex carried by `carry`, for looking up nearest places. */
function carried(shape, carry) {
  const positions = new Float32Array(shape.positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    positions.set(carry(shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]), i)
  }
  return { ...shape, positions, normals: smoothNormals(positions, shape.indices) }
}

/**
 * Drops the pairs that lie much farther apart than most: they found the wrong place. Gaps up to
 * `least` stay, or a knob that is still off after the first rounds would never be caught up.
 */
function withoutStrays(pairs, least) {
  const gaps = pairs.map(({ gap }) => gap).sort((a, b) => a - b)
  const usual = gaps[Math.floor(gaps.length * 0.7)] ?? 0
  return pairs.filter(({ gap }) => gap <= Math.max(usual * 3, least))
}

/**
 * Pairs of places that belong together on two shapes of the same bone or organ.
 * @param {object} his the shape to carry
 * @param {object} hers the shape it is laid on
 * @param {object} [options]
 * @param {number[]} [options.start] first move, a 4 x 4 matrix; without it the boxes are laid
 *   on each other, which is right when both stand the same way
 * @param {number} [options.count] pairs wanted, about
 * @param {number[]} [options.slacks] how freely the shape is bent, round by round, in shares of
 *   the distance between neighbouring pairs; an empty list keeps the move straight
 * @returns {{ pairs: { from: number[], to: number[], normal: number[] }[], left: number,
 *   carry: (x: number, y: number, z: number) => number[] }} `normal`: how her surface faces
 *   there; `left`: mean distance in metres between the carried shape and hers
 */
export function matchSurfaces(his, hers, options = {}) {
  const { start, count = 400, slacks = [30, 10, 3, 1, 0.4], straightRounds = 40 } = options
  const tree = surfaceTree(hers)
  const some = spreadPlaces(his, count)
  const others = spreadPlaces(hers, count)
  const gap = Math.sqrt(surfaceOf(his) / some.length)

  let matrix = start ?? boxMove(his, hers)
  let carry = (x, y, z) => movePlace(matrix, [x, y, z])
  const look = () => {
    const now = carried(his, carry)
    const back = surfaceTree(now)
    const found = []
    for (const { place, triangle, shares } of some) {
      const at = placeIn(now, triangle, shares)
      const normal = unit(placeIn(now, triangle, shares, now.normals))
      const hit = nearestFacing(tree, at, normal)
      if (hit) found.push({ from: place, to: hit.place, normal: hit.normal, gap: hit.distance })
    }
    const forth = withoutStrays(found, gap / 2)
    const returned = []
    for (const { place, normal } of others) {
      const hit = nearestFacing(back, place, normal)
      if (!hit) continue
      const shares = sharesOf(now, hit.triangle, hit.place)
      const from = placeIn(his, hit.triangle, shares)
      returned.push({ from, to: place, normal, gap: hit.distance })
    }
    return [...forth, ...withoutStrays(returned, gap / 2)]
  }

  let last = Infinity
  for (let round = 0; round < straightRounds; round += 1) {
    const pairs = look()
    matrix = straightMove(pairs)
    const left = pairs.reduce((sum, pair) => sum + pair.gap, 0) / pairs.length
    if (last - left < 1e-6 && round > 5) break
    last = left
  }
  for (const slack of slacks) {
    const pairs = apart(look(), gap * 0.25)
    carry = smoothWarp(pairs, slack * gap)
  }
  const pairs = apart(look(), gap * 0.25)
  const left = pairs.reduce((sum, pair) => sum + pair.gap, 0) / pairs.length
  return { pairs: pairs.map(({ from, to, normal }) => ({ from, to, normal })), left, carry }
}

/** Leaves out pairs that start closer than `gap` to one kept before them. */
export function apart(pairs, gap) {
  const cells = new Map()
  return pairs.filter(({ from }) => {
    const cell = from.map((value) => Math.floor(value / gap))
    if (crowded(cells, cell, from, gap)) return false
    const key = cell.join()
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(from)
    return true
  })
}

/** The surface of a shape in square metres. */
export function surfaceOf(shape) {
  let area = 0
  for (let i = 0; i < shape.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(shape, i + k))
    const [u, v] = [minus(b, a), minus(c, a)]
    area += Math.hypot(
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    )
  }
  return area / 2
}
