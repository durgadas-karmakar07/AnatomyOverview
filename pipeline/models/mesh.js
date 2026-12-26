// Mesh tools shared by the model scripts: reading and writing .glb files as plain arrays,
// joining split corners, smooth normals, finer meshes, and lighter ones for phones.
//
// A "shape" is one mesh: { positions, normals, indices, detail, pattern }.
//   positions, normals: Float32Array, three numbers per vertex, in metres.
//   indices: Uint32Array, three per triangle.
//   detail: Uint8Array or null, four numbers per vertex (0 to 255). What they mean depends on
//     the tissue; see surface.js in the viewer. The first two are always light in creases:
//     what the part shades by itself, and what its neighbours add.
//   pattern: Uint16Array or null, four numbers per vertex (0 to 65535): a coordinate that
//     runs along muscle fibres, hair or skin ridges.
// A "part" is a named copy of a shape: { name, shape, matrix }, the matrix in column order.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { Accessor, Document, Logger, NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRDracoMeshCompression,
  KHRMeshQuantization,
} from '@gltf-transform/extensions'
import { quantize, reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** Points closer than this (in metres) are the same point. */
const SAME_POINT = 1e-5

let io = null

async function reader() {
  if (!io) {
    await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
    io = new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRDracoMeshCompression])
      .registerDependencies({
        'meshopt.decoder': MeshoptDecoder,
        'meshopt.encoder': MeshoptEncoder,
      })
  }
  return io
}

/** The numbers of an accessor as plain floats, whatever they are stored as. */
function floats(accessor) {
  const size = accessor.getElementSize()
  const out = new Float32Array(accessor.getCount() * size)
  const element = []
  for (let i = 0; i < accessor.getCount(); i += 1) {
    accessor.getElement(i, element)
    for (let c = 0; c < size; c += 1) out[i * size + c] = element[c]
  }
  return out
}

/**
 * Reads a .glb. Parts that share a mesh in the file (left and right copies) share one shape
 * here too, so work done on a shape reaches every copy.
 * @returns {Promise<{ shapes: object[], parts: { name: string, shape: object, matrix: number[] }[] }>}
 */
export async function readModel(file) {
  const document = await (await reader()).read(file)
  const shapes = new Map()
  const parts = []
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    if (!shapes.has(mesh)) shapes.set(mesh, meshToShape(mesh))
    const shape = shapes.get(mesh)
    if (shape) parts.push({ name: node.getName(), shape, matrix: [...node.getWorldMatrix()] })
  }
  return { shapes: [...new Set(parts.map((part) => part.shape))], parts }
}

function meshToShape(mesh) {
  const pieces = []
  for (const primitive of mesh.listPrimitives()) {
    const position = primitive.getAttribute('POSITION')
    if (primitive.getMode() !== 4 || !position) continue
    const count = position.getCount()
    const index = primitive.getIndices()
    pieces.push({
      positions: floats(position),
      normals: primitive.getAttribute('NORMAL')
        ? floats(primitive.getAttribute('NORMAL'))
        : new Float32Array(count * 3),
      indices: index
        ? Uint32Array.from(index.getArray())
        : Uint32Array.from({ length: count }, (_, i) => i),
      detail: rawBytes(primitive.getAttribute('_DETAIL'), Uint8Array),
      pattern: rawBytes(primitive.getAttribute('_PATTERN'), Uint16Array),
      material: primitive.getMaterial()?.getName() ?? '',
    })
  }
  return pieces.length ? joinShapes(pieces) : null
}

const rawBytes = (accessor, Type) => (accessor ? Type.from(accessor.getArray()) : null)

