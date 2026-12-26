import { describe, expect, it } from 'vitest'
import { breathAt, chestRig } from '../src/motion/chest.js'
import { dotAt, flowsOf } from '../src/motion/flows.js'
import { CHAMBER_VALVES, HEART_KEYS, VENTRICLES, beatAt, heartRig } from '../src/motion/heart.js'
import { angleBetween, blendOf, jointParts, jointRig, keysFor } from '../src/motion/joints.js'
import { MOTIONS, motionFor, phaseAt, phaseParts, poseAt } from '../src/motion/motions.js'
import { boundsOf, join, middleOf, nearest, turned, widest } from '../src/motion/space.js'
import { parseActivity } from '../src/viewer/activitySlice.js'
import { buildIndex } from '../src/viewer/data.js'

/** Points on a tube between two places. */
function tube([ax, ay, az], [bx, by, bz], radius, { rings = 24, around = 10 } = {}) {
  const points = []
  for (let i = 0; i <= rings; i += 1) {
    const at = i / rings
    for (let k = 0; k < around; k += 1) {
      const angle = (k / around) * Math.PI * 2
      points.push(
        ax + (bx - ax) * at + Math.cos(angle) * radius,
        ay + (by - ay) * at,
        az + (bz - az) * at + Math.sin(angle) * radius,
      )
    }
  }
  return points
}

function ball([x, y, z], radius) {
  const points = []
  for (let i = 0; i < 400; i += 1) {
    const height = 1 - (2 * (i + 0.5)) / 400
    const ring = Math.sqrt(1 - height * height)
    const angle = i * 2.399963
    points.push(
      x + Math.cos(angle) * ring * radius,
      y + height * radius,
      z + Math.sin(angle) * ring * radius,
    )
  }
  return points
}

const geoOf = (points) => ({
  body: 'man',
  points: (id) => points[id] ?? new Float32Array(0),
  partsIn: (id) => (points[id] ? [id] : []),
})
const outwards = (points) => {
  const [x, , z] = middleOf(points)
  const normals = new Float32Array(points.length)
  for (let i = 0; i < points.length; i += 3) {
    const length = Math.hypot(points[i] - x, points[i + 2] - z) || 1
    normals.set([(points[i] - x) / length, 0, (points[i + 2] - z) / length], i)
  }
  return normals
}
const moved = (points, change) => points.map((value, i) => value + change[i])
const placeOf = (points, i) => [...points.slice(i * 3, i * 3 + 3)]

const ARM = Object.fromEntries(
  Object.entries({
    'humerus-left': [
      ...tube([0.2, 1.4, 0], [0.2, 1.1, 0], 0.012),
      // The two knuckles at the elbow make the lower end wide from side to side.
      ...tube([0.17, 1.11, 0], [0.17, 1.1, 0], 0.008),
      ...tube([0.23, 1.11, 0], [0.23, 1.1, 0], 0.008),
    ],
    'scapula-left': ball([0.15, 1.38, -0.05], 0.04),
    'radius-left': tube([0.215, 1.09, 0], [0.215, 0.85, 0], 0.008),
    'ulna-left': tube([0.185, 1.09, 0], [0.185, 0.85, 0], 0.008),
    'capitate-bone-left': ball([0.2, 0.83, 0], 0.01),
    'brachialis-muscle-left': tube([0.2, 1.3, 0.025], [0.19, 1.05, 0.012], 0.01),
  }).map(([id, points]) => [id, Float32Array.from(points)]),
)

const structure = (id, system, parent, more = {}) => ({
  id,
  name: id,
  system,
  parent,
  side: id.endsWith('-left') ? 'left' : null,
  mesh: { node: id },
  ...more,
})
const armBones = Object.keys(ARM).filter((id) => !/muscle|scapula/.test(id))
const index = buildIndex({
  systems: [
    { id: 'skeletal', models: {} },
    { id: 'muscular', models: {} },
  ],
  structures: [
    {
      id: 'bones-of-free-part-of-upper-limb',
      name: 'Bones',
      system: 'skeletal',
      children: armBones,
    },
    ...armBones.map((id) => structure(id, 'skeletal', 'bones-of-free-part-of-upper-limb')),
    structure('scapula-left', 'skeletal', null),
    structure('brachialis-muscle-left', 'muscular', null),
  ],
})

