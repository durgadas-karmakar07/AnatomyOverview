// Fits the clean mesh to the skin of each body: pose, face, then wrapping.
//
// Both bodies share the same mesh afterwards, so one point has the same place on both of them
// (the tip of the left thumb, the middle of the right eyebrow). That is how names, zones and
// joints are carried from one body to the other.

import { join } from 'node:path'
import { bakeOcclusion } from '../occlusion.js'
import { contactCenter } from '../fit/joints.js'
import { smoothWarp } from '../fit/warp.js'
import { joinShapes, moveShape, readModel, smoothNormals, weldShape, IDENTITY } from '../mesh.js'
import { intoSpace } from '../woman/space.js'
import {
  alongFinger,
  findFingers,
  surfaceDistance,
  surfaceEnds,
  surfaceGraph,
} from './landmarks.js'
import { readMasks } from './masks.js'
import { originalPatches } from './patches.js'
import { poseSkin, readRig } from './pose.js'
import { relaxSqueezed } from './relax.js'
import { bodyPoints, groupCenter, readTemplate, SKIN_POINTS } from './template.js'
import { wrapSkin } from './wrap.js'

const flip = ([x, y, z]) => [-x, y, z]
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** 0 up to `from`, 1 beyond `to`, smooth between. */
const ramp = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

// Joint centres in metres. The man's come from his own bones; the woman's hips, knees and
// ankles from her scanned bones, her elbows from the form of her arms, and her wrists a hand's
// breadth behind her knuckles.
const MAN_LEFT = {
  hip: [0.0837, 0.8605, -0.005],
  knee: [0.077, 0.4316, -0.026],
  shoulder: [0.1702, 1.3826, -0.0267],
  elbow: [0.2131, 1.0992, -0.0438],
  wrist: [0.2569, 0.8609, 0.0147],
  foot: { heel: [0.0729, 0, -0.1088], toe: [0.0871, 0, 0.1457] },
}

