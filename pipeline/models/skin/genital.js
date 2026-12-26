// The man's urogenital region keeps the form of the original model: the clean mesh has a plain
// surface there, and the organs below it would stick out.

import { joinShapes, moveShape, smoothNormals, subdivide, weldShape } from '../mesh.js'
import { Vector3 } from 'three'
import { surfaceTree } from '../fit/joints.js'
import { surfaceDistance, surfaceGraph } from './landmarks.js'

const ramp = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * @param {{ name: string, shape: object, matrix: number[] }[]} patches of the original skin
 * @param {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array }} skin
 * @param {number} level how often the patch is made finer
 * @returns {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array,
 *   depth: Float32Array }} the patch, its border laid onto the skin; depth is 0 at the border
 *   and 1 inside
 */
export function urogenitalPatch(patches, skin, level) {
  const own = patches.filter((part) => /^Urogenital region/.test(part.name))
  let shape = weldShape(joinShapes(own.map((part) => moveShape(part.shape, part.matrix))), 1e-4)
  for (let i = 0; i < level; i += 1) shape = subdivide(shape)
  const { positions, indices } = shape
  const normals = smoothNormals(positions, indices)

  const sides = new Map()
  const count = positions.length / 3
  for (let i = 0; i < indices.length; i += 3) {
    for (let c = 0; c < 3; c += 1) {
      const [a, b] = [indices[i + c], indices[i + ((c + 1) % 3)]]
      const key = Math.min(a, b) * count + Math.max(a, b)
      sides.set(key, (sides.get(key) ?? 0) + 1)
    }
  }
  const border = new Set()
  for (const [key, faces] of sides) {
    if (faces === 1) border.add(Math.floor(key / count)).add(key % count)
  }
  const way = surfaceDistance(surfaceGraph(positions, indices), [...border], 0.02)
  const tree = surfaceTree(skin)
  const probe = new Vector3()
  const hit = { point: new Vector3() }
  const depth = new Float32Array(count)
  for (let v = 0; v < count; v += 1) {
    const share = ramp(Math.min(0.02, way[v]), 0, 0.008)
    depth[v] = share
    if (share === 1) continue
    probe.fromArray(positions, v * 3)
    tree.closestPointToPoint(probe, hit)
    const corner = skin.indices[hit.faceIndex * 3] * 3
    for (let axis = 0; axis < 3; axis += 1) {
      const on = hit.point.getComponent(axis)
      positions[v * 3 + axis] = on + (positions[v * 3 + axis] - on) * share
      const flat = skin.normals[corner + axis]
      normals[v * 3 + axis] = flat + (normals[v * 3 + axis] - flat) * share
    }
  }
  return { positions, normals, indices, depth }
}
