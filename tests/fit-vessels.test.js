// The tools that lay vessels, ducts and lymph nodes in the woman's body.

import { describe, expect, test } from 'vitest'
import { carryTube, surfaces } from '../pipeline/models/fit/body.js'
import { minus, placesOf } from '../pipeline/models/fit/moves.js'
import { inTrunk } from '../pipeline/models/fit/tube-inside.js'
import {
  alongPath,
  calmed,
  endPairs,
  evenWay,
  keepOut,
  middleLine,
  piecesOf,
  touching,
  tubeUnder,
} from '../pipeline/models/fit/tube-lines.js'
import { nodes, pathFrom, rejoin } from '../pipeline/models/fit/vessels.js'
import { IDENTITY, joinShapes, smoothNormals } from '../pipeline/models/mesh.js'
import { joinRests } from '../pipeline/models/woman/build.js'

const SIDES = 12

/** A tube of rings around a line of places in the plane x = 0, pointing up at first. */
function tube(places, half) {
  const positions = []
  const indices = []
  places.forEach(([x, y, z]) => {
    for (let k = 0; k < SIDES; k += 1) {
      const turn = (k / SIDES) * Math.PI * 2
      positions.push(x + half * Math.sin(turn), y, z + half * Math.cos(turn))
    }
  })
  for (let i = 0; i + 1 < places.length; i += 1) {
    for (let k = 0; k < SIDES; k += 1) {
      const [a, b] = [i * SIDES + k, i * SIDES + ((k + 1) % SIDES)]
      indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES)
    }
  }
  return shapeOf(positions, indices)
}

const shapeOf = (positions, indices) => {
  const list = Float32Array.from(positions)
  const corners = Uint32Array.from(indices)
  return {
    positions: list,
    indices: corners,
    normals: smoothNormals(list, corners),
    detail: null,
    pattern: null,
  }
}

/** A closed box. */
function box([x, y, z], [w, h, d]) {
  const positions = []
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) positions.push(x + sx * w, y + sy * h, z + sz * d)
    }
  }
  return shapeOf(
    positions,
    [
      [0, 1, 3, 0, 3, 2],
      [4, 6, 7, 4, 7, 5],
      [0, 4, 5, 0, 5, 1],
      [2, 3, 7, 2, 7, 6],
      [0, 2, 6, 0, 6, 4],
      [1, 5, 7, 1, 7, 3],
    ].flat(),
  )
}

const straight = (from, to, steps = 21) =>
  Array.from({ length: steps }, (_, i) => [0, from + ((to - from) * i) / (steps - 1), 0])
const farOf = (a, b) => Math.hypot(...minus(a, b))
const upwards = ([, y]) => y

describe('the middle line of a tube', () => {
  test('runs through its middle from the wanted end', () => {
    const line = middleLine(tube(straight(0, 0.1), 0.004), { steps: 8, first: upwards })
    expect(line).toHaveLength(8)
    expect(line[0].place[1]).toBeLessThan(line.at(-1).place[1])
    for (const { place, half, along } of line) {
      expect(Math.hypot(place[0], place[2])).toBeLessThan(0.0015)
      expect(half).toBeCloseTo(0.004, 3)
      expect(along[1]).toBeGreaterThan(0.99)
    }
    const down = middleLine(tube(straight(0, 0.1), 0.004), { steps: 8, first: ([, y]) => -y })
    expect(down[0].place[1]).toBeGreaterThan(down.at(-1).place[1])
  })

  test('is found once in a wall that turns over and comes back inside', () => {
    const [outer, inner] = [tube(straight(0, 0.1), 0.006), tube(straight(0, 0.1), 0.005)]
    const sock = joinShapes([outer, inner])
    const [a, b] = [20 * SIDES, 20 * SIDES + 21 * SIDES]
    const rim = Array.from({ length: SIDES }, (_, k) => {
      const next = (k + 1) % SIDES
      return [a + k, a + next, b + k, a + next, b + next, b + k]
    }).flat()
    const shape = shapeOf(sock.positions, [...sock.indices, ...rim])
    const line = middleLine(shape, { steps: 6, first: upwards })
    const ys = line.map(({ place }) => place[1])
    expect([...ys].sort((p, q) => p - q)).toEqual(ys)
    expect(ys.at(-1) - ys[0]).toBeGreaterThan(0.07)
  })
})

