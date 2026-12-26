// Lays muscle fibres over the muscle surfaces and stores them as the pattern attribute that the
// muscle shader draws its streaks from (see mesh.js and tissues/muscle.js in the viewer).
//
// 1. The run of the fibres. Most muscles: a smooth field over the surface that is 0 where the
//    muscle arises and 1 where it ends, both found with the attachment areas on the bones; the
//    fibres follow its slope. Ring muscles run around their opening, and the flat muscles of
//    the trunk wall follow the direction their fibres are known for.
// 2. The place of each fibre. The pattern should be the same all along a fibre and differ from
//    its neighbours by their true distance. That is a least-squares problem over the surface:
//    three coordinates that hardly change along the fibres and otherwise stay as close to the
//    real place as they can. Every fibre gets its own middle that way, also in rings and in
//    fibres that end halfway.

import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'
import { bounds, moveShape } from './mesh.js'
import { isSinew, piecesOf } from './tissues.js'

/** How much the pattern may drift along a fibre: this share of the way. */
const DRIFT = 0.02
/** An attachment area further away than this (in metres) belongs to another piece. */
const TOUCHING = 0.015
/** An attachment area over a larger share of a muscle than this lies under its whole belly. */
const WIDE_AREA = 0.3
/** Muscles without marked tendon turn to tendon over this distance from an attachment. */
const TENDON_LENGTH = 0.006

const LONGEST = { run: 'longest' }

// Fibre directions of muscles that have no two clear ends. `around` goes from the back round
// the side to the front, `up` along the body, `out` away from the midline. Tilt of the
// layers of the trunk wall: the outer ones run down to the front, the inner ones cross them.
const SPECIAL = [
  [/^(orbital|palpebral)-part-of-orbicularis-oculi/, { run: 'ring' }],
  [/^orbicularis-oris|^external-anal-sphincter/, { run: 'ring', middle: true }],
  [/^external-abdominal-oblique/, { run: 'flow', around: 1, up: -1 }],
  [/^internal-abdominal-oblique/, { run: 'flow', around: 1, up: 0.7 }],
  [/^transversus-abdominis/, { run: 'flow', around: 1, up: 0 }],
  [/^external-intercostal/, { run: 'flow', around: 0.6, up: -1 }],
  [/^(internal|innermost)-intercostal/, { run: 'flow', around: -0.8, up: -0.8 }],
  [/-pharyngeal-constrictor/, { run: 'flow', around: -1, up: 0.35 }],
  [/^transverse-arytenoid/, { run: 'flow', across: 1 }],
  [/^mylohyoid/, { run: 'flow', out: -1, up: -0.2, forward: -0.35 }],
  [/^(frontalis|occipitalis|temporoparietalis|procerus|palatopharyngeus)/, { run: 'flow', up: 1 }],
  [/^platysma/, { run: 'flow', out: 0.3, up: -1 }],
  [/^bucinator/, { run: 'flow', around: 1 }],
  [/^epicranial-aponeurosis/, { run: 'flow', forward: 1 }],
  [/trapezius|^rhomboid|^latissimus|^serratus-posterior|^splenius/, { run: 'ends', spine: true }],
  [/^(iliocostalis|longissimus|(semi)?spinalis|multifidus)/, LONGEST],
  [/^diaphragm$/, { run: 'ends', tendonEnd: true }],
]

/** The muscles of the face and the eye are small: their bundles are drawn this much finer. */
const FINE = /^(facial-muscles|extra-ocular-muscles|laryngeal-muscles)$/
const FINER = 1.8

/** Attachment areas that carry the name of a larger muscle or a shared tendon. */
const SHARED_NAMES = [
  [/^(rectus-femoris|vastus-)/, 'quadriceps femoris muscle'],
  [/gastrocnemius|^soleus/, 'triceps surae muscle'],
  [/gemellus|^obturator-|^gluteus-minimus/, 'trochanteric insertion'],
  [
    /^extensor-(digitorum|digiti-minimi|carpi-radialis-brevis)-(left|right)/,
    'common extensor tendon',
  ],
  [/extensor-carpi-ulnaris/, 'common extensor tendon'],
  [/^(flexor-carpi-radialis|palmaris-longus)/, 'common flexor tendon'],
  [/flexor-carpi-ulnaris|flexor-digitorum-superficialis/, 'common flexor tendon'],
]