export const BODIES = {
  man: {
    shape: { sex: 'male', old: 0.2, muscle: 0.3 },
    chest: [0, 1.25, 0.05],
    goal: {
      l: MAN_LEFT,
      r: {
        ...Object.fromEntries(
          Object.entries(MAN_LEFT)
            .filter(([name]) => name !== 'foot')
            .map(([name, place]) => [name, flip(place)]),
        ),
        foot: { heel: flip(MAN_LEFT.foot.heel), toe: flip(MAN_LEFT.foot.toe) },
      },
      neck: [0, 1.418, -0.045],
      head: [0, 1.545, -0.012],
      top: [0, 1.708, -0.02],
    },
    // Places read from the profile of his own face, one for each point of the clean mesh.
    face: [
      [136, [0, 1.6005, 0.0897]], // root of the nose
      [201, [0, 1.5745, 0.1075]], // bridge
      [297, [0, 1.5605, 0.1166]], // tip
      [307, [0, 1.5535, 0.1145]],
      [317, [0, 1.5488, 0.1012]], // below the nose
      [5072, [0, 1.5442, 0.0986]],
      [466, [0, 1.5372, 0.1007]], // upper lip
      [493, [0, 1.5303, 0.0952]], // between the lips
      [495, [0, 1.5238, 0.0966]], // lower lip
      [724, [0, 1.5095, 0.0884]], // above the chin
      [5162, [0, 1.5005, 0.0891]], // chin
      [5225, [0, 1.489, 0.0825]],
      [780, [0, 1.4845, 0.062]], // below the chin
      [425, [-0.0258, 1.5295, 0.0818]], // corners of the mouth
      [10403, [0.0258, 1.5295, 0.0818]],
      [11669, [0.0168, 1.5568, 0.0918]], // wings of the nose
      ['11669 mirrored', [-0.0168, 1.5568, 0.0918]],
    ],
    eyes: {
      l: { center: [0.0305, 1.5907, 0.0639], radius: 0.0133 },
      r: { center: [-0.0305, 1.5907, 0.0639], radius: 0.0133 },
    },
    ears: {
      l: [
        [0.0705, 1.551, -0.0212],
        [0.093, 1.6064, 0.0105],
      ],
      r: [
        [-0.093, 1.551, -0.0212],
        [-0.0705, 1.6064, 0.0105],
      ],
    },
  },
  woman: {
    shape: { sex: 'female', old: 0.25, weight: 0.45 },
    chest: [0, 1.2, 0.05],
    goal: {
      l: {
        hip: [0.1005, 0.8076, 0.0025],
        knee: [0.127, 0.4094, -0.014],
        shoulder: [0.172, 1.323, -0.035],
        elbow: [0.247, 1.1, -0.009],
        wrist: [0.371, 0.885, 0.0252],
        foot: { heel: [0.1364, 0, -0.0986], toe: [0.1315, 0, 0.1696] },
      },
      r: {
        hip: [-0.1054, 0.8076, 0.0062],
        knee: [-0.133, 0.41, -0.011],
        shoulder: [-0.172, 1.323, -0.035],
        elbow: [-0.247, 1.1, -0.009],
        wrist: [-0.3694, 0.8843, 0.0262],
        foot: { heel: [-0.1293, 0, -0.0796], toe: [-0.1324, 0, 0.173] },
      },
      neck: [0, 1.379, -0.018],
      head: [-0.003, 1.505, 0.012],
      top: [0.002, 1.658, 0.004],
    },
    // Places read from the profile of the scanned head, one for each point of the clean mesh.
    face: [
      [136, [0.003, 1.5645, 0.1102]], // root of the nose
      [201, [0.003, 1.5327, 0.1224]], // bridge
      [297, [0.003, 1.5155, 0.1318]], // tip
      [307, [0.003, 1.5088, 0.129]],
      [317, [0.003, 1.5012, 0.1218]], // below the nose
      [5072, [0.0035, 1.4968, 0.1213]],
      [466, [0.004, 1.4893, 0.1243]], // upper lip
      [493, [0.004, 1.4806, 0.1194]], // between the lips
      [495, [0.004, 1.4748, 0.1216]], // lower lip
      [724, [0.004, 1.4643, 0.1163]], // above the chin
      [5162, [0.0035, 1.4545, 0.1163]], // chin
      [5225, [0.003, 1.4405, 0.1105]],
      [780, [0.003, 1.4288, 0.088]], // below the chin
      [425, [-0.0218, 1.4798, 0.1118]], // corners of the mouth
      [10403, [0.0298, 1.4798, 0.1112]],
      [11669, [0.0212, 1.508, 0.1118]], // wings of the nose
      ['11669 mirrored', [-0.0152, 1.508, 0.1122]],
    ],
    eyes: {
      l: { center: [0.0395, 1.5575, 0.084], radius: 0.01245 },
      r: { center: [-0.0334, 1.558, 0.0847], radius: 0.01245 },
    },
    // The boxes that the ears fill.
    ears: {
      l: [
        [0.0663, 1.5038, -0.0152],
        [0.0868, 1.5592, 0.0233],
      ],
      r: [
        [-0.0842, 1.5048, -0.0142],
        [-0.064, 1.5605, 0.0222],
      ],
    },
  },
}

/** A zone with the points around it: `rings` steps wider along the quads. */
export function widen(zone, quads, rings) {
  let wide = Float32Array.from(zone)
  for (let ring = 0; ring < rings; ring += 1) {
    const next = Float32Array.from(wide)
    for (let q = 0; q < quads.length; q += 4) {
      const most = Math.max(...quads.subarray(q, q + 4).map((point) => wide[point] * 1000)) / 1000
      for (let c = q; c < q + 4; c += 1) next[quads[c]] = Math.max(next[quads[c]], most)
    }
    wide = next
  }
  return wide
}

