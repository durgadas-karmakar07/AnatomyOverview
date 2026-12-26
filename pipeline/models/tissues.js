// Marks the tissue of every vertex of a model: joint cartilage and sutures on bones, enamel on
// teeth, tendon on muscles. The exported models lost their materials; blend.js brings them
// back from the original file, and here they become soft masks (0 to 255) per vertex.
// Also holds the surface repairs every part goes through first: one vertex per point, triangles
// that face outwards, and rounder forms for bones that have few triangles.

import { bounds, smoothNormals, weldPoints } from './mesh.js'

/** Normals further apart than this (as a cosine) belong to two sides of a thin sheet. */
const SAME_SIDE = -0.3

/**
 * The shape with one vertex per point, so masks and shading run over triangle borders. The two
 * walls of a thin sheet can share points; they keep vertices of their own, or their opposite
 * normals would cancel out.
 */
export function joinCorners(shape, tolerance = 1e-5, sameSide = SAME_SIDE) {
  const { pointOf } = weldPoints(shape.positions, tolerance)
  const faces = smoothNormals(shape.positions, shape.indices)
  const sides = new Map()
  const positions = []
  const normals = []
  const vertexOf = new Uint32Array(pointOf.length)
  for (let v = 0; v < pointOf.length; v += 1) {
    const n = faces.subarray(v * 3, v * 3 + 3)
    if (!sides.has(pointOf[v])) sides.set(pointOf[v], [])
    const known = sides.get(pointOf[v])
    let vertex = known.find(
      (k) =>
        normals[k * 3] * n[0] + normals[k * 3 + 1] * n[1] + normals[k * 3 + 2] * n[2] >= sameSide,
    )
    if (vertex === undefined) {
      vertex = positions.length / 3
      positions.push(...shape.positions.subarray(v * 3, v * 3 + 3))
      normals.push(...n)
      known.push(vertex)
    }
    vertexOf[v] = vertex
  }
  const indices = []
  for (let i = 0; i < shape.indices.length; i += 3) {
    const t = [0, 1, 2].map((c) => vertexOf[shape.indices[i + c]])
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) indices.push(...t)
  }
  return faced(Float32Array.from(positions), Uint32Array.from(indices))
}

/**
 * Joins the corners of a shape that has sharp edges, such as the rim of the sclera: walls that
 * meet at more than some 50 degrees keep vertices of their own, so both stay smooth.
 */
export function joinSharp({ positions, indices }, tolerance) {
  const apart = new Float32Array(indices.length * 3)
  indices.forEach((v, i) => apart.set(positions.subarray(v * 3, v * 3 + 3), i * 3))
  return joinCorners({ positions: apart, indices: indices.map((_, i) => i) }, tolerance, 0.6)
}

const faced = (positions, indices) => ({
  positions,
  normals: smoothNormals(positions, indices),
  indices,
  detail: null,
  pattern: null,
})

/** How many triangles use each edge, by the key of its two ends. */
export function edgeUse({ positions, indices }) {
  const count = positions.length / 3
  const use = new Map()
  for (let i = 0; i < indices.length; i += 1) {
    const a = indices[i]
    const b = indices[i % 3 === 2 ? i - 2 : i + 1]
    const key = a < b ? a * count + b : b * count + a
    use.set(key, (use.get(key) ?? 0) + 1)
  }
  return use
}

/** Number of the connected piece each vertex belongs to. */
export function piecesOf({ positions, indices }) {
  const parent = Uint32Array.from({ length: positions.length / 3 }, (_, v) => v)
  const root = (v) => {
    while (parent[v] !== v) {
      parent[v] = parent[parent[v]]
      v = parent[v]
    }
    return v
  }
  for (let i = 0; i < indices.length; i += 3) {
    parent[root(indices[i + 1])] = root(indices[i])
    parent[root(indices[i + 2])] = root(indices[i])
  }
  const numbers = new Map()
  const pieceOf = parent.map((_, v) => {
    const top = root(v)
    if (!numbers.has(top)) numbers.set(top, numbers.size)
    return numbers.get(top)
  })
  return { pieceOf, pieces: numbers.size }
}

/**
 * How often a surface goes around a place, from the angles its triangles are seen under: 1
 * inside a closed surface that faces outwards, -1 inside one that faces inwards, 0 outside.
 * @param {number[]} faces first corners of the triangles that count
 */
function windingAt({ positions: p, indices }, faces, [x, y, z]) {
  let angle = 0
  for (const i of faces) {
    const [u, v, w] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const [ax, ay, az] = [p[u] - x, p[u + 1] - y, p[u + 2] - z]
    const [bx, by, bz] = [p[v] - x, p[v + 1] - y, p[v + 2] - z]
    const [cx, cy, cz] = [p[w] - x, p[w + 1] - y, p[w + 2] - z]
    const [a, b, c] = [Math.hypot(ax, ay, az), Math.hypot(bx, by, bz), Math.hypot(cx, cy, cz)]
    const volume = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
    const flat =
      a * b * c +
      (ax * bx + ay * by + az * bz) * c +
      (bx * cx + by * cy + bz * cz) * a +
      (cx * ax + cy * ay + cz * az) * b
    if (volume !== 0 || flat < 0) angle += 2 * Math.atan2(volume, flat)
  }
  return angle / (4 * Math.PI)
}