// ---- Equations on the surface ----

/**
 * The surface prepared for solving: area, slopes of the three corner functions of every
 * triangle, and which vertices are neighbours, as a compressed sparse matrix.
 */
export function prepare(positions, indices) {
  const count = positions.length / 3
  const triangles = indices.length / 3
  const area = new Float64Array(triangles)
  const slopes = new Float64Array(triangles * 9)
  for (let t = 0; t < triangles; t += 1) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const at = indices[t * 3 + k] * 3
      return [positions[at], positions[at + 1], positions[at + 2]]
    })
    const n = cross(minus(b, a), minus(c, a))
    const twice = Math.hypot(...n)
    if (twice < 1e-13) continue
    area[t] = twice / 2
    const unit = n.map((value) => value / twice)
    const sides = [minus(c, b), minus(a, c), minus(b, a)]
    sides.forEach((side, k) => {
      cross(unit, side).forEach((value, axis) => {
        slopes[t * 9 + k * 3 + axis] = value / twice
      })
    })
  }

  const neighbours = Array.from({ length: count }, () => new Set())
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      for (let j = 0; j < 3; j += 1) neighbours[indices[i + k]].add(indices[i + j])
    }
  }
  const rows = new Uint32Array(count + 1)
  neighbours.forEach((set, v) => {
    rows[v + 1] = rows[v] + set.size
  })
  const columns = new Uint32Array(rows[count])
  neighbours.forEach((set, v) => columns.set([...set], rows[v]))
  const entry = (v, w) => {
    for (let i = rows[v]; i < rows[v + 1]; i += 1) if (columns[i] === w) return i
    return -1
  }
  /** Place in the matrix of every pair of corners of every triangle. */
  const slots = new Uint32Array(triangles * 9)
  for (let t = 0; t < triangles; t += 1) {
    for (let k = 0; k < 3; k += 1) {
      for (let j = 0; j < 3; j += 1) {
        slots[t * 9 + k * 3 + j] = entry(indices[t * 3 + k], indices[t * 3 + j])
      }
    }
  }
  return { count, triangles, positions, indices, area, slopes, rows, columns, slots }
}

/** The matrix of a smooth field that is stiff along `along` (one direction per triangle). */
function matrix(surface, along, across) {
  const { triangles, area, slopes, slots, columns } = surface
  const values = new Float64Array(columns.length)
  for (let t = 0; t < triangles; t += 1) {
    if (!area[t]) continue
    const s = slopes.subarray(t * 9, t * 9 + 9)
    const run = [0, 1, 2].map((k) =>
      along
        ? s[k * 3] * along[t * 3] +
          s[k * 3 + 1] * along[t * 3 + 1] +
          s[k * 3 + 2] * along[t * 3 + 2]
        : 0,
    )
    for (let k = 0; k < 3; k += 1) {
      for (let j = 0; j < 3; j += 1) {
        const even = s[k * 3] * s[j * 3] + s[k * 3 + 1] * s[j * 3 + 1] + s[k * 3 + 2] * s[j * 3 + 2]
        values[slots[t * 9 + k * 3 + j]] += area[t] * (across * even + run[k] * run[j])
      }
    }
  }
  return values
}

/** The right-hand side that asks the field for a given slope in every triangle. */
function slopeWanted(surface, direction, scale = 1) {
  const { count, triangles, indices, area, slopes } = surface
  const out = new Float64Array(count)
  for (let t = 0; t < triangles; t += 1) {
    for (let k = 0; k < 3; k += 1) {
      const at = t * 9 + k * 3
      const dot =
        slopes[at] * direction(t, 0) +
        slopes[at + 1] * direction(t, 1) +
        slopes[at + 2] * direction(t, 2)
      out[indices[t * 3 + k]] += area[t] * scale * dot
    }
  }
  return out
}

/**
 * Solves values * x = wanted by conjugate gradients, starting at `x`, which is changed in
 * place. Vertices marked in `fixed` keep their value.
 */
