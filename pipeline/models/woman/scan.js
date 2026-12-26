// Reads the woman's scanned parts from the Human Reference Atlas and cleans them: one vertex per
// point, no loose crumbs, no surfaces hidden inside, rounder forms where the atlas is coarse
// and fewer triangles where it is needlessly fine. What to make of which mesh is in parts.js.

import { join } from 'node:path'
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'
import { irisPattern } from '../eyes.js'
import { lighten } from '../man.js'
import { bounds, compact, joinShapes, readModel, weldShape } from '../mesh.js'
import { faceOutwards, joinCorners, piecesOf, roundOff, vertexMask } from '../tissues.js'
import { FILES } from './parts.js'
import { intoSpace } from './space.js'

/** Mesh names start with the atlas they come from. */
const PREFIX = /^(VH_F|Allen|SBU_F)_/

/** Loose pieces smaller than this (in metres) and far smaller than the largest are dropped. */
const CRUMB = 0.003
const CRUMB_SHARE = 0.05

/** A surface whose triangles meet at a larger angle than this on average looks faceted. */
const FACETED = (9 * Math.PI) / 180
/** Surfaces with more triangles than this are not made finer: their edges are real. */
const FINE_ENOUGH = 12000

/** Rays start this far above a surface, in metres. */
const LIFT = 0.0003
/** A tooth is covered where the gum lies closer than this to its surface, in metres. */
const GUM_DISTANCE = 0.006
/** The part of a tooth's height that its crown can take up, and how soft its border is. */
const CROWN = [0.33, 0.6]
const CROWN_EDGE = 0.1
/** The gum is higher on one side of a tooth than on the other: the crown reaches under it. */
const UNDER_GUM = 0.08

/** The meshes of an atlas file, in our space: name without its prefix -> shape. */
export async function readAtlas(raw, key) {
  const path = FILES[key]
  const { parts } = await readModel(join(raw, path, `${path.split('/')[1]}.glb`))
  return new Map(
    parts.map(({ name, shape, matrix }) => [name.replace(PREFIX, ''), intoSpace(shape, matrix)]),
  )
}

/** Drops loose pieces that are tiny by themselves and next to the largest piece. */
export function dropCrumbs(shape) {
  const { pieceOf, pieces } = piecesOf(shape)
  if (pieces < 2) return shape
  const low = Array.from({ length: pieces }, () => [Infinity, Infinity, Infinity])
  const high = Array.from({ length: pieces }, () => [-Infinity, -Infinity, -Infinity])
  pieceOf.forEach((piece, v) => {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = shape.positions[v * 3 + axis]
      low[piece][axis] = Math.min(low[piece][axis], value)
      high[piece][axis] = Math.max(high[piece][axis], value)
    }
  })
  const sizes = low.map((corner, piece) =>
    Math.hypot(...corner.map((v, axis) => high[piece][axis] - v)),
  )
  const smallest = Math.min(CRUMB, sizes.reduce((a, b) => Math.max(a, b)) * CRUMB_SHARE)
  return keepTriangles(shape, (i) => sizes[pieceOf[shape.indices[i]]] >= smallest)
}

/** The shape with only the triangles for which `keep(first corner)` is true. */
function keepTriangles(shape, keep) {
  const indices = []
  for (let i = 0; i < shape.indices.length; i += 3) {
    if (keep(i)) indices.push(shape.indices[i], shape.indices[i + 1], shape.indices[i + 2])
  }
  return indices.length === shape.indices.length
    ? shape
    : compact({ ...shape, indices: Uint32Array.from(indices) })
}

/** A shape as a searchable surface for rays. */
function surfaceOf({ positions, indices }) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  // The search tree sorts the triangles, so it gets a list of its own.
  geometry.setIndex(new BufferAttribute(Uint32Array.from(indices), 1))
  return new MeshBVH(geometry)
}

/** Directions spread evenly over a sphere. */
export function directions(count) {
  const turn = Math.PI * (3 - Math.sqrt(5))
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * i + 1) / count
    const r = Math.sqrt(1 - y * y)
    return new Vector3(Math.cos(i * turn) * r, y, Math.sin(i * turn) * r)
  })
}

/**
 * Only what can be seen from outside: a triangle stays when at least one ray from it leaves the
 * body. Joined pieces lose the walls between them this way, and bones their inner shell.
 */
