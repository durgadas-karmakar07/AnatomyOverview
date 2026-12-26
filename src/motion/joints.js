// How the bones and muscles of one arm or leg move in a joint. Bones turn as they are; muscles
// follow the bones they lie on, so they stay on their attachments, bend around the joint and
// get thicker while they shorten. The left side of the body is shown.
import {
  boundsOf,
  dot,
  each,
  join,
  middleOf,
  minus,
  nearest,
  only,
  plus,
  soft,
  thin,
  turned,
  unit,
  widest,
} from './space.js'

const RADIANS = Math.PI / 180
/** The picture goes straight from one key to the next, so a wide turn needs several. */
const KEY_DEGREES = 24
/** Radius of the head of the thigh bone and of the upper arm bone, in metres. */
const HEAD = 0.024
/** Points of one bone that muscles are measured against. */
const BONE_POINTS = 420
/** How clearly a muscle belongs to the nearest bone. */
const PULL = 4

/** The lowest part of a long bone, as a share of its length. */
const lowEnd = (points, share) => {
  const { min, max } = boundsOf(points)
  return only(points, ([, y]) => y < min[1] + (max[1] - min[1]) * share)
}

/** A hinge at the lower end of a long bone: its middle, and the line through both knuckles. */
function hinge(points) {
  const { min, max } = boundsOf(points)
  const end = lowEnd(points, 0.06)
  const shaft = middleOf(only(points, ([, y]) => Math.abs(y - (min[1] + max[1]) / 2) < 0.02))
  const pivot = middleOf(end)
  return { pivot, axis: widest(end, unit(minus(pivot, shaft))) }
}

/** The middle of the round head at the upper end of a bone, which points to the midline. */
function headOf(points) {
  const { max } = boundsOf(points)
  const top = only(points, ([, y]) => y > max[1] - 0.06)
  let inner = [Infinity, 0, 0]
  each(top, (place) => {
    if (place[0] < inner[0]) inner = place
  })
  return [inner[0] + HEAD, inner[1], inner[2]]
}

/**
 * The joints, each with its bones (groups of parts) and its turns. A turn has a pivot, an axis,
 * the angle at the end of the movement, and how far each bone takes part in it. Turns further
 * from the trunk come first.
 */
export const JOINTS = {
  elbow: {
    bones: {
      upper: ['humerus-left', 'scapula-left'],
      lower: ['radius-left', 'ulna-left', 'hand'],
    },
    turns: (of) => [{ ...hinge(of('humerus-left')), degrees: -132, takes: { lower: 1 } }],
    muscles: {
      work0: [
        'long-head-of-biceps-brachii-left',
        'short-head-of-biceps-brachii-left',
        'brachialis-muscle-left',
        'brachioradialis-muscle-left',
      ],
      work1: [
        'long-head-of-triceps-brachii-left',
        'lateral-head-of-triceps-brachii-left',
        'medial-head-of-triceps-brachii-left',
        'anconeus-muscle-left',
      ],
    },
    swell: 0.0055,
  },
  shoulder: {
    bones: {
      clavicle: ['clavicle-left'],
      scapula: ['scapula-left'],
      arm: ['humerus-left', 'radius-left', 'ulna-left', 'hand'],
    },
    turns(of) {
      const collar = of('clavicle-left')
      const inner = boundsOf(collar).min[0]
      const outer = boundsOf(collar).max[0]
      const front = [0, 0, 1]
      return [
        { pivot: headOf(of('humerus-left')), axis: front, degrees: 62, takes: { arm: 1 } },
        {
          pivot: middleOf(only(collar, ([x]) => x > outer - 0.02)),
          axis: front,
          degrees: 16,
          takes: { scapula: 1, arm: 1 },
        },
        {
          pivot: middleOf(only(collar, ([x]) => x < inner + 0.02)),
          axis: front,
          degrees: 12,
          takes: { clavicle: 1, scapula: 1, arm: 1 },
        },
      ]
    },
    muscles: {
      work0: [
        'supraspinatus-muscle-left',
        'clavicular-part-of-deltoid-muscle-left',
        'acromial-part-of-deltoid-muscle-left',
        'scapular-spinal-part-of-deltoid-muscle-left',
      ],
      work1: [],
    },
    swell: 0.004,
  },
  knee: {
    bones: {
      upper: ['femur-left', 'hip-bone-left'],
      patella: ['patella-left'],
      lower: ['tibia-left', 'fibula-left', 'foot'],
    },
    turns: (of) => [
      { ...hinge(of('femur-left')), degrees: 112, takes: { patella: 0.82, lower: 1 } },
    ],
    muscles: {
      work0: [
        'long-head-of-biceps-femoris-left',
        'short-head-of-biceps-femoris-left',
        'semitendinosus-muscle-left',
        'semimembranosus-muscle-left',
        'lateral-head-of-gastrocnemius-left',
        'medial-head-of-gastrocnemius-left',
        'calcaneal-tendon-left',
      ],
      work1: [
        'rectus-femoris-muscle-left',
        'vastus-lateralis-muscle-left',
        'vastus-medialis-muscle-left',
        'vastus-intermedius-muscle-left',
      ],
    },
    swell: 0.005,
  },
  hip: {
    bones: {
      pelvis: ['hip-bone-left', 'sacrum', 'lumbar-vertebrae'],
      thigh: ['femur-left'],
      patella: ['patella-left'],
      lower: ['tibia-left', 'fibula-left', 'foot'],
    },
    turns: (of) => [
      // The lower leg hangs down while the thigh is lifted.
      { ...hinge(of('femur-left')), degrees: 78, takes: { patella: 0.82, lower: 1 } },
      {
        pivot: headOf(of('femur-left')),
        axis: [1, 0, 0],
        degrees: -88,
        takes: { thigh: 1, patella: 1, lower: 1 },
      },
    ],
    muscles: {
      work0: ['psoas-major-left', 'iliacus-muscle-left', 'rectus-femoris-muscle-left'],
      work1: [
        'long-head-of-biceps-femoris-left',
        'semitendinosus-muscle-left',
        'semimembranosus-muscle-left',
      ],
    },
    swell: 0.004,
  },
}

