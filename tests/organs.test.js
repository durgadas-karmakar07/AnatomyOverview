import { describe, expect, it } from 'vitest'
import { addExtras } from '../pipeline/models/extras.js'
import { axisOf, turnOnto } from '../pipeline/models/organs-bowel.js'
import { evenMove, mirrorPlane, uprightMove, wholeOf } from '../pipeline/models/organs-brain.js'
import {
  carried,
  evened,
  massOf,
  pushedOff,
  spaced,
  spreadMove,
} from '../pipeline/models/organs-fit.js'
import { closeTo, keptWithin } from '../pipeline/models/organs-kidney.js'
import { BOWEL_CUTS, KIDNEY, ORGAN_EXTRAS, nodeName } from '../pipeline/models/organs-parts.js'
import {
  cellAt,
  distances,
  gridOver,
  markSurface,
  placeOf,
  roomInside,
  slopeAt,
  valueAt,
} from '../pipeline/models/organs-space.js'
import { cutAfter, divide, radiusAt, stretch, tubeOf } from '../pipeline/models/organs-tube.js'
import { smoothNormals } from '../pipeline/models/mesh.js'

/** A closed form made of rings of points: round balls and straight tubes. */
function rings(list, around = 24) {
  const positions = []
  for (const { y, r } of list) {
    for (let i = 0; i < around; i += 1) {
      const angle = (2 * Math.PI * i) / around
      positions.push(r * Math.sin(angle), y, r * Math.cos(angle))
    }
  }
  const indices = []
  for (let ring = 0; ring + 1 < list.length; ring += 1) {
    for (let i = 0; i < around; i += 1) {
      const next = (i + 1) % around
      const [a, b] = [ring * around + i, ring * around + next]
      indices.push(a, b, a + around, b, b + around, a + around)
    }
  }
  const [low, high] = [positions.length / 3, positions.length / 3 + 1]
  positions.push(0, list[0].y, 0, 0, list.at(-1).y, 0)
  const top = (list.length - 1) * around
  for (let i = 0; i < around; i += 1) {
    const next = (i + 1) % around
    indices.push(low, next, i, high, top + i, top + next)
  }
  const [p, t] = [Float32Array.from(positions), Uint32Array.from(indices)]
  return { positions: p, normals: smoothNormals(p, t), indices: t, detail: null, pattern: null }
}

const ball = (radius, steps = 16) =>
  rings(
    Array.from({ length: steps - 1 }, (_, i) => {
      const angle = (Math.PI * (i + 1)) / steps
      return { y: -radius * Math.cos(angle), r: radius * Math.sin(angle) }
    }),
  )

/** A tube along y, 0.1 m long, with a waist in the middle when `waist` is given. */
const tube = (radius, waist = radius) =>
  rings(Array.from({ length: 51 }, (_, i) => ({ y: i * 0.002, r: i === 25 ? waist : radius })))

const moved = (shape, [x, y, z]) => carried(shape, (a, b, c) => [a + x, b + y, c + z])
const heights = ({ positions }) => positions.filter((_, i) => i % 3 === 1)

