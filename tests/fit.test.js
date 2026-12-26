import { describe, expect, it } from 'vitest'
import {
  carryShape,
  carryTube,
  changeAt,
  evenOut,
  fatUnder,
  joinPatches,
  planPatches,
  pushSoftly,
  surfaces,
  swellAt,
  tubeMiddles,
  turnOf,
  withExtra,
  withoutClashes,
} from '../pipeline/models/fit/body.js'
import { placesOf } from '../pipeline/models/fit/moves.js'
import { smoothWarp, warpNumbers, warpOf } from '../pipeline/models/fit/warp.js'
import { smoothNormals } from '../pipeline/models/mesh.js'

const far = (a, b) => Math.hypot(...a.map((value, k) => value - b[k]))

/** A closed tube along y. */
function tube({ radius = 0.002, length = 0.1, rings = 40, around = 12, bend = () => 0 } = {}) {
  const positions = []
  const indices = []
  for (let j = 0; j <= rings; j += 1) {
    const y = (j / rings) * length
    for (let i = 0; i < around; i += 1) {
      const turn = (i / around) * 2 * Math.PI
      positions.push(bend(y) + radius * Math.cos(turn), y, -radius * Math.sin(turn))
    }
  }
  const at = (i, j) => j * around + (i % around)
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < around; i += 1) {
      indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1))
      indices.push(at(i, j), at(i + 1, j + 1), at(i, j + 1))
    }
  }
  const [low, high] = [positions.length / 3, positions.length / 3 + 1]
  positions.push(bend(0), 0, 0, bend(length), length, 0)
  for (let i = 0; i < around; i += 1) {
    indices.push(low, at(i + 1, 0), at(i, 0), high, at(i, rings), at(i + 1, rings))
  }
  return shapeOf(positions, indices)
}

/** A box from -half to half, each face cut into squares. */
function box(half, cuts = 6) {
  const positions = []
  const indices = []
  for (let axis = 0; axis < 3; axis += 1) {
    for (const side of [-1, 1]) {
      const first = positions.length / 3
      for (let j = 0; j <= cuts; j += 1) {
        for (let i = 0; i <= cuts; i += 1) {
          const place = [0, 0, 0]
          place[axis] = side * half
          place[(axis + 1) % 3] = ((i / cuts) * 2 - 1) * half * side
          place[(axis + 2) % 3] = ((j / cuts) * 2 - 1) * half
          positions.push(...place)
        }
      }
      const at = (i, j) => first + j * (cuts + 1) + i
      for (let j = 0; j < cuts; j += 1) {
        for (let i = 0; i < cuts; i += 1) {
          indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1))
          indices.push(at(i, j), at(i + 1, j + 1), at(i, j + 1))
        }
      }
    }
  }
  return shapeOf(positions, indices)
}

function shapeOf(positions, indices) {
  const flat = Float32Array.from(positions)
  const list = Uint32Array.from(indices)
  const normals = smoothNormals(flat, list)
  return { positions: flat, normals, indices: list, detail: null, pattern: null }
}

describe('the warp and its numbers', () => {
  it('can be kept as numbers and made again', () => {
    const pairs = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 1, 1],
      [0.4, 0.2, 0.7],
    ].map((from) => ({ from, to: [from[0] * 2, from[1] + from[0] ** 2, from[2]] }))
    const [direct, again] = [smoothWarp(pairs), warpOf(warpNumbers(pairs))]
    for (const { from, to } of pairs) expect(far(direct(...from), to)).toBeLessThan(1e-6)
    expect(again(0.3, 0.6, 0.1)).toEqual(direct(0.3, 0.6, 0.1))
  })
})

