// Middle lines of vessels, ducts and bowel, and moves that treat a thin tube as a whole.

import { Vector3 } from 'three'
import { weldPoints } from '../mesh.js'
import { evenOut, pushSoftly, tubeMiddles } from './body.js'
import { surfaceTree } from './joints.js'
import { add, between, cross, dot, middleOf, minus, times, unit, withPositions } from './moves.js'
import { smoothWarp } from './warp.js'

/** A shape as a net of points with the length of every edge. */
function netOf(shape) {
  const { pointOf, points } = weldPoints(shape.positions, 0.00002)
  const places = []
  for (let i = 0; i < points.length; i += 3) places.push([points[i], points[i + 1], points[i + 2]])
  const next = places.map(() => new Map())
  for (let i = 0; i < shape.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => pointOf[shape.indices[i + k]])
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      if (p === q) continue
      const length = Math.hypot(...minus(places[p], places[q]))
      next[p].set(q, length)
      next[q].set(p, length)
    }
  }
  return { places, next }
}

/** The way along the surface from one or more points to all others; Infinity where none leads. */
function waysFrom(next, starts) {
  const ways = new Float64Array(next.length).fill(Infinity)
  let open = new Set(starts)
  for (const start of starts) ways[start] = 0
  while (open.size) {
    const then = new Set()
    for (const p of open) {
      for (const [q, length] of next[p]) {
        if (ways[p] + length < ways[q] - 1e-9) {
          ways[q] = ways[p] + length
          then.add(q)
        }
      }
    }
    open = then
  }
  return ways
}

const farthest = (ways) => {
  let best = 0
  ways.forEach((way, i) => {
    if (Number.isFinite(way) && (way > ways[best] || !Number.isFinite(ways[best]))) best = i
  })
  return best
}

/** The separate pieces of a shape, as lists of its vertices. */
export function piecesOf(shape) {
  const { pointOf } = weldPoints(shape.positions, 0.00002)
  const leader = Uint32Array.from({ length: pointOf.length }, (_, i) => i)
  const find = (i) => {
    let top = i
    while (leader[top] !== top) top = leader[top]
    leader[i] = top
    return top
  }
  for (let i = 0; i < shape.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => find(pointOf[shape.indices[i + k]]))
    leader[b] = a
    leader[find(c)] = a
  }
  const pieces = new Map()
  pointOf.forEach((point, v) => {
    const top = find(point)
    if (!pieces.has(top)) pieces.set(top, [])
    pieces.get(top).push(v)
  })
  return [...pieces.values()]
}

/** Ends of a line nearer than this share of its length: the tube was walked out and back. */
const SOCK = 0.2

/**
 * The middle line of one long tube without branches, from end to end.
 * @param {object} shape
 * @param {{ steps?: number, first: (place: number[]) => number }} options `first`: a number that
 *   is smaller at the end where the line starts
 * @returns {{ place: number[], along: number[], half: number }[]} evenly spaced middles, the
 *   direction of the tube there and its half width
 */
export function middleLine(shape, { steps = 12, first }) {
  const { places, next } = netOf(shape)
  // The largest connected piece; loose crumbs of a scan do not count.
  let start = 0
  let most = 0
  const seen = new Uint8Array(places.length)
  places.forEach((_, i) => {
    if (seen[i]) return
    const ways = waysFrom(next, [i])
    let size = 0
    ways.forEach((way, j) => {
      if (!Number.isFinite(way)) return
      seen[j] = 1
      size += 1
    })
    if (size > most) [most, start] = [size, i]
  })
  const from = farthest(waysFrom(next, [start]))
  const ways = waysFrom(next, [from])
  const end = farthest(ways)
  // Scanned bowel is a sock: its outer wall turns over at one end and comes back inside. There
  // both walls are laid on one line.
  const sock = Math.hypot(...minus(places[from], places[end])) < ways[end] * SOCK
  const length = sock ? ways[end] / 2 : ways[end]
  const rings = Array.from({ length: steps }, () => [])
  ways.forEach((way, i) => {
    if (!Number.isFinite(way)) return
    const along = sock && way > length ? 2 * length - way : way
    rings[Math.min(steps - 1, Math.floor((along / length) * steps))].push(i)
  })
  const middles = rings
    .filter((ring) => ring.length > 2)
    .map((ring) => ({ ring, place: middleOf(ring.map((i) => places[i])) }))
  if (first(middles[0].place) > first(middles.at(-1).place)) middles.reverse()
  return middles.map(({ ring, place }, i) => {
    const [before, after] = [
      middles[Math.max(0, i - 1)],
      middles[Math.min(middles.length - 1, i + 1)],
    ]
    const along = unit(minus(after.place, before.place))
    // Only what lies across the tube is its width; a ring is also some millimetres long.
    const widths = ring
      .map((v) => minus(places[v], place))
      .map((way) => Math.hypot(...minus(way, times(along, dot(way, along)))))
      .sort((a, b) => a - b)
    return { place, along, half: widths[widths.length >> 1] }
  })
}

/**
 * Pairs of places on the same long tube of both bodies: its middles and, for a wide one, four
 * places around each of them, so that front stays front.
 */
