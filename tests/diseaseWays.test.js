import { describe, expect, it } from 'vitest'
import { STEP_SECONDS, cameraFor, grownAt, moverAt, moversIn } from '../src/viewer/diseaseMotion.js'
import { Roads, boxOf, frontOf, pictureOf, spotsOf } from '../src/viewer/diseaseRoutes.js'
import {
  distance,
  evenly,
  lengthOf,
  makeNet,
  nearestNode,
  placeAt,
  shortestWay,
  smoothWay,
  softArc,
  waysFrom,
} from '../src/viewer/diseaseWays.js'

/** The surface of a straight tube, as rings of points. */
function tube(from, to, radius = 0.004, step = 0.004) {
  const count = Math.round(distance(from, to) / step)
  const points = []
  for (let i = 0; i <= count; i += 1) {
    const at = from.map((value, axis) => value + ((to[axis] - value) * i) / count)
    for (let k = 0; k < 6; k += 1) {
      const angle = (k / 6) * Math.PI * 2
      points.push(at[0] + Math.cos(angle) * radius, at[1], at[2] + Math.sin(angle) * radius)
    }
  }
  return points
}

describe('ways through the tubes of the body', () => {
  const trunk = { id: 'trunk', points: tube([0, 0, 0], [0, 0.5, 0]) }
  const branch = { id: 'branch', points: tube([0, 0.5, 0], [0.2, 0.5, 0]) }

  it('leads along the tubes and round their corner', () => {
    const net = makeNet([trunk, branch])
    const { way, off } = waysFrom(net, [0, 0, 0])([0.2, 0.5, 0])
    expect(off).toBeLessThan(0.01)
    expect(lengthOf(smoothWay(way))).toBeGreaterThan(0.6)
    expect(lengthOf(smoothWay(way))).toBeLessThan(0.75)
    // It runs through the middle of the trunk, not along its wall.
    const inTrunk = way.filter(([, y]) => y > 0.1 && y < 0.4)
    expect(Math.max(...inTrunk.map(([x, , z]) => Math.hypot(x, z)))).toBeLessThan(0.003)
  })

  it('joins tubes over a small gap and stops before a large one', () => {
    const near = { id: 'near', points: tube([0, 0.53, 0], [0, 0.8, 0]) }
    const far = { id: 'far', points: tube([0, 0.7, 0], [0, 0.9, 0]) }
    const goal = [0, 0.9, 0]
    expect(waysFrom(makeNet([trunk, near]), [0, 0, 0])([0, 0.8, 0]).off).toBeLessThan(0.01)
    const stopped = waysFrom(makeNet([trunk, far]), [0, 0, 0])(goal)
    expect(stopped.off).toBeCloseTo(0.4, 1)
  })

  it('prefers a large vessel to a short cut through small ones', () => {
    const small = { id: 'small', points: tube([0, 0, 0], [0.2, 0.5, 0]) }
    const mains = [trunk, branch].map((each) => ({ ...each, main: true }))
    const net = makeNet([...mains, small])
    const way = shortestWay(
      net,
      nearestNode(net, [0, 0, 0]).node,
      nearestNode(net, [0.2, 0.5, 0]).node,
    )
    expect(new Set(way.slice(3, -3).map((node) => net.ids[net.tubes[node]]))).not.toContain('small')
  })

  it('has no way in an empty net', () => {
    expect(waysFrom(makeNet([]), [0, 0, 0])).toBeNull()
  })

  it('spaces a way evenly and keeps its ends', () => {
    const way = evenly(
      [
        [0, 0, 0],
        [0, 0.1, 0],
        [0, 1, 0],
      ],
      0.1,
    )
    expect(way).toHaveLength(11)
    expect(way.at(-1)).toEqual([0, 1, 0])
    expect(placeAt(way, 0.5)[1]).toBeCloseTo(0.5)
    const arc = softArc([0, 0, 0], [0, 1, 0])
    expect(arc[0]).toEqual([0, 0, 0])
    expect(distance(arc.at(-1), [0, 1, 0])).toBeCloseTo(0)
    expect(arc[Math.floor(arc.length / 2)][2]).toBeGreaterThan(0.05)
  })
})