/** Joins shapes into one. `triangleOwner` says which of them each triangle came from. */
export function joinShapes(shapes) {
  const vertices = shapes.reduce((sum, shape) => sum + shape.positions.length / 3, 0)
  const corners = shapes.reduce((sum, shape) => sum + shape.indices.length, 0)
  const out = {
    positions: new Float32Array(vertices * 3),
    normals: new Float32Array(vertices * 3),
    indices: new Uint32Array(corners),
    detail: shapes.every((shape) => shape.detail) ? new Uint8Array(vertices * 4) : null,
    pattern: shapes.every((shape) => shape.pattern) ? new Uint16Array(vertices * 4) : null,
    triangleOwner: new Uint16Array(corners / 3),
  }
  let vertex = 0
  let corner = 0
  shapes.forEach((shape, owner) => {
    out.positions.set(shape.positions, vertex * 3)
    out.normals.set(shape.normals, vertex * 3)
    if (out.detail) out.detail.set(shape.detail, vertex * 4)
    if (out.pattern) out.pattern.set(shape.pattern, vertex * 4)
    for (let i = 0; i < shape.indices.length; i += 1) {
      out.indices[corner + i] = shape.indices[i] + vertex
    }
    out.triangleOwner.fill(owner, corner / 3, (corner + shape.indices.length) / 3)
    vertex += shape.positions.length / 3
    corner += shape.indices.length
  })
  return out
}

/** Whether a matrix mirrors (left parts are mirrored copies of right parts). */
export function mirrors(m) {
  return (
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
      m[4] * (m[1] * m[10] - m[2] * m[9]) +
      m[8] * (m[1] * m[6] - m[2] * m[5]) <
    0
  )
}

/** A copy of a shape moved by a matrix, its triangles turned round again if it mirrors. */
export function moveShape(shape, m) {
  const positions = new Float32Array(shape.positions.length)
  const normals = new Float32Array(shape.normals.length)
  // Normals follow the cofactor matrix, which stays right under uneven scaling. Like the matrix
  // itself it is written column by column.
  const n = [
    m[5] * m[10] - m[6] * m[9],
    m[6] * m[8] - m[4] * m[10],
    m[4] * m[9] - m[5] * m[8],
    m[2] * m[9] - m[1] * m[10],
    m[0] * m[10] - m[2] * m[8],
    m[1] * m[8] - m[0] * m[9],
    m[1] * m[6] - m[2] * m[5],
    m[2] * m[4] - m[0] * m[6],
    m[0] * m[5] - m[1] * m[4],
  ]
  const flip = mirrors(m) ? -1 : 1
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]]
    positions[i] = m[0] * x + m[4] * y + m[8] * z + m[12]
    positions[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
    positions[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
    const [a, b, c] = [shape.normals[i], shape.normals[i + 1], shape.normals[i + 2]]
    const nx = (n[0] * a + n[3] * b + n[6] * c) * flip
    const ny = (n[1] * a + n[4] * b + n[7] * c) * flip
    const nz = (n[2] * a + n[5] * b + n[8] * c) * flip
    const length = Math.hypot(nx, ny, nz) || 1
    normals[i] = nx / length
    normals[i + 1] = ny / length
    normals[i + 2] = nz / length
  }
  const indices = Uint32Array.from(shape.indices)
  if (flip < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1]
      indices[i + 1] = indices[i + 2]
      indices[i + 2] = swap
    }
  }
  return { ...shape, positions, normals, indices }
}

/** Smallest and largest corner of a list of positions. */
export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i += 1) {
    const axis = i % 3
    if (positions[i] < min[axis]) min[axis] = positions[i]
    if (positions[i] > max[axis]) max[axis] = positions[i]
  }
  return { min, max }
}

/**
 * Finds vertices that lie on the same point. Exported meshes split a point into several
 * vertices wherever normals differ, which breaks anything that walks over the surface.
 * @returns {{ pointOf: Uint32Array, points: Float32Array }} the point of each vertex
 */
export function weldPoints(positions, tolerance = SAME_POINT) {
  const pointOf = new Uint32Array(positions.length / 3)
  const points = []
  const cells = new Map()
  const cell = tolerance * 4
  for (let v = 0; v < pointOf.length; v += 1) {
    const [x, y, z] = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
    const [i, j, k] = [Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)]
    let found = -1
    // A point just across a cell border counts too, so the neighbouring cells it could
    // reach are looked at as well.
    for (let dx = near(x, i, cell, tolerance, -1); dx <= near(x, i, cell, tolerance, 1); dx += 1) {
      for (
        let dy = near(y, j, cell, tolerance, -1);
        dy <= near(y, j, cell, tolerance, 1);
        dy += 1
      ) {
        for (
          let dz = near(z, k, cell, tolerance, -1);
          dz <= near(z, k, cell, tolerance, 1);
          dz += 1
        ) {
          for (const p of cells.get(`${i + dx},${j + dy},${k + dz}`) ?? []) {
            if (
              found < 0 &&
              Math.hypot(points[p * 3] - x, points[p * 3 + 1] - y, points[p * 3 + 2] - z) <
                tolerance
            ) {
              found = p
            }
          }
        }
      }
    }
    if (found < 0) {
      found = points.length / 3
      points.push(x, y, z)
      const key = `${i},${j},${k}`
      if (cells.has(key)) cells.get(key).push(found)
      else cells.set(key, [found])
    }
    pointOf[v] = found
  }
  return { pointOf, points: Float32Array.from(points) }
}

