// Grows the hairs of both bodies from their skin: head, brows, lashes, nose, ears, armpits and
// pubic area. Every hair is a narrow ribbon that starts at a root on the skin and bends as it
// grows. Where hair is dense, one ribbon carries several strands side by side; the viewer cuts
// them out (src/viewer/tissues/hair.js).
//
// pattern: x way along the hair (0 root, 1 tip), y a number of its own for every ribbon (never
// 0), z way across the ribbon, w how many strands it carries. detail: x light that gets in, y, z
// and w the way the hair runs there (0 to 255 for -1 to 1), for its shine.

import { DoubleSide, Ray, Vector3 } from 'three'
import { surfaceTree } from '../fit/joints.js'

const add = (a, b, factor = 1) => [a[0] + b[0] * factor, a[1] + b[1] * factor, a[2] + b[2] * factor]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (a) => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}
const mix = (a, b, t) => a.map((value, k) => value + (b[k] - value) * t)
const ramp = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
/** The part of a way that runs along a surface. */
const flat = (way, normal) => add(way, normal, -dot(way, normal))

/** Random numbers that come out the same on every run. */
export function randomNumbers(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Collects ribbons into one shape. */
class Ribbons {
  positions = []
  normals = []
  detail = []
  pattern = []
  indices = []

  /**
   * @param {{ points: number[][], normals: number[][] }} hair its middle line, and the way out
   *   of the body beside it
   * @param {object} look
   * @param {number} look.width in metres, at the widest place
   * @param {number} [look.root] share of the width at the root
   * @param {number} [look.tip] share of the width at the tip
   * @param {number} [look.strands] how many lie side by side on the ribbon
   * @param {number} look.own its random number
   * @param {number[]} [look.light] at the root and at the tip
   * @param {number} [look.round] how much it is lit like the body below, not like a flat strip
   */
  add({ points, normals }, look) {
    const { width, root = 1, tip = 0.1, strands = 1, own, light = [0.6, 1], round = 0.6 } = look
    const last = points.length - 1
    const start = this.positions.length / 3
    points.forEach((place, i) => {
      const way = unit(sub(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]))
      const side = unit(cross(way, normals[i]))
      const facing = unit(mix(cross(side, way), normals[i], round))
      const t = i / last
      const half = (width * (root + (1 - root) * ramp(t, 0, 0.3)) * (1 + (tip - 1) * t ** 1.5)) / 2
      const open = Math.round(255 * (light[0] + (light[1] - light[0]) * Math.min(1, t * 1.6)))
      const ways = way.map((value) => Math.round((value * 0.5 + 0.5) * 255))
      for (const across of [-1, 1]) {
        this.positions.push(...add(place, side, across * half))
        this.normals.push(...facing)
        this.detail.push(open, ...ways)
        this.pattern.push(
          Math.round(t * 65535),
          Math.max(1, Math.round(own * 65535)),
          across < 0 ? 0 : 65535,
          strands,
        )
      }
      if (i < last) {
        const at = start + i * 2
        this.indices.push(at, at + 1, at + 2, at + 1, at + 3, at + 2)
      }
    })
  }

  shape() {
    return {
      positions: Float32Array.from(this.positions),
      normals: Float32Array.from(this.normals),
      detail: Uint8Array.from(this.detail),
      pattern: Uint16Array.from(this.pattern),
      indices: Uint32Array.from(this.indices),
    }
  }
}

/** The skin as ground for hairs: the nearest place, the way out, and how far off a place is. */
function groundOf({ positions, normals, indices }) {
  const tree = surfaceTree({ positions, indices })
  const probe = new Vector3()
  const hit = { point: new Vector3() }
  const at = (array, v) => [array[v * 3], array[v * 3 + 1], array[v * 3 + 2]]
  return (place) => {
    tree.closestPointToPoint(probe.set(place[0], place[1], place[2]), hit)
    const point = hit.point.toArray()
    const corners = [0, 1, 2].map((k) => indices[hit.faceIndex * 3 + k])
    const [a, b, c] = corners.map((v) => at(positions, v))
    const whole = cross(sub(b, a), sub(c, a))
    const size = dot(whole, whole) || 1
    const shares = [
      dot(cross(sub(c, b), sub(point, b)), whole) / size,
      dot(cross(sub(a, c), sub(point, c)), whole) / size,
    ]
    shares.push(1 - shares[0] - shares[1])
    const normal = unit(
      corners.reduce((sum, v, k) => add(sum, at(normals, v), shares[k]), [0, 0, 0]),
    )
    return { point, normal, out: dot(sub(place, point), normal) }
  }
}