describe('laying a tube', () => {
  test('one end meets another with its rim', () => {
    const his = { place: [0, 0, 0], along: [0, 1, 0], half: 0.004 }
    const hers = { place: [0.1, 0.2, 0], along: [0, 0, 1], half: 0.006 }
    const pairs = endPairs(his, hers)
    expect(pairs).toHaveLength(6)
    pairs.slice(1, 5).forEach(({ from, to }) => {
      expect(farOf(from, his.place)).toBeCloseTo(0.004, 6)
      expect(farOf(to, hers.place)).toBeCloseTo(0.006, 6)
    })
  })

  test('along a bent path it keeps its thickness', () => {
    const shape = tube(straight(0, 0.1, 31), 0.002)
    const line = middleLine(shape, { steps: 12, first: upwards })
    const path = [
      [0.2, 0, 0],
      [0.2, 0.05, 0.01],
      [0.22, 0.09, 0.03],
    ]
    const laid = carryTube(shape, alongPath(line, path))
    const after = middleLine(laid, { steps: 8, first: upwards })
    for (const { half } of after.slice(1, -1)) expect(half).toBeCloseTo(0.002, 3)
    expect(farOf(after[0].place, path[0])).toBeLessThan(0.008)
    expect(farOf(after.at(-1).place, path[2])).toBeLessThan(0.008)
  })

  test('starts at her end and goes on the old way', () => {
    const places = straight(0, 0.1, 11)
    const path = pathFrom([0.01, 0.05, 0], places)
    expect(path[0]).toEqual([0.01, 0.05, 0])
    expect(path[1][1]).toBeGreaterThan(0.05)
    expect(path.at(-1)).toEqual(places.at(-1))
  })
})

describe('keeping a part out of others', () => {
  test('a tube leaves a block as a whole and stays round', () => {
    const shape = tube(straight(0, 0.1, 41), 0.002)
    const nothing = surfaces(new Map([['block', box([1, 1, 1], [0.01, 0.01, 0.01])]]))
    const block = surfaces(new Map([['block', box([0.008, 0.05, 0], [0.01, 0.01, 0.01])]]))
    const out = keepOut(shape, { before: shape, his: nothing, hers: block, tube: true })
    const deepest = Math.min(
      ...placesOf(out.positions).map((place) => block.nearest(place, 0.02)?.distance ?? 1),
    )
    expect(deepest).toBeGreaterThan(-0.0005)
    const line = middleLine(out, { steps: 10, first: upwards })
    for (const { half } of line.slice(1, -1)) expect(half).toBeCloseTo(0.002, 3)
  })

  test('as deep as it lay in the man it may stay', () => {
    const shape = tube(straight(0, 0.1, 41), 0.002)
    const block = surfaces(new Map([['block', box([0.0105, 0.05, 0], [0.01, 0.01, 0.01])]]))
    const out = keepOut(shape, { before: shape, his: block, hers: block, gap: 0, tube: true })
    const most = Math.max(...out.positions.map((v, i) => Math.abs(v - shape.positions[i])))
    expect(most).toBeLessThan(0.0004)
  })

  test('a dent is evened out', () => {
    const before = tube(straight(0, 0.1, 41), 0.01)
    const positions = Float32Array.from(before.positions)
    positions[20 * SIDES * 3] += 0.01
    const calm = calmed({ ...before, positions }, before, 10)
    expect(
      Math.abs(calm.positions[20 * SIDES * 3] - before.positions[20 * SIDES * 3]),
    ).toBeLessThan(0.002)
  })
})

describe('parts of several pieces', () => {
  const pair = joinShapes([
    box([0, 0, 0], [0.002, 0.003, 0.002]),
    box([0.05, 0, 0], [0.002, 0.003, 0.002]),
  ])

  test('are told apart', () => {
    expect(piecesOf(pair).map((piece) => piece.length)).toEqual([8, 8])
  })

  test('lymph nodes are moved each in one piece', () => {
    const bent = ([x, y, z]) => [x * 0.5 + 0.1, y + x * x * 8, z]
    const moved = nodes(pair, (x, y, z) => bent([x, y, z]))
    for (const piece of piecesOf(pair)) {
      const at = (v, list) => [...list.slice(v * 3, v * 3 + 3)]
      const [a, b] = [piece[0], piece[7]]
      const before = farOf(at(a, pair.positions), at(b, pair.positions))
      const after = farOf(at(a, moved.positions), at(b, moved.positions))
      expect(after / before).toBeGreaterThan(0.89)
      expect(after / before).toBeLessThan(1.01)
    }
    expect(Math.hypot(...moved.normals.slice(0, 3))).toBeCloseTo(1, 4)
  })
})