function near(value, index, cell, tolerance, side) {
  const inside = value - index * cell
  if (side < 0) return inside < tolerance ? -1 : 0
  return cell - inside < tolerance ? 1 : 0
}

/** The shape with one vertex per point and no broken triangles. Loses detail and pattern. */
export function weldShape(shape, tolerance = SAME_POINT) {
  const { pointOf, points } = weldPoints(shape.positions, tolerance)
  const indices = []
  const triangleOwner = shape.triangleOwner ? [] : null
  for (let i = 0; i < shape.indices.length; i += 3) {
    const [a, b, c] = [
      pointOf[shape.indices[i]],
      pointOf[shape.indices[i + 1]],
      pointOf[shape.indices[i + 2]],
    ]
    if (a === b || b === c || a === c) continue
    indices.push(a, b, c)
    triangleOwner?.push(shape.triangleOwner[i / 3])
  }
  const welded = {
    positions: points,
    normals: new Float32Array(points.length),
    indices: Uint32Array.from(indices),
    detail: null,
    pattern: null,
  }
  if (triangleOwner) welded.triangleOwner = Uint16Array.from(triangleOwner)
  welded.normals = smoothNormals(welded.positions, welded.indices)
  return welded
}

/** Normals that blend over the whole surface, each triangle weighted by its corner angle. */
export function smoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length)
  const corner = [0, 0, 0]
  for (let i = 0; i < indices.length; i += 3) {
    const t = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const edge = (p, q) => [
      positions[q] - positions[p],
      positions[q + 1] - positions[p + 1],
      positions[q + 2] - positions[p + 2],
    ]
    const ab = edge(t[0], t[1])
    const bc = edge(t[1], t[2])
    const ca = edge(t[2], t[0])
    const face = [
      ab[1] * -ca[2] + ab[2] * ca[1],
      ab[2] * -ca[0] + ab[0] * ca[2],
      ab[0] * -ca[1] + ab[1] * ca[0],
    ]
    const size = Math.hypot(...face)
    if (size === 0) continue
    corner[0] = angle(ab, ca)
    corner[1] = angle(bc, ab)
    corner[2] = angle(ca, bc)
    for (let c = 0; c < 3; c += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        normals[t[c] + axis] += (face[axis] / size) * corner[c]
      }
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    normals[i] /= length
    normals[i + 1] /= length
    normals[i + 2] /= length
  }
  return normals
}

/** The angle at a corner, from the edge leaving it and the edge arriving at it. */
function angle(leaving, arriving) {
  const dot = -(leaving[0] * arriving[0] + leaving[1] * arriving[1] + leaving[2] * arriving[2])
  const lengths = Math.hypot(...leaving) * Math.hypot(...arriving) || 1
  return Math.acos(Math.min(1, Math.max(-1, dot / lengths)))
}

/**
 * One round of Loop subdivision: four triangles for each one, on a rounder surface. Works on
 * welded shapes and keeps `triangleOwner`. Open edges stay where they are.
 */