const cube = ([x, y, z], half) =>
  [-1, 1].flatMap((a) =>
    [-1, 1].flatMap((b) => [-1, 0, 1].flatMap((c) => [x + a * half, y + b * half, z + c * half])),
  )

const PARTS = {
  'left-lung': cube([0.08, 1.25, 0], 0.05),
  'right-lung': cube([-0.08, 1.25, 0], 0.05),
  liver: cube([-0.05, 1.1, 0], 0.05),
  'left-ventricle': cube([0.04, 1.28, 0.02], 0.02),
  trachea: tube([0, 1.46, 0], [0, 1.3, 0]),
}
const GROUPS = {
  lungs: ['left-lung', 'right-lung'],
  'tracheobronchial-tree': ['trachea'],
}
const roads = () =>
  new Roads({
    body: 'man',
    partsIn: (id) => (PARTS[id] ? [id] : (GROUPS[id] ?? [])),
    points: (id) => PARTS[id] ?? [],
  })
const named = (key, role = 'target', more = {}) => ({
  key,
  ids: [key],
  role,
  parts: GROUPS[key] ?? [key],
  system: false,
  depth: 0,
  ...more,
})
const plan = (step, more) => ({
  step,
  at: 0,
  groups: [],
  routes: [],
  ways: [],
  doors: [],
  origin: [],
  first: [],
  settled: [],
  relief: null,
  lumps: false,
  ...more,
})

describe('the places of a step', () => {
  it('lets germs in by the nose and down the windpipe to both lungs', () => {
    const doors = [{ key: 'air', tube: 'air' }]
    const picture = pictureOf(plan('entry', { doors, groups: [named('lungs')] }), roads())
    expect(picture.flows).toHaveLength(2)
    for (const { way } of picture.flows) {
      expect(way[0][2]).toBeGreaterThan(0.2)
      expect(way.some(([x, y]) => Math.abs(x) < 0.01 && y < 1.42 && y > 1.32)).toBe(true)
    }
    expect(picture.stains.map(({ key, from, to }) => [key, from, to])).toEqual([['lungs', 0, 1]])
  })

  it('goes through the heart with the blood, and by a soft arc without a way', () => {
    const groups = [named('left-lung', 'start'), named('liver')]
    const byBlood = pictureOf(
      plan('spread', { ways: ['blood'], groups, origin: [groups[0]] }),
      roads(),
    )
    const nearHeart = byBlood.flows[0].way.map((place) => distance(place, [0.04, 1.28, 0.02]))
    expect(Math.min(...nearHeart)).toBeLessThan(0.02)
    const byArc = pictureOf(plan('spread', { groups, origin: [groups[0]] }), roads())
    expect(byArc.flows).toHaveLength(1)
    expect(distance(byArc.flows[0].way.at(-1), frontOf(PARTS.liver))).toBeLessThan(0.01)
  })

  it('takes no way through the heart to a neighbour, and rests on the surface of the goal', () => {
    const groups = [named('left-lung', 'start'), named('liver')]
    const by = new Roads(roads().geo)
    expect(by.between(['blood'], [0, 1.4, 0], [0, 1.46, 0])).toEqual(
      by.between([], [0, 1.4, 0], [0, 1.46, 0]),
    )
    const [flow] = pictureOf(plan('spread', { groups, origin: [groups[0]] }), roads()).flows
    expect(flow.rests.length).toBeGreaterThan(0)
    const surface = []
    for (let i = 0; i < PARTS.liver.length; i += 3) surface.push([...PARTS.liver.slice(i, i + 3)])
    for (const place of flow.rests) {
      expect(Math.min(...surface.map((point) => distance(point, place)))).toBeLessThan(1e-6)
    }
  })

  it('lets germs drift through the vessels when the sentence names the blood and no organ', () => {
    const doors = [{ key: 'air', tube: 'air' }]
    const inBlood = pictureOf(plan('spread', { ways: ['blood'], doors, groups: [] }), roads())
    expect(inBlood.flows.length).toBeGreaterThan(0)
    expect(inBlood.flows.every(({ passes }) => passes)).toBe(true)
    expect(inBlood.stains).toEqual([])
    expect(pictureOf(plan('spread', { doors, groups: [] }), roads()).flows).toEqual([])
  })

  it('does not break when a body lacks the parts', () => {
    const picture = pictureOf(
      plan('spread', { groups: [named('spleen')], ways: ['nerves'] }),
      roads(),
    )
    expect(picture.flows).toEqual([])
    expect(picture.stains).toEqual([])
    expect(Number.isFinite(picture.box.size)).toBe(true)
  })

  it('gives both lungs a spot, and grows a small tumour next to the large one', () => {
    expect(spotsOf(named('lungs'), roads().geo)).toHaveLength(2)
    const groups = [named('left-lung', 'start'), named('liver')]
    const { lumps } = pictureOf(
      plan('spread', { lumps: true, groups, origin: [groups[0]], first: [groups[0]] }),
      roads(),
    )
    expect(lumps.map(({ from, to }) => [from, to])).toEqual([
      [1, 1],
      [0, 1],
    ])
    expect(lumps[1].radius).toBeLessThan(lumps[0].radius)
  })
})