export function onlyOutside(shape, rays = 120) {
  const surface = surfaceOf(shape)
  const { positions: p, indices } = shape
  const sphere = directions(rays)
  const ray = new Ray()
  const middle = new Vector3()
  const normal = new Vector3()
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  const count = indices.length / 3
  const seen = new Uint8Array(count)
  for (let t = 0; t < count; t += 1) {
    a.fromArray(p, indices[t * 3] * 3)
    b.fromArray(p, indices[t * 3 + 1] * 3)
    c.fromArray(p, indices[t * 3 + 2] * 3)
    middle.copy(a).add(b).add(c).divideScalar(3)
    normal.copy(b).sub(a).cross(c.sub(a)).normalize()
    ray.origin.copy(middle).addScaledVector(normal, LIFT)
    seen[t] = sphere.some((direction) => {
      if (direction.dot(normal) <= 0.02) return false
      ray.direction.copy(direction)
      return !surface.raycastFirst(ray, DoubleSide)
    })
      ? 1
      : 0
  }
  return keepTriangles(shape, closeGaps(shape, seen))
}

/** Single hidden triangles among seen ones would leave pinholes: they stay as well. */
function closeGaps(shape, seen) {
  const count = shape.positions.length / 3
  let current = seen
  for (let round = 0; round < 2; round += 1) {
    const touched = new Uint8Array(count)
    shape.indices.forEach((v, i) => {
      if (current[Math.floor(i / 3)]) touched[v] = 1
    })
    current = current.map((value, t) =>
      value || [0, 1, 2].every((k) => touched[shape.indices[t * 3 + k]]) ? 1 : 0,
    )
  }
  return (i) => current[i / 3] === 1
}

/** The mean angle between neighbouring triangles, in radians. */
export function meanBend(shape) {
  const { positions: p, indices } = shape
  const count = p.length / 3
  const faces = new Map()
  let sum = 0
  let edges = 0
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const u = [0, 1, 2].map((axis) => p[b + axis] - p[a + axis])
    const v = [0, 1, 2].map((axis) => p[c + axis] - p[a + axis])
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...face)
    if (!length) continue
    for (let k = 0; k < 3; k += 1) {
      const from = indices[i + k]
      const to = indices[i + ((k + 1) % 3)]
      const key = from < to ? from * count + to : to * count + from
      const other = faces.get(key)
      if (!other) {
        faces.set(key, [face, length])
        continue
      }
      const cosine =
        (face[0] * other[0][0] + face[1] * other[0][1] + face[2] * other[0][2]) /
        (length * other[1])
      sum += Math.acos(Math.min(1, Math.max(-1, cosine)))
      edges += 1
    }
  }
  return edges ? sum / edges : 0
}

/** Makes a faceted shape rounder, at most twice: every old vertex stays where it is. */
export function smoothOut(shape) {
  let current = shape
  for (let round = 0; round < 2; round += 1) {
    if (current.indices.length / 3 > FINE_ENOUGH || meanBend(current) < FACETED) break
    current = roundOff(current)
  }
  return current
}

/** The teeth of one jaw, one shape each, from her right side round to her left. */
export function teethInOrder(jaw) {
  const { pieceOf, pieces } = piecesOf(jaw)
  const { min, max } = bounds(jaw.positions)
  const centre = [(min[0] + max[0]) / 2, min[2]]
  const teeth = Array.from({ length: pieces }, (_, piece) => {
    const tooth = keepTriangles(jaw, (i) => pieceOf[jaw.indices[i]] === piece)
    const box = bounds(tooth.positions)
    const x = (box.min[0] + box.max[0]) / 2 - centre[0]
    const z = (box.min[2] + box.max[2]) / 2 - centre[1]
    return { tooth, turn: Math.atan2(x, z) }
  })
  return teeth.sort((a, b) => a.turn - b.turn).map(({ tooth }) => tooth)
}

/** Marks the enamel of a tooth: its crown, down to the height where the gum begins. */
function markEnamel(tooth, gum, upwards) {
  const surface = surfaceOf(gum)
  const ray = new Ray()
  const count = tooth.positions.length / 3
  const heights = new Float32Array(count)
  const open = new Uint8Array(count)
  for (let v = 0; v < count; v += 1) {
    heights[v] = tooth.positions[v * 3 + 1]
    ray.direction.fromArray(tooth.normals, v * 3)
    ray.origin.fromArray(tooth.positions, v * 3).addScaledVector(ray.direction, -LIFT)
    const hit = surface.raycastFirst(ray, DoubleSide)
    open[v] = hit && hit.distance < GUM_DISTANCE ? 0 : 1
  }
  const share = crownShare(heights, open, upwards)
  tooth.detail ??= openDetail(count)
  share.forEach((value, v) => {
    tooth.detail[v * 4 + 3] = Math.round(value * 255)
  })
}

/**
 * How much each point of a tooth belongs to the crown (0 to 1). The border is the height that
 * parts free and covered points best, within the range that a crown can take up, so a tooth that
 * stands clear of the gum gets a border all the same. `upwards`: a tooth of the lower jaw.
 */