describe('choosing pairs', () => {
  it('takes extra depth under her skin as fat, up to a limit', () => {
    expect(fatUnder(0.02, 0.018)).toBe(0)
    expect(fatUnder(0.02, 0.04)).toBeCloseTo(0.016, 3)
    expect(fatUnder(0.02, 0.2)).toBe(0.045)
  })

  it('evens out numbers along a mesh and keeps an even list as it is', () => {
    const { indices, positions } = box(1, 4)
    const points = positions.length / 3
    expect([...evenOut(new Float64Array(points).fill(3), indices, 5)].every((v) => v === 3)).toBe(
      true,
    )
    const peak = new Float64Array(points)
    peak[6] = 1
    const flatter = evenOut(peak, indices, 5)
    expect(flatter[6]).toBeLessThan(0.5)
    expect(flatter[7]).toBeGreaterThan(0)
  })

  it('drops the lesser of two pairs that fold, and both of one kind', () => {
    const pair = (x, to, kind, part) => ({ from: [x, 0, 0], to: [to, 0, 0], kind, part })
    const bone = pair(0, 0, 'bone', 'a')
    expect(withoutClashes([bone, pair(0.01, -0.01, 'skin', 'skin')])).toEqual([bone])
    expect(withoutClashes([bone, pair(0.01, -0.01, 'bone', 'b')])).toEqual([])
    const calm = [bone, pair(0.01, 0.012, 'bone', 'b')]
    expect(withoutClashes(calm)).toEqual(calm)
    // Skin that moves away from skin is no fold.
    const apart = [pair(0, 0, 'skin', 'skin'), pair(0.01, 0.1, 'skin', 'skin')]
    expect(withoutClashes(apart)).toEqual(apart)
  })
})

describe('patches', () => {
  // A long bar of places that grows wider towards one end.
  const move = ([x, y, z]) => [x * (1 + y), y * 1.1 + 0.05 * x, z * (1 + y)]
  const pairs = []
  for (let y = 0; y <= 0.4001; y += 0.008) {
    for (let x = -0.04; x <= 0.0401; x += 0.008) {
      for (const z of [-0.03, 0, 0.03]) {
        const from = [x, y, z]
        pairs.push({ from, to: move(from), kind: 'bone', part: 'bar' })
      }
    }
  }
  const plan = planPatches(pairs, { largest: 0.1, most: 60, good: 0.02 })
  const warp = joinPatches(
    plan.map(({ middle, half, pairs: list }) => ({
      middle,
      half,
      warp: smoothWarp(list.map(({ pair }) => pair)),
    })),
  )

  it('cuts space into boxes with a bounded number of pairs', () => {
    expect(plan.length).toBeGreaterThan(4)
    expect(Math.max(...plan.map((patch) => patch.pairs.length))).toBeLessThan(pairs.length)
    for (const { pairs: list } of plan) {
      expect(new Set(list.map(({ pair }) => pair)).size).toBe(list.length)
    }
  })

  it('makes one smooth move out of them', () => {
    let before = null
    for (let y = 0.02; y < 0.38; y += 0.002) {
      const place = [0.011, y, 0.013]
      const to = warp(...place)
      expect(far(to, move(place))).toBeLessThan(0.0006)
      if (before) expect(far(to, before)).toBeLessThan(0.004)
      before = to
    }
    expect(swellAt(warp, [0, 0.2, 0])).toBeCloseTo(1.1 * 1.2 * 1.2, 1)
  })

  it('answers far away from every pair, too', () => {
    expect(warp(2, 2, 2).every(Number.isFinite)).toBe(true)
  })
})

describe('local change of a warp', () => {
  const turn = (x, y, z) => [2 * -y, 2 * x, 2 * z]

  it('gives swelling and turn', () => {
    expect(swellAt(turn, [0.1, 0.2, 0.3])).toBeCloseTo(8, 5)
    expect(swellAt((x, y, z) => [-x, y, z], [0, 0, 0])).toBeCloseTo(-1, 5)
    const rows = turnOf(changeAt(turn, [0, 0, 0])).flat()
    ;[0, -1, 0, 1, 0, 0, 0, 0, 1].forEach((value, i) => expect(rows[i]).toBeCloseTo(value, 5))
  })
})