test('where a branch touches its stem', () => {
  const [stem, branch] = [
    tube(straight(0, 0.1), 0.004),
    box([0.006, 0.05, 0], [0.002, 0.002, 0.002]),
  ]
  const touch = touching(branch, stem, 0.001)
  expect(touch.middle[0]).toBeCloseTo(0.004, 4)
  expect(touching(branch, tube(straight(0.2, 0.3), 0.004), 0.001)).toBeNull()
})

test('the moves of the trunk end at neck, arms and legs', () => {
  expect(inTrunk([0, 1.1, 0])).toBe(1)
  expect(inTrunk([0, 1.5, 0])).toBe(0)
  expect(inTrunk([0.25, 1.1, 0])).toBe(0)
  expect(inTrunk([0.1, 0.6, 0])).toBe(0)
})

const upright = (count = 21) => Array.from({ length: count }, (_, i) => [0, i * 0.005, 0])
const ringOf = (shape, i) => placesOf(shape.positions).slice(i * SIDES, (i + 1) * SIDES)
const widthOf = (ring) => Math.hypot(...minus(ring[0], ring[SIDES / 2]))

describe('even tubes', () => {
  test('a step in the move is spread along the tube', () => {
    const his = tube(upright(), 0.002)
    const step = (x, y, z) => [x + (y > 0.0501 ? 0.006 : 0), y, z]
    const stepOf = (shape) => {
      const middles = upright().map(
        (_, i) => ringOf(shape, i).reduce((sum, [x]) => sum + x, 0) / SIDES,
      )
      return Math.max(...middles.slice(1).map((x, i) => x - middles[i]))
    }
    const carried = carryTube(his, step)
    const even = evenWay(carried, his, step)
    expect(stepOf(even)).toBeLessThan(stepOf(carried) / 2)
    expect(widthOf(ringOf(even, 3))).toBeCloseTo(0.004, 3)
  })

  test('a tube is taken under the skin whole, not flattened', () => {
    const shape = tube(upright(), 0.002)
    const skin = ([x]) => x + 0.001
    const under = tubeUnder(shape, skin, { gap: 0.001 })
    const middle = ringOf(under, 10)
    expect(Math.max(...middle.map(skin))).toBeLessThan(0.0002)
    expect(widthOf(middle)).toBeCloseTo(0.004, 3)
  })
})

describe('roots of branches', () => {
  test('a branch that was pushed off its stem is set back, its far end stays', () => {
    const stem = tube(upright(), 0.004)
    const branch = tube(
      upright().map(([x, y, z]) => [x + 0.006, y + 0.05, z]),
      0.002,
    )
    const pushed = { ...branch, positions: branch.positions.map((v, i) => (i % 3 ? v : v + 0.005)) }
    const back = rejoin(pushed, branch, stem, new Map([['fitted', stem]]))
    const shiftAt = (i) => ringOf(back, i)[0][0] - ringOf(pushed, i)[0][0]
    expect(touching(back, stem, 0.001)).not.toBeNull()
    expect(touching(pushed, stem, 0.001)).toBeNull()
    expect(Math.abs(shiftAt(20))).toBeLessThan(0.0005)
  })
})

describe('arteries her scan cuts short', () => {
  test('the fitted rest is joined to the scanned piece', () => {
    const part = (name) => ({ name, shape: tube(upright(5), 0.002), matrix: IDENTITY })
    const scanned = [part('left-subclavian-artery'), part('aortic-arch')]
    const size = scanned[0].shape.indices.length
    const fitted = [part('left-subclavian-artery'), part('axillary-artery-left')]
    expect(joinRests(scanned, fitted).map(({ name }) => name)).toEqual(['axillary-artery-left'])
    expect(scanned.map(({ shape }) => shape.indices.length)).toEqual([size * 2, size])
  })
})