export function crownShare(heights, open, upwards) {
  const low = heights.reduce((a, b) => Math.min(a, b))
  const high = heights.reduce((a, b) => Math.max(a, b))
  // From the biting edge (0) to the tip of the root (1).
  const depth = Array.from(heights, (y) => (upwards ? high - y : y - low) / (high - low || 1))
  let best = { border: 0, right: -1 }
  for (let border = CROWN[0]; border <= CROWN[1]; border += 0.01) {
    const right = depth.filter((d, v) => d < border === (open[v] === 1)).length
    if (right > best.right) best = { border, right }
  }
  const end = best.border + UNDER_GUM
  return depth.map((d) => Math.min(1, Math.max(0, 0.5 + (end - d) / CROWN_EDGE)))
}

/** Detail of a part without marks: fully open light, no special tissue. */
export function openDetail(count) {
  const detail = new Uint8Array(count * 4)
  for (let v = 0; v < count; v += 1) detail.set([255, 255, 0, 0], v * 4)
  return detail
}

/** One surface from the meshes of an entry, with the joint cartilage of bones marked. */
function joinMeshes(entry, meshes) {
  const pieces = entry.nodes.map((node) => {
    const mesh = meshes.get(node)
    if (!mesh) throw new Error(`${entry.id}: no mesh "${node}" in ${entry.file}`)
    return { ...mesh, detail: null, pattern: null }
  })
  const whole = joinShapes(pieces)
  if (!entry.cartilage) return joinCorners({ ...whole, triangleOwner: undefined })
  // Only the patches lie on a joint; the triangles of all meshes keep their order here.
  const welded = weldShape(whole)
  const marked = Array.from(welded.triangleOwner, (owner) =>
    entry.cartilage.includes(entry.nodes[owner]),
  )
  const mask = vertexMask(welded, marked, 3)
  const detail = openDetail(mask.length)
  mask.forEach((value, v) => {
    detail[v * 4 + 2] = value
  })
  return { ...welded, triangleOwner: undefined, detail }
}

/** Joined meshes that several entries take a piece of: worked out once per file. */
const wholes = new WeakMap()

function wholeOf(entry, meshes) {
  if (!entry.split) return dropCrumbs(joinMeshes(entry, meshes))
  if (!wholes.has(meshes)) wholes.set(meshes, new Map())
  const known = wholes.get(meshes)
  const key = entry.nodes.join()
  if (!known.has(key)) known.set(key, dropCrumbs(joinMeshes(entry, meshes)))
  return known.get(key)
}

/** Keeps one of the structures that a mesh holds. */
function pick(entry, whole, meshes) {
  if (entry.split.by === 'arch') {
    const teeth = teethInOrder(whole)
    if (teeth.length !== 14) throw new Error(`${entry.id}: ${teeth.length} teeth in the jaw`)
    const { place } = entry.split
    const tooth = smoothOut(teeth[entry.side === 'left' ? 7 + place : 6 - place])
    markEnamel(tooth, meshes.get(entry.gum), entry.id.startsWith('lower'))
    return tooth
  }
  // Two menisci: the medial one lies nearer to the middle of the body.
  const { pieceOf, pieces } = piecesOf(whole)
  if (pieces !== 2) throw new Error(`${entry.id}: ${pieces} pieces where two are expected`)
  const halves = [0, 1].map((piece) =>
    keepTriangles(whole, (i) => pieceOf[whole.indices[i]] === piece),
  )
  const away = ({ positions }) => {
    const { min, max } = bounds(positions)
    return Math.abs(min[0] + max[0])
  }
  halves.sort((a, b) => away(a) - away(b))
  return halves[entry.split.keep === 'medial' ? 0 : 1]
}

/**
 * The finished surface of an entry of parts.js, without crease light.
 * @param {object} entry
 * @param {Map<string, object>} meshes the meshes of its file, see readAtlas
 * @param {number} error largest change of form in metres when triangles are saved
 */
export function buildPart(entry, meshes, error) {
  const change = entry.fine ? error / 4 : error
  let shape = wholeOf(entry, meshes)
  if (entry.split) shape = pick(entry, shape, meshes)
  shape = faceOutwards(shape)
  if (entry.outer) shape = dropCrumbs(onlyOutside(lighten(shape, change / 2)))
  shape = smoothOut(shape)
  shape.detail ??= openDetail(shape.positions.length / 3)
  if (entry.fat) for (let i = 2; i < shape.detail.length; i += 4) shape.detail[i] = 255
  shape = lighten(shape, change)
  return entry.iris ? irisPattern(shape) : shape
}