/** Triangles a piece is judged by, and how clearly an open one must face inwards. */
const JUDGED = 32
const CLEARLY = 0.04
/** A piece with more than this around it, as a mean of `windingAt`, lies in another piece. */
const INSIDE = 0.3

/** About `wanted` members of a list, evenly taken. */
const some = (list, wanted) => {
  const step = Math.max(1, list.length / wanted)
  const chosen = []
  for (let k = step / 2; k < list.length; k += step) chosen.push(list[Math.floor(k)])
  return chosen
}

/** The middle of the triangle that starts at a corner. */
const middleOfFace = ({ positions: p, indices }, i) =>
  [0, 1, 2].map(
    (axis) =>
      (p[indices[i] * 3 + axis] + p[indices[i + 1] * 3 + axis] + p[indices[i + 2] * 3 + axis]) / 3,
  )

/**
 * Which way a piece faces, seen from its own triangles: the rest of a closed piece goes half
 * around each of them, 0.5 when it faces outwards and -0.5 when it faces inwards; a flat sheet
 * gives 0 and a bowl something in between.
 */
function facing(shape, faces) {
  const judged = some(faces, JUDGED)
  const sum = judged.reduce(
    (total, own) =>
      total +
      windingAt(
        shape,
        faces.filter((i) => i !== own),
        middleOfFace(shape, own),
      ),
    0,
  )
  return judged.length ? sum / judged.length : 0
}

/**
 * Turns pieces that face inwards, which would be drawn and shaded inside out. A piece inside
 * another one is the wall of a hollow and rightly faces the other way.
 */
export function faceOutwards(shape) {
  const { positions: p, indices } = shape
  const { pieceOf, pieces } = piecesOf(shape)
  const faces = Array.from({ length: pieces }, () => [])
  for (let i = 0; i < indices.length; i += 3) faces[pieceOf[indices[i]]].push(i)
  const boxes = piecesBoxes(p, pieceOf, pieces)
  const inside = (piece, other) => {
    const places = some(faces[piece], 8).map((i) => middleOfFace(shape, i))
    const around = places.map((place) => Math.abs(windingAt(shape, faces[other], place)))
    return around.reduce((sum, value) => sum + value, 0) / places.length > INSIDE
  }
  const inwards = faces.map(
    (own, piece) =>
      facing(shape, own) < -CLEARLY &&
      !boxes.some(
        (box, other) => other !== piece && holds(box, boxes[piece]) && inside(piece, other),
      ),
  )
  if (!inwards.includes(true)) return shape
  const out = Uint32Array.from(indices)
  for (let i = 0; i < out.length; i += 3) {
    if (!inwards[pieceOf[out[i]]]) continue
    out[i + 1] = indices[i + 2]
    out[i + 2] = indices[i + 1]
  }
  return { ...shape, indices: out, normals: smoothNormals(p, out) }
}

function piecesBoxes(positions, pieceOf, pieces) {
  const boxes = Array.from({ length: pieces }, () => ({
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  }))
  pieceOf.forEach((piece, v) => {
    const { min, max } = boxes[piece]
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], positions[v * 3 + axis])
      max[axis] = Math.max(max[axis], positions[v * 3 + axis])
    }
  })
  return boxes
}

/** Whether the middle of one box lies in another. */
const holds = (outer, inner) =>
  [0, 1, 2].every((axis) => {
    const middle = (inner.min[axis] + inner.max[axis]) / 2
    return outer.min[axis] < middle && middle < outer.max[axis]
  })

/** The usual length of an edge of a shape, if its triangles were even. */
export function usualEdge({ positions: p, indices }) {
  let area = 0
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const u = [0, 1, 2].map((k) => p[b + k] - p[a + k])
    const v = [0, 1, 2].map((k) => p[c + k] - p[a + k])
    area += Math.hypot(
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    )
  }
  return Math.sqrt(((area / 2) * 4) / Math.sqrt(3) / (indices.length / 3 || 1))
}

/** Spreads values along the edges, so that borders turn soft: each round is one edge wide. */
export function spread(values, indices, rounds) {
  let current = Float32Array.from(values)
  for (let round = 0; round < rounds; round += 1) {
    const sum = Float32Array.from(current, (value) => value * 2)
    const weight = new Float32Array(values.length).fill(2)
    for (let i = 0; i < indices.length; i += 1) {
      const a = indices[i]
      const b = indices[i % 3 === 2 ? i - 2 : i + 1]
      sum[a] += current[b] * 0.5
      sum[b] += current[a] * 0.5
      weight[a] += 0.5
      weight[b] += 0.5
    }
    current = sum.map((value, v) => value / weight[v])
  }
  return current
}