/** The skin that a body already has, in one piece and in our space. */
export async function targetSkin(name, raw) {
  if (name === 'woman') {
    const { parts } = await readModel(join(raw, 'hra-female/3d-vh-f-skin/3d-vh-f-skin.glb'))
    return weldShape(intoSpace(parts[0].shape, parts[0].matrix))
  }
  const patches = await originalPatches(raw)
  return weldShape(joinShapes(patches.map((part) => moveShape(part.shape, part.matrix))), 1e-4)
}

/** Triangles of the quads, for looking at the mesh and for finding what covers what. */
export function trianglesOf(quads) {
  const out = []
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = quads.subarray(q, q + 4)
    out.push(a, b, c)
    if (d !== c) out.push(a, c, d)
  }
  return Uint32Array.from(out)
}

function fingersOf(shape, chest) {
  const graph = surfaceGraph(shape.positions, shape.indices)
  let seed = 0
  let best = Infinity
  for (let v = 0; v < shape.positions.length / 3; v += 1) {
    const way = distance(chest, shape.positions.subarray(v * 3, v * 3 + 3))
    if (way < best) [best, seed] = [way, v]
  }
  const fromChest = surfaceDistance(graph, [seed])
  const ends = surfaceEnds(graph, fromChest, 0.012)
  return {
    l: findFingers(shape, graph, fromChest, ends, 1),
    r: findFingers(shape, graph, fromChest, ends, -1),
  }
}

/** The finger joints of a body: the joints of the clean mesh, scaled to its fingers. */
function fingerJoints(own, found, joint, side) {
  return found.map((finger, k) => {
    const chain = [1, 2, 3, 4].map((part) => joint(`${side}-finger-${k + 1}-${part}`))
    const size = finger.length / own[k].length
    return chain.map((_, part) => {
      let way = 0
      for (let j = part; j < 3; j += 1) way += distance(chain[j], chain[j + 1])
      return alongFinger(finger, way * size)
    })
  })
}

/** The finger joints of the man, from the bones that meet there; the tips from his skin. */
async function bonyFingers(found, joint, raw) {
  const { parts } = await readModel(join(raw, 'export/skeletal.glb'))
  const bone = (name) => {
    const part = parts.find((other) => other.name === name)
    if (!part) throw new Error(`no bone "${name}"`)
    return moveShape(part.shape, part.matrix)
  }
  const out = {}
  for (const side of ['l', 'r']) {
    out[side] = ['first', 'second', 'third', 'fourth', 'fifth'].map((word, k) => {
      const title = word[0].toUpperCase() + word.slice(1)
      const phalanx = (part) => bone(`${part} phalanx of ${word} finger of hand.${side}`)
      const metacarpal = bone(`${title} metacarpal bone.${side}`)
      const tip = found[side][k].tip
      const knuckle = contactCenter(metacarpal, phalanx('Proximal'))
      if (k > 0) {
        return [
          knuckle,
          contactCenter(phalanx('Proximal'), phalanx('Middle')),
          contactCenter(phalanx('Middle'), phalanx('Distal')),
          tip,
        ]
      }
      const last = contactCenter(phalanx('Proximal'), phalanx('Distal'))
      const root = contactCenter(metacarpal, bone(`Trapezium bone.${side}`))
      const chain = [1, 2, 3].map((part) => joint(`${side}-finger-1-${part}`))
      const size = distance(knuckle, last) / distance(chain[1], chain[2])
      const t = Math.min(1, (distance(chain[0], chain[1]) * size) / distance(root, knuckle))
      return [knuckle.map((value, axis) => value + (root[axis] - value) * t), knuckle, last, tip]
    })
  }
  return out
}

/**
 * Where the rims of the eyelids go: the clean mesh has large eyes, so its lids are laid on a
 * smaller ball. Towards the nose the opening reaches past the ball, as it does in life.
 */
