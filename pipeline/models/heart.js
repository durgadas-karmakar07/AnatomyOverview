// The fat of the heart. It fills the grooves on the outside: the borders between two chambers
// and the ways of the coronary vessels. Worked out from the forms themselves, so it lies in the
// right place on both bodies.

import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'
import { moveShape } from './mesh.js'

/** The four chambers, whose outside carries the fat. */
export const CHAMBER = /^(left|right)-(atrium|ventricle)$/
const VESSEL =
  /^(?!septal-).*(coronary-(artery|sinus)|anterior-interventricular-artery|cardiac-vein|circumflex-artery(-of-heart)?|left-ventricular-branch)$/

/** Fat is thickest up to `near` metres from a border or a vessel and ends at `far`. */
const BORDER = { near: 0.001, far: 0.008, most: 1 }
const ALONG_VESSEL = { near: 0.0005, far: 0.0045, most: 0.7 }

const surface = (shapes) => {
  const corners = shapes.reduce((sum, { indices }) => sum + indices.length, 0)
  const positions = new Float32Array(corners * 3)
  let at = 0
  for (const { positions: p, indices } of shapes) {
    for (const v of indices) {
      positions.set(p.subarray(v * 3, v * 3 + 3), at)
      at += 3
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  return new MeshBVH(geometry)
}

const amount = (distance, { near, far, most }) => {
  const t = Math.min(1, Math.max(0, (far - distance) / (far - near)))
  return most * t * t * (3 - 2 * t)
}

/**
 * Marks the fat on the chambers among the parts, as the third number of their detail.
 * @param {{ id: string, shape: object, matrix: number[] }[]} parts of the cardiovascular system
 * @returns {number} chambers painted
 */
export function heartFat(parts) {
  const placed = parts
    .filter(({ id }) => CHAMBER.test(id) || VESSEL.test(id))
    .map(({ id, shape, matrix }) => ({ id, shape, there: moveShape(shape, matrix) }))
  const chambers = placed.filter(({ id }) => CHAMBER.test(id))
  if (chambers.length < 2) return 0
  const vessels = placed.filter(({ id }) => !CHAMBER.test(id)).map(({ there }) => there)
  const near = vessels.length ? surface(vessels) : null
  const point = new Vector3()

  for (const chamber of chambers) {
    const others = surface(chambers.filter((other) => other !== chamber).map(({ there }) => there))
    const { positions: p, normals: n } = chamber.there
    const count = p.length / 3
    const middle = [0, 1, 2].map((axis) => {
      let sum = 0
      for (let i = axis; i < p.length; i += 3) sum += p[i]
      return sum / count
    })
    for (let v = 0; v < count; v += 1) {
      point.fromArray(p, v * 3)
      // The wall towards the blood has no fat.
      const outwards = [0, 1, 2].reduce(
        (sum, axis) => sum + n[v * 3 + axis] * (p[v * 3 + axis] - middle[axis]),
        0,
      )
      if (outwards <= 0) continue
      const border = others.closestPointToPoint(point, {}, 0, BORDER.far)
      const vessel = near?.closestPointToPoint(point, {}, 0, ALONG_VESSEL.far)
      const fat = Math.max(
        border ? amount(border.distance, BORDER) : 0,
        vessel ? amount(vessel.distance, ALONG_VESSEL) : 0,
      )
      chamber.shape.detail[v * 4 + 2] = Math.round(fat * 255)
    }
  }
  return chambers.length
}
