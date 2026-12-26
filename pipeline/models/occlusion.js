// Shading of creases: for every vertex, how much of the open space above it is blocked by the
// surface around it. Worked out once here with many rays and stored in the model, so it costs
// nothing in the browser and works on phones too.
//
// Two values are kept apart, because parts can be hidden or shown alone in the viewer:
//   own: what the part blocks by itself (folds, sockets, grooves). Always true.
//   crowd: what its neighbours block (the gap between two muscles). Only true while the
//     neighbours are drawn; the viewer drops it when parts are hidden or isolated.

import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { BufferAttribute, BufferGeometry, DoubleSide, Ray } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'

const DEFAULTS = {
  rays: 40,
  /** How far away a surface still darkens, in metres. */
  reach: 0.05,
  /** Rays start this far above the surface, so it does not block itself. */
  lift: 0.0004,
  threads: Math.min(5, Math.max(1, availableParallelism() - 2)),
}

const shared = (array) => {
  const copy = new array.constructor(new SharedArrayBuffer(array.length * array.BYTES_PER_ELEMENT))
  copy.set(array)
  return copy
}

/** All parts as one surface in body space, with the first triangle of each part. */
function surroundings(parts) {
  const vertices = parts.reduce((sum, part) => sum + part.shape.positions.length / 3, 0)
  const corners = parts.reduce((sum, part) => sum + part.shape.indices.length, 0)
  const positions = new Float32Array(vertices * 3)
  const indices = new Uint32Array(corners)
  const owner = new Uint32Array(corners / 3)
  let vertex = 0
  let corner = 0
  parts.forEach(({ shape, matrix: m }, part) => {
    const p = shape.positions
    for (let i = 0; i < p.length; i += 3) {
      const at = vertex * 3 + i
      positions[at] = m[0] * p[i] + m[4] * p[i + 1] + m[8] * p[i + 2] + m[12]
      positions[at + 1] = m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13]
      positions[at + 2] = m[2] * p[i] + m[6] * p[i + 1] + m[10] * p[i + 2] + m[14]
    }
    for (let i = 0; i < shape.indices.length; i += 1)
      indices[corner + i] = shape.indices[i] + vertex
    owner.fill(part, corner / 3, (corner + shape.indices.length) / 3)
    vertex += p.length / 3
    corner += shape.indices.length
  })
  return { positions, indices, owner }
}

/**
 * Bakes the crease shading of each part's shape, seen from where the part lies.
 * @param {{ name: string, shape: object, matrix: number[] }[]} targets parts to shade; a shape
 *   used by several parts is shaded once, at the first of them
 * @param {{ shape: object, matrix: number[] }[]} blockers parts that can block the light
 * @param {{ rays?: number, reach?: number, lift?: number, threads?: number, together?: boolean }}
 *   [options] `together` treats all blockers as one part (patches of skin)
 * @returns {Promise<Map<object, { own: Uint8Array, crowd: Uint8Array }>>} by shape, 255 = open
 */
export async function bakeOcclusion(targets, blockers, options = {}) {
  const settings = { ...DEFAULTS, ...options }
  const jobs = []
  const seen = new Set()
  for (const { shape, matrix } of targets) {
    if (seen.has(shape)) continue
    seen.add(shape)
    jobs.push({ shape, matrix, part: blockers.findIndex((blocker) => blocker.shape === shape) })
  }
  const { positions, indices, owner } = surroundings(blockers)
  const scene = {
    positions: shared(positions),
    indices: shared(indices),
    owner: shared(owner),
  }
  // The biggest shapes first, each to the thread with the least to do.
  jobs.sort((a, b) => b.shape.positions.length - a.shape.positions.length)
  const lanes = Array.from({ length: Math.min(settings.threads, jobs.length) }, () => ({
    load: 0,
    jobs: [],
  }))
  for (const job of jobs) {
    const lane = lanes.reduce((least, each) => (each.load < least.load ? each : least))
    lane.load += job.shape.positions.length
    lane.jobs.push(job)
  }

  const results = new Map()
  await Promise.all(
    lanes.map(
      (lane) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(fileURLToPath(import.meta.url), {
            workerData: {
              scene,
              settings,
              jobs: lane.jobs.map(({ shape, matrix, part }) => ({
                positions: shape.positions,
                normals: shape.normals,
                indices: shape.indices,
                matrix,
                part,
              })),
            },
          })
          worker.on('message', ({ index, own, crowd }) => {
            const { shape } = lane.jobs[index]
            results.set(shape, { own: soften(shape, own), crowd: soften(shape, crowd) })
          })
          worker.on('error', reject)
          worker.on('exit', (code) => (code ? reject(new Error(`exit ${code}`)) : resolve()))
        }),
    ),
  )
  return results
}

/**
 * The crease shading of one large closed surface, such as a whole skin, shared out over all
 * threads.
 * @returns {Promise<Uint8Array>} one value per vertex, 255 = open
 */
