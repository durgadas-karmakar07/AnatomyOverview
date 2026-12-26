import { describe, expect, it } from 'vitest'
import { heartFat } from '../pipeline/models/heart.js'
import { IDENTITY, moveShape, smoothNormals } from '../pipeline/models/mesh.js'

/** A ball with a place for the fat mask in its detail. */
function ball(center, radius, steps = 24) {
  const positions = []
  const indices = []
  for (let i = 0; i <= steps; i += 1) {
    for (let j = 0; j < steps; j += 1) {
      const [a, b] = [(i / steps) * Math.PI, (j / steps) * Math.PI * 2]
      const way = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]
      positions.push(...way.map((value, axis) => center[axis] + value * radius))
      if (i === steps) continue
      const [p, q] = [i * steps + j, i * steps + ((j + 1) % steps)]
      indices.push(p, q, p + steps, q, q + steps, p + steps)
    }
  }
  const shape = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
  shape.normals = smoothNormals(shape.positions, shape.indices)
  shape.detail = new Uint8Array((positions.length / 3) * 4).fill(255)
  for (let i = 2; i < shape.detail.length; i += 4) shape.detail[i] = 0
  return shape
}

const fatAt = ({ positions: p, detail }, test) =>
  Array.from({ length: p.length / 3 }, (_, v) => v)
    .filter((v) => test(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]))
    .map((v) => detail[v * 4 + 2])

describe('moving a shape', () => {
  it('turns the normals the same way as the places', () => {
    const shape = ball([0, 0, 0], 1, 12)
    // A quarter turn about x together with a stretch: y goes to z, z to -y.
    const turned = moveShape(shape, [2, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 5, 6, 7, 1])
    const right = smoothNormals(turned.positions, turned.indices)
    for (let i = 0; i < right.length; i += 3) {
      const agree = [0, 1, 2].reduce((sum, k) => sum + right[i + k] * turned.normals[i + k], 0)
      if (Math.hypot(right[i], right[i + 1], right[i + 2]) > 0.5) expect(agree).toBeGreaterThan(0.9)
    }
  })
})

describe('fat of the heart', () => {
  const left = ball([0.03, 0, 0], 0.03)
  const right = ball([-0.03, 0, 0], 0.03)
  const vessel = ball([0.03, 0, 0.032], 0.002, 8)
  const parts = [
    { id: 'left-ventricle', shape: left, matrix: IDENTITY },
    { id: 'right-ventricle', shape: right, matrix: IDENTITY },
    { id: 'anterior-interventricular-artery', shape: vessel, matrix: IDENTITY },
    {
      id: 'lateral-circumflex-femoral-artery-left',
      shape: ball([0.06, 0, 0], 0.002, 8),
      matrix: IDENTITY,
    },
  ]

  it('lies where two chambers meet and along the coronary vessels, nowhere else', () => {
    expect(heartFat(parts)).toBe(2)
    expect(Math.min(...fatAt(left, (x) => x < 0.001))).toBeGreaterThan(200)
    expect(Math.min(...fatAt(right, (x) => x > -0.001))).toBeGreaterThan(200)
    expect(Math.min(...fatAt(left, (x, y, z) => z > 0.0299))).toBeGreaterThan(150)
    expect(Math.max(...fatAt(left, (x) => x > 0.05))).toBe(0)
    expect(Math.max(...fatAt(right, (x) => x < -0.03))).toBe(0)
  })

  it('does nothing without two chambers', () => {
    expect(heartFat([parts[2]])).toBe(0)
  })
})