const ON_EAR =
  /^(Helix|Antihelix|Antitragus|Tragus|Lobule|Scapha|Triangular fossa|Conch|Cavity of c|Cymba|Intertragic|Crus|Auric)/

const widen = (box, place) => {
  box.low = box.low.map((value, k) => Math.min(value, place[k]))
  box.high = box.high.map((value, k) => Math.max(value, place[k]))
}

/**
 * Both ears of a skin.
 * @param {string[]} regionOf region name of every point
 * @param {(v: number) => number[]} at the place of a point
 * @returns {Record<'l' | 'r', { center: number[], radius: number, deep: number, top: number }>}
 *   radius: half the height, deep: half the depth
 */
export function earsOf(regionOf, at) {
  const boxes = {
    l: { low: [9, 9, 9], high: [-9, -9, -9] },
    r: { low: [9, 9, 9], high: [-9, -9, -9] },
  }
  regionOf.forEach((region, v) => {
    if (ON_EAR.test(region)) widen(boxes[region.slice(-1)], at(v))
  })
  return Object.fromEntries(
    Object.entries(boxes).map(([side, { low, high }]) => [
      side,
      {
        center: low.map((value, k) => (value + high[k]) / 2),
        radius: (high[1] - low[1]) / 2,
        deep: (high[2] - low[2]) / 2,
        top: high[1],
      },
    ]),
  )
}

/** Evenly spread roots on the triangles where `share` (0 to 1 per point) lets hair grow. */
function rootsOn({ positions, normals, indices }, share, perSquareCentimetre, random) {
  const at = (array, v) => [array[v * 3], array[v * 3 + 1], array[v * 3 + 2]]
  const roots = []
  let due = random()
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]]
    const grown = (share[corners[0]] + share[corners[1]] + share[corners[2]]) / 3
    if (grown <= 0) continue
    const [a, b, c] = corners.map((v) => at(positions, v))
    due += (Math.hypot(...cross(sub(b, a), sub(c, a))) / 2) * 1e4 * perSquareCentimetre * grown
    while (due >= 1) {
      due -= 1
      let [u, v] = [random(), random()]
      if (u + v > 1) [u, v] = [1 - u, 1 - v]
      const w = [1 - u - v, u, v]
      const blend = (array) =>
        corners.reduce((sum, corner, k) => add(sum, at(array, corner), w[k]), [0, 0, 0])
      roots.push({
        place: blend(positions),
        normal: unit(blend(normals)),
        share: corners.reduce((sum, corner, k) => sum + share[corner] * w[k], 0),
      })
    }
  }
  return roots
}

/**
 * One hair, step by step.
 * @param {(place: number[]) => object} ground
 * @param {{ place: number[], normal: number[] }} root
 * @param {number[]} way at the root
 * @param {object} how
 * @param {number} how.length in metres
 * @param {number} how.steps
 * @param {(way: number[], place: number[], t: number, normal: number[]) => number[]} how.turn
 *   the way of the next step
 * @param {(t: number) => number} [how.above] least height over the skin
 * @param {number} [how.most] largest height over the skin
 */
function grow(ground, root, way, { length, steps, turn, above = () => 0.0002, most = Infinity }) {
  const points = [add(root.place, root.normal, -0.0003)]
  const normals = [root.normal]
  let place = root.place
  let next = unit(way)
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    next = unit(turn(next, place, t, normals[i - 1]))
    place = add(place, next, length / steps)
    const under = ground(place)
    const least = above(t)
    if (under.out < least || under.out > most) {
      place = add(under.point, under.normal, Math.max(least, Math.min(most, under.out)))
      next = unit(sub(place, points[i - 1]))
    }
    points.push(place)
    normals.push(under.normal)
  }
  return { points, normals }
}

const tilt = (random, much) => [
  (random() - 0.5) * much,
  (random() - 0.5) * much,
  (random() - 0.5) * much,
]

