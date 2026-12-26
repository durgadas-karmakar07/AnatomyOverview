// The inside of the eyelids. The skin ends at the rim of the lids; from there a narrow strip
// leads back to the eyeball, as the conjunctiva does, so no gap is left in the corners of the eye.

import { append } from '../mesh.js'

/** The strip ends this far inside the eyeball, in metres. */
const INSIDE = 0.0008
/** It goes straight back and a little outwards, so that it hides behind the rim of the lids. */
const WIDER = 1.04
const LONGEST = 0.006
/** Rims closer to the eyeball than this need no strip. */
const TOUCHING = 0.0001
/** The strip is pink and a little shaded: crease light, none of the neighbours, blood, pigment. */
const LOOK = [0.8, 255, 200, 0]
/** Least crease light of the strip and its rim: a dark corner would look like dirt on the eye. */
const LEAST_LIGHT = 130

const sub = (a, b) => a.map((value, i) => value - b[i])
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

/** Edges that only one triangle uses, in the order that triangle has them. */
function openEdges({ indices }, count) {
  const used = new Map()
  for (let i = 0; i < indices.length; i += 3) {
    for (let c = 0; c < 3; c += 1) {
      const [a, b] = [indices[i + c], indices[i + ((c + 1) % 3)]]
      const key = Math.min(a, b) * count + Math.max(a, b)
      used.set(key, used.has(key) ? null : { a, b, triangle: i / 3 })
    }
  }
  return [...used.values()].filter(Boolean)
}

/**
 * Adds the strips to a skin whose pockets behind the lids are cut away.
 * @param {object} shape with `triangleOwner`, the region of every triangle
 * @param {Record<string, { center: number[], radius: number }>} eyes
 * @returns {object} the same shape when there is nothing to close
 */
export function closeLids(shape, eyes) {
  const count = shape.positions.length / 3
  const at = (v) => [...shape.positions.subarray(v * 3, v * 3 + 3)]
  const added = { from: [], positions: [], normals: [] }
  const indices = []
  const owners = []
  const edges = openEdges(shape, count)
  for (const { center, radius } of Object.values(eyes)) {
    const far = (v) => Math.hypot(...sub(at(v), center))
    const inner = new Map()
    const innerOf = (v) => {
      if (inner.has(v)) return inner.get(v)
      const way = sub(at(v), center)
      const [x, y] = [way[0] * WIDER, way[1] * WIDER]
      const front = Math.sqrt(Math.max(0, radius * radius - x * x - y * y)) - INSIDE
      const z = Math.max(way[2] - LONGEST, Math.min(way[2] - INSIDE, front))
      inner.set(v, count + added.from.length)
      added.from.push(v)
      added.positions.push(center[0] + x, center[1] + y, center[2] + z)
      added.normals.push(0, 0, 0)
      return inner.get(v)
    }
    for (const { a, b, triangle } of edges) {
      const [near, wide] = [far(a), far(b)].sort((x, y) => x - y)
      if (wide > radius * 1.7 || at(a)[2] < center[2] || wide < radius + TOUCHING) continue
      if (near < radius - INSIDE) continue
      const [c, d] = [innerOf(a), innerOf(b)]
      indices.push(b, a, c, b, c, d)
      owners.push(shape.triangleOwner[triangle], shape.triangleOwner[triangle])
      // The strip looks out of the opening of the eye.
      const place = (v) => added.positions.slice((v - count) * 3, (v - count) * 3 + 3)
      const face = cross(sub(at(a), at(b)), sub(place(c), at(b)))
      for (const v of [c, d]) {
        for (let k = 0; k < 3; k += 1) added.normals[(v - count) * 3 + k] += face[k]
      }
    }
  }
  if (!indices.length) return shape
  for (let i = 0; i < added.normals.length; i += 3) {
    const size = Math.hypot(...added.normals.slice(i, i + 3)) || 1
    for (let k = 0; k < 3; k += 1) added.normals[i + k] /= size
  }
  const strip = added.from.flatMap((v) => [
    Math.max(LEAST_LIGHT, Math.round(shape.detail[v * 4] * LOOK[0])),
    ...LOOK.slice(1),
  ])
  const detail = append(shape.detail, strip)
  for (const v of added.from) {
    detail[v * 4] = Math.max(LEAST_LIGHT, detail[v * 4])
    detail[v * 4 + 2] = Math.max(LOOK[2] / 2, detail[v * 4 + 2])
  }
  const pattern = added.from.flatMap((v) => [...shape.pattern.subarray(v * 4, v * 4 + 4)])
  return {
    ...shape,
    positions: append(shape.positions, added.positions),
    normals: append(shape.normals, added.normals),
    detail,
    pattern: append(shape.pattern, pattern),
    indices: append(shape.indices, indices),
    triangleOwner: append(shape.triangleOwner, owners),
  }
}
