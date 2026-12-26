// Places the man's vertebrae between the woman's scanned discs, with the canal around her
// scanned spinal cord.
//
// Every vertebral body keeps its form: it is turned with the discs above and below it, fills
// the room between them, and gets one scale each for width, height and depth. Her discs are
// drawn a little smaller than the bone they lie on, so width and depth follow them only within
// limits. The arch behind the body moves as one piece until the cord runs through the middle of
// the canal; the pedicles between body and arch take up the difference. At last the two end
// faces of the body are laid on her discs, which are not quite flat.
//
// Her spine has six lumbar vertebrae, an uncommon but normal variant. His L1 to L5 fill the
// upper five gaps; the lowest, `vertebra-l6`, gets the form of his L5 as well, because only
// that one is shaped to sit on a sacrum.

import { DoubleSide, Ray, Vector3 } from 'three'
import { joinShapes } from '../mesh.js'
import { surfaceTree } from './joints.js'
import {
  add,
  between,
  cross,
  dot,
  frameMove,
  mainAxes,
  middleOf,
  minus,
  movePlace,
  placesOf,
  times,
  unit,
} from './moves.js'

const range = (letter, from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${letter}${from + i}`)
const HIS = [...range('c', 2, 7), ...range('t', 1, 12), ...range('l', 1, 5), 's1']
const HERS = [...range('c', 2, 7), ...range('t', 1, 12), ...range('l', 1, 6), 's1']

/** The discs above and below a vertebra, null where there is none. */
function discsAt(levels, name) {
  const at = levels.indexOf(name)
  const disc = (i) => `intervertebral-disc-${levels[i]}-${levels[i + 1]}`
  return { over: at > 0 ? disc(at - 1) : null, under: disc(at) }
}

export const vertebraId = (name) =>
  name === 'c1' ? 'atlas-c1' : name === 'c2' ? 'axis-c2' : `vertebra-${name}`

/** Her vertebrae from C2 down: whose form each one gets and the discs around it. */
export const VERTEBRAE = HERS.slice(0, -1).map((name) => {
  const form = name === 'l6' ? 'l5' : name
  return {
    id: vertebraId(name),
    form: vertebraId(form),
    his: discsAt(HIS, form),
    hers: discsAt(HERS, name),
  }
})

/** How much larger than the disc a vertebral body of hers is, against his, in width and depth. */
const WIDER = 1.04
const DEEPER = 1.1
/** Limits for the scale of width, height and depth. */
const LOW = [0.82, 0.72, 0.8]
const HIGH = [1.14, 1.15, 1.1]
/** How far a vertebra turns towards the side where the cord lies: 1 would be all the way. */
const TURN_WITH_CORD = 0.45
/**
 * The second vertebra: her skull stands 40 mm above the disc under it, his 26 mm, so it and the
 * atlas grow taller. It stands as upright as the canal, because only its lower end slopes
 * with the disc.
 */
const AXIS_HEIGHT = 1.22

/** Where the arch begins to move by itself, from the middle of the body (0) to the canal (1). */
const PEDICLE = [0.45, 0.95]

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
/** 0 up to `from`, 1 beyond `to`, smooth between. */
export const ramp = (value, from, to) => {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The middle of the cut through a tube at a height, or null when it does not reach there. */
export function middleAt(shape, height) {
  const { positions: p, indices } = shape
  const sum = [0, 0, 0]
  let total = 0
  for (let i = 0; i < indices.length; i += 3) {
    const cut = []
    for (let k = 0; k < 3; k += 1) {
      const a = indices[i + k] * 3
      const b = indices[i + ((k + 1) % 3)] * 3
      if (p[a + 1] > height === p[b + 1] > height) continue
      const share = (height - p[a + 1]) / (p[b + 1] - p[a + 1])
      cut.push([0, 1, 2].map((axis) => p[a + axis] + (p[b + axis] - p[a + axis]) * share))
    }
    if (cut.length !== 2) continue
    const length = Math.hypot(...minus(cut[1], cut[0]))
    const at = between(cut[0], cut[1])
    total += length
    for (let axis = 0; axis < 3; axis += 1) sum[axis] += at[axis] * length
  }
  return total ? times(sum, 1 / total) : null
}

/**
 * The middle of the canal of one of his vertebrae, which are the same on both sides: the
 * place in the middle plane that is farthest from bone and closed in front, behind and beside.
 */
export function canalMiddle(shape) {
  const tree = surfaceTree(shape)
  const places = placesOf(shape.positions)
  const [ys, zs] = [1, 2].map((axis) => places.map((place) => place[axis]))
  const limits = [ys, zs].map((list) => [Math.min(...list), Math.max(...list)])
  const walls = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
  ].map((way) => new Vector3(...way))
  const slanted = new Vector3(0.123, 0.456, 0.88).normalize()
  const hit = {}
  let best = { distance: 0, place: null }
  for (let y = limits[0][0]; y <= limits[0][1]; y += 0.0015) {
    for (let z = limits[1][0]; z <= limits[1][1]; z += 0.0015) {
      const at = new Vector3(0, y, z)
      if (!walls.every((way) => tree.raycastFirst(new Ray(at, way), DoubleSide))) continue
      // An odd number of walls ahead means that the place lies in the bone itself.
      if (tree.raycast(new Ray(at, slanted), DoubleSide).length % 2) continue
      const { distance } = tree.closestPointToPoint(at, hit)
      if (distance > best.distance) best = { distance, place: [0, y, z] }
    }
  }
  return best.place
}

/**
 * A disc as its two faces see it: which way is up, its width and depth, and for each face the
 * places on it and its middle. Front and back are measured in the middle plane.
 */
export function discFrame(shape) {
  const places = placesOf(shape.positions)
  const normals = placesOf(shape.normals)
  const { middle, axes } = mainAxes(places)
  const up = axes[2][1] < 0 ? times(axes[2], -1) : axes[2]
  const right = unit(minus([1, 0, 0], times(up, up[0])))
  const front = cross(right, up)
  const along = (axis, list = places) => {
    const values = list.map((place) => dot(minus(place, middle), axis))
    return [Math.min(...values), Math.max(...values)]
  }
  const inPlane = places.filter((place) => Math.abs(dot(minus(place, middle), right)) < 0.004)
  const [left, wide] = along(right)
  const [, ahead] = along(front, inPlane)
  const [behind] = along(front)
  const face = (sign) => places.filter((_, i) => dot(normals[i], up) * sign > 0.7)
  return {
    middle,
    up,
    width: wide - left,
    depth: ahead - behind,
    /** The front edge in the middle plane, as a place at half height. */
    edge: add(add(middle, times(front, ahead)), times(right, (wide + left) / 2)),
    faces: { up: face(1), down: face(-1) },
  }
}

/**
 * The height of a face over any place of its plane: a flat plane plus the bumps of the face,
 * which fade out beyond its rim.
 */
export function faceHeight(places, up) {
  const middle = middleOf(places)
  const side = unit(cross(up, [0, 0, 1]))
  const ahead = cross(side, up)
  const flat = places.map((place) => {
    const d = minus(place, middle)
    return [dot(d, side), dot(d, ahead), dot(d, up)]
  })
  const spread = 0.0035
  return (place) => {
    const d = minus(place, middle)
    const [u, v] = [dot(d, side), dot(d, ahead)]
    let [sum, weights] = [0, 0.05]
    for (const [a, b, height] of flat) {
      const weight = Math.exp(-((a - u) ** 2 + (b - v) ** 2) / (spread * spread))
      sum += height * weight
      weights += weight
    }
    return dot(middle, up) + sum / weights
  }
}

/** Evens out a list of numbers along the spine, so that no vertebra jumps out of line. */
const evened = (list) =>
  list.map((value, i) => {
    const [before, after] = [list[i - 1] ?? value, list[i + 1] ?? value]
    return (before + 2 * value + after) / 4
  })

/**
 * @param {object} bodies { bones, discs, herDiscs, cord }: his bones and discs, her discs and
 *   the segments of her spinal cord, each a map of id -> shape
 * @returns {object[]} for each vertebra { id, form, scales, turn, canal, carry, body, arch }:
 *   `carry` moves a place of his vertebra; `body` and `arch` are the straight moves in it
 */
export function fitSpine({ bones, discs, herDiscs, cord }) {
  const frames = new Map()
  const frameOf = (shapes, id) => {
    const key = `${shapes === discs ? 'his' : 'hers'} ${id}`
    if (!frames.has(key)) frames.set(key, discFrame(shapes.get(id)))
    return frames.get(key)
  }
  const whole = joinShapes([...cord.values()].map((shape) => ({ ...shape, detail: null })))

  const fits = VERTEBRAE.map(({ id, form, his, hers }) => {
    const pairs = [
      ['over', 'down'],
      ['under', 'up'],
    ]
      .filter(([place]) => his[place] && hers[place])
      .map(([place, side]) => ({
        side,
        his: frameOf(discs, his[place]),
        hers: frameOf(herDiscs, hers[place]),
      }))
    const mean = (pick) => pairs.reduce((sum, pair) => sum + pick(pair), 0) / pairs.length
    return {
      id,
      form,
      pairs,
      canal: canalMiddle(bones.get(form)),
      width: mean((pair) => pair.hers.width / pair.his.width) * WIDER,
      depth: mean((pair) => pair.hers.depth / pair.his.depth) * DEEPER,
    }
  })
  const [widths, depths] = ['width', 'depth'].map((key) => evened(fits.map((fit) => fit[key])))

  return fits.map((fit, i) => {
    const { pairs, canal } = fit
    // Up is where both discs together face; the front follows below.
    const look = (whose, ahead = [0, 0, 1]) => {
      const up = unit(pairs.reduce((sum, pair) => add(sum, pair[whose].up), [0, 0, 0]))
      const right = unit(cross(up, ahead))
      return [right, up, cross(right, up)]
    }
    // The canal of the uppermost vertebrae, from the third to the first.
    const canalWay = (whose) => {
      const [low, high] = ['vertebra-c3', 'atlas-c1'].map((name) => canalMiddle(bones.get(name)))
      if (whose === 'his') return unit(minus(high, low))
      const [from, to] = [pairs[0].hers.middle[1], pairs[0].hers.middle[1] + 0.032]
      return unit(minus(middleAt(whole, to), middleAt(whole, from)))
    }
    const isAxis = pairs.length === 1
    const upright = (whose, ahead) => {
      const up = canalWay(whose)
      const right = unit(cross(up, ahead ?? [0, 0, 1]))
      return [right, up, cross(right, up)]
    }
    const his = isAxis ? upright('his') : look('his')
    // The two faces that hold the body: as high as the middle of the face, as far ahead as the
    // front edge of the disc.
    const holds = (whose, axes) =>
      pairs.map((pair) => {
        const { faces, edge } = pair[whose]
        const face = middleOf(faces[pair.side])
        return add(face, times(axes[2], dot(minus(edge, face), axes[2])))
      })
    const start = holds('his', his)
    let hers = isAxis ? upright('hers') : look('hers')
    const goal = holds('hers', hers)
    const span = (places, up) => dot(minus(places[0], places[1]), up)
    const height = isAxis ? AXIS_HEIGHT : span(goal, hers[1]) / span(start, his[1])
    const scales = [widths[i], height, depths[i]].map((value, k) =>
      isAxis && k === 1 ? value : clamp(value, LOW[k], HIGH[k]),
    )
    const moveWith = (axes) =>
      frameMove({ middle: middleOf(start), axes: his }, { middle: middleOf(goal), axes }, scales)
    let body = moveWith(hers)
    const cordNear = () => {
      const at = movePlace(body, canal)
      const middle = middleAt(whole, at[1])
      return middle && [middle[0], at[1], middle[2]]
    }
    const cordPlace = cordNear()
    if (cordPlace) {
      const forward = minus(middleOf(goal), cordPlace)
      const flat = unit(minus(forward, times(hers[1], dot(forward, hers[1]))))
      const ahead = unit(between([0, 0, 1], flat, TURN_WITH_CORD))
      hers = isAxis ? upright('hers', ahead) : look('hers', ahead)
      body = moveWith(hers)
    }
    // The arch goes where the cord is, without moving up or down.
    const now = cordNear()
    let shift = [0, 0, 0]
    if (now) {
      shift = minus(now, movePlace(body, canal))
      shift = minus(shift, times(hers[1], dot(shift, hers[1])))
    }
    const middle = middleOf(start)
    const back = minus(canal, middle)
    const reach = Math.abs(dot(back, his[2]))
    const carry = (x, y, z) => {
      const place = [x, y, z]
      const share = ramp(-dot(minus(place, middle), his[2]) / reach, ...PEDICLE)
      return add(movePlace(body, place), times(shift, share))
    }
    return {
      ...fit,
      scales,
      axes: { his, hers },
      body,
      shift,
      carry,
      turn: (Math.atan2(-hers[0][2], hers[0][0]) * 180) / Math.PI,
    }
  })
}

/** How near a place must be to a disc of his to count as part of an end face, in metres. */
const ON_DISC = 0.0022

/**
 * Pairs that lay the end faces of a vertebral body on her discs: only up or down along the way
 * the disc faces, with the same small gap that his vertebra keeps to his disc.
 * @param {object} fit one vertebra from fitSpine
 * @param {{ place: number[], normal: number[] }[]} places on his vertebra
 * @returns {{ from: number[], to: number[] }[]} his place, and where it goes
 */
export function layOnDiscs(fit, places) {
  const pairs = []
  for (const { side, his, hers } of fit.pairs) {
    const [mine, yours] = [
      faceHeight(his.faces[side], his.up),
      faceHeight(hers.faces[side], hers.up),
    ]
    const sign = side === 'down' ? 1 : -1
    for (const { place, normal } of places) {
      if (dot(normal, his.up) * sign < 0.6) continue
      const gap = dot(place, his.up) - mine(place)
      const aside = minus(place, his.middle)
      const beside = Math.hypot(...minus(aside, times(his.up, dot(aside, his.up))))
      if (Math.abs(gap) > ON_DISC || beside > his.width * 0.62) continue
      const at = fit.carry(...place)
      const rise = yours(at) + gap - dot(at, hers.up)
      pairs.push({ from: place, to: add(at, times(hers.up, rise)) })
    }
  }
  return pairs
}
