import { describe, expect, it } from 'vitest'
import {
  attachmentIndex,
  attachmentNames,
  attachmentsOf,
  drainTo,
  fibrePlaces,
  fieldBetween,
  isSlender,
  longestAxis,
  packPattern,
  prepare,
  slopeOf,
  walk,
} from '../pipeline/models/fibres.js'

/** A flat sheet of `across` by `up` squares of size `step`, its long side along y. */
function sheet(across, up, step = 0.01) {
  const positions = []
  const indices = []
  for (let j = 0; j <= up; j += 1) {
    for (let i = 0; i <= across; i += 1) positions.push(i * step, j * step, 0)
  }
  const at = (i, j) => j * (across + 1) + i
  for (let j = 0; j < up; j += 1) {
    for (let i = 0; i < across; i += 1) {
      indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1))
      indices.push(at(i, j), at(i + 1, j + 1), at(i, j + 1))
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices), at }
}

const all = (positions) => Array.from({ length: positions.length / 3 }, (_, v) => v)
const row = (across, at, j) => Array.from({ length: across + 1 }, (_, i) => at(i, j))

describe('muscle fibres', () => {
  it('lays a field that rises evenly from one end to the other', () => {
    const { positions, indices, at } = sheet(4, 10)
    const surface = prepare(positions, indices)
    const field = fieldBetween(surface, row(4, at, 0), row(4, at, 10))
    expect(field[at(2, 0)]).toBe(0)
    expect(field[at(2, 5)]).toBeCloseTo(0.5, 2)
    expect(field[at(1, 8)]).toBeCloseTo(0.8, 2)
    const along = slopeOf(surface, field)
    expect(along[1]).toBeCloseTo(1, 2)
  })

  it('finds a direction everywhere from the narrow end alone', () => {
    const { positions, indices, at } = sheet(4, 10)
    const surface = prepare(positions, indices)
    const field = drainTo(surface, row(4, at, 0))
    const along = slopeOf(surface, field, 0)
    for (let t = 0; t < indices.length / 3; t += 1) expect(along[t * 3 + 1]).toBeGreaterThan(0.9)
    expect(field[at(2, 10)]).toBeGreaterThan(field[at(2, 5)])
  })

  it('keeps the place of a fibre along it and tells neighbours apart', () => {
    const { positions, indices, at } = sheet(4, 10)
    const surface = prepare(positions, indices)
    const along = Float32Array.from({ length: indices.length }, (_, i) => (i % 3 === 1 ? 1 : 0))
    const places = fibrePlaces(surface, along)
    const place = (i, j) => places.slice(at(i, j) * 3, at(i, j) * 3 + 3)
    const [low, high, beside] = [place(1, 1), place(1, 9), place(3, 1)]
    // Eight centimetres along the fibre change less than one centimetre in the pattern.
    expect(Math.abs(high[1] - low[1])).toBeLessThan(0.01)
    expect(Math.abs(high[0] - low[0])).toBeLessThan(0.001)
    expect(beside[0] - low[0]).toBeCloseTo(0.02, 3)
  })

  it('finds the longest direction and the way over the surface', () => {
    const { positions, indices, at } = sheet(2, 12)
    expect(Math.abs(longestAxis(positions, all(positions))[1])).toBeGreaterThan(0.99)
    const distance = walk(prepare(positions, indices), row(2, at, 0))
    expect(distance[at(1, 12)]).toBeCloseTo(0.12, 5)
  })

  it('calls a piece slender only when its fibres run lengthwise', () => {
    const { positions, at } = sheet(2, 12)
    const vertices = all(positions)
    expect(isSlender(positions, vertices, row(2, at, 0), row(2, at, 12))).toBe(true)
    const column = (i) => Array.from({ length: 13 }, (_, j) => at(i, j))
    expect(isSlender(positions, vertices, column(0), column(2))).toBe(false)
    const wide = sheet(12, 12)
    const [low, high] = [row(12, wide.at, 0), row(12, wide.at, 12)]
    expect(isSlender(wide.positions, all(wide.positions), low, high)).toBe(false)
  })

  it('packs places from the corner of the box, 65535 to the unit', () => {
    const shape = { positions: Float32Array.from([-1, 0, 0, 1, 1, 0]) }
    const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1]
    const pattern = packPattern(shape, Float32Array.from([4, 0, 0, 4.5, 1, 0]), [0, 1], matrix)
    expect([...pattern]).toEqual([0, 0, 0, 0, 32768, 65535, 0, 65535])
  })
})

describe('finer streaks', () => {
  it('spreads the numbers of a mirrored muscle from its own corner', () => {
    const shape = { positions: Float32Array.from([0, 0, 0, 0.1, 0.1, 0.1]) }
    const mirrored = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, 0, 0, 1]
    const places = Float32Array.from([0.5, 0, 0, 0.4, 0.1, 0.1])
    const pattern = packPattern(shape, places, [0, 1], mirrored, 2)
    expect([...pattern.slice(0, 3)]).toEqual([0, 0, 0])
    for (const value of pattern.slice(4, 7)) expect(value / 65535).toBeCloseTo(0.2, 3)
  })
})

describe('attachment areas', () => {
  const area = (name, y) => ({
    name,
    shape: {
      positions: Float32Array.from([0, y, 0, 0.01, y, 0, 0, y + 0.01, 0]),
      normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: Uint32Array.from([0, 1, 2]),
    },
    matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  })
  const whole = { id: 'test-muscle', name: 'Test muscle', parent: null }
  const head = {
    id: 'long-head-left',
    name: 'Long head of test muscle',
    parent: 'test-muscle',
    side: 'left',
  }
  const byId = new Map([[whole.id, whole]])

  it('reads the two ends and the side from the names', () => {
    const index = attachmentIndex([area('Test muscle.o1l', 1), area('Test muscle.el', 0)])
    expect([...index.keys()]).toEqual(['test muscle|l'])
    expect(index.get('test muscle|l').o).toHaveLength(1)
    expect(index.get('test muscle|l').e).toHaveLength(1)
  })

  it('looks under the own name first, then under that of the whole muscle', () => {
    const names = attachmentNames(head, byId)
    expect(names[0]).toBe('long head of test muscle')
    expect(names).toContain('test muscle')
  })

  it('gives a head the shared end that lies away from its own', () => {
    const index = attachmentIndex([
      area('Long head of test muscle.el', 1),
      area('Test muscle.ol', 1.02),
      area('Test muscle.el', 0),
    ])
    const ends = attachmentsOf(head, index, byId)
    expect(ends.e[0].name).toBe('Long head of test muscle.el')
    expect(ends.o[0].name).toBe('Test muscle.el')
  })
})