describe('fitting organs', () => {
  it('measures a body and moves it onto another', () => {
    const from = ball(0.02)
    const to = carried(from, (x, y, z) => [x * 2 + 0.1, y + 0.2, z - 0.3])
    const mass = massOf([to])
    expect(mass.volume).toBeCloseTo(massOf([from]).volume * 2, 7)
    ;[0.1, 0.2, -0.3].forEach((value, k) => expect(mass.middle[k]).toBeCloseTo(value, 5))
    const place = spreadMove(massOf([from]), mass)(0.01, 0.01, 0)
    ;[0.12, 0.21, -0.3].forEach((value, k) => expect(place[k]).toBeCloseTo(value, 4))
  })

  it('keeps only points that are far enough from each other', () => {
    const points = [0, 0.001, 0.0049, 0.0051, 0.02].map((x) => ({ place: [x, 0, 0] }))
    expect(spaced(points, 0.005).map(({ place }) => place[0])).toEqual([0, 0.0051, 0.02])
  })

  it('evens out a pit without shrinking the body', () => {
    const smooth = ball(0.02)
    const pitted = { ...smooth, positions: smooth.positions.slice() }
    const vertex = 7 * 24
    for (let k = 0; k < 3; k += 1) pitted.positions[vertex * 3 + k] *= 0.8
    const result = evened(pitted, 6)
    const depth = Math.hypot(...result.positions.subarray(vertex * 3, vertex * 3 + 3))
    expect(depth).toBeGreaterThan(0.0185)
    expect(massOf([result]).volume / massOf([smooth]).volume).toBeGreaterThan(0.97)
  })

  it('pushes a tube off an organ and leaves the far end alone', () => {
    const organ = moved(ball(0.02), [0, 0.05, 0.027])
    const straight = tube(0.01)
    // The organ reaches to z = 0.007 in the middle and 0.0072 at the edge of what is looked at.
    const front = (shape) => {
      let most = -Infinity
      for (let i = 0; i < shape.positions.length; i += 3) {
        if (Math.abs(shape.positions[i + 1] - 0.05) < 0.003) {
          most = Math.max(most, shape.positions[i + 2])
        }
      }
      return most
    }
    const pushed = pushedOff(straight, [organ], [0, 0, -1])
    expect(front(straight)).toBeCloseTo(0.01, 4)
    expect(front(pushed)).toBeLessThan(0.0074)
    expect(pushed.positions[2]).toBeCloseTo(straight.positions[2], 3)
  })

  it('puts places back under the surface of an organ', () => {
    const within = keptWithin(ball(0.02, 40), 0.001)
    expect(Math.hypot(...within(0.03, 0, 0))).toBeCloseTo(0.019, 3)
    expect(within(0.005, 0, 0)).toEqual([0.005, 0, 0])
  })

  it('keeps the outside of a shell only', () => {
    const [outer, inner] = [ball(0.02), ball(0.01)]
    expect(closeTo(outer, outer, 0.001).indices).toHaveLength(outer.indices.length)
    expect(closeTo(inner, outer, 0.001).indices).toHaveLength(0)
  })
})

describe('the two halves of the brain', () => {
  it('finds the plane between them and turns it upright', () => {
    const [c, s] = [Math.cos(0.1), Math.sin(0.1)]
    const at = (x, y, z) => [c * x - s * y + 0.03, s * x + c * y, z]
    const plane = mirrorPlane([
      [at(-0.02, 0.01, 0.03), at(0.02, 0.01, 0.03)],
      [at(-0.04, -0.03, 0), at(0.04, -0.03, 0)],
    ])
    const m = uprightMove(plane)
    const [x, y, z] = at(0.02, 0.01, 0.03)
    expect(m[0] * x + m[4] * y + m[8] * z + m[12]).toBeCloseTo(0.02, 6)
  })

  it('finds the even move between pairs of places', () => {
    const places = [
      [0.01, 0, 0],
      [0.02, 0.05, 0.01],
      [0.03, 0.01, 0.06],
    ]
    const pairs = places.map(([x, y, z]) => ({ from: [x, y, z], to: [x * 1.1, 1 - z, y] }))
    const { move, scales, degrees } = evenMove(pairs)
    expect(scales[0]).toBeCloseTo(1.1, 6)
    expect(scales[1]).toBeCloseTo(1, 6)
    expect(degrees).toBeCloseTo(90, 4)
    move([0.02, 0.05, 0.01]).forEach((v, k) => expect(v).toBeCloseTo([0.022, 0.99, 0.05][k], 6))
  })

  it('joins a half and its mirror image into one body', () => {
    const half = moved(ball(0.02), [0.02, 0, 0])
    const { positions } = wholeOf(half)
    const xs = positions.filter((_, i) => i % 3 === 0)
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 6)
  })
})

describe('room for organs', () => {
  const grid = gridOver({ min: [-0.03, -0.03, -0.03], max: [0.03, 0.03, 0.03] }, 0.001)

  it('knows its cells', () => {
    const cell = cellAt(grid, 0.01, -0.02, 0.005)
    placeOf(grid, cell).forEach((v, k) => expect(v).toBeCloseTo([0.01, -0.02, 0.005][k], 6))
    expect(cellAt(grid, 0.05, 0, 0)).toBe(-1)
  })

  it('measures how far a place is from the walls', () => {
    const marks = new Uint8Array(grid.size[0] * grid.size[1] * grid.size[2])
    marks[cellAt(grid, 0, 0, 0)] = 1
    const far = distances(grid, marks)
    expect(far[cellAt(grid, 0.003, 0.004, 0)]).toBeCloseTo(0.005, 6)
    expect(far[cellAt(grid, -0.02, 0.02, 0.01)]).toBeCloseTo(0.03, 6)
  })

  it('finds the inside of a hollow body', () => {
    const walls = markSurface(grid, ball(0.02, 40))
    const room = roomInside(grid, walls, [0, 0, 0], 0.002)
    expect(valueAt(grid, room, 0, 0, 0)).toBeGreaterThan(0.017)
    expect(valueAt(grid, room, 0.028, 0, 0)).toBeLessThan(-0.005)
    expect(slopeAt(grid, room, 0.012, 0, 0)[0]).toBeLessThan(-0.8)
  })
})

