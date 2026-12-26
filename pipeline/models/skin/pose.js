// Puts the clean skin mesh into the pose and proportions of a body: every limb is moved so
// that its joints lie on the joints of that body, the palms are turned forward, and the skin
// between the bones follows with the rig weights of the base mesh.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sub = (a, b) => a.map((value, i) => value - b[i])
const add = (a, b) => a.map((value, i) => value + b[i])
const scale = (a, factor) => a.map((value) => value * factor)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (a) => scale(a, 1 / (Math.hypot(...a) || 1))
export const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t)

// Matrices are three rows of three numbers.
const times = (m, v) => m.map((row) => dot(row, v))
const multiply = (a, b) =>
  a.map((row) => [0, 1, 2].map((c) => row[0] * b[0][c] + row[1] * b[1][c] + row[2] * b[2][c]))
const transpose = (m) => [0, 1, 2].map((r) => [m[0][r], m[1][r], m[2][r]])

/** Turning about an axis by an angle. */
function turn(axis, angle) {
  const [x, y, z] = unit(axis)
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const k = 1 - c
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ]
}

/** The smallest turn that brings one direction onto another. */
function turnOnto(from, to) {
  const [a, b] = [unit(from), unit(to)]
  const axis = cross(a, b)
  const size = Math.hypot(...axis)
  if (size < 1e-9) return turn([1, 0, 0], 0)
  return turn(axis, Math.atan2(size, dot(a, b)))
}

/** Three crossing directions: along, sideways (as near as possible to `side`), and across. */
function frame(along, side) {
  const y = unit(along)
  const x = unit(sub(side, scale(y, dot(side, y))))
  return transpose([x, y, cross(x, y)])
}

/** Stretching by `along` in one direction and `across` in the two others. */
function stretch(direction, along, across) {
  const d = unit(direction)
  return [0, 1, 2].map((r) =>
    [0, 1, 2].map((c) => (r === c ? across : 0) + (along - across) * d[r] * d[c]),
  )
}

/** Reads the rig: bones with the points that mark their ends, and the weight of every point. */
export function readRig(folder) {
  const read = (name) => JSON.parse(readFileSync(join(folder, name), 'utf8'))
  const { bones, joints } = read('default.mhskel')
  const { weights } = read('default_weights.mhw')
  return { bones, joints, weights }
}

function boneEnds(rig, points, name) {
  const middle = (joint) => {
    const list = rig.joints[joint]
    const sum = [0, 0, 0]
    for (const point of list) {
      for (let axis = 0; axis < 3; axis += 1) sum[axis] += points[point * 3 + axis]
    }
    return scale(sum, 1 / list.length)
  }
  return [middle(rig.bones[name].head), middle(rig.bones[name].tail)]
}

/** The finger joints of the base mesh on one side: four places for each of five fingers. */
function fingers(joint, side) {
  return [1, 2, 3, 4, 5].map((finger) =>
    [1, 2, 3, 4].map((part) => joint(`${side}-finger-${finger}-${part}`)),
  )
}

/**
 * Which way the palm faces, from the wrist and the first joints of the fingers. The same rule
 * is used for every hand, so left and right only differ in sign, which `side` corrects.
 */
function palmDirection(wrist, bases, side) {
  const [index, , , little] = bases.slice(1)
  const facing = cross(sub(index, wrist), sub(little, wrist))
  return unit(scale(facing, side === 'l' ? 1 : -1))
}

/** The back of the heel and the tip of the longest toe, both at the height of the sole. */
function footSpan(points, rig, suffix) {
  let heel = null
  let toe = null
  let sole = Infinity
  for (const [bone, list] of Object.entries(rig.weights)) {
    if (!bone.endsWith(`.${suffix}`) || !/^(foot|toe)/.test(bone)) continue
    for (const [point, weight] of list) {
      if (weight < 0.5) continue
      const place = [points[point * 3], points[point * 3 + 1], points[point * 3 + 2]]
      if (!heel || place[2] < heel[2]) heel = place
      if (!toe || place[2] > toe[2]) toe = place
      sole = Math.min(sole, place[1])
    }
  }
  return { heel: [heel[0], sole, heel[2]], toe: [toe[0], sole, toe[2]] }
}