/** Short cut hair: longer on top, close at the sides and the neck. */
function shortHair(hairs, ground, roots, head, random, amount) {
  const crown = add(head.center, unit([0.12, 0.8, -0.58]), 0.1)
  for (const root of roots) {
    const top = ramp(root.place[1], head.ear - 0.005, head.top - 0.045)
    const away = flat(sub(root.place, crown), root.normal)
    const near = Math.hypot(...away)
    // Hair turns around the crown and grows away from it.
    const spin = cross(root.normal, unit(away))
    const flow = unit(add(unit(away), spin, 0.9 * Math.exp(-near / 0.025)))
    const front = ramp(root.place[2], head.center[2] + 0.03, head.center[2] + 0.085) * top
    const sideways = [0.55 * front, 0.25 * front, -0.35 * front]
    const lift = 0.26 + 0.3 * top + 0.16 * front
    const way = add(add(add(flow, sideways), root.normal, lift), tilt(random, 0.28))
    const free = 0.45 + 0.55 * ramp(head.earGap(root.place), 0.002, 0.01)
    const length =
      (0.007 + 0.021 * top) * (0.75 + 0.5 * random()) * (0.55 + 0.45 * root.share) * free
    const bend = 0.16 + 0.22 * random()
    const lowest = 0.0005 + 0.0042 * random() * (0.25 + 0.75 * top)
    const hair = grow(ground, root, way, {
      length,
      steps: top > 0.35 ? 4 : 3,
      turn: (now, place, t, normal) =>
        add(add(add(now, normal, -bend * t), [0, -1, 0], 0.1 * t), tilt(random, 0.22)),
      above: (t) => lowest * t,
    })
    hairs.add(hair, {
      width: (0.0012 + 0.001 * top) * (0.5 + 0.5 * root.share) * amount.wide,
      root: 0.4,
      tip: 0.4,
      strands: 6,
      own: random(),
      light: [0.32, 0.72 + 0.28 * random()],
      round: 0.75,
    })
  }
}

/** Where a place lies beside the oval outline of an ear: 1 above it, 1 in front of it. */
function besideOutline({ center, radius, deep }, place) {
  const [y, z] = [(place[1] - center[1]) / radius, (place[2] - center[2]) / deep]
  const far = Math.hypot(y, z) || 1
  const out = unit([0, y / radius, z / deep])
  return { y, z, out, gap: (far - 1) * Math.hypot(radius * out[1], deep * out[2]) }
}

/**
 * Leads hair that is combed back up and over the ear, instead of through it.
 * @returns {{ over: number[], share: number }} the way around the ear at a place, and how much
 *   it counts there
 */
function aroundEar(ear, place) {
  const { z, out, gap } = besideOutline(ear, place)
  const over = [0, out[2], -out[1]]
  return {
    over: add(over, out, 0.5 * ramp(0.005 - gap, 0, 0.007)),
    // Behind the ear hair is free again.
    share: ramp(z, -0.6, -0.1) * ramp(0.014 - gap, 0, 0.011),
  }
}

/** Hair right at the ear, and in front of its lower part, is too short to be tied back. */
function isShort(ear, place) {
  const { y, z, gap } = besideOutline(ear, place)
  return z > -0.4 && (gap < 0.0025 || (y < 0.2 && z > 0))
}

/**
 * The hair zone of a head whose hair is tied back: in front of the ears it ends higher up.
 * @param {Float32Array} share 0 to 1 per point
 * @param {(v: number) => number[]} at the place of a point
 * @param {Record<'l' | 'r', object>} ears from earsOf
 */
export function withoutSideburns(share, at, ears) {
  return share.map((value, v) => {
    if (!value) return value
    const place = at(v)
    const ear = ears[place[0] > 0 ? 'l' : 'r']
    const { y, z } = besideOutline(ear, place)
    return value * Math.max(ramp(y, 0.3, 1.15), ramp(-z, 0, 0.4))
  })
}