function lidPairs(points, ball, eye, side) {
  const inward = side === 'l' ? -1 : 1
  const pairs = []
  // The edges of the lids touch the ball here; what lies deeper is the hidden pocket.
  const rim = ball.radius * 0.968
  const near = []
  for (let v = 0; v < SKIN_POINTS; v += 1) {
    const d = [0, 1, 2].map((axis) => points[v * 3 + axis] - ball.center[axis])
    const r = Math.hypot(...d)
    if (r > ball.radius * 1.06 || d[2] < r * 0.3) continue
    near.push({ v, d, r })
  }
  const ratio = eye.radius / ball.radius
  for (const { v, d, r } of near) {
    const x = d[0] * ratio * (d[0] * inward > 0 ? 1.35 : 1.06)
    const y = d[1] * ratio * 1.14
    const size = eye.radius + Math.max(0, r - rim) * 0.8
    const out = Math.hypot(x, y)
    const past = Math.max(0, out - 0.8 * size)
    const depth =
      past > 0 ? 0.6 * size - 1.333 * past + 104 * past * past : Math.sqrt(size * size - out * out)
    pairs.push({
      point: v,
      from: [...points.subarray(v * 3, v * 3 + 3)],
      to: [eye.center[0] + x, eye.center[1] + y, eye.center[2] + depth],
    })
  }
  return pairs
}

/** Moves the face of the clean mesh onto the measured places of the scanned face. */
function shapeFace(points, template, masks, body) {
  const at = (point) => [...points.subarray(point * 3, point * 3 + 3)]
  const pairs = body.face.map(([point, to]) => {
    const [id, mirrored] = String(point).split(' ')
    return { from: at(mirrored ? template.mirror[id] : Number(id)), to }
  })
  const lids = []
  for (const side of ['l', 'r']) {
    const eye = body.eyes[side]
    const center = [0, 0, 0]
    let count = 0
    for (const [from, to] of template.groups[`helper-${side}-eye`]) {
      for (let v = from; v <= to; v += 1) {
        for (let axis = 0; axis < 3; axis += 1) center[axis] += points[v * 3 + axis]
        count += 1
      }
    }
    for (let axis = 0; axis < 3; axis += 1) center[axis] /= count
    let radius = 0
    for (const [from, to] of template.groups[`helper-${side}-eye`]) {
      for (let v = from; v <= to; v += 1) radius = Math.max(radius, distance(center, at(v)))
    }
    lids.push(...lidPairs(points, { center, radius }, eye, side))
    const ears = masks('ears')
    const ear = []
    for (let v = 0; v < SKIN_POINTS; v += 1) {
      const place = at(v)
      if (ears[v] > 0.5 && Math.sign(place[0]) === (side === 'l' ? 1 : -1)) ear.push(place)
    }
    const low = [0, 1, 2].map((axis) => Math.min(...ear.map((place) => place[axis])))
    const high = [0, 1, 2].map((axis) => Math.max(...ear.map((place) => place[axis])))
    const [goalLow, goalHigh] = body.ears[side]
    ear.forEach((place, i) => {
      if (i % 7) return
      const to = place.map((value, axis) => {
        const t = (value - low[axis]) / (high[axis] - low[axis])
        return goalLow[axis] + (goalHigh[axis] - goalLow[axis]) * t
      })
      pairs.push({ from: place, to })
    })
  }
  pairs.push(...lids.filter((_, i) => i % 2 === 0))
  // Places that stay: the neck, and the back and top of the head, which already fit roughly.
  const around = widen(masks('ears'), template.quads, 3)
  for (let v = 0; v < SKIN_POINTS; v += 41) {
    if (around[v] > 0) continue
    const place = at(v)
    const isNeck = place[1] > 1.36 && place[1] < 1.41 && Math.abs(place[0]) < 0.12
    const isBack = place[1] > 1.45 && place[2] < -0.02
    if (isNeck || isBack) pairs.push({ from: place, to: place })
  }
  const warp = smoothWarp(pairs, 2e-4)
  const out = Float64Array.from(points)
  for (let v = 0; v < out.length / 3; v += 1) {
    const place = at(v)
    const share = ramp(place[1], 1.385, 1.43)
    if (!share || Math.abs(place[0]) > 0.14) continue
    const moved = warp(...place)
    for (let axis = 0; axis < 3; axis += 1) {
      out[v * 3 + axis] += (moved[axis] - place[axis]) * share
    }
  }
  return { points: out, lids }
}