function solve(surface, values, wanted, x, fixed = null, limit = 1200, tolerance = 1e-4) {
  const { count, rows, columns } = surface
  const diagonal = new Float64Array(count)
  for (let v = 0; v < count; v += 1) {
    for (let i = rows[v]; i < rows[v + 1]; i += 1) if (columns[i] === v) diagonal[v] = values[i]
  }
  const free = (v) => diagonal[v] > 0 && !fixed?.[v]
  const times = (input, output) => {
    for (let v = 0; v < count; v += 1) {
      let sum = 0
      for (let i = rows[v]; i < rows[v + 1]; i += 1) sum += values[i] * input[columns[i]]
      output[v] = sum
    }
  }
  const rest = new Float64Array(count)
  const step = new Float64Array(count)
  const moved = new Float64Array(count)
  times(x, moved)
  let energy = 0
  for (let v = 0; v < count; v += 1) {
    if (!free(v)) continue
    rest[v] = wanted[v] - moved[v]
    step[v] = rest[v] / diagonal[v]
    energy += rest[v] * step[v]
  }
  const goal = energy * tolerance * tolerance
  for (let round = 0; round < limit && energy > goal && energy > 1e-30; round += 1) {
    times(step, moved)
    let curve = 0
    for (let v = 0; v < count; v += 1) if (free(v)) curve += step[v] * moved[v]
    if (!(curve > 0)) break
    const length = energy / curve
    let next = 0
    for (let v = 0; v < count; v += 1) {
      if (!free(v)) continue
      x[v] += length * step[v]
      rest[v] -= length * moved[v]
      next += (rest[v] * rest[v]) / diagonal[v]
    }
    const keep = next / energy
    for (let v = 0; v < count; v += 1) {
      if (free(v)) step[v] = rest[v] / diagonal[v] + keep * step[v]
    }
    energy = next
  }
  return x
}

/** The smooth field with the given values at its ends (0 at the start, 1 at the end). */
export function fieldBetween(surface, starts, ends) {
  const field = new Float64Array(surface.count).fill(0.5)
  const fixed = new Uint8Array(surface.count)
  for (const v of starts) [field[v], fixed[v]] = [0, 1]
  for (const v of ends) [field[v], fixed[v]] = [1, 1]
  return solve(surface, matrix(surface, null, 1), new Float64Array(surface.count), field, fixed)
}

/**
 * A field that drains from the whole surface into the given vertices, like rain into a gully.
 * It gives a direction everywhere, also inside a large area of origin, where a field between
 * two ends is flat. Rises from 0 at the ends.
 */
export function drainTo(surface, ends) {
  const { count, triangles, indices, area } = surface
  const rain = new Float64Array(count)
  const field = new Float64Array(count)
  const fixed = new Uint8Array(count)
  for (const v of ends) fixed[v] = 1
  for (let t = 0; t < triangles; t += 1) {
    for (let k = 0; k < 3; k += 1) rain[indices[t * 3 + k]] += area[t] / 3
  }
  return solve(surface, matrix(surface, null, 1), rain, field, fixed)
}

/** The direction in which a field rises, one per triangle, length 1 or 0 where it is flat. */
export function slopeOf(surface, field, flat = 1e-3) {
  const { triangles, indices, slopes } = surface
  const out = new Float32Array(triangles * 3)
  for (let t = 0; t < triangles; t += 1) {
    const rise = [0, 1, 2].map((axis) =>
      [0, 1, 2].reduce(
        (sum, k) => sum + field[indices[t * 3 + k]] * slopes[t * 9 + k * 3 + axis],
        0,
      ),
    )
    const length = Math.hypot(...rise)
    if (length > flat)
      out.set(
        rise.map((value) => value / length),
        t * 3,
      )
  }
  return out
}

/**
 * The place of the fibre through every vertex: nearly constant along the fibres, whose
 * direction is given per triangle, and as true to the real place as possible across them.
 */