describe('extra pairs', () => {
  it('meets them and leaves everything farther away alone', () => {
    const still = (x, y, z) => [x, y, z]
    const extra = [
      { from: [0, 0, 0], to: [0, 0.005, 0] },
      { from: [0.01, 0, 0], to: [0.01, 0.003, 0] },
    ]
    const warp = withExtra(still, extra, 0.04)
    expect(far(warp(0, 0, 0), extra[0].to)).toBeLessThan(0.0003)
    expect(far(warp(0.01, 0, 0), extra[1].to)).toBeLessThan(0.0003)
    expect(warp(0.06, 0, 0)).toEqual([0.06, 0, 0])
    expect(withExtra(still, [])).toBe(still)
  })
})

describe('tubes', () => {
  it('finds the middle line and the half width', () => {
    const { middles, widths } = tubeMiddles(tube())
    middles.forEach(([x, y, z], i) => {
      if (y < 0.01 || y > 0.09) return
      expect(Math.hypot(x, z)).toBeLessThan(0.0002)
      expect(widths[i]).toBeCloseTo(0.002, 3)
    })
  })

  it('keeps their thickness where the warp squeezes, and a scale changes it', () => {
    const flat = (x, y, z) => [x * 0.3 + 0.5, y * 1.2, z * 0.3]
    const shape = tube()
    const widthOf = ({ positions }) =>
      Math.max(
        ...placesOf(positions)
          .filter(([, y]) => y > 0.03 && y < 0.09)
          .map(([x, , z]) => Math.hypot(x - 0.5, z)),
      )
    expect(widthOf(carryShape(shape, flat))).toBeCloseTo(0.0006, 4)
    expect(widthOf(carryTube(shape, flat))).toBeCloseTo(0.002, 4)
    expect(widthOf(carryTube(shape, flat, { scale: 0.5 }))).toBeCloseTo(0.001, 4)
  })

  it('lets thick parts follow the warp', () => {
    const flat = (x, y, z) => [x * 0.5, y, z * 0.5]
    const thick = tube({ radius: 0.02 })
    const [a, b] = [carryTube(thick, flat), carryShape(thick, flat)]
    a.positions.forEach((value, i) => expect(value).toBeCloseTo(b.positions[i], 6))
  })
})

describe('surfaces', () => {
  const solid = surfaces(new Map([['cube', box(0.01)]]))

  it('gives distance, side and the way out', () => {
    const inside = solid.nearest([0.008, 0, 0])
    expect(inside).toMatchObject({ id: 'cube' })
    expect(inside.distance).toBeCloseTo(-0.002, 5)
    expect(inside.out[0]).toBeCloseTo(1, 4)
    const outside = solid.nearest([0.015, 0, 0])
    expect(outside.distance).toBeCloseTo(0.005, 5)
    expect(outside.out[0]).toBeCloseTo(1, 4)
    expect(solid.nearest([0.1, 0, 0], 0.02)).toBeNull()
    expect(solid.nearest([0, 0, 0], 0.02, (id) => id !== 'cube')).toBeNull()
  })

  it('pushes a part out of another without a step', () => {
    const shape = tube({ bend: () => 0.0095, rings: 100 })
    const lifted = {
      ...shape,
      positions: shape.positions.map((v, i) => (i % 3 === 1 ? v - 0.05 : v)),
    }
    const pushed = pushSoftly(lifted, (place) => {
      const hit = solid.nearest(place, 0.02)
      return hit?.distance < -0.0001 ? hit.out.map((value) => value * -hit.distance) : null
    })
    for (const place of placesOf(pushed.positions)) {
      expect(solid.nearest(place, 0.05)?.distance ?? 1).toBeGreaterThan(-0.0003)
    }
    // The far ends stay where they were.
    expect(pushed.positions[1]).toBe(lifted.positions[1])
    expect(pushed.positions[0]).toBe(lifted.positions[0])
  })
})