/**
 * A soft mask per vertex from a yes or no per triangle: the share of marked triangles around
 * the vertex, spread along the edges.
 */
export function vertexMask(shape, marked, rounds = 1) {
  const count = shape.positions.length / 3
  const sum = new Float32Array(count)
  const around = new Float32Array(count)
  for (let i = 0; i < shape.indices.length; i += 1) {
    sum[shape.indices[i]] += marked[Math.floor(i / 3)] ? 1 : 0
    around[shape.indices[i]] += 1
  }
  const share = sum.map((value, v) => (around[v] ? value / around[v] : 0))
  return Uint8Array.from(spread(share, shape.indices, rounds), (value) => Math.round(value * 255))
}

const TOOTH = /(^|-)(incisor|canine|premolar|molar)(-|$)/

// Parts of the muscular system that are connective tissue from end to end.
const SINEW =
  /(^|-)(fascia|retinaculum|septum|ligament|aponeurosis|arch|iliotibial|alba|sheaths?|bursae?|tendon|tendinous|trochlea|tarsus)(-|$)/

/** Whether a part of the muscular system holds no muscle at all. */
export function isSinew(id) {
  return SINEW.test(id)
}

/**
 * The masks a part of a system carries: for each a test on the material of a triangle.
 * `z` and `w` are the third and fourth number of the detail attribute (see surface.js in the
 * viewer); true means the whole part, null none of it.
 */
export function masksFor(system, id) {
  if (system === 'skeletal') {
    if (TOOTH.test(id)) return { z: null, w: (material) => material !== 'Teeth-roots' }
    return {
      z: (material) => material === 'Cartilage',
      // The original marks the tooth row of the lower jaw like a suture; there is none.
      w: id === 'mandible' ? null : (material) => Boolean(material?.startsWith('Suture')),
    }
  }
  if (system === 'muscular') {
    return { z: isSinew(id) || ((material) => material === 'Tendon'), w: null }
  }
  // The ligaments that hold the liver lie on it as a pale band.
  if (id === 'liver') return { z: (material) => material === 'Ligament', w: null }
  return { z: null, w: null }
}

/** Writes the masks of a part into its detail; the crease light starts fully open. */
export function setMasks(shape, { z, w }, materials) {
  const count = shape.positions.length / 3
  shape.detail = new Uint8Array(count * 4)
  const mask = (test, rounds) => {
    if (test === true) return new Uint8Array(count).fill(255)
    if (!test || !materials) return new Uint8Array(count)
    return vertexMask(shape, materials.map(test), rounds)
  }
  const third = mask(z, 1)
  const fourth = mask(w, 1)
  for (let v = 0; v < count; v += 1) {
    shape.detail.set([255, 255, third[v], fourth[v]], v * 4)
  }
}

/**
 * Four triangles for each one, on a surface that bends through the old vertices: every old
 * vertex stays where it is and the new ones follow the normals (curved PN triangles). Gives
 * parts with few triangles a round outline. Creases and open edges stay straight, and nothing
 * leaves the box of the part. Detail is carried along.
 */
export function roundOff(shape) {
  const { positions: p, normals: n, indices } = shape
  const count = p.length / 3
  const use = edgeUse(shape)
  const middles = new Map()
  const extra = { positions: [], detail: [] }
  const { min, max } = bounds(p)
  const middle = (a, b) => {
    const key = a < b ? a * count + b : b * count + a
    if (middles.has(key)) return middles.get(key)
    const [i, j] = [a * 3, b * 3]
    const edge = [p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]]
    const agree = n[i] * n[j] + n[i + 1] * n[j + 1] + n[i + 2] * n[j + 2]
    // How far the edge leaves the plane of each end; the middle rises by an eighth of it.
    const bend = use.get(key) === 2 && agree > 0.2 ? 0.125 : 0
    const atA = edge[0] * n[i] + edge[1] * n[i + 1] + edge[2] * n[i + 2]
    const atB = edge[0] * n[j] + edge[1] * n[j + 1] + edge[2] * n[j + 2]
    for (let axis = 0; axis < 3; axis += 1) {
      const rise = atB * n[j + axis] - atA * n[i + axis]
      const place = (p[i + axis] + p[j + axis]) / 2 + rise * bend
      extra.positions.push(Math.min(max[axis], Math.max(min[axis], place)))
    }
    if (shape.detail) {
      for (let c = 0; c < 4; c += 1) {
        extra.detail.push((shape.detail[a * 4 + c] + shape.detail[b * 4 + c]) / 2)
      }
    }
    middles.set(key, count + middles.size)
    return count + middles.size - 1
  }
  const finer = new Uint32Array(indices.length * 4)
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)]
    finer.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], i * 4)
  }
  const rounder = faced(Float32Array.from([...p, ...extra.positions]), finer)
  if (shape.detail) rounder.detail = Uint8Array.from([...shape.detail, ...extra.detail])
  return rounder
}
