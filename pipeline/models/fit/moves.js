// Moves for whole bones: the best turn, shift and scale that carries one set of places onto
// another. A bone may get its own scale along each of its axes, within limits, so it can be
// shorter or narrower but is never bent.
//
// Places are [x, y, z] in metres. A move is a 4 x 4 matrix in column order, as in mesh.js.

import { smoothNormals } from '../mesh.js'

const AXES = [0, 1, 2]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const unit = (a) => times(a, 1 / (Math.hypot(...a) || 1))
/** The place a share of the way from one place to another. */
export const between = (a, b, share = 0.5) => a.map((value, k) => value + (b[k] - value) * share)

/** The middle of a list of places, each counted by its weight. */
export function middleOf(places, weights) {
  const sum = [0, 0, 0]
  let total = 0
  places.forEach((place, i) => {
    const weight = weights?.[i] ?? 1
    total += weight
    for (const k of AXES) sum[k] += place[k] * weight
  })
  return times(sum, 1 / (total || 1))
}

/** Eigenvalues and eigenvectors of a small symmetric matrix (Jacobi), largest value first. */
export function eigen(matrix) {
  const n = matrix.length
  const a = matrix.map((row) => [...row])
  const v = a.map((_, i) => a.map((__, j) => (i === j ? 1 : 0)))
  for (let sweep = 0; sweep < 60; sweep += 1) {
    let off = 0
    for (let p = 0; p < n; p += 1) for (let q = p + 1; q < n; q += 1) off += a[p][q] ** 2
    if (off < 1e-30) break
    for (let p = 0; p < n; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        if (Math.abs(a[p][q]) < 1e-300) continue
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q])
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1)
        const s = t * c
        for (let k = 0; k < n; k += 1) {
          const [x, y] = [a[k][p], a[k][q]]
          a[k][p] = c * x - s * y
          a[k][q] = s * x + c * y
        }
        for (let k = 0; k < n; k += 1) {
          const [x, y] = [a[p][k], a[q][k]]
          a[p][k] = c * x - s * y
          a[q][k] = s * x + c * y
        }
        for (let k = 0; k < n; k += 1) {
          const [x, y] = [v[k][p], v[k][q]]
          v[k][p] = c * x - s * y
          v[k][q] = s * x + c * y
        }
      }
    }
  }
  return a
    .map((row, i) => ({ value: row[i], vector: v.map((line) => line[i]) }))
    .sort((x, y) => y.value - x.value)
}

/**
 * The turn that brings a set of directions closest to another (Horn's quaternions).
 * @returns {number[][]} three rows
 */
export function bestTurn(from, to, weights) {
  const s = AXES.map(() => [0, 0, 0])
  from.forEach((p, i) => {
    const weight = weights?.[i] ?? 1
    for (const r of AXES) for (const c of AXES) s[r][c] += weight * p[r] * to[i][c]
  })
  const [w, x, y, z] = eigen([
    [s[0][0] + s[1][1] + s[2][2], s[1][2] - s[2][1], s[2][0] - s[0][2], s[0][1] - s[1][0]],
    [s[1][2] - s[2][1], s[0][0] - s[1][1] - s[2][2], s[0][1] + s[1][0], s[2][0] + s[0][2]],
    [s[2][0] - s[0][2], s[0][1] + s[1][0], s[1][1] - s[0][0] - s[2][2], s[1][2] + s[2][1]],
    [s[0][1] - s[1][0], s[2][0] + s[0][2], s[1][2] + s[2][1], s[2][2] - s[0][0] - s[1][1]],
  ])[0].vector
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ]
}

const turned = (rows, p) => rows.map((row) => dot(row, p))
const turnedBack = (rows, p) =>
  AXES.map((k) => rows[0][k] * p[0] + rows[1][k] * p[1] + rows[2][k] * p[2])
const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

/**
 * The best move for a bone.
 * @param {{ from: number[], to: number[], weight?: number }[]} pairs at least three places
 * @param {object} [options]
 * @param {number[][]} [options.frame] three axes of the bone that stand square to each other;
 *   along each of them it gets a scale of its own. Without them there is one scale for all.
 * @param {number | number[]} [options.low] smallest scale allowed, one number or one per axis
 * @param {number | number[]} [options.high] largest scale allowed
 * @returns {{ matrix: number[], scales: number[], error: number }} error: mean distance left
 */
export function bestMove(pairs, { frame = null, low = 0, high = Infinity } = {}) {
  const weights = pairs.map(({ weight = 1 }) => weight)
  const [start, end] = ['from', 'to'].map((side) =>
    middleOf(
      pairs.map((pair) => pair[side]),
      weights,
    ),
  )
  const axes = frame ?? AXES.map((r) => AXES.map((c) => (r === c ? 1 : 0)))
  // Everything is worked out along the axes of the bone.
  const from = pairs.map((pair) => turned(axes, minus(pair.from, start)))
  const to = pairs.map((pair) => minus(pair.to, end))
  const [lows, highs] = [low, high].map((limit) => AXES.map((k) => limit[k] ?? limit))
  let scales = [1, 1, 1]
  let turn = null
  for (let round = 0; round < (frame ? 40 : 1); round += 1) {
    turn = bestTurn(
      from.map((p) => p.map((value, k) => value * scales[k])),
      to,
      weights,
    )
    const top = [0, 0, 0]
    const bottom = [0, 0, 0]
    from.forEach((p, i) => {
      const q = turnedBack(turn, to[i])
      for (const k of AXES) {
        top[k] += weights[i] * p[k] * q[k]
        bottom[k] += weights[i] * p[k] * p[k]
      }
    })
    const even = (top[0] + top[1] + top[2]) / (bottom[0] + bottom[1] + bottom[2])
    const next = AXES.map((k) => {
      const best = !frame ? even : bottom[k] ? top[k] / bottom[k] : even
      return clamp(best, lows[k], highs[k])
    })
    const change = Math.max(...AXES.map((k) => Math.abs(next[k] - scales[k])))
    scales = next
    if (change < 1e-9) break
  }
  const matrix = placed(axes, turn, scales, start, end)
  const error =
    pairs.reduce(
      (sum, pair, i) =>
        sum + weights[i] * Math.hypot(...minus(movePlace(matrix, pair.from), pair.to)),
      0,
    ) / weights.reduce((sum, weight) => sum + weight, 0)
  return { matrix, scales, error }
}