export function fibrePlaces(surface, along, drift = DRIFT) {
  const { count, positions } = surface
  const values = matrix(surface, along, drift)
  const places = new Float32Array(count * 3)
  for (let axis = 0; axis < 3; axis += 1) {
    const wanted = slopeWanted(surface, (_, each) => (each === axis ? 1 : 0), drift)
    const x = Float64Array.from({ length: count }, (_, v) => positions[v * 3 + axis])
    solve(surface, values, wanted, x)
    for (let v = 0; v < count; v += 1) places[v * 3 + axis] = x[v]
  }
  return places
}

/** How far along a given direction field every vertex is, from 0 to 1 in every piece. */
function wayAlong(surface, along, pieceOf, pieces) {
  const x = new Float64Array(surface.count)
  const wanted = slopeWanted(surface, (t, axis) => along[t * 3 + axis])
  solve(surface, matrix(surface, null, 1), wanted, x, null, 600, 1e-3)
  return stretch(x, pieceOf, pieces)
}

/** Values moved and scaled to run from 0 to 1 in every piece. */
function stretch(values, pieceOf, pieces) {
  const low = new Float64Array(pieces).fill(Infinity)
  const high = new Float64Array(pieces).fill(-Infinity)
  values.forEach((value, v) => {
    low[pieceOf[v]] = Math.min(low[pieceOf[v]], value)
    high[pieceOf[v]] = Math.max(high[pieceOf[v]], value)
  })
  return Float64Array.from(
    values,
    (value, v) => (value - low[pieceOf[v]]) / (high[pieceOf[v]] - low[pieceOf[v]] || 1),
  )
}

// ---- Where the fibres run ----

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (a) => {
  const length = Math.hypot(...a) || 1
  return a.map((value) => value / length)
}

/** The longest direction of some points, by repeated multiplication with their spread. */
export function longestAxis(positions, vertices) {
  const middle = [0, 0, 0]
  for (const v of vertices) for (const a of [0, 1, 2]) middle[a] += positions[v * 3 + a]
  for (const a of [0, 1, 2]) middle[a] /= vertices.length
  const spread = new Float64Array(9)
  for (const v of vertices) {
    const d = [0, 1, 2].map((a) => positions[v * 3 + a] - middle[a])
    for (let i = 0; i < 9; i += 1) spread[i] += d[Math.floor(i / 3)] * d[i % 3]
  }
  let axis = unit([0.3, 1, 0.2])
  for (let round = 0; round < 60; round += 1) {
    axis = unit(
      [0, 1, 2].map((i) => axis.reduce((sum, value, j) => sum + value * spread[i * 3 + j], 0)),
    )
  }
  // Points down, so that muscles without known ends begin at the top.
  return axis[1] > 0 ? axis.map((value) => -value) : axis
}

/** A direction per triangle: the given one laid flat onto the surface. */
function flatten(surface, directionAt) {
  const { triangles, indices, positions, slopes, area } = surface
  const out = new Float32Array(triangles * 3)
  for (let t = 0; t < triangles; t += 1) {
    if (!area[t]) continue
    const place = [0, 1, 2].map(
      (a) =>
        (positions[indices[t * 3] * 3 + a] +
          positions[indices[t * 3 + 1] * 3 + a] +
          positions[indices[t * 3 + 2] * 3 + a]) /
        3,
    )
    const s = slopes.subarray(t * 9, t * 9 + 9)
    const n = unit(cross([s[0], s[1], s[2]], [s[3], s[4], s[5]]))
    const d = directionAt(place, t)
    const off = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]
    const flat = d.map((value, a) => value - off * n[a])
    const length = Math.hypot(...flat)
    // Where the surface faces the fibre, as on a cut edge, there is no direction to follow.
    if (length > 0.15)
      out.set(
        flat.map((value) => value / length),
        t * 3,
      )
  }
  return out
}

/** Direction at a place for the muscles listed in SPECIAL. */
function flowAt(rule, box, side) {
  const middle = (box.min[2] + box.max[2]) / 2
  return ([x, , z]) => {
    const [rx, rz] = [x, z - middle]
    const far = Math.hypot(rx, rz) || 1
    const around = (rule.around ?? 0) / far
    return unit([
      around * -rz * side + (rule.out ?? 0) * side + (rule.across ?? 0),
      rule.up ?? 0,
      around * rx * side + (rule.forward ?? 0),
    ])
  }
}