/** The point in the middle of the left nostril, and how far the rings around it go in. */
const NOSTRIL = 7153
const NOSTRIL_DEPTH = [0.0098, 0.0088, 0.0056, 0.0012]

/** The nostrils of the clean mesh are flat dents. They are pushed in, up and towards the middle. */
function openNostrils(skin, { quads, mirror }) {
  const next = new Map()
  const link = (a, b) => next.set(a, (next.get(a) ?? new Set()).add(b))
  for (let q = 0; q < quads.length; q += 4) {
    for (let c = 0; c < 4; c += 1) {
      link(quads[q + c], quads[q + ((c + 1) % 4)])
      link(quads[q + ((c + 1) % 4)], quads[q + c])
    }
  }
  const middles = [NOSTRIL, mirror[NOSTRIL]]
  const apart = skin[middles[0] * 3] - skin[middles[1] * 3]
  middles.forEach((middle, i) => {
    const seen = new Set([middle])
    let ring = [middle]
    for (const depth of NOSTRIL_DEPTH) {
      for (const v of ring) {
        skin[v * 3] -= Math.sign(apart) * (i ? -1 : 1) * depth * 0.22
        skin[v * 3 + 1] += depth * 0.9
        skin[v * 3 + 2] -= depth * 0.3
      }
      ring = [...new Set(ring.flatMap((v) => [...next.get(v)]))].filter((v) => !seen.has(v))
      ring.forEach((v) => seen.add(v))
    }
  })
}

/**
 * @param {'man' | 'woman'} name
 * @param {{ raw: string, log?: (text: string) => void }} options raw: folder of the downloads
 * @returns {Promise<object>} template, masks, target, points (every point of the clean mesh
 *   before wrapping) and skin (the wrapped skin points)
 */