describe('Movement in a joint', () => {
  const geo = geoOf(ARM)
  const rig = jointRig('elbow', geo, index)
  const shapeOf = (id) => rig.shape(id, ARM[id], outwards(ARM[id]))

  it('finds the bones and muscles of the joint in the body', () => {
    const { bones, muscles } = jointParts('elbow', index)
    expect(bones.lower).toEqual(['radius-left', 'ulna-left', 'capitate-bone-left'])
    expect(muscles.work0).toEqual(['brachialis-muscle-left'])
  })

  it('turns the forearm to the front and leaves the upper arm where it is', () => {
    const wrist = 24 * 10
    const start = placeOf(ARM['radius-left'], wrist)
    const { places } = shapeOf('radius-left')
    const end = placeOf(moved(ARM['radius-left'], places.at(-1)), wrist)
    expect(end[1]).toBeGreaterThan(start[1] + 0.2)
    expect(end[2]).toBeGreaterThan(0.1)
    const elbow = [0.2, 1.1, 0]
    const way = (place) => place.map((value, axis) => value - elbow[axis])
    expect(angleBetween(way(start), way(end))).toBeCloseTo(132, -0.5)
    for (const change of shapeOf('humerus-left').places) {
      expect(Math.max(...change.map(Math.abs))).toBe(0)
    }
  })

  it('keeps bones in one piece in every key', () => {
    const points = ARM['ulna-left']
    const far = (list) =>
      Math.hypot(...placeOf(list, 0).map((value, axis) => value - placeOf(list, 200)[axis]))
    for (const change of shapeOf('ulna-left').places) {
      expect(far(moved(points, change))).toBeCloseTo(far(points), 5)
    }
  })

  it('keeps muscles on the bones they lie on', () => {
    const points = ARM['brachialis-muscle-left']
    const end = moved(points, shapeOf('brachialis-muscle-left').places.at(-1))
    expect(Math.hypot(...placeOf(shapeOf('brachialis-muscle-left').places.at(-1), 0))).toBeLessThan(
      0.004,
    )
    const forearm = moved(ARM['ulna-left'], shapeOf('ulna-left').places.at(-1))
    const last = points.length / 3 - 1
    const before = nearest(ARM['ulna-left'], placeOf(points, last))
    expect(nearest(forearm, placeOf(end, last))).toBeLessThan(before + 0.008)
  })

  it('goes from key to key without a jump', () => {
    expect(keysFor(-132)).toHaveLength(6)
    expect(blendOf(0, 4)).toEqual([0, 0, 0, 0])
    expect(blendOf(1, 4)).toEqual([0, 0, 0, 1])
    const half = blendOf(0.625, 4)
    expect(half[1]).toBeCloseTo(0.5)
    expect(half[2]).toBeCloseTo(0.5)
  })

  it('turns and measures directions', () => {
    const [x, y, z] = turned([0, -1, 0], [1, 0, 0], Math.PI / 2)
    expect([x, y, z].map((value) => Math.round(value) + 0)).toEqual([0, 0, -1])
    const wide = Float32Array.from(tube([-0.1, 0, 0], [0.1, 0, 0], 0.01))
    expect(widest(wide, [0, 1, 0])[0]).toBeCloseTo(1, 1)
  })
})

describe('The heartbeat', () => {
  const HEART = Object.fromEntries(
    Object.entries({
      'left-atrium': ball([0.03, 1.3, 0], 0.025),
      'right-atrium': ball([-0.03, 1.3, 0], 0.025),
      'left-ventricle': ball([0.03, 1.24, 0.01], 0.04),
      'right-ventricle': ball([-0.02, 1.24, 0.02], 0.035),
      'ascending-aorta': tube([0.01, 1.28, 0], [0.01, 1.36, 0], 0.012),
      'aortic-arch': ball([0.01, 1.38, 0], 0.02),
      'pulmonary-trunk': tube([0, 1.28, 0.03], [0.02, 1.34, 0.01], 0.012),
      'left-pulmonary-artery': ball([0.05, 1.35, 0], 0.01),
      'left-atrioventricular-valve': tube([0.03, 1.28, 0], [0.03, 1.26, 0.004], 0.012),
      'superior-vena-cava': tube([-0.03, 1.32, 0], [-0.03, 1.5, 0], 0.01),
    }).map(([id, points]) => [id, Float32Array.from(points)]),
  )
  const geo = geoOf(HEART)
  const ids = Object.keys(HEART)
  const rig = heartRig(geo, ids)

  it('makes the chambers narrower and leaves far vessels alone', () => {
    const points = HEART['left-ventricle']
    const { keys, places } = rig.shape('left-ventricle', points, outwards(points))
    const size = (list) => {
      const { min, max } = boundsOf(list)
      return max[0] - min[0]
    }
    const small = moved(points, places[keys.indexOf(VENTRICLES)])
    expect(size(small)).toBeLessThan(size(points) * 0.92)
    const vein = HEART['superior-vena-cava']
    const change = rig.shape('superior-vena-cava', vein, outwards(vein)).places[1]
    expect(Math.max(...change.slice(-30).map(Math.abs))).toBe(0)
  })

  it('closes the valve between atrium and chamber', () => {
    const points = HEART['left-atrioventricular-valve']
    const { keys, places } = rig.shape('left-atrioventricular-valve', points, outwards(points))
    const shut = moved(points, places[keys.indexOf(CHAMBER_VALVES)])
    const [first, last] = [placeOf(shut, 0), placeOf(shut, points.length / 3 - 1)]
    expect(Math.abs(last[0] - 0.03)).toBeLessThan(Math.abs(first[0] - 0.03))
  })

  it('beats in order and starts again without a jump', () => {
    expect(beatAt(0)).toHaveLength(HEART_KEYS)
    expect(beatAt(0).every((value) => value === 0)).toBe(true)
    expect(Math.max(...beatAt(0.9999))).toBeLessThan(0.001)
    expect(beatAt(0.09)[0]).toBe(1)
    expect(beatAt(0.09)[VENTRICLES]).toBe(0)
    expect(beatAt(0.35)[VENTRICLES]).toBe(1)
    expect(beatAt(0.35)[0]).toBe(0)
  })

  it('moves the blood through the heart without jumps', () => {
    const roads = {
      marks: { ends: [0, 0, 0, 0, 0, [0, 1.04, 0.05]] },
      middle: (id, fallback) => (HEART[id] ? middleOf(HEART[id]) : fallback),
    }
    const flows = flowsOf('heart', roads, { few: true, geo, ids })
    expect(flows).toHaveLength(2)
    for (const flow of flows) {
      for (let k = 0; k < 6; k += 1) {
        let before = null
        for (let turns = 0; turns < 3; turns += 0.004) {
          const dot = dotAt(flow, k, { share: turns % 1, turns })
          if (before && before.size > 0.0003 && dot.size > 0.0003) {
            const far = Math.hypot(...dot.place.map((value, axis) => value - before.place[axis]))
            expect(far).toBeLessThan(0.006)
          }
          before = dot
        }
      }
    }
  })
})

