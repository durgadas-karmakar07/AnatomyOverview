import { describe, expect, it } from 'vitest'
import { mirrored, onNamedSide } from '../pipeline/models/fit/attachments.js'
import { middleOfTriangle, refine, rise } from '../pipeline/models/fit/ligaments.js'
import { signedVolume } from '../pipeline/models/fit/moves.js'
import {
  evenly,
  piecesOf,
  rounded,
  segmentId,
  shiftedMove,
  tubeAlong,
} from '../pipeline/models/fit/nerve-roots.js'
import { carryNerveTube, nerveMiddles, ringsOf } from '../pipeline/models/fit/nerve-tubes.js'
import { besidesEyes } from '../pipeline/models/fit/nerves.js'

/** A pyramid with four corners, facing outwards. */
const pyramid = (x = 0) => ({
  positions: Float32Array.from([x, 0, 0, x + 1, 0, 0, x, 1, 0, x, 0, 1]),
  normals: Float32Array.from([0, 0, -1, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
  indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]),
  detail: Uint8Array.from([0, 0, 0, 0, 100, 0, 0, 0, 200, 0, 0, 0, 0, 0, 0, 0]),
  pattern: null,
})

/** How many edges belong to one triangle only: 0 for a closed surface. */
function openEdges({ positions, indices }) {
  const count = new Map()
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const ends = [indices[i + k], indices[i + ((k + 1) % 3)]]
      const key = ends
        .map((v) => positions.slice(v * 3, v * 3 + 3).join())
        .sort()
        .join('|')
      count.set(key, (count.get(key) ?? 0) + 1)
    }
  }
  return [...count.values()].filter((n) => n % 2).length
}

describe('refine', () => {
  it('splits marked triangles, stays closed and keeps the form', () => {
    const shape = pyramid()
    for (const marked of [(t) => t === 0, (t) => t < 2, () => true]) {
      const finer = refine(shape, marked)
      expect(finer.indices.length).toBeGreaterThan(shape.indices.length)
      expect(openEdges(finer)).toBe(0)
      expect(signedVolume(finer)).toBeCloseTo(signedVolume(shape))
      expect(finer.detail.length / 4).toBe(finer.positions.length / 3)
    }
  })

  it('returns the same shape when nothing is marked', () => {
    const shape = pyramid()
    expect(refine(shape, () => false)).toBe(shape)
  })

  it('gives new places the mean of the painted values', () => {
    const finer = refine(pyramid(), (t) => t === 0)
    const at = [...Array(finer.positions.length / 3).keys()].find(
      (v) => finer.positions[v * 3] === 0.5 && finer.positions[v * 3 + 1] === 0.5,
    )
    expect(finer.detail[at * 4]).toBe(150)
  })
})

describe('sides of the attachments', () => {
  it('mirrors a shape and keeps it facing outwards', () => {
    const shape = pyramid(1)
    const other = mirrored(shape)
    expect(Math.max(...other.positions.filter((_, i) => i % 3 === 0))).toBe(-1)
    expect(signedVolume(other)).toBeCloseTo(signedVolume(shape))
  })

  it('moves only what lies on the other side than its name says', () => {
    const shape = pyramid(1)
    expect(onNamedSide('muscle-origin-left', shape)).toBe(shape)
    expect(onNamedSide('muscle-origin-right', shape)).not.toBe(shape)
    expect(onNamedSide('muscle-origin', shape)).toBe(shape)
  })
})

