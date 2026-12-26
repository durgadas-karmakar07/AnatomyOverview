import { describe, expect, it } from 'vitest'
import { closeWindow, closeWindowAt, openRims } from '../pipeline/models/repair.js'
import {
  edgeUse,
  faceOutwards,
  isSinew,
  joinCorners,
  joinSharp,
  masksFor,
  piecesOf,
  roundOff,
  setMasks,
  vertexMask,
} from '../pipeline/models/tissues.js'

/** A ball of radius 1. `keep` leaves triangles out, `inwards` turns it inside out. */
function ball({ radius = 1, steps = 16, keep = () => true, inwards = false } = {}) {
  const positions = []
  const indices = []
  const point = (i, j) => {
    const [a, b] = [(i / steps) * Math.PI, (j / steps) * Math.PI * 2]
    return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]
  }
  const add = (...corners) => {
    const middle = [0, 1, 2].map((k) => corners.reduce((sum, c) => sum + c[k], 0) / 3)
    if (!keep(middle)) return
    const order = inwards ? [corners[0], corners[2], corners[1]] : corners
    for (const corner of order) {
      indices.push(positions.length / 3)
      positions.push(...corner.map((value) => value * radius))
    }
  }
  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < steps; j += 1) {
      const [a, b, c, d] = [point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j)]
      if (i < steps - 1) add(a, c, d)
      if (i > 0) add(a, b, c)
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

function together(...shapes) {
  const positions = shapes.flatMap((shape) => [...shape.positions])
  let first = 0
  const indices = shapes.flatMap((shape) => {
    const moved = [...shape.indices].map((v) => v + first)
    first += shape.positions.length / 3
    return moved
  })
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

/** How well the normals agree with the way out of the middle, per vertex. */
const outward = ({ positions: p, normals: n }) =>
  Array.from({ length: p.length / 3 }, (_, v) => {
    const length = Math.hypot(p[v * 3], p[v * 3 + 1], p[v * 3 + 2])
    return (
      (p[v * 3] * n[v * 3] + p[v * 3 + 1] * n[v * 3 + 1] + p[v * 3 + 2] * n[v * 3 + 2]) / length
    )
  })

describe('surface repairs', () => {
  it('joins the corners of a ball into one closed piece', () => {
    const joined = joinCorners(ball())
    expect(joined.positions.length / 3).toBe(16 * 15 + 2)
    expect(piecesOf(joined).pieces).toBe(1)
    expect([...edgeUse(joined).values()].every((n) => n === 2)).toBe(true)
  })

  it('keeps the two sides of a thin sheet apart', () => {
    const positions = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0])
    const joined = joinCorners({ positions, indices: Uint32Array.from([0, 1, 2, 3, 4, 5]) })
    expect(joined.positions.length / 3).toBe(6)
  })

  it('keeps a sharp edge sharp when asked to', () => {
    // Two squares that meet at a right angle.
    const positions = Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1])
    const indices = Uint32Array.from([0, 1, 2, 0, 2, 3, 0, 3, 5, 0, 5, 4])
    expect(joinCorners({ positions, indices }).positions.length / 3).toBe(6)
    const sharp = joinSharp({ positions, indices })
    expect(sharp.positions.length / 3).toBe(8)
    for (let i = 0; i < sharp.normals.length; i += 3) {
      expect(Math.max(...sharp.normals.slice(i, i + 3).map(Math.abs))).toBeCloseTo(1, 5)
    }
  })

  it('turns a ball that faces inwards, but not the wall of a hollow', () => {
    expect(
      Math.min(...outward(faceOutwards(joinCorners(ball({ inwards: true }))))),
    ).toBeGreaterThan(0.9)
    const hollow = joinCorners(together(ball(), ball({ radius: 0.8, inwards: true })))
    expect(faceOutwards(hollow)).toBe(hollow)
  })

  it('turns a pierced ball too, and one of two balls that only stand close together', () => {
    const pierced = joinCorners(ball({ inwards: true, keep: ([, y]) => y < 0.8 }))
    expect(Math.min(...outward(faceOutwards(pierced)))).toBeGreaterThan(0.9)

    // The smaller ball lies in the box of the larger one, but not in the ball itself.
    const small = ball({ radius: 0.1, inwards: true })
    small.positions = small.positions.map((value) => value + 0.85)
    const both = faceOutwards(joinCorners(together(ball(), small)))
    const { pieceOf } = piecesOf(both)
    const corner = pieceOf.findIndex((piece) => piece === 1)
    const middle = [0.85, 0.85, 0.85]
    const along = middle.map(
      (value, k) => (both.positions[corner * 3 + k] - value) * both.normals[corner * 3 + k],
    )
    expect(along.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0)
  })

  it('makes a coarse ball rounder without moving its vertices', () => {
    const coarse = joinCorners(ball({ steps: 8 }))
    const finer = roundOff(coarse)
    expect(finer.indices.length).toBe(coarse.indices.length * 4)
    expect(finer.positions.slice(0, coarse.positions.length)).toEqual(coarse.positions)
    const p = finer.positions
    for (let v = 0; v < p.length; v += 3) {
      expect(Math.hypot(p[v], p[v + 1], p[v + 2])).toBeGreaterThan(0.97)
      expect(Math.hypot(p[v], p[v + 1], p[v + 2])).toBeLessThan(1.02)
    }
  })
})

