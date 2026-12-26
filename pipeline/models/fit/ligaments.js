// Fits the ligaments, joint capsules, membranes and the few discs her scan lacks. They follow the
// move of the whole body (body.js), but whatever touches a bone in the man is carried with
// exactly that triangle of the bone, so both ends of a ligament stay where they are fixed.
//
// `groundOf` gives that bone by bone; attachments.js and nerves.js use it as well.

import { DoubleSide, Ray, Vector3 } from 'three'
import { bounds, smoothNormals } from '../mesh.js'
import { readMan } from './bodies.js'
import { bodyWarp, evenOut, pushSoftly, readHers, readWoman, surfaces } from './body.js'
import { lacking } from './build.js'
import { signedDistance } from './check.js'
import { surfaceTree } from './joints.js'
import { nearestFacing, placeIn, sharesOf } from './match.js'
import { add, minus, placesOf, times, unit, warpShape, withPositions } from './moves.js'
import { readPairs } from './pairs.js'
import { readBones, scanCarry } from './skeleton.js'

/** 0 up to `from`, 1 beyond `to`, smooth between. */
export const rise = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** How far the finished bone may lie from the place a triangle was carried to, in metres. */
const NEAR = 0.004
/** The five vertebrae whose form or place she shares only roughly: her loin has one more. */
export const LUMBAR = /^vertebra-l\d$/

const probe = new Vector3()

/**
 * The bones as the ground on which other parts lie: which place of his bone is which on hers.
 *
 * `foot(place, options)` finds the nearest place on his bones: { id, place, normal, height,
 *   triangle, shares }, `height` below 0 inside the bone, or null when nothing is within `reach`.
 *   `up`: the way the surface must face; `wanted(id)` can leave bones out.
 * `feet(place, reach, wanted)` one foot for every bone within reach.
 * `lay(foot)` the same place on her bone as she has it in her file: { id, place, normal }.
 * `thickness(land)` how thick her bone is under such a place.
 * `add(id, his, hers)` more ground, such as a membrane on which a muscle begins: the same mesh
 *   in both bodies.
 */