describe('A breath', () => {
  const cage = Array.from({ length: 6 }, (_, i) =>
    Array.from({ length: 60 }, (_, k) => {
      const angle = (k / 60) * Math.PI * 2
      return [Math.cos(angle) * 0.13, 1.1 + i * 0.05, Math.sin(angle) * 0.09]
    }).flat(),
  )
  const dome = []
  for (let x = -0.12; x <= 0.12; x += 0.01) {
    for (let z = -0.08; z <= 0.08; z += 0.01) {
      const out = (x / 0.13) ** 2 + (z / 0.09) ** 2
      if (out < 1) dome.push(x, 1.1 + 0.08 * (1 - out), z)
    }
  }
  const CHEST = {
    rib: Float32Array.from(cage.flat()),
    diaphragm: Float32Array.from(dome),
    lung: Float32Array.from(ball([0.06, 1.27, 0], 0.05)),
  }
  const rig = chestRig(geoOf(CHEST), Object.keys(CHEST), { ribs: ['rib'], lungs: ['lung'] })

  it('brings the diaphragm down and the ribs up and out', () => {
    const { places } = rig.shape('diaphragm', CHEST.diaphragm)
    const middle = nearestIndex(CHEST.diaphragm, [0, 1.18, 0])
    expect(places[0][middle + 1]).toBeLessThan(-0.02)
    const ribs = rig.shape('rib', CHEST.rib).places[0]
    const front = nearestIndex(CHEST.rib, [0, 1.2, 0.09])
    expect(ribs[front + 1]).toBeGreaterThan(0.005)
    expect(ribs[front + 2]).toBeGreaterThan(0.005)
    const side = nearestIndex(CHEST.rib, [0.13, 1.1, 0])
    expect(ribs[side]).toBeGreaterThan(0.005)
  })

  it('starts and ends empty', () => {
    expect(breathAt(0)).toBe(0)
    expect(breathAt(1)).toBe(0)
    expect(breathAt(0.43)).toBe(1)
  })
})

function nearestIndex(points, place) {
  let best = 0
  let far = Infinity
  for (let i = 0; i < points.length; i += 3) {
    const off = Math.hypot(points[i] - place[0], points[i + 1] - place[1], points[i + 2] - place[2])
    if (off < far) {
      far = off
      best = i
    }
  }
  return best
}

describe('The list of animations', () => {
  it('can be linked, and an unknown name opens the first', () => {
    for (const { id } of MOTIONS) {
      expect(parseActivity(`motion.${id}`)).toEqual({ kind: 'motion', at: id })
      expect(motionFor(id).id).toBe(id)
    }
    expect(motionFor('nothing')).toBe(MOTIONS[0])
  })

  it('names what happens at every moment', () => {
    for (const motion of MOTIONS) {
      expect(motion.phases[0].at).toBe(0)
      for (let share = 0; share <= 1; share += 0.05) {
        expect(motion.phases[phaseAt(motion, share)].name).toBeTruthy()
        const { keys, glow } = poseAt(motion, { share, turns: share }, 5)
        for (const value of [...keys, ...glow]) {
          expect(value).toBeGreaterThanOrEqual(0)
          expect(value).toBeLessThanOrEqual(1)
        }
      }
    }
    const elbow = motionFor('elbow')
    expect(phaseParts(elbow, elbow.phases[0], index).map(({ id }) => id)).toEqual([
      'brachialis-muscle-left',
    ])
  })

  it('joins lists of points', () => {
    expect([...join([Float32Array.of(1, 2, 3), Float32Array.of(4, 5, 6)])]).toEqual([
      1, 2, 3, 4, 5, 6,
    ])
  })
})