export function subdivide(shape) {
  const { positions, indices, triangleOwner } = shape
  const points = positions.length / 3
  const edges = new Map()
  const edgeOf = new Uint32Array(indices.length)
  const ends = []
  const opposite = []
  for (let i = 0; i < indices.length; i += 3) {
    for (let c = 0; c < 3; c += 1) {
      const a = indices[i + c]
      const b = indices[i + ((c + 1) % 3)]
      const key = a < b ? a * points + b : b * points + a
      let edge = edges.get(key)
      if (edge === undefined) {
        edge = ends.length / 2
        edges.set(key, edge)
        ends.push(a, b)
        opposite.push([])
      }
      opposite[edge].push(indices[i + ((c + 2) % 3)])
      edgeOf[i + c] = edge
    }
  }

  const out = new Float32Array((points + opposite.length) * 3)
  const around = new Float64Array(points * 3)
  const degree = new Uint16Array(points)
  const rim = new Float64Array(points * 3)
  const rimCount = new Uint8Array(points)
  for (let e = 0; e < opposite.length; e += 1) {
    const [a, b] = [ends[e * 2], ends[e * 2 + 1]]
    const open = opposite[e].length !== 2
    degree[a] += 1
    degree[b] += 1
    if (open) {
      rimCount[a] += 1
      rimCount[b] += 1
    }
    for (let axis = 0; axis < 3; axis += 1) {
      const [pa, pb] = [positions[a * 3 + axis], positions[b * 3 + axis]]
      around[a * 3 + axis] += pb
      around[b * 3 + axis] += pa
      if (open) {
        rim[a * 3 + axis] += pb
        rim[b * 3 + axis] += pa
      }
      out[(points + e) * 3 + axis] = open
        ? (pa + pb) / 2
        : (3 * (pa + pb) +
            positions[opposite[e][0] * 3 + axis] +
            positions[opposite[e][1] * 3 + axis]) /
          8
    }
  }
  for (let v = 0; v < points; v += 1) {
    const n = degree[v]
    const beta = n === 3 ? 3 / 16 : 3 / (8 * n)
    for (let axis = 0; axis < 3; axis += 1) {
      const at = v * 3 + axis
      if (rimCount[v] === 2) out[at] = positions[at] * 0.75 + rim[at] / 8
      else if (rimCount[v] || !n) out[at] = positions[at]
      else out[at] = positions[at] * (1 - n * beta) + around[at] * beta
    }
  }

  const finer = new Uint32Array(indices.length * 4)
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    const [ab, bc, ca] = [points + edgeOf[i], points + edgeOf[i + 1], points + edgeOf[i + 2]]
    finer.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], i * 4)
  }
  const result = {
    positions: out,
    normals: smoothNormals(out, finer),
    indices: finer,
    detail: null,
    pattern: null,
  }
  if (triangleOwner) {
    result.triangleOwner = new Uint16Array(finer.length / 3)
    triangleOwner.forEach((owner, t) => result.triangleOwner.fill(owner, t * 4, t * 4 + 4))
  }
  return result
}

/** Splits a joined shape into one shape per owner; borders keep the shared normals. */
export function splitByOwner(shape, owners) {
  const lists = Array.from({ length: owners }, () => [])
  shape.triangleOwner.forEach((owner, t) => lists[owner].push(t))
  return lists.map((triangles) => {
    const indices = new Uint32Array(triangles.length * 3)
    triangles.forEach((t, i) => {
      for (let c = 0; c < 3; c += 1) indices[i * 3 + c] = shape.indices[t * 3 + c]
    })
    return compact({ ...shape, indices, triangleOwner: undefined })
  })
}

