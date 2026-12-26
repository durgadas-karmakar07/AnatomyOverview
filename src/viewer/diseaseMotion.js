// Where everything in the moving picture of a disease page is at one moment. A step runs from
// 0 to 1; the same share always gives the same picture, so a step can be paused, shown at its
// end (reduced motion, links) and played again. No three.js in here.
import { numbersFrom } from './diseaseRoutes.js'
import { between, placeAt } from './diseaseWays.js'

/** How long the movement of a step takes at normal speed, in seconds. */
export const STEP_SECONDS = 9

/** Movers leave one after the other during the first part of a step. */
const LEAVE_UNTIL = 0.42
const TRAVEL = 0.5

export const clamp01 = (value) => Math.min(1, Math.max(0, value))
const ease = (t) => t * t * (3 - 2 * t)

/** How grown a stain or lump is at a share of the step: eased from `from` to `to`. */
export function grownAt({ from, to, begin, finish }, share) {
  return from + (to - from) * ease(clamp01((share - begin) / Math.max(0.001, finish - begin)))
}

/** The things that move in a picture, each with its own small differences. */
export function moversIn({ flows, swarms }, forms, { unit, relief = null } = {}) {
  if (!forms) return []
  const random = numbersFrom(4711)
  const around = (size) => {
    const [a, b, c] = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]
    return [a * size, b * size, c * size]
  }
  const list = []
  for (const { way, end, count, passes, rests = [] } of flows) {
    for (let i = 0; i < count; i += 1) {
      const spread = Math.min(0.045, Math.max(unit * 0.9, end.size * 0.35))
      // Those that only pass by end up all along the way.
      const stop = passes ? 1 - i / count : 1
      const last = passes ? placeAt(way, stop) : (rests[(i * 7) % rests.length] ?? end.at)
      const loose = passes || rests.length ? unit * 0.5 : spread
      list.push({
        form: list.length % forms,
        way,
        stop,
        lane: around(unit * 0.75),
        rest: last.map((value, axis) => value + around(loose)[axis]),
        leaves: LEAVE_UNTIL * ((i + random() * 0.7) / count),
        turn: around(1),
        phase: random() * 6.28,
        size: 0.8 + random() * 0.4,
      })
    }
  }
  swarms.forEach((at, i) => {
    // Treatment clears them one by one, as far as its sentences go.
    const rank = random()
    list.push({
      form: list.length % forms,
      at,
      lane: around(unit * 0.7),
      leaves: relief === null ? 0.5 * (i / swarms.length) : 0,
      gone: relief !== null && rank > relief ? 0.12 + 0.75 * random() : null,
      stays: relief !== null,
      turn: around(1),
      phase: random() * 6.28,
      size: 0.8 + random() * 0.4,
    })
  })
  return list
}

/** One mover at a share of the step: { place, ahead, size }, size 0 while it is not there. */
export function moverAt(mover, share, seconds) {
  const { way, lane, leaves, phase, turn } = mover
  const wave = Math.sin(seconds * 1.7 + phase)
  if (!way) {
    const born = mover.stays ? 1 : ease(clamp01((share - leaves) / 0.14))
    const dying = mover.gone === null ? 1 : 1 - ease(clamp01((share - mover.gone) / 0.12))
    const place = mover.at.map((value, axis) => value + lane[axis] * (0.6 + 0.4 * wave))
    return { place, ahead: turn, size: mover.size * born * dying }
  }
  const local = clamp01((share - leaves) / TRAVEL)
  if (share < leaves) return { place: way[0], ahead: turn, size: 0 }
  const along = (ease(local) * 0.45 + local * 0.55) * mover.stop
  const on = placeAt(way, along)
  const next = placeAt(way, Math.min(1, along + 0.03))
  const arrives = ease(clamp01((local - 0.85) / 0.15))
  const beside = on.map(
    (value, axis) => value + lane[axis] * (0.65 + 0.35 * wave) * clamp01(local * 8),
  )
  const drift = mover.rest.map((value, axis) => value + lane[axis] * 0.25 * wave)
  const straight = next.map((value, axis) => value - on[axis])
  const length = Math.hypot(...straight) || 1
  return {
    place: between(beside, drift, arrives),
    ahead: between(
      straight.map((value) => value / length),
      turn,
      arrives * 0.85,
    ),
    size: mover.size * ease(clamp01(local * 9)),
  }
}

/**
 * Where the camera stands for a box: { target, azimuth, polar, distance }. `covered` holds the
 * pixels of the canvas that the panels take on each side; the box fits into what is left.
 */
export function cameraFor(box, { width, height, fov, covered, azimuth = 0.28 }) {
  const half = box.max.map((value, axis) => (value - box.min[axis]) / 2)
  const across = Math.abs(half[0] * Math.cos(azimuth)) + Math.abs(half[2] * Math.sin(azimuth))
  const deep = Math.abs(half[2] * Math.cos(azimuth)) + Math.abs(half[0] * Math.sin(azimuth))
  const free = {
    width: Math.max(120, width - covered.left - covered.right),
    height: Math.max(120, height - covered.top - covered.bottom),
  }
  const perPixel = 1.14 * Math.max((2 * across) / free.width, (2 * half[1]) / free.height)
  const lens = height / (2 * Math.tan((fov * Math.PI) / 360))
  const distance = Math.min(7.9, Math.max(0.62, perPixel * lens + deep * 0.6))
  const scale = distance / lens
  const right = ((covered.right - covered.left) / 2) * scale
  const down = ((covered.bottom - covered.top) / 2) * scale
  const [x, y, z] = box.centre
  return {
    target: [x + right * Math.cos(azimuth), y - down, z - right * Math.sin(azimuth)],
    azimuth,
    polar: Math.PI / 2 - 0.03,
    distance,
  }
}
