// The surface points of the loaded body, for modules that work on plain numbers.
import { Vector3 } from 'three'
import { Roads } from './diseaseRoutes.js'

/** Points read of one part at most: enough for the thinnest tube. */
const MOST_POINTS = 2600

const read = new WeakMap()

/** The surface points of a mesh in the space of the body, three numbers each. */
export function pointsOfMesh(mesh, most = MOST_POINTS) {
  const { position } = mesh.geometry.attributes
  const stride = Math.max(1, Math.ceil(position.count / most))
  const points = new Float32Array(Math.ceil(position.count / stride) * 3)
  const place = new Vector3()
  for (let i = 0, at = 0; i < position.count; i += stride, at += 3) {
    place.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(points, at)
  }
  return points
}

function keptPoints(mesh) {
  if (!read.has(mesh)) read.set(mesh, pointsOfMesh(mesh))
  return read.get(mesh)
}

/** What the pure modules ask of the loaded body. */
export function geometryOf(body, index, parts) {
  const lists = new Map()
  return {
    body,
    partsIn(id) {
      if (index.byId.get(id)?.mesh) return index.partsUnder(id).filter((part) => parts.has(part))
      return index.byId.has(id) ? index.ownParts(id).filter((part) => parts.has(part)) : []
    },
    points(id) {
      if (!lists.has(id)) {
        const meshes = (parts.get(id)?.meshes ?? []).map(keptPoints)
        const all = new Float32Array(meshes.reduce((sum, { length }) => sum + length, 0))
        let at = 0
        for (const points of meshes) {
          all.set(points, at)
          at += points.length
        }
        lists.set(id, all)
      }
      return lists.get(id)
    },
  }
}

const roadsOf = new WeakMap()

/** The ways through the loaded body, kept as long as its parts are. */
export function roadsFor({ body, index, parts }) {
  if (!roadsOf.has(parts)) roadsOf.set(parts, new Roads(geometryOf(body, index, parts)))
  return roadsOf.get(parts)
}
