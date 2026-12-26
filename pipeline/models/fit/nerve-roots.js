// The roots of the spinal nerves, from her scanned segments of the spinal cord to the gaps
// between her vertebrae.
//
// In the man's model every root runs level from the middle of the canal to its gap. Her cord is
// a real one with named segments, and it ends beside the first lumbar vertebra: the lower a root,
// the farther it runs down the canal before it leaves. So the inner part of a root is drawn
// anew, as thick as his, from the side of its segment along the cord; from the gap on it is his.
//
// She has six lumbar vertebrae, that is 25 above the sacrum instead of 24. Nerves are counted from
// above: L1 to L5 leave under the vertebra of their name, L5 between the fifth and the sixth.
// The nerve under the sixth is S1, and S2, S3, S4 leave through the first, second and third
// opening of the sacrum; in front of it each goes down to where his begins. Her cord has no segment for a sixth lumbar nerve either.

import { smoothNormals } from '../mesh.js'
import { tubeMiddles } from './body.js'
import { rise } from './ligaments.js'
import { apart } from './match.js'
import {
  add,
  bestMove,
  between,
  cross,
  dot,
  middleOf,
  minus,
  movePlace,
  placesOf,
  times,
  unit,
} from './moves.js'
import { smoothWarp } from './warp.js'