/** Fine short hair at the ear: it lies flat, above the ear along it, in front of it downwards. */
function besideEar(hairs, ground, roots, head, random, amount) {
  for (const root of roots) {
    const ear = head.ears[root.place[0] > head.center[0] ? 'l' : 'r']
    const wayAt = (place, normal) => {
      const up = ramp(besideOutline(ear, place).y, 0.3, 0.8)
      return unit(flat(mix([0, -1, -0.16], aroundEar(ear, place).over, up), normal))
    }
    const wave = (random() - 0.5) * 0.4
    const way = add(add(wayAt(root.place, root.normal), root.normal, 0.2), tilt(random, 0.3))
    const hair = grow(ground, root, way, {
      length: (0.006 + 0.008 * random()) * (0.4 + 0.6 * root.share),
      steps: 4,
      turn: (now, place, t, normal) => {
        const next = wayAt(place, normal)
        return add(add(next, cross(normal, next), wave * Math.cos(t * 4)), now, 0.9)
      },
      above: (t) => 0.0003 + 0.0006 * t,
      most: 0.0022,
    })
    endsAtEar(hair, head)
    hairs.add(hair, {
      width: 0.0004 * amount.wide,
      root: 0.5,
      tip: 0.3,
      strands: 2,
      own: random(),
      light: [0.6, 1],
      round: 0.85,
    })
  }
}

/** Whether a hair runs into the ear. It is ended there. */
function endsAtEar(hair, head) {
  const end = hair.points.findIndex((place, i) => i > 1 && head.earGap(place) < 0.0012)
  if (end < 0) return false
  hair.points.length = end
  hair.normals.length = end
  return true
}

/** Long hair, combed back and tied in a knot, so that ears, neck and face stay in view. */
function tiedHair(hairs, ground, roots, head, random, amount, { width, strands, reach, layers }) {
  const { gather } = head
  for (const root of roots) {
    const ear = head.ears[root.place[0] > head.center[0] ? 'l' : 'r']
    if (isShort(ear, root.place) || head.earGap(root.place) < 0.005) continue
    const start = sub(gather, root.place)
    const far = Math.hypot(...start)
    if (far < 0.016) continue
    // The way along the head is longer than the straight one.
    const whole = Math.max(0.01, (far * (1 + 1.1 * far * far * 18) - 0.012) * 1.04)
    const length = Math.min(whole, reach * (0.7 + 0.6 * random()))
    const layer = layers[0] + (layers[1] - layers[0]) * random()
    const wave = (random() - 0.5) * 0.22
    const wayAt = (place, normal) => {
      const toKnot = unit(flat(sub(gather, place), normal))
      const { over, share } = aroundEar(ear, place)
      return unit(mix(toKnot, unit(flat(over, normal)), share))
    }
    const hair = grow(ground, root, add(wayAt(root.place, root.normal), root.normal, 0.3), {
      length,
      steps: Math.max(3, Math.min(13, Math.round(length / 0.0135))),
      turn: (now, place, t, normal) => {
        const way = wayAt(place, normal)
        const aside = cross(normal, way)
        return add(add(way, aside, wave * Math.cos(t * 5) + (random() - 0.5) * 0.06), now, 0.45)
      },
      most: 0.009,
      above: (t) =>
        0.0005 + layer * Math.min(1, t * 3) + 0.0035 * ramp((t * length) / whole, 0.6, 1),
    })
    // Past the knot nothing is seen: hairs end where they reach it or begin to pass it.
    const left = hair.points.map((place) => Math.hypot(...sub(place, gather)))
    const end = left.findIndex(
      (way, i) => i > 1 && (way < 0.012 || (way < 0.045 && left[i + 1] > way)),
    )
    if (end > 0) {
      hair.points.length = end + 1
      hair.normals.length = end + 1
    }
    if (endsAtEar(hair, head)) continue
    hairs.add(hair, {
      width: width * amount.wide,
      root: 0.15,
      tip: length < whole ? 0.3 : 0.8,
      strands,
      own: random(),
      light: [0.56 + 0.1 * random(), 0.84 + 0.12 * random()],
      round: 0.8,
    })
  }
}