/** The matrix that takes a bone from its own middle and axes to a new middle, scaled and turned. */
function placed(axes, turn, scales, start, end) {
  const linear = AXES.map((r) =>
    AXES.map((c) => AXES.reduce((sum, k) => sum + turn[r][k] * scales[k] * axes[k][c], 0)),
  )
  const shift = minus(
    end,
    linear.map((row) => dot(row, start)),
  )
  return [
    ...[linear[0][0], linear[1][0], linear[2][0], 0],
    ...[linear[0][1], linear[1][1], linear[2][1], 0],
    ...[linear[0][2], linear[1][2], linear[2][2], 0],
    ...[...shift, 1],
  ]
}

/**
 * The move that takes one set of axes and one middle exactly to another.
 * @param {{ middle: number[], axes: number[][] }} from axes: three directions of length 1
 * @param {{ middle: number[], axes: number[][] }} to
 * @param {number[]} scales one per axis
 */
export function frameMove(from, to, scales = [1, 1, 1]) {
  const turn = AXES.map((r) => AXES.map((k) => to.axes[k][r]))
  return placed(from.axes, turn, scales, from.middle, to.middle)
}

/** Where a move takes a place. */
export const movePlace = (m, [x, y, z]) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
]

/** Three axes that stand square to each other: the first as given, the second as near as possible. */
export function squareAxes(first, second) {
  const a = unit(first)
  const b = unit(minus(second, times(a, dot(second, a))))
  return [a, b, cross(a, b)]
}

/** The middle and the main directions of a cloud of places, the longest first. */
export function mainAxes(places) {
  const middle = middleOf(places)
  const spread = AXES.map(() => [0, 0, 0])
  for (const place of places) {
    const d = minus(place, middle)
    for (const r of AXES) for (const c of AXES) spread[r][c] += (d[r] * d[c]) / places.length
  }
  const list = eigen(spread)
  const [first, second] = list.map(({ vector }) => vector)
  return {
    middle,
    axes: [first, second, cross(first, second)],
    reach: list.map(({ value }) => Math.sqrt(Math.max(0, value))),
  }
}

/** The places of a flat list of numbers. */
export const placesOf = (positions, step = 1) => {
  const out = []
  for (let i = 0; i < positions.length; i += 3 * step) {
    out.push([positions[i], positions[i + 1], positions[i + 2]])
  }
  return out
}

/**
 * A shape with its vertices in new places. Its normals keep their fine shading: each one is
 * turned as far as the surface under it turned.
 */
export function withPositions(shape, positions) {
  const before = smoothNormals(shape.positions, shape.indices)
  const after = smoothNormals(positions, shape.indices)
  const normals = new Float32Array(shape.normals.length)
  for (let i = 0; i < normals.length; i += 3) {
    const [a, b, n] = [before, after, shape.normals].map((list) => [
      list[i],
      list[i + 1],
      list[i + 2],
    ])
    normals.set(unit(turnAlong(a, b, n)), i)
  }
  return { ...shape, positions, normals }
}

/** A direction turned by the smallest turn that brings one direction onto another. */
export function turnAlong(from, to, n) {
  const c = dot(from, to)
  // Nothing to go by, or a surface that was turned over: the new direction itself.
  if (!(c > -0.95)) return to
  const v = cross(from, to)
  const w = cross(v, n)
  const k = dot(v, n) / (1 + c)
  return AXES.map((axis) => n[axis] * c + w[axis] + v[axis] * k)
}

/** A shape carried through a warp (x, y, z) => [x, y, z]. */
export function warpShape(shape, warp) {
  const { positions } = shape
  const moved = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    moved.set(warp(positions[i], positions[i + 1], positions[i + 2]), i)
  }
  return withPositions(shape, moved)
}

/** How many triangles of a moved shape face against their own normals but did not before. */
export function turnedOver(before, after) {
  const against = ({ positions: p, normals, indices }, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = indices[i + k] * 3
      return [p[v], p[v + 1], p[v + 2]]
    })
    const face = cross(minus(b, a), minus(c, a))
    const n = [0, 0, 0]
    for (let k = 0; k < 3; k += 1) {
      for (const axis of AXES) n[axis] += normals[indices[i + k] * 3 + axis]
    }
    return dot(face, n) < 0
  }
  let count = 0
  for (let i = 0; i < after.indices.length; i += 3) {
    if (against(after, i) && !against(before, i)) count += 1
  }
  return count
}

/** Six times the volume a shape encloses, with its sign: negative when it is inside out. */
export function signedVolume({ positions: p, indices }) {
  let volume = 0
  const o = [p[0], p[1], p[2]]
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = indices[i + k] * 3
      return [p[v] - o[0], p[v + 1] - o[1], p[v + 2] - o[2]]
    })
    volume += dot(a, cross(b, c))
  }
  return volume
}
