// Tools for organs that are tubes, such as the bowel: the way along a tube, its middle line, and
// clean cuts across it. His source model names the bowel in long pieces; the anatomical parts are
// cut out of them (organs-bowel.js).

import { compact } from './mesh.js'

/** The vertices next to each vertex, as one flat list with the place where each part begins. */
function neighboursOf({ positions, indices }) {
  const count = positions.length / 3
  const begin = new Uint32Array(count + 1)
  for (const vertex of indices) begin[vertex + 1] += 2
  for (let v = 0; v < count; v += 1) begin[v + 1] += begin[v]
  const filled = begin.slice()
  const list = new Uint32Array(indices.length * 2)
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const vertex = indices[i + k]
      list[filled[vertex]] = indices[i + ((k + 1) % 3)]
      list[filled[vertex] + 1] = indices[i + ((k + 2) % 3)]
      filled[vertex] += 2
    }
  }
  return { begin, list }
}

/**
 * How far every vertex of a surface is from a place, measured along the surface.
 * @param {{ positions: Float32Array, indices: Uint32Array }} shape one vertex per point
 * @param {number[]} place
 * @param {number} [reach] every vertex this close to the place, in metres, is at the start
 */
export function wayAlong(shape, place, reach = 0) {
  const { positions: p } = shape
  const { begin, list } = neighboursOf(shape)
  const straight = (v) =>
    Math.hypot(p[v * 3] - place[0], p[v * 3 + 1] - place[1], p[v * 3 + 2] - place[2])
  const way = new Float32Array(p.length / 3).fill(Infinity)
  let nearest = 0
  const queue = []
  for (let v = 0; v < way.length; v += 1) {
    if (straight(v) < straight(nearest)) nearest = v
    if (straight(v) <= reach) queue.push(v)
  }
  if (!queue.length) queue.push(nearest)
  for (const v of queue) way[v] = 0
  for (const v of queue) {
    for (let i = begin[v]; i < begin[v + 1]; i += 1) {
      const to = list[i]
      const step = Math.hypot(
        p[v * 3] - p[to * 3],
        p[v * 3 + 1] - p[to * 3 + 1],
        p[v * 3 + 2] - p[to * 3 + 2],
      )
      if (way[v] + step < way[to] - 1e-7) {
        way[to] = way[v] + step
        queue.push(to)
      }
    }
  }
  return way
}

/**
 * The middle line of a tube.
 * @param {object} shape
 * @param {Float32Array} way see wayAlong
 * @param {number} step distance between its points in metres
 * @returns {{ way: number, place: number[], length: number }[]} points from the start to the end:
 *   how far along the surface they are, where, and the length of the line up to there
 */
export function middleLine({ positions: p, indices }, way, step = 0.004) {
  const slices = new Map()
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    const u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k])
    const v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k])
    const area = Math.hypot(
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    )
    const mean = (way[a] + way[b] + way[c]) / 3
    if (!Number.isFinite(mean)) continue
    const slice = Math.floor(mean / step)
    if (!slices.has(slice)) slices.set(slice, [0, 0, 0, 0, 0])
    const sum = slices.get(slice)
    sum[0] += area
    sum[1] += area * mean
    for (let k = 0; k < 3; k += 1) {
      sum[2 + k] += (area * (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k])) / 3
    }
  }
  let length = 0
  let before = null
  return [...slices]
    .sort(([a], [b]) => a - b)
    .map(([, [area, mean, ...place]]) => {
      const point = { way: mean / area, place: place.map((value) => value / area) }
      if (before) length += apart(before.place, point.place)
      before = point
      return { ...point, length }
    })
}

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** The direction of the middle line at one of its points, over some points before and after. */
export function directionAt(line, i, around = 2) {
  const [a, b] = [line[Math.max(0, i - around)], line[Math.min(line.length - 1, i + around)]]
  const long = apart(a.place, b.place) || 1
  return b.place.map((value, k) => (value - a.place[k]) / long)
}

/** The point of the line whose value comes closest to the wanted one. */
export function pointAt(line, value, wanted) {
  let best = 0
  line.forEach((point, i) => {
    if (Math.abs(value(point) - wanted) < Math.abs(value(line[best]) - wanted)) best = i
  })
  return best
}