/**
 * Moves the points of the base mesh into a pose.
 * @param {object} rig from readRig
 * @param {Float64Array} points the shaped base mesh
 * @param {(name: string) => number[]} joint place of a joint marker on the base mesh
 * @param {object} goal joints of the body: { l, r } each with shoulder, elbow, wrist,
 *   fingers (5 x 4 places), hip, knee and foot: { heel, toe }, both at the height of the sole;
 *   and neck, head, top of the trunk
 * @returns {Float64Array} the posed points
 */
export function poseSkin(rig, points, joint, goal) {
  /** Placement of each bone: x → matrix · (x - from) + to. */
  const place = new Map()
  const set = (bone, matrix, from, to) => place.set(bone, { matrix, from, to })

  // The trunk: one stretch from the hips to the neck, wider or narrower with the shoulders.
  const hips = mix(joint('l-upper-leg'), joint('r-upper-leg'), 0.5)
  const goalHips = mix(goal.l.hip, goal.r.hip, 0.5)
  const spine = sub(joint('neck'), hips)
  const goalSpine = sub(goal.neck, goalHips)
  const width =
    Math.hypot(...sub(goal.l.shoulder, goal.r.shoulder)) /
    Math.hypot(...sub(joint('l-shoulder'), joint('r-shoulder')))
  const trunk = multiply(
    turnOnto(spine, goalSpine),
    stretch(spine, Math.hypot(...goalSpine) / Math.hypot(...spine), width),
  )
  // The head: as large as the goal says, turned like the line from its joint to its top.
  const nod = turnOnto(sub(joint('top'), joint('head')), sub(goal.top, goal.head))
  const headSize =
    Math.hypot(...sub(goal.top, goal.head)) / Math.hypot(...sub(joint('top'), joint('head')))
  const head = nod.map((row) => scale(row, headSize))
  for (const [name, { parent }] of Object.entries(rig.bones)) {
    let above = name
    while (above && above !== 'head' && above !== 'neck03') above = rig.bones[above]?.parent
    if (above === 'head') set(name, head, joint('head'), goal.head)
    else if (above === 'neck03') set(name, head, joint('head'), goal.head)
    else if (parent !== undefined) set(name, trunk, hips, goalHips)
  }
  const neckSpan = [joint('neck'), joint('head')]
  const goalNeckSpan = [goal.neck, goal.head]
  const neck = multiply(
    turnOnto(sub(neckSpan[1], neckSpan[0]), sub(goalNeckSpan[1], goalNeckSpan[0])),
    stretch(
      sub(neckSpan[1], neckSpan[0]),
      Math.hypot(...sub(goalNeckSpan[1], goalNeckSpan[0])) /
        Math.hypot(...sub(neckSpan[1], neckSpan[0])),
      (width + headSize) / 2,
    ),
  )
  for (const name of ['neck01', 'neck02', 'neck03']) set(name, neck, neckSpan[0], goalNeckSpan[0])

  for (const [side, suffix] of [
    ['l', 'L'],
    ['r', 'R'],
  ]) {
    const to = goal[side]
    const from = (name) => joint(`${side}-${name}`)
    /** A bone chain between two joints, thickness following its own length only a little. */
    const limb = (names, a, b, goalA, goalB, base, twists = []) => {
      const along = Math.hypot(...sub(goalB, goalA)) / Math.hypot(...sub(b, a))
      const bend = multiply(turnOnto(times(base, sub(b, a)), sub(goalB, goalA)), base)
      names.forEach((name, i) => {
        const twist = turn(sub(goalB, goalA), twists[i] ?? 0)
        const matrix = multiply(multiply(twist, bend), stretch(sub(b, a), along, (along + 1) / 2))
        set(`${name}.${suffix}`, matrix, a, goalA)
      })
      return bend
    }
    const still = turn([1, 0, 0], 0)

    // Arm. The hand of the goal says how far the forearm is turned; the turn is shared out
    // along the forearm, as the two bones there cross over each other.
    const collar = limb(
      ['clavicle', 'shoulder01'],
      from('clavicle'),
      from('shoulder'),
      mix(
        times(trunk, sub(from('clavicle'), hips)).map((v, i) => v + goalHips[i]),
        to.shoulder,
        0,
      ),
      to.shoulder,
      still,
    )
    const upper = limb(
      ['upperarm01', 'upperarm02'],
      from('shoulder'),
      from('elbow'),
      to.shoulder,
      to.elbow,
      collar,
    )
    const own = fingers(joint, side)
    const straight = multiply(
      turnOnto(times(upper, sub(from('hand'), from('elbow'))), sub(to.wrist, to.elbow)),
      upper,
    )
    const ownPalm = palmDirection(
      from('hand'),
      own.map((finger) => finger[0]),
      side,
    )
    const goalPalm = palmDirection(
      to.wrist,
      to.fingers.map((finger) => finger[0]),
      side,
    )
    const hand = multiply(
      frame(sub(to.fingers[2][0], to.wrist), goalPalm),
      transpose(frame(sub(own[2][0], from('hand')), ownPalm)),
    )
    const axis = unit(sub(to.wrist, to.elbow))
    const flat = (v) => unit(sub(v, scale(axis, dot(v, axis))))
    const [was, now] = [flat(times(straight, ownPalm)), flat(goalPalm)]
    const angle = Math.atan2(dot(cross(was, now), axis), dot(was, now))
    limb(['lowerarm01', 'lowerarm02'], from('elbow'), from('hand'), to.elbow, to.wrist, upper, [
      angle * 0.35,
      angle * 0.8,
    ])
    const palmSize =
      [1, 2, 3, 4].reduce(
        (sum, i) =>
          sum +
          Math.hypot(...sub(to.fingers[i][0], to.wrist)) /
            Math.hypot(...sub(own[i][0], from('hand'))),
        0,
      ) / 4
    const palm = hand.map((row) => scale(row, palmSize))
    for (const name of ['wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4']) {
      set(`${name}.${suffix}`, palm, from('hand'), to.wrist)
    }
    own.forEach((places, finger) => {
      let base = hand
      for (let part = 0; part < 3; part += 1) {
        const [a, b] = [places[part], places[part + 1]]
        const [goalA, goalB] = [to.fingers[finger][part], to.fingers[finger][part + 1]]
        base = multiply(turnOnto(times(base, sub(b, a)), sub(goalB, goalA)), base)
        const along = Math.hypot(...sub(goalB, goalA)) / Math.hypot(...sub(b, a))
        set(
          `finger${finger + 1}-${part + 1}.${suffix}`,
          multiply(base, stretch(sub(b, a), along, palmSize)),
          a,
          goalA,
        )
      }
    })

    // Leg.
    const thigh = limb(
      ['upperleg01', 'upperleg02'],
      from('upper-leg'),
      from('knee'),
      to.hip,
      to.knee,
      still,
    )
    // The foot keeps its form: it is made as long as the goal's foot and turned like it.
    const before = footSpan(points, rig, suffix)
    const [reach, goalReach] = [sub(before.toe, before.heel), sub(to.foot.toe, to.foot.heel)]
    const yaw = Math.atan2(goalReach[0], goalReach[2]) - Math.atan2(reach[0], reach[2])
    const footSize = Math.hypot(goalReach[0], goalReach[2]) / Math.hypot(reach[0], reach[2])
    const foot = turn([0, 1, 0], yaw).map((row) => scale(row, footSize))
    const ankle = add(times(foot, sub(from('ankle'), before.heel)), to.foot.heel)
    limb(['lowerleg01', 'lowerleg02'], from('knee'), from('ankle'), to.knee, ankle, thigh)
    for (const name of Object.keys(rig.bones)) {
      if (name.endsWith(`.${suffix}`) && /^(foot|toe)/.test(name)) {
        set(name, foot, before.heel, to.foot.heel)
      }
    }
  }

  const out = new Float64Array(points.length)
  const total = new Float64Array(points.length / 3)
  for (const [bone, list] of Object.entries(rig.weights)) {
    const { matrix, from, to } = place.get(bone)
    for (const [point, weight] of list) {
      const moved = add(
        times(matrix, [
          points[point * 3] - from[0],
          points[point * 3 + 1] - from[1],
          points[point * 3 + 2] - from[2],
        ]),
        to,
      )
      for (let axis = 0; axis < 3; axis += 1) out[point * 3 + axis] += moved[axis] * weight
      total[point] += weight
    }
  }
  for (let point = 0; point < total.length; point += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const at = point * 3 + axis
      if (total[point] > 0) out[at] /= total[point]
      else {
        const { matrix, from, to } = place.get('spine03')
        out[at] =
          dot(
            matrix[axis],
            [0, 1, 2].map((c) => points[point * 3 + c] - from[c]),
          ) + to[axis]
      }
    }
  }
  return out
}

export { boneEnds }