describe('spinal roots', () => {
  it('names the segment of the cord of a level', () => {
    expect(segmentId('c8')).toBe('eighth-cervical-segment-of-spinal-cord')
    expect(segmentId('t12')).toBe('twelfth-thoracic-segment-of-spinal-cord')
    expect(segmentId('s1')).toBe('first-sacral-segment-of-spinal-cord')
  })

  it('finds the connected pieces of a shape', () => {
    const [a, b] = [pyramid(), pyramid(5)]
    const positions = Float32Array.from([...a.positions, ...b.positions])
    const indices = Uint32Array.from([...a.indices, ...b.indices.map((v) => v + 4)])
    expect(piecesOf({ positions, indices }).map((piece) => piece.length)).toEqual([4, 4])
  })

  it('keeps both ends of a line that is rounded and spread', () => {
    const line = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
    ]
    const smooth = evenly(rounded(line), 0.1)
    expect(smooth[0]).toEqual(line[0])
    expect(smooth.at(-1).map((v) => Number(v.toFixed(6)))).toEqual(line[2])
    const steps = smooth.slice(1).map((p, i) => Math.hypot(...p.map((v, k) => v - smooth[i][k])))
    expect(Math.max(...steps)).toBeLessThan(0.12)
  })

  it('draws a closed tube that faces outwards', () => {
    const line = [
      [0, 0, 0],
      [0, 1, 0],
      [0.5, 2, 0],
    ]
    const tube = tubeAlong(line, () => 0.1, [255, 200, 0, 0])
    expect(openEdges(tube)).toBe(0)
    expect(signedVolume(tube)).toBeGreaterThan(0)
    expect(tube.detail[5]).toBe(200)
  })

  it('shifts space at the gaps and leaves far places alone', () => {
    const same = (x, y, z) => [x, y, z]
    const pairs = [
      { from: [0, 0, 0], to: [0, 0.01, 0] },
      { from: [0.02, 0, 0], to: [0.02, 0.01, 0] },
    ]
    const still = [-1, 1].flatMap((a) => [
      [a * 0.1, 0, 0],
      [0, a * 0.1, 0],
      [0, 0, a * 0.1],
    ])
    const move = shiftedMove(same, pairs, still)
    expect(move(0, 0, 0)[1]).toBeGreaterThan(0.007)
    expect(move(0.5, 0, 0)).toEqual([0.5, 0, 0])
  })
})

it('eases from 0 to 1 and finds the middle of a triangle', () => {
  expect([rise(0, 1, 2), rise(1.5, 1, 2), rise(3, 1, 2)]).toEqual([0, 0.5, 1])
  expect(middleOfTriangle(pyramid(), 0).map((v) => Number(v.toFixed(3)))).toEqual([0.333, 0.333, 0])
})

describe('nerves as tubes', () => {
  // Long triangles, as in his nerves: rings 30 mm apart on a nerve 1 mm thick.
  const line = [0, 0.03, 0.06, 0.09].map((y) => [0, y, 0])
  const nerve = tubeAlong(line, () => 0.001)

  it('keeps the middle under each vertex', () => {
    const { middles } = nerveMiddles(nerve)
    const off = middles.map((m, i) => Math.abs(m[1] - nerve.positions[i * 3 + 1]))
    expect(Math.max(...off)).toBeLessThan(0.0025)
  })

  it('keeps the thickness when space grows', () => {
    const carried = carryNerveTube(nerve, (x, y, z) => [x * 2 + 0.1, y * 2, z * 2])
    const xs = [...carried.positions].filter((_, i) => i % 3 === 0)
    const ys = [...carried.positions].filter((_, i) => i % 3 === 1)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.0024)
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.17)
  })

  it('finds the vertices of one ring', () => {
    const rings = ringsOf([
      [0, 0, 0],
      [0, 0.001, 0],
      [0, 0.03, 0],
    ])
    expect(rings).toEqual([[0, 1], [0, 1], [2]])
  })

  it('does not push nerves behind the eyeball under the skin', () => {
    const before = {
      positions: Float32Array.from([0, 0, -0.015, 0, 0, -0.05]),
      indices: Uint32Array.from([0, 1, 0]),
      normals: Float32Array.from([0, 0, 1, 0, 0, 1]),
    }
    const after = { positions: Float32Array.from([0, 0, -0.025, 0, 0, -0.06]) }
    const { positions } = besidesEyes(before, after, [[0, 0, 0]])
    expect(positions[2]).toBeCloseTo(-0.015)
    expect(positions[5]).toBeCloseTo(-0.06)
  })
})
