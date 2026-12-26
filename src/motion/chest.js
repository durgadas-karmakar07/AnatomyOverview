// How the chest moves with a breath: the ribs and the breastbone rise and swing out, the
// diaphragm comes down, and the lungs follow both.
import { boundsOf, clamp01, each, join, nearest, soft, thin } from './space.js'

/** A deep breath, in metres. */
const DOWN = 0.03
const FORWARD = 0.013
const UP = 0.013
const ASIDE = 0.014
/** The diaphragm is fixed at the wall of the chest and free from this distance on. */
const FREE = 0.055
const CELL = 0.012

/** The diaphragm seen from above: for every cell its height and how freely it moves there. */
function floorOf(points, wall) {
  const cells = new Map()
  each(points, (place) => {
    const key = `${Math.round(place[0] / CELL)},${Math.round(place[2] / CELL)}`
    const cell = cells.get(key)
    if (!cell || place[1] > cell.y) {
      cells.set(key, { x: place[0], y: place[1], z: place[2] })
    }
  })
  const list = [...cells.values()]
  for (const cell of list) cell.free = soft(0, FREE, nearest(wall, [cell.x, cell.y, cell.z]))
  return ([x, , z]) => {
    const here = cells.get(`${Math.round(x / CELL)},${Math.round(z / CELL)}`)
    if (here) return here
    let best = list[0]
    let far = Infinity
    for (const cell of list) {
      const off = (cell.x - x) ** 2 + (cell.z - z) ** 2
      if (off < far) {
        far = off
        best = cell
      }
    }
    return best
  }
}

export function chestRig(geo, ids, { ribs, lungs }) {
  const wall = thin(join(ribs.map((id) => geo.points(id))), 2600)
  const cage = boundsOf(wall)
  const dome = geo.points('diaphragm')
  const floor = dome.length ? floorOf(thin(dome, 2600), wall) : null
  const top = boundsOf(join(lungs.map((id) => geo.points(id)))).max[1]
  const half = (cage.max[0] - cage.min[0]) / 2
  const centre = (cage.max[0] + cage.min[0]) / 2
  const isRib = new Set(ribs)

  /** The wall of the chest: forward and up in front, to the sides lower down. */
  function wallAt([x, y, z]) {
    const front = clamp01((z - cage.min[2] - 0.03) / (cage.max[2] - cage.min[2] - 0.03))
    const low = clamp01((cage.max[1] - y) / (cage.max[1] - cage.min[1]))
    const side = Math.max(-1, Math.min(1, (x - centre) / half))
    return [ASIDE * side * (0.25 + 0.75 * low) * soft(0, 0.35, front), UP * front, FORWARD * front]
  }

  function shape(part, points) {
    const places = new Float32Array(points.length)
    each(points, (place, i) => {
      const [x, y, z] = wallAt(place)
      if (isRib.has(part)) {
        places.set([x, y, z], i)
        return
      }
      const under = floor?.(place)
      let down = 0
      let inner = 1
      if (part === 'diaphragm') {
        const free = soft(0, FREE, nearest(wall, place))
        down = free
        inner = 1 - free
      } else if (under) {
        // What lies on the diaphragm goes with it, less and less towards the top of the lungs.
        const height = clamp01((place[1] - under.y) / Math.max(0.05, top - under.y))
        down = under.free * (1 - height)
        inner = 1 - down * 0.6
      }
      places.set([x * inner, y * inner - DOWN * down, z * inner], i)
    })
    return { keys: [0], places: [places], normals: null }
  }

  return { ids, count: 1, shape }
}

/** A breath from 0 to 1: in, a little slower out, and a short rest. */
export const breathAt = (share) => soft(0.02, 0.4, share) * (1 - soft(0.46, 0.92, share))