/** The knot of tied hair. */
function knot(hairs, { gather, knotOut: out }, random, amount) {
  // Strands that run around in a thick ring and close it in the middle.
  const right = unit(cross([0, 1, 0], out))
  const up = cross(out, right)
  const middle = add(gather, out, 0.0135)
  const [ring, thick] = [0.0155, 0.0135]
  const count = Math.round(430 * amount.many)
  for (let i = 0; i < count; i += 1) {
    const from = random() * Math.PI * 2
    const turnBy = 1.5 + random() * 1.4
    const own = random()
    const height = -0.9 + 1.9 * random()
    const twist = 0.75 + 0.35 * random()
    const depth = 0.9 + 0.14 * random()
    const [points, normals] = [[], []]
    for (let k = 0; k <= 9; k += 1) {
      const angle = from + (turnBy * k) / 9
      const lie = height * Math.PI * 0.5 + twist * (angle - from)
      const spoke = add(
        right.map((x) => x * Math.cos(angle)),
        up,
        Math.sin(angle),
      )
      const normal = add(
        spoke.map((x) => x * Math.cos(lie)),
        out,
        Math.sin(lie),
      )
      points.push(add(add(middle, spoke, ring), normal, thick * depth))
      normals.push(normal)
    }
    hairs.add(
      { points, normals },
      {
        width: 0.0036 * amount.wide,
        tip: 0.75,
        strands: 8,
        own,
        light: [0.35 + 0.5 * (depth - 0.9) * 7, 0.5 + 0.5 * (depth - 0.9) * 7],
        round: 0.85,
      },
    )
  }
}

/** Fine short hairs that soften the line where the hair of the head begins. */
function addDown(hairs, ground, roots, head, back, random) {
  for (const root of roots) {
    if (head.earGap(root.place) < 0.007) continue
    const away = flat(back ? sub(back, root.place) : sub(root.place, head.center), root.normal)
    const way = add(add(unit(away), root.normal, 0.3), tilt(random, 0.8))
    const hair = grow(ground, root, way, {
      length: 0.004 + 0.007 * random(),
      steps: 3,
      turn: (now, place, t, normal) => add(add(now, normal, -0.3 * t), tilt(random, 0.3)),
    })
    hairs.add(hair, {
      width: 0.00022,
      own: random(),
      light: [0.8, 1],
      round: 0.8,
    })
  }
}

function brow(ground, roots, side, random) {
  const hairs = new Ribbons()
  const xs = roots.map(({ place }) => Math.abs(place[0]))
  const [inner, outer] = [Math.min(...xs), Math.max(...xs)]
  // The middle line of the brow, as an average height at every tenth of its length.
  const lines = Array.from({ length: 11 }, () => ({ sum: 0, count: 0 }))
  const partOf = (place) => (Math.abs(place[0]) - inner) / (outer - inner)
  for (const { place } of roots) {
    const line = lines[Math.round(partOf(place) * 10)]
    line.sum += place[1]
    line.count += 1
  }
  const heightAt = (u) => {
    const line = lines[Math.round(u * 10)]
    return line.count ? line.sum / line.count : 0
  }
  const out = side === 'l' ? 1 : -1
  for (const root of roots) {
    const u = partOf(root.place)
    const over = Math.min(1, Math.max(-1, (root.place[1] - heightAt(u)) / 0.004))
    const angle = 1.15 * (1 - ramp(u, 0, 0.3)) + 0.28 - 0.62 * u - over * (0.25 + 0.3 * u)
    const along = [out * Math.cos(angle), Math.sin(angle), 0]
    const way = add(add(unit(flat(along, root.normal)), root.normal, 0.22), tilt(random, 0.3))
    const hair = grow(ground, root, way, {
      length: (0.0062 + 0.0032 * random()) * (1 - 0.3 * ramp(u, 0.7, 1)) * (0.6 + 0.4 * root.share),
      steps: 4,
      turn: (now, place, t, normal) =>
        add(add(add(now, normal, -0.2 * t), [out, -0.4 * u, 0], 0.18 * t), tilt(random, 0.08)),
      above: (t) => 0.0002 + 0.0005 * t,
    })
    hairs.add(hair, { width: 0.00026, own: random(), light: [0.75, 1], round: 0.7 })
  }
  return hairs
}

