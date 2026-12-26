// How the beating heart changes its shape. Every part of the heart, its own vessels and the
// roots of the great vessels follow the same field, so nothing tears: the atria draw together,
// then the chambers get narrower and shorter with a slight twist, while their base comes down
// towards the tip. At rest the model shows the filled heart.
import {
  clamp01,
  dot,
  each,
  join,
  middleOf,
  minus,
  nearest,
  plus,
  soft,
  thin,
  turned,
  unit,
} from './space.js'

/** The order of the keys. */
export const ATRIA = 0
export const VENTRICLES = 1
export const PULSE = 2
export const ARTERY_VALVES = 3
export const CHAMBER_VALVES = 4
export const HEART_KEYS = 5

const NARROWER = 0.15
const SHORTER = 0.011
const TWIST = 0.13
const ATRIA_NARROWER = 0.16
/** Beyond this distance from the heart, vessels stay where they are, in metres. */
const REACH = 0.02
const PULSE_SIZE = 0.0011

export const HEART_WALLS = ['left-atrium', 'right-atrium', 'left-ventricle', 'right-ventricle']
const ARTERIES = /^(ascending-aorta|aortic-arch|pulmonary-trunk|bifurcation-of-pulmonary-trunk)$/

/** The valves by where the blood goes through them. */
const VALVES = [
  { ids: /coronary-leaflet$|^aortic-valve$/, from: 'left-ventricle', to: 'ascending-aorta' },
  {
    ids: /semilunar-leaflet-of-pulmonary-valve$|^pulmonary-valve$/,
    from: 'right-ventricle',
    to: 'pulmonary-trunk',
  },
  { ids: /right-atrioventricular-valve$/, from: 'right-atrium', to: 'right-ventricle' },
  { ids: /left-atrioventricular-valve$/, from: 'left-atrium', to: 'left-ventricle' },
]

/** Middle, flow and size of a valve, from the points of all its leaflets. */
function valveOf({ ids, from, to }, geo, all) {
  const points = join(all.filter((id) => ids.test(id)).map((id) => geo.points(id)))
  if (!points.length) return null
  const middle = middleOf(points)
  const flow = unit(minus(middleOf(geo.points(to)), middleOf(geo.points(from))))
  let low = Infinity
  let high = -Infinity
  let radius = 0
  each(points, (place) => {
    const at = dot(minus(place, middle), flow)
    low = Math.min(low, at)
    high = Math.max(high, at)
    radius = Math.max(
      radius,
      Math.hypot(
        ...minus(
          minus(place, middle),
          flow.map((v) => v * at),
        ),
      ),
    )
  })
  return { ids, middle, flow, low, high, radius, chamber: from.endsWith('atrium') }
}

export function heartRig(geo, ids) {
  const walls = HEART_WALLS.filter((id) => geo.points(id).length)
  const chambers = join(walls.filter((id) => id.endsWith('ventricle')).map((id) => geo.points(id)))
  const atria = join(walls.filter((id) => id.endsWith('atrium')).map((id) => geo.points(id)))
  const above = middleOf(atria)
  const down = unit(minus(middleOf(chambers), above))
  const depths = []
  each(chambers, (place) => depths.push(dot(minus(place, above), down)))
  depths.sort((a, b) => a - b)
  // Between atria and chambers lies the plane of the valves.
  const plane = depths[Math.floor(depths.length * 0.1)]
  const tip = depths.at(-1) - plane
  let roof = 0
  each(atria, (place) => {
    roof = Math.max(roof, plane - dot(minus(place, above), down))
  })
  const base = plus(above, down, plane)
  const axis = plus(middleOf(chambers), down, -dot(minus(middleOf(chambers), base), down))
  const surface = thin(join(walls.map((id) => geo.points(id))), 1500)
  const valves = VALVES.map((valve) => valveOf(valve, geo, ids)).filter(Boolean)

  /** Where a place of the heart goes when the chambers draw together. */
  function chambersAt(place) {
    const depth = dot(minus(place, base), down)
    const inside = soft(-0.004, 0.022, depth)
    const foot = plus(axis, down, depth)
    const out = turned(minus(place, foot), down, TWIST * inside * clamp01(depth / tip))
    const pull = depth > 0 ? 1 - depth / tip : 1 + depth / roof
    return plus(
      plus(foot, out, 1 - NARROWER * inside),
      down,
      SHORTER * Math.min(1, Math.max(0, pull)),
    )
  }

  function atriaAt(place) {
    const depth = dot(minus(place, base), down)
    const inside = 1 - soft(-0.014, 0.004, depth)
    const foot = plus(above, down, dot(minus(place, above), down))
    const chamber = plus(axis, down, depth)
    const filled = plus(place, minus(place, chamber), 0.02 * soft(0, 0.02, depth))
    return plus(filled, minus(place, foot), -ATRIA_NARROWER * inside)
  }

  function shape(part, points, normals) {
    const wall = walls.includes(part)
    const artery = ARTERIES.test(part)
    const valve = valves.find((each) => each.ids.test(part))
    const keys = [ATRIA, VENTRICLES]
    if (artery) keys.push(PULSE)
    if (valve) keys.push(valve.chamber ? CHAMBER_VALVES : ARTERY_VALVES)
    const places = keys.map(() => new Float32Array(points.length))
    let moved = false
    each(points, (place, i) => {
      const near = wall || valve ? 1 : 1 - soft(REACH * 0.2, REACH, nearest(surface, place))
      if (near > 0) {
        moved = true
        const small = minus(atriaAt(place), place)
        const large = minus(chambersAt(place), place)
        places[0].set([small[0] * near, small[1] * near, small[2] * near], i)
        places[1].set([large[0] * near, large[1] * near, large[2] * near], i)
      }
      if (artery) {
        moved = true
        for (let axisAt = 0; axisAt < 3; axisAt += 1) {
          places[2][i + axisAt] = normals[i + axisAt] * PULSE_SIZE
        }
      }
      if (valve) {
        const from = minus(place, valve.middle)
        const at = dot(from, valve.flow)
        const out = plus(from, valve.flow, -at)
        const edge = soft(0, 1, (at - valve.low) / (valve.high - valve.low))
        const far = Math.hypot(...out) || 1
        // Flaps of the arteries fold back against the wall; those of the chambers close.
        const go = valve.chamber
          ? plus([0, 0, 0], out, -0.5 * edge)
          : plus([0, 0, 0], out, (edge * Math.max(0, valve.radius * 0.94 - far)) / far)
        places[2].set(go, i)
      }
    })
    return moved ? { keys, places, normals: null } : null
  }

  return { ids, count: HEART_KEYS, shape }
}

/** The beat runs from 0 to 1: the atria, then the chambers, then rest while they fill. */
export function beatAt(share) {
  const atria = soft(0, 0.07, share) * (1 - soft(0.11, 0.19, share))
  const chambers = soft(0.13, 0.27, share) * (1 - soft(0.46, 0.6, share))
  const pulse = soft(0.17, 0.3, share) * (1 - soft(0.4, 0.75, share))
  const open = soft(0.17, 0.21, share) * (1 - soft(0.45, 0.49, share))
  const shut = soft(0.12, 0.16, share) * (1 - soft(0.53, 0.6, share))
  return [atria, chambers, pulse, open, shut]
}

/** The middle of the valve that leads into each chamber and into each great artery. */
export function valveMiddles(geo, ids) {
  return new Map(
    VALVES.map((valve) => [valve.to, valveOf(valve, geo, ids)?.middle]).filter(([, at]) => at),
  )
}