describe('tubes', () => {
  const straight = tubeOf(tube(0.01), [0, 0, 0], 0.011)

  it('follows the middle line and measures the width', () => {
    expect(straight.line.at(-1).length).toBeGreaterThan(0.09)
    const cut = cutAfter(straight, 0.045)
    expect(cut.direction[1]).toBeCloseTo(1, 3)
    expect(radiusAt(straight, cut)).toBeCloseTo(0.01, 3)
  })

  it('cuts without a gap or an overlap', () => {
    const cut = cutAfter(straight, 0.045)
    const [first, second] = [stretch(straight, null, cut), stretch(straight, cut, null)]
    expect(Math.max(...heights(first))).toBeCloseTo(cut.place[1], 5)
    expect(Math.min(...heights(second))).toBeCloseTo(cut.place[1], 5)
    const area = ({ positions: p, indices }) => {
      let sum = 0
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => indices[i + k] * 3)
        const u = [0, 1, 2].map((k) => p[b + k] - p[a + k])
        const v = [0, 1, 2].map((k) => p[c + k] - p[a + k])
        sum +=
          Math.hypot(
            u[1] * v[2] - u[2] * v[1],
            u[2] * v[0] - u[0] * v[2],
            u[0] * v[1] - u[1] * v[0],
          ) / 2
      }
      return sum
    }
    expect(area(first) + area(second)).toBeCloseTo(area(straight.shape), 7)
  })

  it('divides a surface where the values pass zero', () => {
    const shape = ball(0.02)
    const values = Float32Array.from(heights(shape), (y) => y - 0.005)
    const [below, above] = divide(shape, values)
    expect(Math.max(...heights(below))).toBeCloseTo(0.005, 6)
    expect(Math.min(...heights(above))).toBeCloseTo(0.005, 6)
  })

  it('finds the axis of a ring and turns it', () => {
    const flat = carried(ball(0.02), (x, y, z) => [x, y * 0.2, z])
    const axis = axisOf(flat)
    expect(Math.abs(axis[1])).toBeCloseTo(1, 5)
    turnOnto(
      [0, 1, 0],
      [1, 0, 0],
    )([0, 2, 0]).forEach((v, k) => expect(v).toBeCloseTo([2, 0, 0][k], 6))
  })
})

describe('the list of his added parts', () => {
  it('names every part once, with a node and a parent', () => {
    const ids = ORGAN_EXTRAS.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...BOWEL_CUTS, ...KIDNEY].every(({ parent }) => parent)).toBe(true)
    expect(nodeName({ name: 'Renal cortex', side: 'left' })).toBe('Renal cortex.l')
  })

  it('marks only scanned parts as scans', () => {
    const originOf = (id) => ORGAN_EXTRAS.find((extra) => extra.id === id).origin
    expect(originOf('renal-cortex-left')).toBe('scan')
    expect(originOf('ileocaecal-valve')).toBe('scan')
    expect(originOf('renal-pelvis-left')).toBeUndefined()
    expect(originOf('caecum')).toBeUndefined()
  })

  it('points a shortened part to its new shape, and back when it is gone', () => {
    const file = 'models/visceral-desktop.glb'
    const index = {
      structures: [
        { id: 'small-intestine', system: 'visceral', parent: null, children: ['jejunum'] },
        {
          id: 'jejunum',
          system: 'visceral',
          parent: 'small-intestine',
          children: [],
          mesh: { file, node: 'Jejunum' },
        },
      ],
    }
    const nodeOf = (nodes, from) =>
      addExtras(from, [], new Map(), () => new Set(nodes)).structures[1].mesh.node
    expect(nodeOf(['Jejunum', 'Jejunum.part'], index)).toBe('Jejunum.part')
    expect(nodeOf(['Jejunum'], index)).toBe('Jejunum')
  })
})