/** Lashes along the rims of the lids. */
function lashes(rim, eye, side, random, amount) {
  const hairs = new Ribbons()
  const out = side === 'l' ? 1 : -1
  for (const [line, upper] of [
    [rim.upper, true],
    [rim.lower, false],
  ]) {
    const lengths = line.slice(1).map((place, i) => Math.hypot(...sub(place, line[i])))
    const whole = lengths.reduce((sum, value) => sum + value, 0)
    const at = (way) => {
      let left = way * whole
      let i = 0
      while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++]
      return mix(line[i], line[i + 1], Math.min(1, left / lengths[i]))
    }
    const count = Math.round((upper ? 150 : 80) * amount.many)
    for (let i = 0; i < count; i += 1) {
      // The rim starts at the inner corner, where no lashes grow.
      const u = 0.13 + (0.85 * (i + random() * 0.8)) / count
      const place = at(u)
      const forward = unit(sub(place, eye.center))
      const row = random()
      const root = {
        place: add(
          add(place, forward, 0.0004 + 0.0008 * row),
          [0, upper ? 1 : -1, 0],
          0.0003 * row,
        ),
        normal: forward,
      }
      const fan = (u - 0.45) * 1.1
      const rise = upper ? -0.12 : -0.42
      const way = add(
        [forward[0] + out * fan, forward[1] * 0.4 + rise, forward[2]],
        tilt(random, 0.14),
      )
      const longest = upper ? 0.0088 : 0.0052
      const length = longest * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.12)))
      const curl = upper ? 0.34 : -0.1
      const [points, normals] = [[root.place], [unit([0, 1, 0.4])]]
      let next = unit(way)
      let now = root.place
      const steps = 5
      for (let k = 1; k <= steps; k += 1) {
        next = unit(add(next, [0, 1, 0], curl))
        now = add(now, next, (length * (0.85 + 0.3 * random())) / steps)
        points.push(now)
        normals.push(unit([forward[0] * 0.4, upper ? 1 : -1, forward[2] * 0.4]))
      }
      hairs.add(
        { points, normals },
        { width: 0.00017, own: 0.05 + 0.3 * random(), light: [0.8, 1], round: 0.5 },
      )
    }
  }
  return hairs
}

/** Curled hairs that lie loosely on the skin. */
function curls(ground, roots, random, { length, width, down = 0.35, coil = 1 }) {
  const hairs = new Ribbons()
  for (const root of roots) {
    const around = unit(flat(tilt(random, 2), root.normal))
    const aside = cross(root.normal, around)
    const phase = random() * 7
    const speed = (5 + 3 * random()) * coil
    const lift = 0.5 + 0.3 * random()
    const hair = grow(ground, root, add(add(around, root.normal, 0.8), [0, -1, 0], down), {
      length: length * (0.65 + 0.7 * random()) * (0.5 + 0.5 * root.share),
      steps: 7,
      turn: (now, place, t, normal) =>
        add(
          add(
            add(around, aside, 1.3 * Math.sin(phase + speed * t)),
            normal,
            lift * Math.cos(phase + speed * t) - 0.25 * t,
          ),
          [0, -1, 0],
          down,
        ),
      above: (t) => 0.0003 + 0.0016 * t * random(),
    })
    hairs.add(hair, { width, own: random(), light: [0.5, 0.95], round: 0.6 })
  }
  return hairs
}

/** Stiff short hairs inside the nose and the ear, pointing to the way out. */
function guards(ground, roots, random, { length, towards }) {
  const hairs = new Ribbons()
  for (const root of roots) {
    const out = unit(sub(towards(root), root.place))
    const way = add(add(out, root.normal, 0.9), tilt(random, 0.5))
    const hair = grow(ground, root, way, {
      length: length * (0.6 + 0.6 * random()),
      steps: 4,
      turn: (now) => add(add(now, out, 0.3), tilt(random, 0.12)),
    })
    hairs.add(hair, { width: 0.00014, own: random(), light: [0.6, 0.95], round: 0.4 })
  }
  return hairs
}

/**
 * The rims of the lids of one eye, from the inner corner outwards: the edge of the opening as it
 * is seen from the front.
 * @param {{ positions: Float32Array, indices: Uint32Array }} skin
 * @param {{ center: number[], radius: number }} eye
 * @returns {{ upper: number[][], lower: number[][] }}
 */
export function lidRims(skin, { center, radius }) {
  const tree = surfaceTree(skin)
  const ray = new Ray()
  ray.direction.set(0, 0, -1)
  /** The skin in front of the eyeball at this place, or null in the opening. */
  const skinAt = (x, y) => {
    ray.origin.set(x, y, center[2] + radius * 3)
    const hit = tree.raycastFirst(ray, DoubleSide)
    const inFront = hit && hit.point.z > center[2] + radius * 0.2
    return inFront ? hit.point.toArray() : null
  }
  const STEP = 0.0002
  const edge = (angle) => {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
    for (let far = STEP; far < radius * 1.8; far += STEP) {
      const place = skinAt(center[0] + dx * far, center[1] + dy * far)
      if (place) return place
    }
    return null
  }
  const out = Math.sign(center[0])
  const COUNT = 48
  const rim = (half) =>
    Array.from({ length: COUNT + 1 }, (_, i) => {
      const turn = Math.PI * (1 - i / COUNT)
      return edge(out > 0 ? half * turn : Math.PI - half * turn)
    }).filter(Boolean)
  return { upper: rim(1), lower: rim(-1) }
}

