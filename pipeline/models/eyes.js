// What the iris needs: the way around and across it, so that its fibres can be painted (see
// src/viewer/tissues/eye.js), and an outer edge that reaches the white of the eye. And the ring
// between the cornea and the white, whose rim must not stand up from the eyeball.

import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'

function placed(positions, m) {
  return positions.map((_, i) => {
    const [at, axis] = [i - (i % 3), i % 3]
    const [x, y, z] = positions.subarray(at, at + 3)
    return m[axis] * x + m[4 + axis] * y + m[8 + axis] * z + m[12 + axis]
  })
}

/** Middle and largest radius of a round shape as it is seen from the front. */
function round(positions) {
  const low = [Infinity, Infinity]
  const high = [-Infinity, -Infinity]
  for (let i = 0; i < positions.length; i += 1) {
    if (i % 3 === 2) continue
    low[i % 3] = Math.min(low[i % 3], positions[i])
    high[i % 3] = Math.max(high[i % 3], positions[i])
  }
  return {
    middle: low.map((value, axis) => (value + high[axis]) / 2),
    radius: (high[0] - low[0] + high[1] - low[1]) / 4,
  }
}

/**
 * Widens the outer part of an iris that ends before the white of the eye begins. The pupil and
 * the inner half keep their form.
 * @param {{ positions: Float32Array }} shape an iris that faces forwards (+Z), more or less
 * @param {ArrayLike<number>} matrix what puts the shape in its place, column by column
 * @param {number} by how much farther the edge reaches, in metres
 */
export function widenIris(shape, matrix, by) {
  const positions = placed(shape.positions, matrix)
  const { middle, radius } = round(positions)
  const back = new Matrix4().fromArray(matrix).invert()
  const point = new Vector3()
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y] = [positions[i] - middle[0], positions[i + 1] - middle[1]]
    const way = Math.hypot(x, y)
    const share = Math.max(0, (way / radius - 0.5) / 0.5)
    const factor = 1 + (by * share) / (way || 1)
    point.set(middle[0] + x * factor, middle[1] + y * factor, positions[i + 2])
    point.applyMatrix4(back).toArray(positions, i)
  }
  return { ...shape, positions }
}

/**
 * Adds the pattern of an iris: xy the direction around the pupil ((cos + 1) / 2, (sin + 1) / 2),
 * z 0 at the pupil and 65535 at the outer edge.
 * @param {{ positions: Float32Array }} shape an iris that faces forwards (+Z), more or less
 * @param {ArrayLike<number>} [matrix] what puts the shape in its place, column by column
 */
export function irisPattern(shape, matrix) {
  const positions = matrix ? placed(shape.positions, matrix) : shape.positions
  const count = positions.length / 3
  const { middle } = round(positions)
  const way = new Float32Array(count)
  let [inner, outer] = [Infinity, 0]
  for (let v = 0; v < count; v += 1) {
    way[v] = Math.hypot(positions[v * 3] - middle[0], positions[v * 3 + 1] - middle[1])
    inner = Math.min(inner, way[v])
    outer = Math.max(outer, way[v])
  }
  const pattern = new Uint16Array(count * 4)
  for (let v = 0; v < count; v += 1) {
    const far = way[v] || 1
    for (let axis = 0; axis < 2; axis += 1) {
      const turn = (positions[v * 3 + axis] - middle[axis]) / far
      pattern[v * 4 + axis] = Math.round(((turn + 1) / 2) * 65535)
    }
    pattern[v * 4 + 2] = Math.round(((way[v] - inner) / (outer - inner || 1)) * 65535)
  }
  return { ...shape, pattern }
}

/** How deep the rim of the ring ends up in the ball, in metres. */
const RIM_DEPTH = 0.00005

/** The triangles of a hollow ball that face away from its middle: its outer wall. */
function outerWall({ positions, indices }, middle) {
  const corners = [new Vector3(), new Vector3(), new Vector3()]
  const [normal, side] = [new Vector3(), new Vector3()]
  const wall = []
  for (let i = 0; i < indices.length; i += 3) {
    corners.forEach((corner, k) => corner.fromArray(positions, indices[i + k] * 3))
    normal.subVectors(corners[1], corners[0])
    normal.cross(side.subVectors(corners[2], corners[0]))
    if (normal.dot(side.subVectors(corners[0], middle)) > 0) {
      wall.push(indices[i], indices[i + 1], indices[i + 2])
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(wall)
  return new MeshBVH(geometry, { indirect: true })
}

/**
 * Presses the outer rim of a ring into the ball it lies on, so that no dark step shows between
 * them: the corneoscleral junction on the sclera. The inner half of the ring stays as it is.
 * @param {{ positions: Float32Array }} ring in its place, facing forwards (+Z), more or less
 * @param {{ positions: Float32Array, indices: ArrayLike<number> }} ball in its place
 */
export function pressRim(ring, ball) {
  const { middle: front, radius } = round(ring.positions)
  const size = new BufferGeometry()
  size.setAttribute('position', new BufferAttribute(ball.positions, 3))
  size.computeBoundingBox()
  const middle = size.boundingBox.getCenter(new Vector3())
  const wall = outerWall(ball, middle)
  const positions = Float32Array.from(ring.positions)
  const [point, away] = [new Vector3(), new Vector3()]
  const hit = {}
  for (let i = 0; i < positions.length; i += 3) {
    const way = Math.hypot(positions[i] - front[0], positions[i + 1] - front[1]) / radius
    const t = Math.min(1, Math.max(0, (way - 0.8) / 0.16))
    if (!t) continue
    wall.closestPointToPoint(point.fromArray(positions, i), hit)
    away.subVectors(hit.point, middle).normalize()
    const height = away.dot(point) - away.dot(hit.point)
    if (height <= -RIM_DEPTH) continue
    point.addScaledVector(away, (-RIM_DEPTH - height) * t * t * (3 - 2 * t))
    point.toArray(positions, i)
  }
  return { ...ring, positions }
}
