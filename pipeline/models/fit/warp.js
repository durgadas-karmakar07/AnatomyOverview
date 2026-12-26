// A smooth warp of space that carries a set of places exactly (or nearly) onto others and
// everything between them along, without folds: polyharmonic splines with r as the kernel,
// which bend as little as possible in three dimensions.

/** Solves a dense symmetric system by elimination with pivots; `right` has three columns. */
function solve(matrix, right, size) {
  for (let i = 0; i < size; i += 1) {
    let pivot = i
    for (let r = i + 1; r < size; r += 1) {
      if (Math.abs(matrix[r][i]) > Math.abs(matrix[pivot][i])) pivot = r
    }
    ;[matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]]
    ;[right[i], right[pivot]] = [right[pivot], right[i]]
    const top = matrix[i]
    if (Math.abs(top[i]) < 1e-14) throw new Error('places of a warp must not repeat')
    for (let r = i + 1; r < size; r += 1) {
      const row = matrix[r]
      const factor = row[i] / top[i]
      if (!factor) continue
      for (let c = i; c < size; c += 1) row[c] -= factor * top[c]
      for (let axis = 0; axis < 3; axis += 1) right[r][axis] -= factor * right[i][axis]
    }
  }
  for (let i = size - 1; i >= 0; i -= 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      let value = right[i][axis]
      for (let c = i + 1; c < size; c += 1) value -= matrix[i][c] * right[c][axis]
      right[i][axis] = value / matrix[i][i]
    }
  }
  return right
}

/**
 * @param {{ from: number[], to: number[], slack?: number }[]} pairs at least five places, not in
 *   one plane; a pair may bring a slack of its own
 * @param {number} [slack] metres; above 0 the pairs are met only roughly, which smooths out
 *   small disagreements between them
 * @returns {(x: number, y: number, z: number) => number[]} where a place goes
 */
export const smoothWarp = (pairs, slack = 0) => warpOf(warpNumbers(pairs, slack))

/**
 * The numbers that describe a warp, for keeping it in a file: `warpOf` makes the warp of them.
 * @returns {{ middle: number[], plain: number[][], flat: Float64Array }} `plain`: shift and
 *   the three columns of the straight part; `flat`: place and pull of every pair, six by six
 */
export function warpNumbers(pairs, slack = 0) {
  const count = pairs.length
  const size = count + 4
  // Working around the middle keeps the numbers well sized.
  const middle = [0, 1, 2].map(
    (axis) => pairs.reduce((sum, { from }) => sum + from[axis], 0) / count,
  )
  const places = pairs.map(({ from }) => from.map((value, axis) => value - middle[axis]))
  const matrix = Array.from({ length: size }, () => new Float64Array(size))
  const right = Array.from({ length: size }, () => [0, 0, 0])
  for (let i = 0; i < count; i += 1) {
    const [x, y, z] = places[i]
    for (let j = 0; j < i; j += 1) {
      const r = Math.hypot(x - places[j][0], y - places[j][1], z - places[j][2])
      matrix[i][j] = r
      matrix[j][i] = r
    }
    // The kernel is negative definite, so slack is taken off the diagonal.
    matrix[i][i] = -(pairs[i].slack ?? slack)
    const row = [1, x, y, z]
    for (let c = 0; c < 4; c += 1) {
      matrix[i][count + c] = row[c]
      matrix[count + c][i] = row[c]
    }
    right[i] = pairs[i].to.map((value, axis) => value - pairs[i].from[axis])
  }
  const weights = solve(matrix, right, size)
  const flat = new Float64Array(count * 6)
  for (let i = 0; i < count; i += 1) {
    flat.set(places[i], i * 6)
    flat.set(weights[i], i * 6 + 3)
  }
  return { middle, plain: weights.slice(count), flat }
}

/** The warp that some numbers describe. */
export function warpOf({ middle, plain: [shift, dx, dy, dz], flat: numbers }) {
  // Plain numbers all the way: this loop runs some hundred million times.
  const flat = Float64Array.from(numbers)
  const [ox, oy, oz] = middle
  const count = flat.length
  return (px, py, pz) => {
    const x = px - ox
    const y = py - oy
    const z = pz - oz
    let mx = shift[0] + dx[0] * x + dy[0] * y + dz[0] * z
    let my = shift[1] + dx[1] * x + dy[1] * y + dz[1] * z
    let mz = shift[2] + dx[2] * x + dy[2] * y + dz[2] * z
    for (let i = 0; i < count; i += 6) {
      const ax = x - flat[i]
      const ay = y - flat[i + 1]
      const az = z - flat[i + 2]
      const r = Math.sqrt(ax * ax + ay * ay + az * az)
      mx += flat[i + 3] * r
      my += flat[i + 4] * r
      mz += flat[i + 5] * r
    }
    return [px + mx, py + my, pz + mz]
  }
}