/** How much the line turns at a point, in degrees, between the stretches before and after it. */
export function turnAt(line, i, around = 4) {
  const [a, b, c] = [i - around, i, i + around].map(
    (at) => line[Math.min(line.length - 1, Math.max(0, at))].place,
  )
  const [u, v] = [b.map((value, k) => value - a[k]), c.map((value, k) => value - b[k])]
  const both = Math.hypot(...u) * Math.hypot(...v)
  if (!both) return 0
  const cosine = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / both
  return (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI
}

/**
 * For every vertex how far it lies behind a flat cut across the tube (less than 0: before it).
 * Loops of a bowel lie side by side, so the flat cut counts only on the stretch around it.
 * @param {number} reach half the length of that stretch, more than the tube is wide
 */
export function behindCut({ positions: p }, way, { at, place, direction, reach }) {
  return way.map((value, v) => {
    if (Math.abs(value - at) > reach) return value - at
    return [0, 1, 2].reduce((sum, k) => sum + (p[v * 3 + k] - place[k]) * direction[k], 0)
  })
}

/**
 * Divides a surface along the line where the values of its vertices pass zero.
 * @returns {[object, object]} the side below zero and the side above it, both open at the cut
 */
export function divide(shape, values) {
  const { positions: p, normals: n, indices } = shape
  const count = p.length / 3
  const added = { positions: [], normals: [] }
  const between = new Map()
  const cut = (a, b) => {
    const key = a < b ? a * count + b : b * count + a
    if (!between.has(key)) {
      const share = values[a] / (values[a] - values[b])
      const mix = (list) =>
        [0, 1, 2].map((k) => list[a * 3 + k] + (list[b * 3 + k] - list[a * 3 + k]) * share)
      const normal = mix(n)
      const long = Math.hypot(...normal) || 1
      between.set(key, count + added.positions.length / 3)
      added.positions.push(...mix(p))
      added.normals.push(...normal.map((value) => value / long))
    }
    return between.get(key)
  }
  const sides = [[], []]
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]]
    const above = corners.map((v) => values[v] >= 0)
    const lonely = above.findIndex(
      (side, k) => side !== above[(k + 1) % 3] && side !== above[(k + 2) % 3],
    )
    if (lonely < 0) {
      sides[Number(above[0])].push(...corners)
      continue
    }
    const [a, b, c] = [0, 1, 2].map((k) => corners[(lonely + k) % 3])
    const [ab, ac] = [cut(a, b), cut(a, c)]
    sides[Number(above[lonely])].push(a, ab, ac)
    sides[Number(!above[lonely])].push(ab, b, c, ab, c, ac)
  }
  const positions = Float32Array.from([...p, ...added.positions])
  const normals = Float32Array.from([...n, ...added.normals])
  return sides.map((side) => compact({ positions, normals, indices: Uint32Array.from(side) }))
}

/**
 * A tube with its middle line.
 * @param {object} shape one vertex per point
 * @param {number[]} start a place at its beginning
 * @param {number} [reach] see wayAlong
 */
export function tubeOf(shape, start, reach) {
  const way = wayAlong(shape, start, reach)
  return { shape, way, line: middleLine(shape, way) }
}

/** The flat cut across a tube after a length of its middle line, both in metres. */
export function cutAfter({ line }, length, reach = 0.04) {
  const next = Math.max(
    1,
    line.findIndex((point) => point.length >= length),
  )
  const [a, b] = [line[next - 1], line[next]]
  const share = (length - a.length) / (b.length - a.length)
  return {
    at: a.way + (b.way - a.way) * share,
    place: a.place.map((value, k) => value + (b.place[k] - value) * share),
    direction: directionAt(line, next, 5),
    reach,
    length,
  }
}

/** The mean radius of a tube where a cut crosses it. */
export function radiusAt({ shape, way }, cut) {
  const { positions: p, indices } = shape
  const behind = behindCut(shape, way, cut)
  const crossings = []
  for (let i = 0; i < indices.length; i += 1) {
    const [a, b] = [indices[i], indices[i % 3 === 2 ? i - 2 : i + 1]]
    if (behind[a] >= 0 === behind[b] >= 0) continue
    const share = behind[a] / (behind[a] - behind[b])
    crossings.push([0, 1, 2].map((k) => p[a * 3 + k] + (p[b * 3 + k] - p[a * 3 + k]) * share))
  }
  const middle = [0, 1, 2].map((k) => crossings.reduce((s, at) => s + at[k], 0) / crossings.length)
  return crossings.reduce((sum, at) => sum + apart(at, middle), 0) / crossings.length
}

/** The length of the middle line up to its point nearest to a place. */
export function lengthAt({ line }, place) {
  return line.reduce((best, each) =>
    apart(each.place, place) < apart(best.place, place) ? each : best,
  ).length
}

const MILLIMETRE = 0.001

/** The cut near a place with the smallest value: in a furrow, or where the tube is straight. */
function bestCut(tube, place, around, valueOf) {
  const middle = lengthAt(tube, place)
  const steps = Math.round(around / MILLIMETRE)
  const cuts = Array.from({ length: 2 * steps + 1 }, (_, i) =>
    cutAfter(tube, middle + (i - steps) * MILLIMETRE),
  )
  const values = cuts.map(valueOf)
  return cuts[values.indexOf(Math.min(...values))]
}

export const cutInFurrow = (tube, place, around = 0.006) =>
  bestCut(tube, place, around, (cut) => radiusAt(tube, cut))

export const cutWhereStraight = (tube, place, around = 0.02) =>
  bestCut(tube, place, around, ({ length }) =>
    turnAt(
      tube.line,
      pointAt(tube.line, (point) => point.length, length),
    ),
  )

/** The stretch of a tube between two cuts; without one it goes on to the end of the tube. */
export function stretch({ shape, way }, from, to) {
  const values = new Float32Array(way.length).fill(1)
  if (from) behindCut(shape, way, from).forEach((value, v) => (values[v] = value))
  if (to) {
    behindCut(shape, way, to).forEach((value, v) => {
      values[v] = from ? Math.min(values[v], -value) : -value
    })
  }
  return divide(shape, values)[1]
}