export function linePairs(his, hers, { steps = 12, first, around = true }) {
  const [a, b] = [his, hers].map((shape) => middleLine(shape, { steps, first }))
  const count = Math.min(a.length, b.length)
  const pairs = []
  const at = (line, i) => line[Math.round((i / (count - 1)) * (line.length - 1))]
  const sidesOf = ({ place, along, half }) => {
    const front = unit(minus([0, 0, 1], times(along, along[2])))
    const side = cross(along, front)
    return [front, side, times(front, -1), times(side, -1)].map((way) =>
      add(place, times(way, half)),
    )
  }
  for (let i = 0; i < count; i += 1) {
    const [one, other] = [at(a, i), at(b, i)]
    pairs.push({ from: one.place, to: other.place })
    if (!around) continue
    const [from, to] = [sidesOf(one), sidesOf(other)]
    from.forEach((place, k) => pairs.push({ from: place, to: to[k] }))
  }
  return pairs
}

/**
 * A move that lays a tube along another line, without a bend it did not have to make.
 * @param {ReturnType<typeof middleLine>} line of the tube in the man
 * @param {number[][]} path places its middle goes through in the woman, from the same end
 */
export function alongPath(line, path) {
  const lengths = path.map((place, i) => (i ? Math.hypot(...minus(place, path[i - 1])) : 0))
  const upTo = lengths.map((_, i) => lengths.slice(0, i + 1).reduce((sum, v) => sum + v, 0))
  const at = (share) => {
    const way = share * upTo.at(-1)
    const i = Math.max(
      1,
      upTo.findIndex((value) => value >= way - 1e-9),
    )
    return between(path[i - 1], path[i], (way - upTo[i - 1]) / (lengths[i] || 1))
  }
  const last = line.length - 1
  const middles = line.map((_, i) => at(i / last))
  const pairs = line.flatMap((his, i) => {
    const [before, after] = [middles[Math.max(0, i - 1)], middles[Math.min(last, i + 1)]]
    const hers = { place: middles[i], half: his.half, along: unit(minus(after, before)) }
    return endPairs(his, hers).slice(0, 5)
  })
  return smoothWarp(pairs)
}

/** The places of one shape within `gap` of another, their middle and how far they spread. */
export function touching(a, b, gap = 0.0015) {
  const tree = b.tree ?? surfaceTree(b)
  const probe = new Vector3()
  const places = []
  for (let i = 0; i < a.positions.length; i += 3) {
    probe.fromArray(a.positions, i)
    if (tree.closestPointToPoint(probe, {}, 0, gap)) places.push(probe.toArray())
  }
  if (!places.length) return null
  const middle = middleOf(places)
  const spread = Math.max(...places.map((place) => Math.hypot(...minus(place, middle))))
  return { places, middle, spread }
}

/**
 * Pushes a tube as a whole: every cross-section moves by what its middle needs, so that it is
 * neither dented nor flattened.
 * @param {object} shape
 * @param {(middle: number[], half: number, vertex: number) => number[] | null} pushAt the way the
 *   middle of a tube of this half width must go
 * @param {{ reach?: number, rounds?: number, widest?: number }} [options]
 */
export function pushTube(shape, pushAt, { reach = 0.012, rounds = 4, widest = 0.006 } = {}) {
  const { middles, widths } = tubeMiddles(shape, widest)
  const line = {
    positions: Float32Array.from(middles.flat()),
    normals: shape.normals,
    indices: shape.indices,
  }
  const moved = pushSoftly(line, (place, i) => pushAt(place, widths[i], i), { reach, rounds })
  if (moved === line) return shape
  const positions = Float32Array.from(
    shape.positions,
    (value, i) => value + moved.positions[i] - line.positions[i],
  )
  return withPositions(shape, positions)
}

/**
 * Pairs that lay the end of one tube on the end of another: its middle, four places around it
 * and one a little further in, so that both run on in one line.
 * @param {{ place: number[], along: number[], half: number }} his an end from `middleLine`
 * @param {{ place: number[], along: number[], half: number }} hers
 * @param {number} [further] metres to the place further in
 */
export function endPairs(his, hers, further = 0.006) {
  // The same axis of the room on both bodies, the one least along the tubes.
  const slope = [0, 1, 2].map((k) => Math.max(Math.abs(his.along[k]), Math.abs(hers.along[k])))
  const axis = [0, 1, 2].map((k) => (k === slope.indexOf(Math.min(...slope)) ? 1 : 0))
  const around = ({ place, along, half }) => {
    const one = unit(minus(axis, times(along, dot(axis, along))))
    const other = cross(along, one)
    return [
      place,
      ...[one, other, times(one, -1), times(other, -1)].map((way) => add(place, times(way, half))),
      add(place, times(along, further)),
    ]
  }
  const to = around(hers)
  return around(his).map((from, i) => ({ from, to: to[i] }))
}

/**
 * Evens out what a part was pushed after its move, so that no dent stays where two pushes met.
 * @param {object} shape the pushed part
 * @param {object} before the same part as it was before the pushes
 * @param {number} rounds
 */