/** Rings around an opening that faces the front, or up for the anal sphincter. */
function ringField(positions, vertices, atMidline, upright) {
  const box = bounds(positions)
  const centre = [0, 1, 2].map((a) => (box.min[a] + box.max[a]) / 2)
  if (atMidline) centre[0] = 0
  const [i, j] = upright ? [0, 2] : [0, 1]
  const polar = vertices.map((v) => {
    const [a, b] = [positions[v * 3 + i] - centre[i], positions[v * 3 + j] - centre[j]]
    return { v, angle: Math.atan2(b, a), radius: Math.hypot(a, b) }
  })
  // Openings are not round: the rings follow the inner and the outer rim in every direction.
  const SECTORS = 36
  const inner = new Float64Array(SECTORS).fill(Infinity)
  const outer = new Float64Array(SECTORS)
  const sector = (angle) => ((angle / (2 * Math.PI) + 1) % 1) * SECTORS
  for (const { angle, radius } of polar) {
    const s = Math.floor(sector(angle)) % SECTORS
    inner[s] = Math.min(inner[s], radius)
    outer[s] = Math.max(outer[s], radius)
  }
  const at = (rim, angle) => {
    const place = sector(angle) - 0.5 + SECTORS
    const [low, share] = [Math.floor(place), place % 1]
    const [a, b] = [rim[low % SECTORS], rim[(low + 1) % SECTORS]]
    if (!Number.isFinite(a) || !a) return b
    if (!Number.isFinite(b) || !b) return a
    return a + (b - a) * share
  }
  const width = [...outer].reduce((most, value, s) => Math.max(most, value - inner[s]), 0)
  const places = new Float32Array(positions.length)
  const way = new Float64Array(positions.length / 3)
  for (const { v, angle, radius } of polar) {
    const [low, high] = [at(inner, angle), at(outer, angle)]
    const ring = (radius - low) / (high - low || 1)
    for (let a = 0; a < 3; a += 1) places[v * 3 + a] = centre[a]
    places[v * 3 + i] += Math.min(1, Math.max(0, ring)) * width
    // Depth keeps the front and the back of the ring apart.
    places[v * 3 + (upright ? 1 : 2)] =
      positions[v * 3 + (upright ? 1 : 2)] * 0.1 + centre[upright ? 1 : 2] * 0.9
    way[v] = 0.5 - 0.5 * Math.cos(angle)
  }
  return { places, way }
}

/** Distance over the surface from some vertices, along the edges. */
export function walk(surface, starts) {
  const { count, positions, rows, columns } = surface
  const distance = new Float64Array(count).fill(Infinity)
  // Rounds of a bucket queue would be faster; the pieces are small enough for a plain heap.
  const heap = []
  const push = (v, d) => {
    let i = heap.push([d, v]) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up][0] <= heap[i][0]) break
      ;[heap[up], heap[i]] = [heap[i], heap[up]]
      i = up
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()
    if (heap.length) {
      heap[0] = last
      for (let i = 0; ;) {
        let least = i
        for (const c of [2 * i + 1, 2 * i + 2]) {
          if (c < heap.length && heap[c][0] < heap[least][0]) least = c
        }
        if (least === i) break
        ;[heap[least], heap[i]] = [heap[i], heap[least]]
        i = least
      }
    }
    return top
  }
  for (const v of starts) {
    distance[v] = 0
    push(v, 0)
  }
  while (heap.length) {
    const [d, v] = pop()
    if (d > distance[v]) continue
    for (let i = rows[v]; i < rows[v + 1]; i += 1) {
      const w = columns[i]
      const next =
        d +
        Math.hypot(
          positions[v * 3] - positions[w * 3],
          positions[v * 3 + 1] - positions[w * 3 + 1],
          positions[v * 3 + 2] - positions[w * 3 + 2],
        )
      if (next < distance[w]) {
        distance[w] = next
        push(w, next)
      }
    }
  }
  return distance
}

/** The vertices next to the spine, at every height. */
function alongSpine(positions, vertices) {
  const nearest = new Map()
  const level = (v) => Math.round(positions[v * 3 + 1] / 0.01)
  for (const v of vertices) {
    const x = Math.abs(positions[v * 3])
    if (x < (nearest.get(level(v)) ?? Infinity)) nearest.set(level(v), x)
  }
  const least = Math.min(...nearest.values())
  return vertices.filter((v) => {
    const x = Math.abs(positions[v * 3])
    return x < nearest.get(level(v)) + 0.004 && x < least + 0.02
  })
}