describe('the picture at one moment', () => {
  const picture = {
    flows: [
      {
        way: [
          [0, 0, 0],
          [0, 1, 0],
        ],
        end: { at: [0, 1, 0], size: 0.05 },
        count: 6,
      },
    ],
    swarms: [],
  }

  it('brings every mover to its goal by the end of a step', () => {
    const movers = moversIn(picture, 1, { unit: 0.01 })
    expect(movers).toHaveLength(6)
    expect(moverAt(movers[5], 0, 0).size).toBe(0)
    for (const mover of movers) {
      const { place, size } = moverAt(mover, 1, STEP_SECONDS)
      expect(size).toBeGreaterThan(0.5)
      expect(distance(place, [0, 1, 0])).toBeLessThan(0.08)
    }
  })

  it('leaves cells that only pass by along the way, not in a heap at its end', () => {
    const [flow] = picture.flows
    const passing = { flows: [{ ...flow, passes: true }], swarms: [] }
    const heights = moversIn(passing, 1, { unit: 0.01 }).map(
      (mover) => moverAt(mover, 1, STEP_SECONDS).place[1],
    )
    expect(Math.min(...heights)).toBeLessThan(0.25)
    expect(heights.filter((height) => height > 0.9)).toHaveLength(1)
  })

  it('clears germs with treatment as far as its sentences go', () => {
    const swarms = Array.from({ length: 200 }, (_, i) => [i, 0, 0])
    const left = (relief) =>
      moversIn({ flows: [], swarms }, 1, { unit: 0.01, relief }).filter(
        (mover) => moverAt(mover, 1, 0).size > 0,
      ).length
    expect(left(0)).toBe(0)
    expect(left(0.6)).toBeGreaterThan(90)
    expect(left(0.6)).toBeLessThan(150)
  })

  it('grows and fades between two sizes', () => {
    const stain = { from: 0, to: 1, begin: 0.5, finish: 1 }
    expect([0.2, 0.75, 1].map((share) => grownAt(stain, share))).toEqual([0, 0.5, 1])
  })

  it('frames a box beside the panels', () => {
    const box = boxOf([-0.2, 1, -0.1, 0.2, 1.4, 0.1])
    const free = { width: 800, height: 700, fov: 35, azimuth: 0 }
    const open = cameraFor(box, { ...free, covered: { left: 0, right: 0, top: 0, bottom: 0 } })
    const phone = cameraFor(box, { ...free, covered: { left: 0, right: 0, top: 0, bottom: 350 } })
    expect(open.target).toEqual(box.centre)
    expect(phone.distance).toBeGreaterThan(open.distance)
    // The body moves up on the screen when the panel is below it.
    expect(phone.target[1]).toBeLessThan(open.target[1])
  })
})