/** Two typed arrays in one, of the kind of the first. */
export function append(a, b) {
  const out = new a.constructor(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** Drops vertices that no triangle uses. */
export function compact(shape) {
  const next = new Int32Array(shape.positions.length / 3).fill(-1)
  const kept = []
  const indices = shape.indices.map((v) => {
    if (next[v] < 0) {
      next[v] = kept.length
      kept.push(v)
    }
    return next[v]
  })
  const pick = (array, size) => {
    if (!array) return null
    const out = new array.constructor(kept.length * size)
    kept.forEach((v, i) => {
      for (let c = 0; c < size; c += 1) out[i * size + c] = array[v * size + c]
    })
    return out
  }
  return {
    positions: pick(shape.positions, 3),
    normals: pick(shape.normals, 3),
    indices,
    detail: pick(shape.detail, 4),
    pattern: pick(shape.pattern, 4),
  }
}

/** Joins vertices that agree in everything, so neighbouring triangles share them. */
export function shareVertices(shape) {
  const count = shape.positions.length / 3
  const seen = new Map()
  const same = new Uint32Array(count)
  for (let v = 0; v < count; v += 1) {
    const key = [
      ...[0, 1, 2].map((c) => Math.round(shape.positions[v * 3 + c] * 1e6)),
      ...[0, 1, 2].map((c) => Math.round(shape.normals[v * 3 + c] * 200)),
      ...(shape.detail?.subarray(v * 4, v * 4 + 4) ?? []),
      ...(shape.pattern?.subarray(v * 4, v * 4 + 4) ?? []),
    ].join()
    if (!seen.has(key)) seen.set(key, v)
    same[v] = seen.get(key)
  }
  return compact({ ...shape, indices: shape.indices.map((v) => same[v]) })
}

/**
 * A lighter copy of a shape. `ratio` is the share of triangles to aim for and `error` the
 * largest change of form allowed, relative to the size of the shape. Normals and the crease
 * shading count as form too, so shaded edges survive. `locked` vertices do not move.
 */
export function simplifyShape(shape, { ratio, error, locked = null, metres = false }) {
  const count = shape.positions.length / 3
  const attributes = new Float32Array(count * 5)
  for (let v = 0; v < count; v += 1) {
    attributes.set(shape.normals.subarray(v * 3, v * 3 + 3), v * 5)
    attributes[v * 5 + 3] = (shape.detail?.[v * 4] ?? 255) / 255
    attributes[v * 5 + 4] = (shape.detail?.[v * 4 + 2] ?? 0) / 255
  }
  let weights = [0.35, 0.35, 0.35, 0.25, 0.25]
  if (metres) {
    // Weights count against the size of the shape. In metres, a normal that is off by one tenth
    // is as bad as a surface that is off by a tenth of a millimetre, whatever the size.
    const { min, max } = bounds(shape.positions)
    const size = Math.max(...max.map((value, axis) => value - min[axis]))
    weights = [0.001, 0.001, 0.001, 0.0007, 0.0007].map((weight) => weight / size)
  }
  const target = Math.floor((shape.indices.length * ratio) / 3) * 3
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    shape.indices,
    shape.positions,
    3,
    attributes,
    5,
    weights,
    locked,
    target,
    error,
    metres ? ['LockBorder', 'ErrorAbsolute'] : [],
  )
  if (!indices.length) return shape
  return compact({ ...shape, indices })
}

/**
 * Writes parts to a compressed .glb. Every part stays a separate, named node, and parts that
 * share a shape share its mesh in the file.
 * @returns {Promise<{ bytes: number, triangles: number }>} file size and triangles drawn
 */
export async function writeModel(file, parts, options = {}) {
  // Parts that share a border (the regions of the skin) need one common grid, or hairline gaps
  // open between them where each part rounds its points in its own way.
  const { oneGrid = false, positionBits = oneGrid ? 16 : 14, normalBits = 10 } = options
  await reader()
  const document = new Document().setLogger(new Logger(Logger.Verbosity.WARN))
  document.createBuffer()
  const buffer = document.getRoot().listBuffers()[0]
  const scene = document.createScene()
  const meshes = new Map()
  const accessor = (array, type, normalized = false) =>
    document
      .createAccessor()
      .setArray(array)
      .setType(type)
      .setNormalized(normalized)
      .setBuffer(buffer)

  let triangles = 0
  for (const { name, shape, matrix = IDENTITY } of parts) {
    if (!meshes.has(shape)) {
      const primitive = document
        .createPrimitive()
        .setIndices(accessor(Uint32Array.from(shape.indices), Accessor.Type.SCALAR))
        .setAttribute('POSITION', accessor(Float32Array.from(shape.positions), Accessor.Type.VEC3))
        .setAttribute('NORMAL', accessor(Float32Array.from(shape.normals), Accessor.Type.VEC3))
      if (shape.detail) {
        primitive.setAttribute('_DETAIL', accessor(shape.detail.slice(), Accessor.Type.VEC4, true))
      }
      if (shape.pattern) {
        primitive.setAttribute(
          '_PATTERN',
          accessor(shape.pattern.slice(), Accessor.Type.VEC4, true),
        )
      }
      meshes.set(shape, document.createMesh(name).addPrimitive(primitive))
    }
    scene.addChild(document.createNode(name).setMesh(meshes.get(shape)).setMatrix(matrix))
    triangles += shape.indices.length / 3
  }

  await document.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({
      pattern: /^(POSITION|NORMAL)$/,
      quantizePosition: positionBits,
      quantizeNormal: normalBits,
      quantizationVolume: oneGrid ? 'scene' : 'mesh',
    }),
  )
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  const bytes = await (await reader()).writeBinary(document)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, bytes)
  return { bytes: bytes.length, triangles }
}