/** The two ends of a piece of muscle, completed where an attachment is unknown. */
function endsOf(surface, vertices, starts, ends) {
  if (!starts.length && !ends.length) {
    const axis = longestAxis(surface.positions, vertices)
    const along = vertices.map((v) =>
      axis.reduce((sum, value, a) => sum + value * surface.positions[v * 3 + a], 0),
    )
    const low = along.reduce((least, value) => Math.min(least, value), Infinity)
    const high = along.reduce((most, value) => Math.max(most, value), -Infinity)
    const near = (high - low) * 0.05
    return [
      vertices.filter((_, i) => along[i] < low + near),
      vertices.filter((_, i) => along[i] > high - near),
    ]
  }
  if (starts.length && ends.length) return [starts, ends]
  const distance = walk(surface, starts.length ? starts : ends)
  const most = vertices.reduce((far, v) => Math.max(far, distance[v]), 0)
  const far = vertices.filter((v) => distance[v] > most * 0.94)
  return starts.length ? [starts, far] : [far, ends]
}

/** Whether a piece is slender and its fibres run from end to end rather than across it. */
export function isSlender(positions, vertices, starts, ends) {
  const middle = (list) =>
    [0, 1, 2].map((a) => list.reduce((sum, v) => sum + positions[v * 3 + a], 0) / list.length)
  const axis = longestAxis(positions, vertices)
  const centre = middle(vertices)
  let [long, wide] = [0, 0]
  for (const v of vertices) {
    const d = [0, 1, 2].map((a) => positions[v * 3 + a] - centre[a])
    const along = d.reduce((sum, value, a) => sum + value * axis[a], 0)
    long += along * along
    wide += d.reduce((sum, value) => sum + value * value, 0) - along * along
  }
  const run = unit(minus(middle(ends), middle(starts)))
  const straight = Math.abs(run.reduce((sum, value, a) => sum + value * axis[a], 0))
  return Math.sqrt(long / wide) > 2 && straight > 0.8
}

/**
 * Many limb muscles arise from half the length of a bone. Fibres drawn straight out of such a
 * long area would run crosswise over the belly, so only its far end counts as the end.
 */
function farEnds(surface, vertices, starts, ends) {
  if (!isSlender(surface.positions, vertices, starts, ends)) return [starts, ends]
  const farthest = (list, from) => {
    const distance = walk(surface, from)
    const [near, far] = list.reduce(
      ([low, high], v) => [Math.min(low, distance[v]), Math.max(high, distance[v])],
      [Infinity, 0],
    )
    // A short area stays whole.
    if (far - near < far * 0.15) return list
    return list.filter((v) => distance[v] > far * 0.95)
  }
  const first = farthest(starts, ends)
  return [first, farthest(ends, first)]
}

// ---- Attachments ----

const plain = (name) => name.replace(/[()]/g, '').toLowerCase().trim()

/** Attachment areas by muscle name and side: { o: areas of origin, e: areas of insertion }. */
export function attachmentIndex(parts) {
  const index = new Map()
  for (const part of parts) {
    const match = part.name.match(/^(.*)\.([oe])\d*([lr]?)$/)
    if (!match) continue
    const key = `${plain(match[1])}|${match[3]}`
    if (!index.has(key)) index.set(key, { o: [], e: [] })
    index.get(key)[match[2]].push(part)
  }
  return index
}

/** The names a muscle's attachment areas can go by, the closest first. */
export function attachmentNames(structure, byId) {
  const name = plain(structure.name)
  const whole = name.replace(/^.*\b(head|part|belly) of /, '')
  const names = [name, whole, `${whole} muscle`, whole.replace(/ muscle$/, '')]
  for (const [pattern, shared] of SHARED_NAMES) if (pattern.test(structure.id)) names.push(shared)
  for (let up = byId.get(structure.parent); up; up = byId.get(up.parent)) names.push(plain(up.name))
  return [...new Set(names)]
}

