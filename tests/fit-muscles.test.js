import { describe, expect, it } from 'vitest'
import { surfaces } from '../pipeline/models/fit/body.js'
import {
  alongThigh,
  ballFor,
  evenMove,
  gentleCover,
  scalpShare,
} from '../pipeline/models/fit/muscle-space.js'
import { gapOf, lighter, outOfOrgans } from '../pipeline/models/fit/muscles.js'
import { placesOf } from '../pipeline/models/fit/moves.js'
import { smoothNormals } from '../pipeline/models/mesh.js'

const far = (a, b) => Math.hypot(...a.map((value, k) => value - b[k]))

/** A closed ball. */
function ball(middle, radius, rings = 24, around = 48) {
  const positions = []
  const indices = []
  for (let j = 0; j <= rings; j += 1) {
    const down = (j / rings) * Math.PI
    for (let i = 0; i < around; i += 1) {
      const turn = (i / around) * 2 * Math.PI
      positions.push(
        middle[0] + radius * Math.sin(down) * Math.cos(turn),
        middle[1] + radius * Math.cos(down),
        middle[2] - radius * Math.sin(down) * Math.sin(turn),
      )
    }
  }
  const at = (i, j) => j * around + (i % around)
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < around; i += 1) {
      indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1))
      indices.push(at(i, j), at(i + 1, j + 1), at(i + 1, j))
    }
  }
  const shape = { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
  const count = positions.length / 3
  return {
    ...shape,
    normals: smoothNormals(shape.positions, shape.indices),
    detail: new Uint8Array(count * 4).fill(255),
    pattern: Uint16Array.from({ length: count * 4 }, (_, i) => (i * 37) % 65536),
  }
}

describe('evening out the move', () => {
  it('leaves a straight move as it is', () => {
    const warp = (x, y, z) => [1.2 * x + 0.1 * y, 0.9 * y - 0.3, z + 0.2 * x]
    const place = [0.1, 0.4, -0.02]
    expect(far(evenMove(warp, place, 0.02), warp(...place))).toBeLessThan(1e-9)
  })

  it('takes the point off a sharp bend', () => {
    const warp = (x, y, z) => [x + 0.5 * Math.abs(y), y, z]
    expect(evenMove(warp, [0, 0, 0], 0.02)[0]).toBeGreaterThan(0.002)
    expect(evenMove(warp, [0, 0, 0], 0.02)[0]).toBeLessThan(0.01)
  })

  it('does not listen to what goes quite another way', () => {
    // Beyond x = 1 cm lies another limb that moves away by 30 cm.
    const warp = (x, y, z) => [x > 0.01 ? x + 0.3 : x, y, z]
    expect(far(evenMove(warp, [0, 0, 0], 0.02), [0, 0, 0])).toBeLessThan(0.0005)
  })

  it('holds places at a bone and goes over more the farther they are', () => {
    const thigh = [0.1, 0.65, 0]
    expect(ballFor(0.001, thigh)).toBe(0)
    expect(ballFor(0.005, thigh)).toBeLessThan(ballFor(0.01, thigh))
    expect(ballFor(0.005, [0.09, 0.43, -0.03])).toBeGreaterThan(ballFor(0.005, thigh))
  })
})

describe('the scalp', () => {
  it('begins above the brow, at the back lower than at the front', () => {
    expect(scalpShare([0, 1.68, 0.03])).toBe(1)
    expect(scalpShare([0.03, 1.59, 0.07])).toBe(0)
    expect(scalpShare([0.03, 1.59, -0.09])).toBe(1)
  })
})

describe('the thigh', () => {
  const leg = { hip: [0.08, 0.86, 0], knee: [0.08, 0.43, 0] }
  const joints = { l: leg, r: { hip: [-0.08, 0.86, 0], knee: [-0.08, 0.43, 0] } }
  const warp = alongThigh((x, y, z) => [x * 1.1, y - 0.04, z], { his: joints, hers: joints })

  it('takes back what slides along it and keeps the rest of the move', () => {
    const [x, y] = warp(0.12, 0.55, 0)
    expect(x).toBeCloseTo(0.132, 6)
    expect(y).toBeCloseTo(0.55, 6)
  })

  it('leaves the hip, the leg and the hand beside it alone', () => {
    for (const place of [
      [0.1, 0.85, 0],
      [0.1, 0.35, 0],
      [0.28, 0.6, 0],
    ])
      expect(warp(...place)[1]).toBeCloseTo(place[1] - 0.04, 6)
  })
})

describe('the wall of the belly', () => {
  it('turns single pushes into a gentle bulge', () => {
    const places = Array.from({ length: 41 }, (_, i) => ({
      from: [i * 0.01, 1, 0],
      push: i === 20 ? 0.01 : 0,
    }))
    const pushes = gentleCover(places, 0.09)
    const steps = pushes.slice(1).map((push, i) => Math.abs(push - pushes[i]))
    expect(pushes[20]).toBeGreaterThan(0.006)
    expect(Math.max(...steps)).toBeLessThan(0.002)
    expect(pushes[0]).toBeCloseTo(0, 5)
  })
})

describe('parts and their neighbours', () => {
  it('keeps sheets and muscles at their distance under the skin', () => {
    expect(gapOf('fascia-lata-left')).toBe(0.001)
    expect(gapOf('sartorius-muscle-left')).toBe(0.0015)
    expect(gapOf('frontalis-muscle-left')).toBe(0.0005)
  })

  it('pushes a muscle out of an organ it lies against, and only out of that', () => {
    const organs = { shapes: new Map([['liver', ball([0, 0, 0], 0.05)]]) }
    organs.solid = surfaces(organs.shapes)
    const muscle = ball([0.055, 0, 0], 0.01)
    const depth = ({ positions }) => Math.min(...placesOf(positions).map((p) => Math.hypot(...p)))
    expect(depth(muscle)).toBeLessThan(0.046)
    expect(depth(outOfOrgans('diaphragm', muscle, organs))).toBeGreaterThan(0.0495)
    expect(outOfOrgans('deltoid-muscle-left', muscle, organs)).toBe(muscle)
  })

  it('takes triangles away and keeps form, box and fibres', () => {
    const shape = ball([0, 0, 0], 0.03, 60, 120)
    const less = lighter(shape)
    expect(less.indices.length).toBeLessThan(shape.indices.length * 0.6)
    const radii = placesOf(less.positions).map((p) => Math.hypot(...p))
    expect(Math.min(...radii)).toBeGreaterThan(0.0299)
    expect(less.pattern.length / 4).toBe(less.positions.length / 3)
    expect(less.pattern.every((v, i) => i % 4 !== 3 || v % 256 === 0)).toBe(true)
  })
})
