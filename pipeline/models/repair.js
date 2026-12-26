// Closes windows that the makers of the original model cut into an organ to show its inside.
// The hole is filled with rings of new triangles, which are then bent like a sheet of thin
// metal: the patch leaves the rim in the direction of the wall around it.

import { smoothNormals } from './mesh.js'
import { edgeUse } from './tissues.js'

/**
 * The open rims of a welded shape: lists of vertices, in the direction in which new triangles
 * have to run along them.
 */
export function openRims(shape) {
  const { indices } = shape
  const count = shape.positions.length / 3
  const use = edgeUse(shape)
  const next = new Map()
  for (let i = 0; i < indices.length; i += 1) {
    const a = indices[i]
    const b = indices[i % 3 === 2 ? i - 2 : i + 1]
    if (use.get(a < b ? a * count + b : b * count + a) === 1) next.set(b, a)
  }
  const rims = []
  while (next.size) {
    const rim = []
    let v = next.keys().next().value
    while (next.has(v)) {
      const following = next.get(v)
      next.delete(v)
      rim.push(v)
      v = following
    }
    // Only a line that comes back to its start is a rim.
    if (v === rim[0] && rim.length > 2) rims.push(rim)
  }
  return rims
}

const centreOf = (positions, vertices) =>
  [0, 1, 2].map((a) => vertices.reduce((sum, v) => sum + positions[v * 3 + a], 0) / vertices.length)

const between = (positions, v, w) =>
  Math.hypot(
    positions[v * 3] - positions[w * 3],
    positions[v * 3 + 1] - positions[w * 3 + 1],
    positions[v * 3 + 2] - positions[w * 3 + 2],
  )

/** Fills one rim with a smooth patch. Existing vertices do not move. */
export function closeWindow(shape, rim) {
  const old = shape.positions
  const centre = centreOf(old, rim)
  const spacing =
    rim.reduce((sum, v, i) => sum + between(old, v, rim[(i + 1) % rim.length]), 0) / rim.length
  const radius =
    rim.reduce(
      (sum, v) => sum + Math.hypot(...[0, 1, 2].map((a) => old[v * 3 + a] - centre[a])),
      0,
    ) / rim.length
  const positions = [...old]
  const patch = []
  const rounds = Math.max(2, Math.round(radius / (spacing * 0.87)))

  // Rings from the rim to the middle, each with fewer points, joined by a band of triangles.
  let outer = rim
  for (let round = rounds - 1; round >= 0; round -= 1) {
    const share = round / rounds
    const inner = []
    const points = round ? Math.max(5, Math.round(rim.length * share)) : 1
    for (let i = 0; i < points; i += 1) {
      const place = (i / points) * rim.length
      const [a, b] = [rim[Math.floor(place)], rim[(Math.floor(place) + 1) % rim.length]]
      inner.push(positions.length / 3)
      for (let axis = 0; axis < 3; axis += 1) {
        const onRim = old[a * 3 + axis] + (old[b * 3 + axis] - old[a * 3 + axis]) * (place % 1)
        positions.push(centre[axis] + (onRim - centre[axis]) * share)
      }
    }
    let [i, j] = [0, 0]
    const at = (ring, k) => ring[k % ring.length]
    const steps = points > 1 ? points : 0
    while (i < outer.length || j < steps) {
      if (j >= steps || (i < outer.length && (i + 1) / outer.length <= (j + 1) / steps)) {
        patch.push(at(outer, i), at(outer, i + 1), at(inner, j))
        i += 1
      } else {
        patch.push(at(inner, j), at(outer, i), at(inner, j + 1))
        j += 1
      }
    }
    outer = inner
  }

  const indices = Uint32Array.from([...shape.indices, ...patch])
  const bent = bend(Float64Array.from(positions), indices, rim, old.length / 3)
  return {
    positions: bent,
    normals: smoothNormals(bent, indices),
    indices,
    detail: null,
    pattern: null,
  }
}

/**
 * Moves the vertices from number `first` on so that every one of them, and every vertex of the
 * rim, lies as close as possible to the middle of its neighbours. The neighbours of the rim on
 * the old wall do not move, and so give the patch its slope.
 */
function bend(positions, indices, rim, first) {
  const near = new Map()
  const watched = new Set(rim)
  for (let v = first; v < positions.length / 3; v += 1) watched.add(v)
  for (const v of watched) near.set(v, new Set())
  for (let i = 0; i < indices.length; i += 1) {
    const a = indices[i]
    const b = indices[i % 3 === 2 ? i - 2 : i + 1]
    near.get(a)?.add(b)
    near.get(b)?.add(a)
  }
  const rows = [...near].map(([v, set]) => ({ v, others: [...set] }))
  const free = positions.length / 3 - first
  for (let axis = 0; axis < 3; axis += 1) {
    // Conjugate gradients on the squared distances, one axis at a time.
    const value = (x, v) => (v >= first ? x[v - first] : positions[v * 3 + axis])
    const pull = (x, value) => {
      const out = new Float64Array(free)
      for (const { v, others } of rows) {
        const off = value(x, v) - others.reduce((sum, w) => sum + value(x, w), 0) / others.length
        if (v >= first) out[v - first] += off
        for (const w of others) if (w >= first) out[w - first] -= off / others.length
      }
      return out
    }
    const moving = (x, v) => (v >= first ? x[v - first] : 0)
    const dot = (a, b) => a.reduce((sum, each, i) => sum + each * b[i], 0)
    const x = Float64Array.from({ length: free }, (_, i) => positions[(first + i) * 3 + axis])
    const rest = pull(x, value).map((each) => -each)
    let step = rest.slice()
    let energy = dot(rest, rest)
    for (let round = 0; round < 4000 && energy > 1e-22; round += 1) {
      const moved = pull(step, moving)
      const length = energy / dot(step, moved)
      for (let i = 0; i < free; i += 1) {
        x[i] += length * step[i]
        rest[i] -= length * moved[i]
      }
      const next = dot(rest, rest)
      step = step.map((each, i) => rest[i] + (next / energy) * each)
      energy = next
    }
    x.forEach((each, i) => {
      positions[(first + i) * 3 + axis] = each
    })
  }
  return Float32Array.from(positions)
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** Closes the rim whose middle lies nearest to a place in the body; `m` puts the shape there. */
export const closeWindowAt =
  (place) =>
  (shape, m = IDENTITY) => {
    const away = (rim) => {
      const [x, y, z] = centreOf(shape.positions, rim)
      return Math.hypot(
        ...place.map((value, a) => value - (m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a])),
      )
    }
    const rims = openRims(shape).sort((a, b) => away(a) - away(b))
    if (!rims.length || away(rims[0]) > 0.01) throw new Error('the window to close was not found')
    return closeWindow(shape, rims[0])
  }

/** The cut windows of the man's organs, by part id. */
export const REPAIRS = {
  stomach: closeWindowAt([0.06, 1.153, 0.081]),
}