export async function fitSkin(name, { raw, log = () => {} }) {
  const body = BODIES[name]
  const template = readTemplate(join(raw, 'makehuman/mpfb2/src/mpfb/data'))
  const rig = readRig(join(raw, 'makehuman/makehuman/makehuman/data/rigs'))
  const masks = readMasks(template, join(raw, 'build/skin/masks'))
  const indices = trianglesOf(template.quads)
  const target = await targetSkin(name, raw)

  // Pose.
  const base = bodyPoints(template, body.shape)
  let top = 0
  for (let v = 0; v < SKIN_POINTS; v += 1) if (base[v * 3 + 1] > base[top * 3 + 1]) top = v
  const joint = (key) =>
    key === 'top'
      ? [...base.subarray(top * 3, top * 3 + 3)]
      : groupCenter(template, base, `joint-${key}`)
  const own = fingersOf(
    { positions: Float32Array.from(base.subarray(0, SKIN_POINTS * 3)), indices },
    [0, 0.35, 0.12],
  )
  const found = fingersOf(target, body.chest)
  const goal = { ...body.goal, l: { ...body.goal.l }, r: { ...body.goal.r } }
  const bony = name === 'man' && (await bonyFingers(found, joint, raw))
  for (const side of ['l', 'r']) {
    goal[side].fingers = bony ? bony[side] : fingerJoints(own[side], found[side], joint, side)
  }
  const { points, lids } = shapeFace(poseSkin(rig, base, joint, goal), template, masks, body)
  log('posed')

  // How open each point lies: the mouth, the sockets and the nostrils follow their surroundings.
  const posed = Float32Array.from(points.subarray(0, SKIN_POINTS * 3))
  const shape = { positions: posed, normals: smoothNormals(posed, indices), indices }
  const part = { shape: { ...shape, detail: null, pattern: null }, matrix: IDENTITY }
  const light = await bakeOcclusion([part], [part], { rays: 32, reach: 0.03, threads: 4 })
  const open = light.get(part.shape).own

  // Toes and fingertips keep the form of the clean mesh, with its nails.
  const weightsOf = (test) => {
    const sum = new Float32Array(SKIN_POINTS)
    for (const [bone, list] of Object.entries(rig.weights)) {
      if (!test.test(bone)) continue
      for (const [point, weight] of list) if (point < SKIN_POINTS) sum[point] += weight
    }
    return sum
  }
  const tips = weightsOf(/^toe|^finger.-3/)
  const fingers = weightsOf(/^finger/)
  const mouth = masks('inside-mouth')
  const ears = widen(masks('ears'), template.quads, 2)
  const trust = new Float64Array(SKIN_POINTS)
  const early = new Float64Array(SKIN_POINTS)
  const firmness = new Float64Array(SKIN_POINTS).fill(1)
  const lips = body.face[7][1]
  const features = [
    { center: body.face[2][1], from: 0.024, to: 0.038 },
    { center: [lips[0], lips[1], lips[2] - 0.006], from: 0.032, to: 0.046 },
    { center: body.eyes.l.center, from: 0.024, to: 0.036 },
    { center: body.eyes.r.center, from: 0.024, to: 0.036 },
  ]
  for (let v = 0; v < SKIN_POINTS; v += 1) {
    const place = [...points.subarray(v * 3, v * 3 + 3)]
    let value = ramp(open[v] / 255, 0.25, 0.55) * (1 - mouth[v])
    let clear = 1
    for (const { center, from, to } of features) {
      clear = Math.min(clear, ramp(distance(place, center), from, to))
    }
    clear *= 1 - ears[v]
    early[v] = value * clear * (tips[v] > 0 ? 1 - tips[v] + tips[v] * 0.5 : 1)
    value *= clear * (1 - Math.min(1, tips[v] * 1.6))
    firmness[v] = 1 + 7 * (1 - clear) + 5 * Math.min(1, tips[v] * 1.6) + 3 * fingers[v]
    trust[v] = value
  }
  // The ears keep the place they were given: the skin around them would carry them along.
  const ownEar = masks('ears')
  const held = []
  for (let v = 0; v < SKIN_POINTS; v += 3) {
    if (ownEar[v] < 0.6) continue
    held.push({ point: v, to: [...points.subarray(v * 3, v * 3 + 3)], weight: 1 })
  }
  const wrapped = wrapSkin({
    points: points.slice(0, SKIN_POINTS * 3),
    quads: template.quads,
    target,
    confidence: early,
    firmness,
    pins: [...lids.map(({ point, to }) => ({ point, to, weight: 2 })), ...held],
    log,
    stages: [
      { stiffness: 6, reach: 0.09, rounds: 8 },
      { stiffness: 2, reach: 0.06, rounds: 8, renew: true },
      { stiffness: 0.8, reach: 0.04, rounds: 8, confidence: trust },
      { stiffness: 0.3, reach: 0.03, rounds: 6, renew: true },
      { stiffness: 0.12, reach: 0.02, rounds: 6 },
    ],
  })
  const skin = wrapped.points
  const spread = relaxSqueezed({
    points: skin,
    rest: points.subarray(0, SKIN_POINTS * 3),
    quads: template.quads,
    target,
    free: (v) => trust[v] > 0.3 || (fingers[v] > 0.5 && tips[v] < 0.3),
  })
  log(`${spread} squeezed points spread out`)
  openNostrils(skin, template)
  return { template, rig, masks, indices, target, goal, points, open, skin }
}
