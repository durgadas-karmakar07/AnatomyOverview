// Small helpers for points in the space of the body: metres, x to the body's left, y up,
// z to the front. Lists of points hold three numbers each.

export const clamp01 = (value) => Math.min(1, Math.max(0, value))

/** Soft step from 0 at `from` to 1 at `to`. */
export function soft(from, to, value) {
  const t = clamp01((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const plus = (a, b, times = 1) => [
  a[0] + b[0] * times,
  a[1] + b[1] * times,
  a[2] + b[2] * times,
]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a) => {
  const length = Math.hypot(...a) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

/** Calls `then` for every point of a list. */
export function each(points, then) {
  for (let i = 0; i < points.length; i += 3) then([points[i], points[i + 1], points[i + 2]], i)
}

export function join(lists) {
  const all = new Float32Array(lists.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const list of lists) {
    all.set(list, at)
    at += list.length
  }
  return all
}

/** Every so many points, so that at most `most` are left. */
export function thin(points, most) {
  const count = points.length / 3
  const step = Math.max(1, Math.ceil(count / most))
  const kept = new Float32Array(Math.ceil(count / step) * 3)
  for (let i = 0, at = 0; i < count; i += step, at += 3) {
    kept.set(points.subarray(i * 3, i * 3 + 3), at)
  }
  return kept
}

export function boundsOf(points) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  each(points, (place) => {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], place[axis])
      max[axis] = Math.max(max[axis], place[axis])
    }
  })
  return { min, max }
}

export function middleOf(points) {
  const sum = [0, 0, 0]
  each(points, (place) => {
    for (let axis = 0; axis < 3; axis += 1) sum[axis] += place[axis]
  })
  return sum.map((value) => value / Math.max(1, points.length / 3))
}

/** The points for which the test holds. */
export function only(points, test) {
  const kept = []
  each(points, (place) => {
    if (test(place)) kept.push(...place)
  })
  return Float32Array.from(kept)
}

/** How far a place is from the nearest of these points. */
export function nearest(points, [x, y, z]) {
  let best = Infinity
  for (let i = 0; i < points.length; i += 3) {
    const dx = points[i] - x
    const dy = points[i + 1] - y
    const dz = points[i + 2] - z
    const far = dx * dx + dy * dy + dz * dz
    if (far < best) best = far
  }
  return Math.sqrt(best)
}

/** Turns a direction around an axis of length 1, by radians. */
export function turned(way, axis, angle) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const along = dot(way, axis) * (1 - cos)
  return [
    way[0] * cos + (axis[1] * way[2] - axis[2] * way[1]) * sin + axis[0] * along,
    way[1] * cos + (axis[2] * way[0] - axis[0] * way[2]) * sin + axis[1] * along,
    way[2] * cos + (axis[0] * way[1] - axis[1] * way[0]) * sin + axis[2] * along,
  ]
}

/** The direction in which points lie widest apart, at right angles to `along`. */
export function widest(points, along) {
  const middle = middleOf(points)
  let best = [1, 0, 0]
  let most = 0
  for (let step = 0; step < 36; step += 1) {
    const angle = (step / 36) * Math.PI
    const level = [Math.cos(angle), 0, Math.sin(angle)]
    const way = unit(plus(level, along, -dot(level, along)))
    let low = Infinity
    let high = -Infinity
    each(points, (place) => {
      const at = dot(minus(place, middle), way)
      low = Math.min(low, at)
      high = Math.max(high, at)
    })
    if (high - low > most) {
      most = high - low
      best = way
    }
  }
  return best[0] < 0 ? best.map((value) => -value) : best
}