const centreOf = (areas) => {
  const sum = [0, 0, 0]
  for (const area of areas) {
    const { min, max } = bounds(moveShape(area.shape, area.matrix).positions)
    for (const a of [0, 1, 2]) sum[a] += (min[a] + max[a]) / 2 / areas.length
  }
  return sum
}

/**
 * The attachment areas at the two ends of a muscle. A head of a muscle often has one end of
 * its own and shares the other with the whole muscle. The original does not always agree on
 * which end is the origin, so the shared end is the one further away from its own.
 */
export function attachmentsOf(structure, index, byId) {
  const side = { left: 'l', right: 'r' }[structure.side] ?? ''
  let ends = null
  for (const name of attachmentNames(structure, byId)) {
    const areas = index.get(`${name}|${side}`)
    if (!areas) continue
    if (!ends) ends = { o: areas.o, e: areas.e }
    if (ends.o.length && ends.e.length) return ends
    const own = ends.o.length ? ends.o : ends.e
    const shared = [areas.o, areas.e].filter((list) => list.length && !own.includes(list[0]))
    if (!shared.length) continue
    const centre = centreOf(own)
    const away = (list) => Math.hypot(...minus(centreOf(list), centre))
    const other = shared.length > 1 && away(shared[0]) < away(shared[1]) ? shared[1] : shared[0]
    return ends.o.length ? { o: own, e: other } : { o: other, e: own }
  }
  return ends ?? { o: [], e: [] }
}

const trees = new Map()

function treeOf(part) {
  if (!trees.has(part)) {
    const world = moveShape(part.shape, part.matrix)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(world.positions, 3))
    geometry.setIndex(new BufferAttribute(Uint32Array.from(world.indices), 1))
    trees.set(part, new MeshBVH(geometry, { indirect: true }))
  }
  return trees.get(part)
}

/** The distance of every vertex to the nearest of some areas, up to a few centimetres. */
function distancesTo(areas, positions) {
  const point = new Vector3()
  const hit = {}
  return areas.map((area) => {
    const tree = treeOf(area)
    const out = new Float32Array(positions.length / 3).fill(Infinity)
    for (let v = 0; v < out.length; v += 1) {
      point.fromArray(positions, v * 3)
      if (tree.closestPointToPoint(point, hit, 0, 0.03)) out[v] = hit.distance
    }
    return out
  })
}

/** The vertices of a piece that lie on one of the areas. */
function touching(distances, vertices) {
  const found = new Set()
  for (const distance of distances) {
    const least = vertices.reduce((near, v) => Math.min(near, distance[v]), Infinity)
    if (least > TOUCHING) continue
    for (const v of vertices) if (distance[v] < least + 0.002) found.add(v)
  }
  return [...found]
}

// ---- All muscles ----