export function calmed(shape, before, rounds = 12) {
  const { pointOf, points } = weldPoints(before.positions, 0.00002)
  const indices = Uint32Array.from(before.indices, (v) => pointOf[v])
  const moved = [0, 1, 2].map((axis) => {
    const sum = new Float64Array(points.length / 3)
    const count = new Float64Array(points.length / 3)
    pointOf.forEach((point, v) => {
      sum[point] += shape.positions[v * 3 + axis] - before.positions[v * 3 + axis]
      count[point] += 1
    })
    return evenOut(
      sum.map((value, i) => value / count[i]),
      indices,
      rounds,
    )
  })
  const positions = Float32Array.from(
    before.positions,
    (value, i) => value + moved[i % 3][pointOf[Math.floor(i / 3)]],
  )
  return withPositions(before, positions)
}

/**
 * Takes small steps out of the way a tube was carried: its middle line is evened out along the
 * tube, the cross-sections stay as they are.
 * @param {object} carried the part from `carryTube`
 * @param {object} before the same part in his body
 * @param {Function} warp the move it was carried with
 * @param {{ widest?: number, rounds?: number }} [options]
 */
export function evenWay(carried, before, warp, { widest = 0.006, rounds = 12 } = {}) {
  const { middles, widths } = tubeMiddles(before, widest)
  const { pointOf, points } = weldPoints(before.positions, 0.00002)
  const indices = Uint32Array.from(before.indices, (v) => pointOf[v])
  const vertexOf = new Uint32Array(points.length / 3)
  pointOf.forEach((point, v) => (vertexOf[point] = v))
  const moved = Array.from(vertexOf, (v) => minus(warp(...middles[v]), middles[v]))
  const [x, y, z] = [0, 1, 2].map((k) =>
    evenOut(
      moved.map((way) => way[k]),
      indices,
      rounds,
    ),
  )
  const positions = Float32Array.from(carried.positions, (value, i) => {
    const v = Math.floor(i / 3)
    // Wide parts follow the warp itself and have no middle line.
    if (widths[v] > (widest * 2) / 3) return value
    const point = pointOf[v]
    return value + [x, y, z][i % 3][point] - moved[point][i % 3]
  })
  return withPositions(carried, positions)
}

/** Keeps a tube under a skin, moving whole cross-sections. `far`: distance to it, below 0 inside. */
export function tubeUnder(shape, far, { gap = 0.001, widest = 0.006, ...options } = {}) {
  const push = (place, half) => {
    const over = far(place) + half + gap
    if (over <= 0.0001) return null
    const slope = [0, 1, 2].map((k) => {
      const [a, b] = [0.0005, -0.0005].map((step) =>
        far(place.map((value, axis) => (axis === k ? value + step : value))),
      )
      return a - b
    })
    return Math.hypot(...slope) ? times(unit(slope), -over) : null
  }
  return pushTube(shape, push, { widest, ...options })
}

/**
 * Pushes a part out of others, each only as far as it did not lie in them in the man.
 * @param {object} shape the part in her body
 * @param {{ before: object, his: object, hers: object, gap?: number, reach?: number,
 *   tube?: boolean, widest?: number, rounds?: number }} options `before`: the part in his body;
 *   `his`, `hers`: the obstacles of both bodies as `surfaces` gives them, with the same ids
 */
export function keepOut(
  shape,
  { before, his, hers, gap = 0.0003, reach = 0.015, tube = false, widest = 0.006, rounds = 5 },
) {
  const deepest = 0.03
  const depth = (places, halves) => {
    const known = new Map()
    return places.map((place, i) => {
      const half = halves?.[i] ?? 0
      const key = halves ? place.map((value) => Math.round(value * 5000)).join() : i
      if (!known.has(key)) {
        const hit = his.nearest(place, Math.max(half, deepest), undefined, half)
        known.set(key, hit?.distance ?? Infinity)
      }
      return Math.max(0, half - known.get(key))
    })
  }
  const push = (allow) => (place, half, i) => {
    const hit = hers.nearest(place, deepest, undefined, half + gap)
    if (!hit) return null
    const lacking = half + gap - allow[i] - hit.distance
    return lacking > 0.0001 ? times(hit.out, lacking) : null
  }
  if (tube) {
    const { middles, widths } = tubeMiddles(before, widest)
    const allowed = depth(middles, widths)
    // The vertices around a tube share their middle, so most answers are known already.
    const known = new Map()
    const pushAt = (place, half, i) => {
      const key = [...place, half, allowed[i]].map((value) => Math.round(value * 5000)).join()
      if (!known.has(key)) known.set(key, push(allowed)(place, half, i))
      return known.get(key)
    }
    return pushTube(shape, pushAt, { reach, rounds, widest })
  }
  const places = []
  for (let i = 0; i < before.positions.length; i += 3) {
    places.push([before.positions[i], before.positions[i + 1], before.positions[i + 2]])
  }
  const pushAt = push(depth(places))
  return pushSoftly(shape, (place, i) => pushAt(place, 0, i), { reach, rounds })
}