const range = (letter, from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${letter}${from + i}`)
/** The levels of the man's two root parts and of his cauda equina, from above. */
const ROOTS = [...range('c', 2, 8), ...range('t', 1, 12), 'l1', 'l2']
const TAIL = ['l3', 'l4', 'l5', 's1', 's2', 's3', 's4']
const COUNTED =
  'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ')
const SIDES = [
  { side: 'left', sign: 1 },
  { side: 'right', sign: -1 },
]
const REGION = { c: 'cervical', t: 'thoracic', l: 'lumbar', s: 'sacral' }
/** The segment of the spinal cord of a level such as "t4". */
export const segmentId = (level) =>
  `${COUNTED[Number(level.slice(1)) - 1]}-${REGION[level[0]]}-segment-of-spinal-cord`

/** The connected pieces of a shape as lists of vertices. */
export function piecesOf({ positions, indices }) {
  const count = positions.length / 3
  const parent = Int32Array.from({ length: count }, (_, i) => i)
  const top = (i) => {
    let at = i
    while (parent[at] !== at) at = parent[at] = parent[parent[at]]
    return at
  }
  const known = new Map()
  for (let i = 0; i < count; i += 1) {
    const key = [0, 1, 2].map((k) => Math.round(positions[i * 3 + k] * 1e5)).join()
    if (known.has(key)) parent[top(i)] = top(known.get(key))
    else known.set(key, i)
  }
  for (let i = 0; i < indices.length; i += 3) {
    parent[top(indices[i])] = top(indices[i + 1])
    parent[top(indices[i + 1])] = top(indices[i + 2])
  }
  const pieces = Map.groupBy(
    Array.from({ length: count }, (_, i) => i),
    top,
  )
  return [...pieces.values()]
}

/** The pieces of a part made of thin tubes: middle line from the midline outwards, half width. */
export function strandsOf(shape) {
  const { middles, widths } = tubeMiddles(shape)
  return piecesOf(shape).map((vertices) => {
    const line = vertices.map((i) => middles[i]).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))
    const sorted = vertices.map((i) => widths[i]).sort((a, b) => a - b)
    return { vertices, line, half: sorted[sorted.length >> 1], middle: middleOf(line) }
  })
}

const STEPS = 3
/** A few evenly spread places of a middle line beyond a distance from the midline. */
function outerLine(line, from) {
  const beyond = line.filter(([x]) => Math.abs(x) >= from)
  const list = beyond.length ? beyond : line.slice(-4)
  const size = list.length / STEPS
  return Array.from({ length: STEPS }, (_, i) =>
    middleOf(list.slice(Math.floor(i * size), Math.max(Math.floor(i * size) + 1, (i + 1) * size))),
  )
}

/**
 * The man's root pieces by level and side: `roots.anterior.left.t4`, `tail.right.s2`, and the two
 * long threads of the cauda equina.
 */
export function hisRoots(nerves) {
  const byHeight = (list) => list.sort((a, b) => b.middle[1] - a.middle[1])
  const named = (list, levels) => {
    if (list.length !== levels.length) throw new Error(`${list.length} roots, not ${levels.length}`)
    return Object.fromEntries(levels.map((level, i) => [level, list[i]]))
  }
  const roots = {}
  for (const face of ['anterior', 'posterior']) {
    roots[face] = {}
    for (const side of ['left', 'right']) {
      const shape = nerves.get(`${face}-root-of-spinal-nerve-${side}`)
      roots[face][side] = named(byHeight(strandsOf(shape)), ROOTS)
    }
  }
  const cauda = strandsOf(nerves.get('cauda-equina'))
  const long = ({ line }) =>
    Math.max(...line.map((p) => p[1])) - Math.min(...line.map((p) => p[1])) > 0.1
  const tail = {}
  const threads = {}
  const ends = {}
  for (const { side, sign } of SIDES) {
    const mine = cauda.filter(({ middle }) => middle[0] * sign > 0)
    threads[side] = mine.find(long)
    // The first sacral nerve comes in two pieces; the outer one lies in front of the sacrum.
    const short = mine.filter((piece) => !long(piece))
    ends[side] = short.find(({ line }) => Math.abs(line[0][0]) > 0.017)
    tail[side] = named(byHeight(short.filter((piece) => piece !== ends[side])), TAIL)
  }
  return { roots, tail, threads, ends }
}

/**
 * Where the lumbar nerves have to leave her spine.
 * @param {{ his: ReturnType<typeof hisRoots>, bones: Map<string, object>, kept: Map<string,
 *   object> }} options `kept`: her fitted bones, vertex by vertex as his
 * @returns {{ pairs: { from: number[], to: number[] }[], under: Function }} `under(k, place)`: a
 *   place beside his vertebra carried with the one of hers that has its form
 */
export function gapPairs({ his, bones, kept }) {
  const moves = new Map(
    [1, 2, 3, 4, 5, 6].map((k) => {
      const { form, positions } = kept.get(`vertebra-l${k}`)
      const to = placesOf(positions, 4)
      const from = placesOf(bones.get(form).positions, 4)
      const { matrix } = bestMove(from.map((place, i) => ({ from: place, to: to[i] })))
      return [k, matrix]
    }),
  )
  const under = (k, place) => movePlace(moves.get(k), place)
  const pairs = SIDES.flatMap(({ side }) =>
    [1, 2, 3, 4, 5].flatMap((k) => {
      const level = `l${k}`
      const { line } = his.tail[side][level] ?? his.roots.anterior[side][level]
      return besideBody(line).map((from) => ({ from, to: under(k, from) }))
    }),
  )
  return { pairs, under }
}

/** Three places of a root where it passes the vertebra, before it runs off to the side. */
const besideBody = (line) =>
  outerLine(
    line.filter(([x]) => Math.abs(x) < 0.024),
    0.01,
  )

/** From the inner to the front end of an opening of the sacrum, in metres. */
const THROUGH = [0.011, 0.016]

/**
 * Where his sacral nerves lie in the canal and in front of their openings, by side and level:
 * { inside, front }. From S2 on, whole nerves begin inside in his model.
 * @param {ReturnType<typeof hisRoots>} his
 * @param {object} pudendal his pudendal nerves by side
 */
export function sacralPlaces(his, pudendal) {
  return Object.fromEntries(
    SIDES.map(({ side }) => {
      const strands = strandsOf(pudendal[side])
      const places = {}
      for (const level of ['s1', 's2', 's3', 's4']) {
        const { line } = his.tail[side][level]
        const inside = middleOf(line.slice(-6))
        if (level === 's1') {
          const end = [...his.ends[side].line].sort((a, b) => b[1] - a[1])
          places.s1 = { inside, front: middleOf(end.slice(-8)) }
          continue
        }
        const away = ([x, y, z]) => Math.hypot(x - inside[0], y - inside[1], z - inside[2])
        const nearest = (strand) => Math.min(...strand.line.map(away))
        const own = strands.reduce((a, b) => (nearest(a) <= nearest(b) ? a : b))
        const beyond = own.line.filter((p) => away(p) > THROUGH[0] && away(p) < THROUGH[1])
        places[level] = { inside, front: middleOf(beyond) }
      }
      return [side, places]
    }),
  )
}

/** Slack of the field below in metres: a gap is wide enough for that. */
const LOOSE = 0.004
/** Nothing is shifted farther than this from the lumbar gaps, in metres. */
const CALM = 0.07

/**
 * The move of the body, shifted smoothly so that the lumbar nerves leave through their gaps.
 * @param {Function} at
 * @param {{ from: number[], to: number[] }[]} pairs
 * @param {number[][]} still places of his nerves; those far from the gaps stay where they are
 */
export function shiftedMove(at, pairs, still) {
  const far = (place) => Math.min(...pairs.map(({ from }) => Math.hypot(...minus(from, place))))
  const calm = still.filter((place) => {
    const distance = far(place)
    return distance > CALM && distance < CALM * 1.8
  })
  const shifts = smoothWarp(
    [
      ...pairs.map(({ from, to }) => ({ from, to: add(from, minus(to, at(...from))) })),
      ...apart(
        calm.map((from) => ({ from, to: from })),
        0.018,
      ),
    ],
    LOOSE,
  )
  return (x, y, z) => {
    const place = [x, y, z]
    const to = at(x, y, z)
    const distance = far(place)
    if (distance > CALM * 1.5) return to
    const share = 1 - rise(distance, CALM * 0.8, CALM * 1.5)
    return add(to, times(minus(shifts(x, y, z), place), share))
  }
}

// ---------------------------------------------------------------- drawing the inner part

/** Rounds the corners of a line of places. */
export function rounded(line, rounds = 3) {
  let now = line
  for (let round = 0; round < rounds; round += 1) {
    now = [
      now[0],
      ...now
        .slice(1)
        .flatMap((place, i) => [between(now[i], place, 0.25), between(now[i], place, 0.75)]),
      now.at(-1),
    ]
  }
  return now
}

/** Places along a line at about even distances, both ends included. */
export function evenly(line, step) {
  const upTo = [0]
  for (let i = 1; i < line.length; i += 1) {
    upTo.push(upTo[i - 1] + Math.hypot(...minus(line[i], line[i - 1])))
  }
  const count = Math.max(2, Math.round(upTo.at(-1) / step))
  let at = 1
  return Array.from({ length: count + 1 }, (_, i) => {
    const way = (i / count) * upTo.at(-1)
    while (at < line.length - 1 && upTo[at] < way) at += 1
    const share = (way - upTo[at - 1]) / (upTo[at] - upTo[at - 1] || 1)
    return between(line[at - 1], line[at], Math.min(1, share))
  })
}

const SIDES_OF_TUBE = 7

/**
 * A closed round tube along a line.
 * @param {number[][]} line its middle
 * @param {(share: number) => number} half half width by the share of the way
 * @param {number[]} detail the painted values of every vertex
 */
export function tubeAlong(line, half, detail = [255, 255, 0, 0]) {
  const positions = []
  const indices = []
  let across = null
  line.forEach((place, i) => {
    const along = unit(minus(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)]))
    // Carried on from ring to ring, so that the tube is not twisted.
    const before = across ?? (Math.abs(along[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])
    across = unit(minus(before, times(along, dot(before, along))))
    const other = cross(along, across)
    const size = half(i / (line.length - 1))
    for (let k = 0; k < SIDES_OF_TUBE; k += 1) {
      const angle = (k / SIDES_OF_TUBE) * Math.PI * 2
      positions.push(
        ...add(
          place,
          add(times(across, Math.cos(angle) * size), times(other, Math.sin(angle) * size)),
        ),
      )
    }
    if (!i) return
    for (let k = 0; k < SIDES_OF_TUBE; k += 1) {
      const [a, b] = [k, (k + 1) % SIDES_OF_TUBE].map((v) => (i - 1) * SIDES_OF_TUBE + v)
      indices.push(a, b, a + SIDES_OF_TUBE, b, b + SIDES_OF_TUBE, a + SIDES_OF_TUBE)
    }
  })
  const last = (line.length - 1) * SIDES_OF_TUBE
  const ends = positions.length / 3
  positions.push(...line[0], ...line.at(-1))
  for (let k = 0; k < SIDES_OF_TUBE; k += 1) {
    const next = (k + 1) % SIDES_OF_TUBE
    indices.push(ends, next, k, ends + 1, last + k, last + next)
  }
  const shape = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
  const count = positions.length / 3
  return {
    ...shape,
    normals: smoothNormals(shape.positions, shape.indices),
    detail: Uint8Array.from({ length: count * 4 }, (_, i) => detail[i % 4]),
    pattern: null,
  }
}

/** Free space between two roots, and between a root and the cord, in metres. */
const APART = 0.0003
/** Below the cord the roots hang side by side this far from the midline, the upper ones outside. */
const TAIL_WIDTH = 0.0055
const TAIL_STEP = 0.0005
/** A root that has to go down by more than this first runs along the cord. */
const LONG_WAY = 0.012

/** Her spinal cord and canal: segments by level and the middle of the canal at any height. */
export function herCanal({ nerves, threads, at }) {
  const segments = new Map()
  for (const level of ['c1', ...ROOTS, ...TAIL]) {
    const shape = nerves.get(segmentId(level))
    if (!shape) continue
    const places = placesOf(shape.positions)
    const middle = middleOf(places)
    const spread = (k) => Math.max(...places.map((p) => Math.abs(p[k] - middle[k])))
    segments.set(level, { shape, middle, wide: spread(0), deep: spread(2) })
  }
  const line = [...segments.values()].map(({ middle, wide, deep }) => ({ middle, wide, deep }))
  const cordEnd = line.at(-1).middle[1] - 0.004
  const thread = [...threads.left.line, ...threads.right.line]
  const [low, high] = [Math.min, Math.max].map((pick) => pick(...thread.map((p) => p[1])))
  for (let y = high; y > low; y -= 0.006) {
    const near = thread.filter((p) => Math.abs(p[1] - y) < 0.004)
    if (!near.length) continue
    const middle = at(...middleOf(near))
    if (middle[1] < cordEnd - 0.004) line.push({ middle, wide: 0, deep: 0 })
  }
  line.sort((a, b) => b.middle[1] - a.middle[1])
  const levelAt = (y) => {
    const next = line.findIndex(({ middle }) => middle[1] <= y)
    if (next <= 0) return line.at(next)
    const [a, b] = [line[next - 1], line[next]]
    const share = (a.middle[1] - y) / (a.middle[1] - b.middle[1] || 1)
    return {
      middle: between(a.middle, b.middle, share),
      wide: a.wide + (b.wide - a.wide) * share,
      deep: a.deep + (b.deep - a.deep) * share,
    }
  }
  return { segments, cordEnd, end: line.at(-1).middle, at: levelAt }
}

/** Where a root runs in the canal at a height: around the cord, and hanging free below it. */
function besideCord(canal, y, { sign, front, rank, half }) {
  const { middle, wide, deep } = canal.at(y)
  const angle = ((10 + 14 * Math.min(rank, 5)) * Math.PI) / 180
  const room = half + APART
  const around = [
    (wide + room) * Math.cos(angle) * sign,
    (deep + room) * Math.sin(angle) * (front ? 1 : -1),
  ]
  const free = [(TAIL_WIDTH - TAIL_STEP * rank) * sign, front ? 0.0011 : -0.0011]
  const share = Math.min(1, Math.max(0, (canal.cordEnd + 0.012 - y) / 0.02))
  const [x, z] = between(around, free, share)
  return add(middle, [x, 0, z])
}

/** Moves the inside of a line out of the bones, a little further than its half width. */
function clearLine(line, half, toBone) {
  let now = line
  for (let round = 0; round < 8; round += 1) {
    let moved = false
    now = now.map((place, i) => {
      if (i < 2 || i > now.length - 3) return place
      const hit = toBone(place, half + 0.002)
      const lack = half + APART - (hit?.distance ?? 1)
      if (lack <= 0) return place
      moved = true
      return add(place, times(hit.out, lack))
    })
    if (!moved) break
    now = now.map((place, i) =>
      i < 2 || i > now.length - 3 ? place : between(place, between(now[i - 1], now[i + 1]), 0.4),
    )
  }
  return now
}

/** The outer part of his root in her body: through the gap to where his next part begins. */
function ownWay({ line }, move) {
  const last = middleOf(line.slice(-Math.min(6, line.length)))
  return [...outerLine(line, 0.007).slice(0, 2), last].map((place) => move(...place))
}

/** Space to the nerve that leaves in front of the opening another one comes through. */
const ASIDE = 0.002

/**
 * The way of her sacral nerves: S1 through the gap under her sixth vertebra, S2 to S4 through the
 * opening above their own in him, then down in front of the sacrum to where his nerve goes on.
 */
function sacralWay({ level, side, sign, his, places, at, under }) {
  const own = at(...places[side][level].front)
  if (level === 's1') {
    const way = besideBody(his.tail[side].l5.line).map((place) => under(6, place))
    return [...way, between(way[2], own, 0.5), own]
  }
  const above = places[side][`s${Number(level[1]) - 1}`]
  const front = add(at(...above.front), [-ASIDE * sign, -ASIDE, 0])
  return [at(...above.inside), front, between(front, own, 0.5), own]
}

/**
 * Draws one root: from the side of its segment, down along the cord and out along `out`.
 */
function drawRoot({ canal, level, sign, front, rank, piece, out, toBone, detail }) {
  const { shape, middle, deep } = canal.segments.get(level)
  const { half } = piece
  const drop = middle[1] - out[0][1]
  const far = drop > LONG_WAY
  const thin = half * (far ? 0.6 : 0.8)
  // The rootlets come from the front and the back of the side of the cord.
  const way = unit([sign * 0.8, 0, front ? 0.55 : -0.55])
  const reach = Math.max(
    ...placesOf(shape.positions)
      .map((p) => minus(p, middle))
      .filter((p) => dot(unit(p), way) > 0.93)
      .map((p) => dot(p, way)),
    deep * 0.5,
  )
  const start = add(middle, times(way, reach - thin * 0.4))
  const line = [start]
  if (far) {
    const low = out[0][1] + 0.006
    for (let y = middle[1] - 0.004; y > low; y -= 0.009) {
      line.push(besideCord(canal, y, { sign, front, rank, half: thin }))
    }
  } else line.push(add(start, times(way, thin)))
  line.push(...out)
  const smooth = evenly(rounded(line), far ? 0.004 : 0.002)
  const clear = clearLine(smooth, half * 0.9, toBone)
  return tubeAlong(clear, (share) => thin + (half - thin) * share ** 2, detail)
}

/**
 * All roots of her spinal nerves and the cauda equina.
 * @param {{ his: ReturnType<typeof hisRoots>, nerves: Map<string, object>, at: Function,
 *   move: Function, under: Function, places: object, toBone: Function, detail: number[] }} options
 *   `nerves`: her scanned parts; `at`: the move of the body, `move`: that of the nerves; `under`
 *   from `gapPairs`, `places` from `sacralPlaces`
 * @returns {{ id: string, shapes: object[] }[]}
 */
export function drawRoots({ his, nerves, at, move, under, places, toBone, detail }) {
  const canal = herCanal({ nerves, threads: his.threads, at })
  const parts = []
  const cauda = []
  for (const { side, sign } of SIDES) {
    const more = { canal, sign, toBone, detail }
    for (const face of ['anterior', 'posterior']) {
      const shapes = ROOTS.map((level) => {
        const rank = level[0] === 'l' ? Number(level[1]) - 1 : 0
        const piece = his.roots[face][side][level]
        const out = ownWay(piece, move)
        return drawRoot({ ...more, level, rank, piece, out, front: face === 'anterior' })
      })
      parts.push({ id: `${face}-root-of-spinal-nerve-${side}`, shapes })
    }
    TAIL.forEach((level, i) => {
      const piece = his.tail[side][level]
      const out =
        level[0] === 's'
          ? sacralWay({ level, side, sign, his, places, at, under })
          : ownWay(piece, move)
      cauda.push(drawRoot({ ...more, level, rank: i + 2, piece, out, front: i % 2 === 0 }))
    })
    const thread = []
    for (let y = canal.cordEnd + 0.008; y > canal.end[1]; y -= 0.008) {
      thread.push(add(canal.at(y).middle, [0.0012 * sign, 0, 0]))
    }
    const { half } = his.threads[side]
    const line = clearLine(evenly(rounded(thread), 0.005), half, toBone)
    cauda.push(tubeAlong(line, () => half, detail))
  }
  parts.push({ id: 'cauda-equina', shapes: cauda })
  return parts
}