describe('closing a cut window', () => {
  const cut = () => joinCorners(ball({ steps: 24, keep: ([, y]) => y < 0.8 }))

  it('finds the rim and fills it with a patch that keeps the curve of the wall', () => {
    const open = cut()
    const rims = openRims(open)
    expect(rims).toHaveLength(1)
    const closed = closeWindow(open, rims[0])
    expect(openRims(closed)).toHaveLength(0)
    expect([...edgeUse(closed).values()].every((n) => n === 2)).toBe(true)
    expect(closed.positions.slice(0, open.positions.length)).toEqual(open.positions)
    // A flat lid would leave the top of the ball at 0.8.
    const p = closed.positions
    let top = 0
    for (let v = open.positions.length; v < p.length; v += 3) top = Math.max(top, p[v + 1])
    expect(top).toBeGreaterThan(0.93)
    expect(top).toBeLessThan(1.07)
    expect(Math.min(...outward(closed))).toBeGreaterThan(0.9)
  })

  it('refuses when there is no rim near the given place', () => {
    expect(() => closeWindowAt([0, -1, 0])(cut())).toThrow('not found')
  })
})

describe('tissue masks', () => {
  it('knows which parts of the muscular system are no muscle', () => {
    expect(isSinew('iliotibial-tract-left')).toBe(true)
    expect(isSinew('subacromial-bursa-left')).toBe(true)
    expect(isSinew('biceps-brachii-left')).toBe(false)
    expect(isSinew('tensor-fasciae-latae-left')).toBe(false)
  })

  it('reads the tissue from the original materials', () => {
    const bone = masksFor('skeletal', 'femur-left')
    expect(bone.z('Cartilage')).toBe(true)
    expect(bone.z('Bone')).toBe(false)
    expect(bone.w('Suture-sagittal')).toBe(true)
    expect(bone.w(undefined)).toBe(false)
    const tooth = masksFor('skeletal', 'upper-canine-left')
    expect(tooth.w('Teeth')).toBe(true)
    expect(tooth.w('Teeth-roots')).toBe(false)
    expect(masksFor('muscular', 'subacromial-bursa-left').z).toBe(true)
    expect(masksFor('nervous', 'pons')).toEqual({ z: null, w: null })
  })

  it('is full inside the marked area, empty far away and soft between', () => {
    const shape = joinCorners(ball())
    const marked = Array.from(
      { length: shape.indices.length / 3 },
      (_, t) => shape.positions[shape.indices[t * 3] * 3 + 1] > 0,
    )
    const mask = vertexMask(shape, marked, 1)
    const at = (y) => mask[Array.from(mask).findIndex((_, v) => shape.positions[v * 3 + 1] === y)]
    expect(at(1)).toBe(255)
    expect(at(-1)).toBe(0)
    expect([...mask].some((value) => value > 60 && value < 200)).toBe(true)
  })

  it('writes open crease light and the masks into the detail', () => {
    const shape = joinCorners(ball({ steps: 6 }))
    setMasks(shape, { z: true, w: null }, null)
    expect([...shape.detail.slice(0, 4)]).toEqual([255, 255, 255, 0])
  })
})