export async function groundOf({ raw, data }) {
  const his = await readMan(data, 'skeletal')
  const hers = await readHers(data, 'skeletal')
  const kept = readBones(raw, his)
  const pairs = readPairs(raw)
  const grounds = new Map()
  const put = (id, shape, carried, target) =>
    grounds.set(id, { id, shape, ...bounds(shape.positions), carried, target })
  for (const [id, shape] of his) {
    const target = hers.get(id)?.shape
    if (!target) continue
    const same = kept.get(id)?.form === id ? kept.get(id).positions : null
    if (!same && !pairs.has(id)) continue
    put(id, shape, () => same ?? warpShape(shape, scanCarry(pairs.get(id))).positions, target)
  }

  /** Search tree, inside test and the carried mesh of a bone, made when first needed. */
  const open = (ground) => {
    ground.tree ??= surfaceTree(ground.shape)
    ground.side ??= signedDistance(ground.shape)
    return ground
  }
  const landed = (ground) => {
    if (!ground.to) {
      ground.to = ground.carried()
      ground.toNormals = smoothNormals(ground.to, ground.shape.indices)
      ground.targetTree = surfaceTree(ground.target)
    }
    return ground
  }
  const outside = ({ min, max }, place) =>
    Math.hypot(...place.map((v, k) => Math.max(0, min[k] - v, v - max[k])))

  const footOn = (ground, place, reach, up) => {
    open(ground)
    const hit = up
      ? nearestFacing(ground.tree, place, up, reach, 0.3)
      : ground.tree.closestPointToPoint(probe.fromArray(place), {}, 0, reach)
    if (!hit) return null
    const triangle = up ? hit.triangle : hit.faceIndex
    const at = up ? hit.place : hit.point.toArray()
    const shares = sharesOf(ground.shape, triangle, at)
    const normal = unit(placeIn(ground.shape, triangle, shares, ground.shape.normals))
    const inside = up
      ? minus(place, at).reduce((sum, v, k) => sum + v * hit.normal[k], 0) < 0
      : ground.side(place) < 0
    const height = inside ? -hit.distance : hit.distance
    return { id: ground.id, place: at, normal, height, triangle, shares }
  }

  return {
    ids: () => [...grounds.keys()],
    his,
    hers: new Map([...hers].map(([id, { shape }]) => [id, shape])),
    add(id, from, to) {
      put(id, from, () => to.positions, to)
    },
    feet(place, reach, wanted = () => true) {
      const list = []
      for (const ground of grounds.values()) {
        if (outside(ground, place) > reach || !wanted(ground.id)) continue
        const foot = footOn(ground, place, reach)
        if (foot) list.push(foot)
      }
      return list
    },
    foot(place, { up = null, reach = 0.003, wanted = () => true } = {}) {
      let best = null
      for (const ground of grounds.values()) {
        if (outside(ground, place) > reach || !wanted(ground.id)) continue
        const foot = footOn(ground, place, reach, up)
        if (foot && (!best || Math.abs(foot.height) < Math.abs(best.height))) best = foot
      }
      return best
    },
    lay({ id, triangle, shares }) {
      const ground = landed(grounds.get(id))
      const at = placeIn(ground.shape, triangle, shares, ground.to)
      const way = unit(placeIn(ground.shape, triangle, shares, ground.toNormals))
      // Where the two bones differ too much, the nearest place counts, whichever way it faces.
      const hit = nearestFacing(ground.targetTree, at, way, NEAR) ?? {
        ...nearestFacing(ground.targetTree, at, way, Infinity, -1),
        missed: true,
      }
      const there = sharesOf(ground.target, hit.triangle, hit.place)
      const normal = unit(placeIn(ground.target, hit.triangle, there, ground.target.normals))
      return { id, place: hit.place, normal, missed: hit.missed ?? false }
    },
    thickness({ id, place, normal }) {
      const { targetTree } = landed(grounds.get(id))
      const inwards = times(normal, -1)
      probe.fromArray(add(place, times(inwards, 0.00005)))
      const hit = targetTree.raycastFirst(new Ray(probe, new Vector3(...inwards)), DoubleSide)
      return hit ? hit.distance : Infinity
    },
  }
}

/**
 * Splits triangles where the shape has to follow a surface more closely: every marked triangle
 * into four, and those beside it so that no gap opens. The form stays the same.
 * @param {object} shape
 * @param {(triangle: number) => boolean} marked
 */
