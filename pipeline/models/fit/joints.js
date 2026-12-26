// Finds the centres of joints from bone meshes.

import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'

/** A search tree over a shape, for finding the nearest point on its surface. */
export function surfaceTree(shape) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(shape.positions), 3))
  geometry.setIndex(new BufferAttribute(Uint32Array.from(shape.indices), 1))
  return new MeshBVH(geometry, { indirect: true, maxLeafTris: 6 })
}

export const pointOf = (positions, index) => [
  positions[index * 3],
  positions[index * 3 + 1],
  positions[index * 3 + 2],
]

export const distanceOf = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** The middle of the gap between two bones: where their surfaces come closest. */
export function contactCenter(a, b, slack = 0.003) {
  const tree = surfaceTree(b)
  const probe = new Vector3()
  const hit = { point: new Vector3() }
  const pairs = []
  let nearest = Infinity
  for (let v = 0; v < a.positions.length / 3; v += 1) {
    probe.fromArray(a.positions, v * 3)
    tree.closestPointToPoint(probe, hit)
    nearest = Math.min(nearest, hit.distance)
    pairs.push([
      hit.distance,
      (probe.x + hit.point.x) / 2,
      (probe.y + hit.point.y) / 2,
      (probe.z + hit.point.z) / 2,
    ])
  }
  const close = pairs.filter(([distance]) => distance <= nearest + slack)
  return [1, 2, 3].map((axis) => close.reduce((sum, pair) => sum + pair[axis], 0) / close.length)
}

/** The ball that fits a set of points best (least squares). */
export function ballThrough(points) {
  // Solves x² + y² + z² = 2ax + 2by + 2cz + d for a, b, c, d.
  const m = Array.from({ length: 4 }, () => new Float64Array(5))
  for (const [x, y, z] of points) {
    const row = [2 * x, 2 * y, 2 * z, 1]
    const right = x * x + y * y + z * z
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) m[i][j] += row[i] * row[j]
      m[i][4] += row[i] * right
    }
  }
  for (let i = 0; i < 4; i += 1) {
    let pivot = i
    for (let r = i + 1; r < 4; r += 1) if (Math.abs(m[r][i]) > Math.abs(m[pivot][i])) pivot = r
    ;[m[i], m[pivot]] = [m[pivot], m[i]]
    for (let r = 0; r < 4; r += 1) {
      if (r === i) continue
      const factor = m[r][i] / m[i][i]
      for (let c = i; c < 5; c += 1) m[r][c] -= factor * m[i][c]
    }
  }
  const [a, b, c, d] = m.map((row, i) => row[4] / row[i])
  return { center: [a, b, c], radius: Math.sqrt(d + a * a + b * b + c * c) }
}

/**
 * The ball at the end of a bone (head of the femur or humerus): starts from the point that
 * sticks out farthest in a direction and keeps the points that lie on one ball with it.
 */
export function ballAtEnd(shape, direction, radius) {
  let far = -Infinity
  let tip = 0
  for (let v = 0; v < shape.positions.length / 3; v += 1) {
    const p = pointOf(shape.positions, v)
    const reach = p[0] * direction[0] + p[1] * direction[1] + p[2] * direction[2]
    if (reach > far) {
      far = reach
      tip = v
    }
  }
  const length = Math.hypot(...direction)
  let ball = {
    center: pointOf(shape.positions, tip).map((c, axis) => c - (direction[axis] / length) * radius),
    radius,
  }
  for (let round = 0; round < 12; round += 1) {
    const near = []
    for (let v = 0; v < shape.positions.length / 3; v += 1) {
      const p = pointOf(shape.positions, v)
      if (Math.abs(distanceOf(p, ball.center) - ball.radius) < 0.0025) near.push(p)
    }
    if (near.length < 20) break
    ball = ballThrough(near)
  }
  return ball
}