/** Gives one part of the muscular system its fibre pattern, and tendon ends if it has none. */
function layFibres(part, index, byId) {
  const { shape } = part
  const world = moveShape(shape, part.matrix)
  const surface = prepare(world.positions, shape.indices)
  const { pieceOf, pieces } = piecesOf(shape)
  const members = Array.from({ length: pieces }, () => [])
  pieceOf.forEach((piece, v) => members[piece].push(v))
  const box = bounds(world.positions)
  const side = box.min[0] + box.max[0] < 0 ? -1 : 1
  const sinew = isSinew(part.id)
  const rule =
    SPECIAL.find(([pattern]) => pattern.test(part.id))?.[1] ?? (sinew ? LONGEST : { run: 'ends' })

  let places
  let way
  if (rule.run === 'ring') {
    const all = Array.from({ length: surface.count }, (_, v) => v)
    ;({ places, way } = ringField(
      world.positions,
      all,
      rule.middle,
      part.id.startsWith('external'),
    ))
  } else if (rule.run === 'ends') {
    const areas = attachmentsOf(part.structure, index, byId)
    const near = {
      o: distancesTo(areas.o, world.positions),
      e: distancesTo(areas.e, world.positions),
    }
    const starts = []
    const finishes = []
    for (const vertices of members) {
      let first = touching(near.o, vertices)
      let last = touching(near.e, vertices)
      if (rule.spine) {
        const spine = alongSpine(world.positions, vertices)
        // The parts of the trapezius are filed the other way round: origin at the shoulder.
        if (/trapezius/.test(part.id)) last = [...last, ...spine]
        else first = [...first, ...spine]
      }
      if (rule.tendonEnd) last = vertices.filter((v) => shape.detail[v * 4 + 2] > 200)
      const taken = new Set(first)
      last = last.filter((v) => !taken.has(v))
      ;[first, last] = endsOf(surface, vertices, first, last)
      if (!rule.spine && !rule.tendonEnd) {
        ;[first, last] = farEnds(surface, vertices, first, last)
      }
      for (const v of first) starts.push(v)
      for (const v of last) finishes.push(v)
    }
    way = fieldBetween(surface, starts, finishes)
    let along = slopeOf(surface, way)
    const [from, to] = [starts, finishes].map((list) => list.length / surface.count)
    if (Math.max(from, to) > WIDE_AREA) {
      const field = drainTo(surface, from > to ? finishes : starts)
      along = slopeOf(surface, field, 0)
      way = stretch(field, pieceOf, pieces)
      if (from > to) way = way.map((value) => 1 - value)
    }
    places = fibrePlaces(surface, along)
    whiten(shape, [...near.o, ...near.e])
  } else {
    const axes =
      rule.run === 'longest'
        ? members.map((vertices) => longestAxis(world.positions, vertices))
        : null
    const flow = axes ? null : flowAt(rule, box, side)
    const along = flatten(surface, (place, t) =>
      axes ? axes[pieceOf[shape.indices[t * 3]]] : flow(place),
    )
    way = wayAlong(surface, along, pieceOf, pieces)
    places = fibrePlaces(surface, along)
  }
  const finer = FINE.test(part.structure.parent) ? FINER : 1
  shape.pattern = packPattern(shape, places, way, part.matrix, finer)
}

/** Muscles whose tendon is not marked in the original get pale ends at their attachments. */
function whiten(shape, distances) {
  const count = shape.positions.length / 3
  for (let v = 0; v < count; v += 1) if (shape.detail[v * 4 + 2]) return
  for (const distance of distances) {
    const least = distance.reduce((near, value) => Math.min(near, value), Infinity)
    if (least > TOUCHING / 2) continue
    for (let v = 0; v < count; v += 1) {
      const share = Math.max(0, 1 - (distance[v] - least) / TENDON_LENGTH)
      const white = Math.round(255 * share * share * (3 - 2 * share))
      shape.detail[v * 4 + 2] = Math.max(shape.detail[v * 4 + 2], white)
    }
  }
}

/**
 * Fibre places in body space, turned into the pattern numbers of the shape. `finer` spreads
 * the numbers, which draws narrower streaks.
 */
export function packPattern(shape, places, way, m, finer = 1) {
  const { min } = bounds(shape.positions)
  const scale = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
  const pattern = new Uint16Array((places.length / 3) * 4)
  const byte = (value) => Math.round(Math.min(1, Math.max(0, value)) * 65535)
  for (let v = 0; v < places.length / 3; v += 1) {
    const d = [0, 1, 2].map((a) => places[v * 3 + a] - m[12 + a])
    for (let a = 0; a < 3; a += 1) {
      // The inverse of a turn with even scale: the turn back, divided by the scale.
      const own = (d[0] * m[a * 4] + d[1] * m[a * 4 + 1] + d[2] * m[a * 4 + 2]) / scale
      pattern[v * 4 + a] = byte((own - min[a]) * finer)
    }
    pattern[v * 4 + 3] = byte(way[v])
  }
  return pattern
}

/**
 * Lays the fibres of every part of the muscular system.
 * @param {object[]} parts parts with `id` and `structure`; shapes get their pattern
 * @param {object[]} attachments the parts of the insertions system
 * @param {Map<string, object>} byId all structures by id
 */
export function muscleFibres(parts, attachments, byId) {
  const index = attachmentIndex(attachments)
  const done = new Set()
  for (const part of parts) {
    if (done.has(part.shape)) continue
    done.add(part.shape)
    layFibres(part, index, byId)
  }
}