/** Groups that stand for all small bones of a hand or foot, and how to tell them. */
const SMALL = {
  hand: { under: 'bones-of-free-part-of-upper-limb', not: /^(humerus|radius|ulna)-/ },
  foot: { under: 'bones-of-free-part-of-lower-limb', not: /^(femur|patella|tibia|fibula)-/ },
}

/** The bones a name in JOINTS stands for, as parts of this body. */
function bonesOf(name, index) {
  const small = SMALL[name]
  const isBone = (id) => index.layers.get(id) === 'skeleton'
  if (!small) return index.partsUnder(name).filter(isBone)
  return index
    .partsUnder(small.under)
    .filter((id) => id.endsWith('-left') && !small.not.test(id) && isBone(id))
}

/** The parts of a joint in this body: { bones: { name: ids }, muscles: { work0, work1 } }. */
export function jointParts(id, index) {
  const { bones, muscles } = JOINTS[id]
  const there = (part) => index.layers.has(part)
  return {
    bones: Object.fromEntries(
      Object.entries(bones).map(([name, list]) => [
        name,
        list.flatMap((each) => bonesOf(each, index)),
      ]),
    ),
    muscles: { work0: muscles.work0.filter(there), work1: muscles.work1.filter(there) },
  }
}

/** The shares of the movement that have a key of their own, for the widest turn. */
export function keysFor(degrees) {
  const count = Math.max(1, Math.ceil(Math.abs(degrees) / KEY_DEGREES))
  return Array.from({ length: count }, (_, i) => (i + 1) / count)
}

/** How strongly each key counts at a share of the movement, 0 at rest and 1 at the end. */
export function blendOf(share, count) {
  const place = Math.min(count, Math.max(0, share * count))
  const before = Math.floor(place)
  const rest = place - before
  return Array.from({ length: count }, (_, i) => {
    if (i === before - 1) return 1 - rest
    return i === before ? rest : 0
  })
}

/**
 * The movement of one joint for a loaded body. `geo.points(id)` gives the points of a part.
 * `shape(id, points, normals)` gives for every key how far each point and each normal of a part
 * goes: { keys, places, normals }.
 */
export function jointRig(id, geo, index) {
  const { turns, swell } = JOINTS[id]
  const { bones, muscles } = jointParts(id, index)
  const names = Object.keys(bones)
  const steps = turns((part) => geo.points(part))
  const keys = keysFor(Math.max(...steps.map(({ degrees }) => Math.abs(degrees))))
  const boneOf = new Map(names.flatMap((name) => bones[name].map((part) => [part, name])))
  const marks = names.map((name) =>
    thin(join(bones[name].map((part) => geo.points(part))), BONE_POINTS),
  )
  const workers = new Set(muscles.work0)

  /** How far a place takes part in every turn. */
  function partIn(place, name) {
    if (name) return steps.map(({ takes }) => takes[name] ?? 0)
    const pulls = marks.map((points) => 1 / Math.max(0.002, nearest(points, place)) ** PULL)
    const sum = pulls.reduce((all, pull) => all + pull, 0)
    return steps.map(({ takes }) =>
      names.reduce((all, each, i) => all + ((takes[each] ?? 0) * pulls[i]) / sum, 0),
    )
  }

  function shape(part, points, normals) {
    const name = boneOf.get(part)
    const { min, max } = boundsOf(points)
    const thicker = name ? 0 : workers.has(part) ? swell : -swell * 0.35
    const places = keys.map(() => new Float32Array(points.length))
    const ways = keys.map(() => new Float32Array(points.length))
    each(points, (place, i) => {
      const shares = partIn(place, name)
      const normal = [normals[i], normals[i + 1], normals[i + 2]]
      const belly = thicker * Math.sin(Math.PI * soft(min[1], max[1], place[1]))
      keys.forEach((key, k) => {
        let at = plus(place, normal, belly * key)
        let way = normal
        steps.forEach(({ pivot, axis, degrees }, s) => {
          if (shares[s] < 0.0005) return
          const angle = degrees * RADIANS * key * shares[s]
          at = plus(pivot, turned(minus(at, pivot), axis, angle))
          way = turned(way, axis, angle)
        })
        places[k].set(minus(at, place), i)
        ways[k].set(minus(way, normal), i)
      })
    })
    return { keys: keys.map((_, k) => k), places, normals: ways }
  }

  return { ids: [...boneOf.keys(), ...muscles.work0, ...muscles.work1], count: keys.length, shape }
}

/** For checks: the angle between two directions, in degrees. */
export const angleBetween = (a, b) =>
  Math.acos(Math.min(1, Math.max(-1, dot(unit(a), unit(b))))) / RADIANS