/**
 * All hairs of one body.
 * @param {'man' | 'woman'} name
 * @param {object} body
 * @param {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array }} body.skin
 *   the skin that is seen, without the pockets behind the lids
 * @param {string[]} body.regionOf region name of every point
 * @param {Uint8Array} body.open light that reaches every point
 * @param {Record<'head' | 'pubic', Float32Array>} body.zones where hair grows, 0 to 1
 * @param {{ l: { center: number[] }, r: { center: number[] } }} body.eyes
 * @param {Record<'l' | 'r', number[]>} body.shoulders the middle of the shoulder joints
 * @param {{ many?: number, wide?: number }} [amount] fewer and wider hairs for phones
 * @returns {{ name: string, shape: object }[]}
 */
export function growHair(name, body, { many = 1, wide = 1 } = {}) {
  const { skin, regionOf, open, zones, eyes, shoulders } = body
  const amount = { many, wide }
  const random = randomNumbers(name === 'man' ? 1709 : 1657)
  const ground = groundOf(skin)
  const count = regionOf.length
  const at = (v) => [skin.positions[v * 3], skin.positions[v * 3 + 1], skin.positions[v * 3 + 2]]
  const where = (test) => Float32Array.from({ length: count }, (_, v) => test(v))
  const rootsAt = (share, density) => rootsOn(skin, share, density * many, random)
  const parts = []
  const put = (title, hairs) => parts.push({ name: title, shape: hairs.shape() })

  // The head, measured on the skin that carries its hair.
  const box = { low: [9, 9, 9], high: [-9, -9, -9] }
  for (let v = 0; v < count; v += 1) if (zones.head[v] > 0.5) widen(box, at(v))
  const ears = earsOf(regionOf, at)
  const earOnly = skin.indices.filter((_, i) =>
    [0, 1, 2].every((k) => ON_EAR.test(regionOf[skin.indices[i - (i % 3) + k]])),
  )
  const scalp = groundOf({
    ...skin,
    indices: skin.indices.filter(
      (_, i) => ![0, 1, 2].some((k) => ON_EAR.test(regionOf[skin.indices[i - (i % 3) + k]])),
    ),
  })
  const earTree = surfaceTree({ positions: skin.positions, indices: earOnly })
  const probe = new Vector3()
  const head = {
    top: box.high[1],
    ear: Math.max(ears.l.top, ears.r.top),
    ears,
    earGap: (place) => earTree.closestPointToPoint(probe.set(...place)).distance,
    center: [
      (box.low[0] + box.high[0]) / 2,
      box.high[1] - 0.095,
      (box.low[2] + box.high[2]) / 2 + 0.006,
    ],
  }
  const grown = where((v) => (ON_EAR.test(regionOf[v]) ? 0 : ramp(zones.head[v], 0.35, 0.65)))
  const edge = where((v) =>
    zones.head[v] > 0.12 && zones.head[v] < 0.75 && !ON_EAR.test(regionOf[v]) ? 0.8 : 0,
  )
  const hairs = new Ribbons()
  if (name === 'man') {
    shortHair(hairs, ground, rootsAt(grown, 12), head, random, amount)
  } else {
    const knotWay = unit([0, 0.12, -1])
    const under = ground(add(head.center, knotWay, 0.2))
    head.gather = under.point
    head.knotOut = unit(mix(under.normal, knotWay, 0.5))
    const long = { width: 0.0034, strands: 8, reach: Infinity, layers: [0.0008, 0.0042] }
    tiedHair(hairs, scalp, rootsAt(grown, 4.6), head, random, amount, long)
    // Finer hair fills the first centimetres, where the long strands are still thin.
    const first = where((v) =>
      grown[v] ? ramp(zones.head[v], 0.3, 0.5) * (1 - 0.75 * ramp(zones.head[v], 0.8, 1)) : 0,
    )
    const fine = { width: 0.0015, strands: 5, reach: 0.034, layers: [0.0003, 0.0009] }
    tiedHair(hairs, scalp, rootsAt(first, 13), head, random, amount, fine)
    const short = where((v) => {
      const place = at(v)
      return isShort(ears[place[0] > head.center[0] ? 'l' : 'r'], place) ? grown[v] : 0
    })
    besideEar(hairs, scalp, rootsAt(short, 26), head, random, amount)
    knot(hairs, head, random, amount)
  }
  const back = name === 'man' ? null : add(head.center, [0, 0.01, -1], 0.1)
  addDown(hairs, ground, rootsAt(edge, 7), head, back, random)
  put('Hairs of head', hairs)

  for (const side of ['l', 'r']) {
    const eye = eyes[side]
    const out = side === 'l' ? 1 : -1
    const isBrow = new RegExp(`^Eyebrow\\.${side}`)
    const browShare = where((v) => (isBrow.test(regionOf[v]) ? 1 : 0))
    put(`Hairs of eyebrow.${side}`, brow(ground, rootsAt(browShare, 95), side, random))
    put(`Eyelashes.${side}`, lashes(lidRims(skin, eye), eye, side, random, amount))

    // The hollow of the nostril: the darkest skin on the underside of the nose.
    const under = (v) => {
      if (!/^Nasal region/.test(regionOf[v])) return false
      const place = at(v)
      return place[0] * out > 0.0015 && place[1] < eye.center[1] - 0.025
    }
    let darkest = 255
    for (let v = 0; v < count; v += 1) if (under(v)) darkest = Math.min(darkest, open[v])
    const nose = where((v) => (under(v) && open[v] < Math.max(95, darkest + 28) ? 1 : 0))
    const nostril = middleOf(nose, at)
    if (nostril) {
      const exit = add(nostril, [0, -0.012, 0.004])
      put(
        `Hairs of vestibule of nose.${side}`,
        guards(ground, rootsAt(nose, 26), random, { length: 0.0042, towards: () => exit }),
      )
    }

    const isTragus = new RegExp(`^(Tragus|Intertragic incisure)\\.${side}`)
    const tragus = where((v) => (isTragus.test(regionOf[v]) && open[v] < 170 ? 1 : 0))
    const hollow = middleOf(
      where((v) =>
        new RegExp(`^(Cavity of concha|Concha of auricle)\\.${side}`).test(regionOf[v]) ? 1 : 0,
      ),
      at,
    )
    if (hollow) {
      put(
        `Hairs of tragus.${side}`,
        guards(ground, rootsAt(tragus, 22), random, { length: 0.003, towards: () => hollow }),
      )
    }

    // The armpit: the dark skin below the shoulder, as high as it reaches.
    const dark = []
    for (let v = 0; v < count; v += 1) {
      const [x, y, z] = sub(at(v), shoulders[side])
      if (open[v] > 90 || Math.abs(x) > 0.06 || Math.abs(z) > 0.07) continue
      if (y < -0.04 && y > -0.2) dark.push(at(v))
    }
    const highest = Math.max(...dark.map(([, y]) => y))
    const top = dark.filter(([, y]) => y > highest - 0.015)
    const pit = [0, 1, 2].map((k) => top.reduce((sum, place) => sum + place[k], 0) / top.length)
    const axilla = where((v) => {
      const place = at(v)
      const far = Math.hypot(place[0] - pit[0], (place[1] - pit[1]) * 0.8, place[2] - pit[2])
      return ramp(0.036 - far, 0, 0.016) * ramp(225 - open[v], 0, 60)
    })
    put(
      `Axillary hairs.${side}`,
      curls(ground, rootsAt(axilla, 9), random, { length: 0.022, width: 0.00026, coil: 0.55 }),
    )
  }
  put(
    'Pubic hairs',
    curls(ground, rootsAt(zones.pubic, 13), random, { length: 0.024, width: 0.0003 }),
  )
  return parts.filter((part) => part.shape.indices.length)
}

function middleOf(share, at) {
  let sum = [0, 0, 0]
  let count = 0
  share.forEach((value, v) => {
    if (!value) return
    sum = add(sum, at(v))
    count += 1
  })
  return count ? sum.map((value) => value / count) : null
}