export async function bakeSurface(shape, options = {}) {
  const threads = options.threads ?? DEFAULTS.threads
  const count = shape.positions.length / 3
  const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const pieces = []
  const size = Math.ceil(count / threads)
  for (let from = 0; from < count; from += size) {
    const to = Math.min(count, from + size)
    pieces.push({
      positions: shape.positions.slice(from * 3, to * 3),
      normals: shape.normals.slice(from * 3, to * 3),
      indices: new Uint32Array(0),
    })
  }
  const light = await bakeOcclusion(
    pieces.map((piece) => ({ shape: piece, matrix })),
    [{ shape, matrix }],
    { ...options, threads },
  )
  const own = new Uint8Array(count)
  pieces.forEach((piece, i) => own.set(light.get(piece).own, i * size))
  return soften(shape, own)
}

/** Evens out the grain left by the limited number of rays, along the edges of the mesh. */
function soften(shape, values, rounds = 2) {
  let current = Float32Array.from(values)
  for (let round = 0; round < rounds; round += 1) {
    const sum = Float32Array.from(current)
    const count = new Float32Array(values.length).fill(1)
    for (let i = 0; i < shape.indices.length; i += 3) {
      for (let c = 0; c < 3; c += 1) {
        const a = shape.indices[i + c]
        const b = shape.indices[i + ((c + 1) % 3)]
        sum[a] += current[b] * 0.5
        sum[b] += current[a] * 0.5
        count[a] += 0.5
        count[b] += 0.5
      }
    }
    current = sum.map((value, i) => value / count[i])
  }
  return Uint8Array.from(current, (value) => Math.round(value))
}

/** Evenly spread directions on the upper half of a ball, more of them straight up. */
function directions(count) {
  const out = []
  for (let i = 0; i < count; i += 1) {
    let radical = 0
    for (let bits = i, half = 0.5; bits; bits >>= 1, half /= 2) if (bits & 1) radical += half
    const radius = Math.sqrt((i + 0.5) / count)
    const turn = 2 * Math.PI * radical
    out.push([radius * Math.cos(turn), radius * Math.sin(turn), Math.sqrt(1 - radius * radius)])
  }
  return out
}

function treeOf(positions, indices) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return new MeshBVH(geometry, { indirect: true, maxLeafTris: 8 })
}

function work() {
  const { scene, settings, jobs } = workerData
  const { rays, reach, lift, together } = settings
  const all = treeOf(scene.positions, scene.indices)
  const hemisphere = directions(rays)
  const ray = new Ray()

  const blocked = (tree, x, y, z, far) => {
    ray.direction.set(x, y, z)
    const hit = tree.raycastFirst(ray, DoubleSide, 0, far)
    if (!hit) return 0
    const near = hit.distance / far
    return 1 - near * near
  }

  jobs.forEach(({ positions, normals, indices, matrix: m, part }, index) => {
    const count = positions.length / 3
    const own = new Uint8Array(count).fill(255)
    const crowd = new Uint8Array(count).fill(255)
    const world = new Float32Array(positions.length)
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]]
      world[i] = m[0] * x + m[4] * y + m[8] * z + m[12]
      world[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
      world[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
    }
    const self = together || part < 0 ? null : treeOf(world, Uint32Array.from(indices))
    for (let v = 0; v < count; v += 1) {
      const i = v * 3
      let nx = m[0] * normals[i] + m[4] * normals[i + 1] + m[8] * normals[i + 2]
      let ny = m[1] * normals[i] + m[5] * normals[i + 1] + m[9] * normals[i + 2]
      let nz = m[2] * normals[i] + m[6] * normals[i + 1] + m[10] * normals[i + 2]
      const length = Math.hypot(nx, ny, nz)
      if (!length) continue
      nx /= length
      ny /= length
      nz /= length
      // Two directions across the surface, turned by a different angle at every vertex.
      const across = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny]
      const size = Math.hypot(...across)
      const [ax, ay, az] = across.map((c) => c / size)
      const [bx, by, bz] = [ny * az - nz * ay, nz * ax - nx * az, nx * ay - ny * ax]
      const spin = ((v * 0.754877666) % 1) * 2 * Math.PI
      const [cos, sin] = [Math.cos(spin), Math.sin(spin)]
      ray.origin.set(world[i] + nx * lift, world[i + 1] + ny * lift, world[i + 2] + nz * lift)
      let bySelf = 0
      let byAll = 0
      for (const [u, w, up] of hemisphere) {
        const s = u * cos - w * sin
        const t = u * sin + w * cos
        const dx = ax * s + bx * t + nx * up
        const dy = ay * s + by * t + ny * up
        const dz = az * s + bz * t + nz * up
        const total = blocked(all, dx, dy, dz, reach)
        byAll += total
        if (self && total) bySelf += blocked(self, dx, dy, dz, reach)
      }
      const openAll = 1 - byAll / rays
      const openSelf = self ? 1 - bySelf / rays : openAll
      own[v] = Math.round(255 * openSelf)
      crowd[v] = self ? Math.round(255 * Math.min(1, openAll / Math.max(openSelf, 0.02))) : 255
    }
    parentPort.postMessage({ index, own, crowd })
  })
}

if (!isMainThread && workerData?.scene) work()

/** Writes the two crease values into a shape's detail, leaving the other two as they are. */
export function setOcclusion(shape, { own, crowd }) {
  shape.detail ??= new Uint8Array(own.length * 4)
  for (let v = 0; v < own.length; v += 1) {
    shape.detail[v * 4] = own[v]
    shape.detail[v * 4 + 1] = crowd[v]
  }
}