export function refine(shape, marked) {
  const { positions, indices } = shape
  const keyOf = (v) => `${positions[v * 3]},${positions[v * 3 + 1]},${positions[v * 3 + 2]}`
  const keys = Array.from({ length: positions.length / 3 }, (_, v) => keyOf(v))
  // Edges are known by their places: vertices are doubled along seams.
  const edge = (a, b) => (keys[a] < keys[b] ? `${keys[a]} ${keys[b]}` : `${keys[b]} ${keys[a]}`)
  const split = new Set()
  for (let t = 0; t < indices.length / 3; t += 1) {
    if (!marked(t)) continue
    const [a, b, c] = indices.subarray(t * 3, t * 3 + 3)
    split.add(edge(a, b)).add(edge(b, c)).add(edge(c, a))
  }
  if (!split.size) return shape
  const names = ['positions', 'normals', 'detail', 'pattern'].filter((name) => shape[name])
  const lists = Object.fromEntries(names.map((name) => [name, [...shape[name]]]))
  const middles = new Map()
  const middle = (a, b) => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`
    if (!middles.has(key)) {
      middles.set(key, lists.positions.length / 3)
      for (const name of names) {
        const step = name === 'positions' || name === 'normals' ? 3 : 4
        const values = Array.from(
          { length: step },
          (_, k) => (shape[name][a * step + k] + shape[name][b * step + k]) / 2,
        )
        lists[name].push(...(name === 'normals' ? unit(values) : values))
      }
    }
    return middles.get(key)
  }
  const out = []
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [...indices.subarray(i, i + 3)]
    const cut = corners.map((a, k) => split.has(edge(a, corners[(k + 1) % 3])))
    const count = cut.filter(Boolean).length
    // Turned so that the cut edges come first.
    const first = count === 1 ? cut.indexOf(true) : count === 2 ? (cut.indexOf(false) + 1) % 3 : 0
    const [a, b, c] = [0, 1, 2].map((k) => corners[(first + k) % 3])
    if (!count) out.push(a, b, c)
    else if (count === 1) out.push(a, middle(a, b), c, middle(a, b), b, c)
    else {
      const [ab, bc] = [middle(a, b), middle(b, c)]
      if (count === 2) out.push(ab, b, bc, a, ab, bc, a, bc, c)
      else {
        const ca = middle(c, a)
        out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
      }
    }
  }
  return {
    ...shape,
    positions: Float32Array.from(lists.positions),
    normals: Float32Array.from(lists.normals),
    indices: Uint32Array.from(out),
    detail: shape.detail ? Uint8Array.from(lists.detail) : null,
    pattern: shape.pattern ? Uint16Array.from(lists.pattern) : null,
  }
}

/** The middle of a triangle. */
export const middleOfTriangle = ({ positions, indices }, t) =>
  [0, 1, 2].map((k) =>
    [0, 1, 2].reduce((sum, c) => sum + positions[indices[t * 3 + c] * 3 + k] / 3, 0),
  )

/** Closer to the bone than this a place keeps its height over the bone, in metres. */
const TOUCHING = [0.0008, 0.0025]
/** Up to this height the bone still takes a place along. */
const FOLLOWS = 0.008
/** What lies on top of a bone stays at least this high above it, in metres. */
const ON_TOP = 0.0003

/**
 * Carries a part with the body and lets what lies on bones follow those bones exactly.
 * @param {object} shape
 * @param {{ body: object, ground: object, wanted?: (id: string) => boolean }} options
 */
export function carryOnBones(shape, { body, ground, wanted }) {
  const positions = new Float32Array(shape.positions.length)
  placesOf(shape.positions).forEach((place, i) => {
    const to = body.at(...place)
    const feet = ground.feet(place, FOLLOWS, wanted)
    let nearest = null
    let total = 0
    const pull = [0, 0, 0]
    for (const foot of feet) {
      const land = ground.lay(foot)
      const height = Math.abs(foot.height)
      const share = 1 - rise(height, 0, FOLLOWS)
      const shift = minus(land.place, body.at(...foot.place))
      // The nearer of two bones has the say.
      const weight = share * share
      for (let k = 0; k < 3; k += 1) pull[k] += shift[k] * weight * share
      total += weight
      if (!nearest || height < nearest.height) nearest = { height, foot, land }
    }
    const soft = total ? add(to, times(pull, 1 / total)) : to
    if (!nearest) {
      positions.set(soft, i * 3)
      return
    }
    const { foot, land, height } = nearest
    const above = foot.height > 0 ? Math.max(ON_TOP, foot.height) : foot.height
    const firm = add(land.place, times(land.normal, above))
    const share = rise(height, ...TOUCHING)
    positions.set(add(times(firm, 1 - share), times(soft, share)), i * 3)
  })
  return withPositions(shape, positions)
}

/** Rounds in which triangles through which a bone shows are split. */
const REFINED = 2

/**
 * A part on the bones, with more triangles where a bone would show through the old ones.
 * @returns {{ from: object, shape: object }} the same triangles in him and in her
 */
function carryClosely(shape, bodies) {
  const { body, ground } = bodies
  let now = shape
  for (let round = 0; ; round += 1) {
    const carried = carryOnBones(now, bodies)
    // What lay on top of his bones has to lie on top of hers; what was fixed inside may stay in.
    const allow = body.depthInHim(now).map((depth) => (depth ? depth + ON_TOP : 0))
    const free = body.outOfBones(carried, { allow, gap: ON_TOP, reach: 0.006 })
    if (round === REFINED) return { from: now, shape: free }
    const before = now
    now = refine(now, (t) => {
      const there = body.toBone(middleOfTriangle(free, t), 0.004)
      if (!there || there.distance > 0) return false
      return !(ground.foot(middleOfTriangle(before, t), { reach: 0.004 })?.height < 0)
    })
    if (now === before) return { from: now, shape: free }
  }
}

/**
 * The bands along the whole spine. They bridge the edges of the vertebrae instead of following
 * each of them, and lie on her discs.
 */
const ALONG_SPINE = /longitudinal-ligament|supraspinous|nuchal|interspinous|flava/
/** Rounds of evening the difference between the move of the bones and that of the body. */
const EVEN_SPINE = 14

function carryAlongSpine(shape, bodies) {
  const { body, discs } = bodies
  const on = placesOf(carryOnBones(shape, bodies).positions)
  const plain = placesOf(shape.positions).map((place) => body.at(...place))
  const shift = [0, 1, 2].map((k) =>
    evenOut(
      on.map((place, i) => place[k] - plain[i][k]),
      shape.indices,
      EVEN_SPINE,
    ),
  )
  const positions = Float32Array.from(
    plain.flatMap((place, i) => place.map((v, k) => v + shift[k][i])),
  )
  const allow = body.depthInHim(shape)
  const inHisDiscs = placesOf(shape.positions).map(
    (place) => -Math.min(0, discs.his.nearest(place, 0.01, undefined, 0)?.distance ?? 0),
  )
  const free = (now) => {
    const out = body.outOfBones(now, { allow, gap: 0.0002, reach: 0.01 })
    return pushSoftly(
      out,
      (place, i) => {
        const hit = discs.hers.nearest(place, 0.01, undefined, 0.0002)
        const least = 0.0002 - inHisDiscs[i]
        return hit && hit.distance < least ? times(hit.out, least - hit.distance) : null
      },
      { reach: 0.01 },
    )
  }
  return { from: shape, shape: free(free(withPositions(shape, positions))) }
}

/** Everything one fit needs, opened once. */
export async function openBodies({ raw, data, log, layer }) {
  const [body, ground] = [await bodyWarp({ raw, data, log, layer }), await groundOf({ raw, data })]
  const only = (map) => surfaces(new Map([...map].filter(([id]) => id.startsWith(DISC))))
  const discs = {
    his: only(await readMan(data, 'joints')),
    hers: only(await readWoman(data, 'joints')),
  }
  const wanted = (id) => !LUMBAR.test(id)
  return { raw, data, log, body, ground, discs, wanted }
}
const DISC = 'intervertebral-disc'

/** The bones of her toes reach her skin here and there, so nothing on them can be pushed back. */
const TOES = /(interphalangeal|metatarsophalangeal).*(foot|toe|metatarso)/

/** Fits single ligaments by id; `from` is the man's part with the same triangles. */
export async function fitLigaments(bodies, ids) {
  const { data, body } = bodies
  const his = await readMan(data, 'joints')
  return ids.map((id) => {
    const carry = ALONG_SPINE.test(id) ? carryAlongSpine : carryClosely
    const { from, shape } = carry(his.get(id), bodies)
    return { id, from, shape: TOES.test(id) ? shape : body.underSkin(shape, { gap: 0.001 }) }
  })
}

export async function fit({ raw, data, log }) {
  const bodies = await openBodies({ raw, data, log })
  log('open')
  return fitLigaments(bodies, lacking(data, 'joints'))
}
