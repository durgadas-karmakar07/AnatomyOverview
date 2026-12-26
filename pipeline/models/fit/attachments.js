// Lays the places where muscles begin and end on her bones. Every point of a patch is taken from
// the triangle of the man's bone under it to the same triangle of hers, and then set to a
// height of its own, so that no patch sinks into a bone or hangs over it. A patch is a flat
// pillow: its upper side lies just above the bone, its lower side in it.
//
// Where a muscle also begins on the membrane between two bones, that membrane is ground as well.

import { DoubleSide, Ray, Vector3 } from 'three'
import { readMan } from './bodies.js'
import { lacking } from './build.js'
import { surfaceTree } from './joints.js'
import { fitLigaments, middleOfTriangle, openBodies, refine, rise } from './ligaments.js'
import { add, dot, middleOf, minus, placesOf, times, unit, withPositions } from './moves.js'

/** Height of the upper side over the bone, in metres: the lower the patch in him, the lower. */
const ABOVE = [0.0002, 0.0003]
/** How high the upper side lies in the man at most. */
const HIS_TOP = 0.0006
/** Depth of the lower side, never more than this share of a thin bone. */
const BELOW = 0.00025
const SHARE_OF_THIN = 0.35
/** Above this height over the bone a place hangs free in the man, fully from the second on. */
const FREE = [0.0022, 0.004]
/** How far the places on bone take the free ones along. */
const TAKES = 0.03
const MEMBRANES = /^(interosseous-membrane-of-(leg|forearm)|obturator-membrane)/

const probe = new Vector3()
const way = new Vector3()
const fade = (t) => (t >= 1 ? 0 : (1 - t) ** 3 * (3 * t + 1))

/** The mirrored shape, with its triangles turned so that they face outwards again. */
export function mirrored(shape) {
  const flip = (list) => list.map((value, i) => (i % 3 ? value : -value))
  const indices = shape.indices.slice()
  for (let i = 0; i < indices.length; i += 3) {
    ;[indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]]
  }
  return { ...shape, positions: flip(shape.positions), normals: flip(shape.normals), indices }
}

/**
 * The man's patches by the side their name says: about thirty of them lie on the other side in his
 * file, and those of his two sides are mirrored copies.
 */
export function onNamedSide(id, shape) {
  const sign = id.endsWith('-left') ? 1 : id.endsWith('-right') ? -1 : 0
  return sign * middleOf(placesOf(shape.positions))[0] < 0 ? mirrored(shape) : shape
}

/** The vertices of a shape by place: doubled ones along a seam move together. */
function joined({ positions, normals }) {
  const places = []
  const sums = []
  const known = new Map()
  const of = placesOf(positions).map((place, i) => {
    const key = place.map((value) => Math.round(value * 1e6)).join()
    if (!known.has(key)) {
      known.set(key, places.length)
      places.push(place)
      sums.push([0, 0, 0])
    }
    const at = known.get(key)
    for (let k = 0; k < 3; k += 1) sums[at][k] += normals[i * 3 + k]
    return at
  })
  return { places, normals: sums.map(unit), of }
}

/**
 * Which way is up, away from the bone, at every place of a patch. The two sides of the pillow are
 * told apart by asking which of them lies higher over the bone that faces the same way.
 */
function upwards(shape, { places, normals }, ground) {
  const tree = surfaceTree(shape)
  const wanted = { reach: 0.004 }
  const sure = places.map((place, i) => {
    const inwards = times(normals[i], -1)
    probe.fromArray(add(place, times(inwards, 0.00002)))
    const hit = tree.raycastFirst(new Ray(probe, way.fromArray(inwards)), DoubleSide)
    const other = hit && hit.distance < 0.003 ? hit.point.toArray() : null
    const mine = ground.foot(place, { ...wanted, up: normals[i] })?.height ?? -Infinity
    const its = other && ground.foot(other, { ...wanted, up: inwards })?.height
    // Without an opposite side it is the rim, which says little.
    if (!other) return times(normals[i], mine > 0 ? 0.1 : 0)
    if (mine === -Infinity && its === undefined) return [0, 0, 0]
    return mine >= (its ?? -Infinity) ? normals[i] : inwards
  })
  return places.map((place, i) => {
    for (const reach of [0.004, 0.02]) {
      const sum = [0, 0, 0]
      places.forEach((other, j) => {
        const share = fade(Math.hypot(...minus(other, place)) / reach) ** 2
        if (share) for (let k = 0; k < 3; k += 1) sum[k] += sure[j][k] * share
      })
      if (Math.hypot(...sum) > 1e-6) return unit(sum)
    }
    return normals[i]
  })
}

/** One patch laid on her bones, vertex by vertex: its place, side, bone and the way out of it. */
function layPatch(shape, { body, ground }) {
  const together = joined(shape)
  const { places, normals, of } = together
  const ups = upwards(shape, together, ground)
  const upper = places.map((_, i) => rise(dot(normals[i], ups[i]), -0.4, 0.5))
  const plain = places.map((place) => body.at(...place))
  const laid = places.map((place, i) => {
    const foot = ground.foot(place, { up: ups[i], reach: FREE[1] }) ?? ground.foot(place)
    if (!foot) return null
    const free = rise(Math.abs(foot.height), ...FREE)
    const land = ground.lay(foot)
    const top = ABOVE[0] + (ABOVE[1] - ABOVE[0]) * Math.min(1, Math.max(0, foot.height / HIS_TOP))
    const low = -Math.min(BELOW, ground.thickness(land) * SHARE_OF_THIN)
    const height = low + (top - low) * upper[i]
    const to = add(land.place, times(land.normal, height))
    return { id: foot.id, free, to, normal: land.normal }
  })
  const firm = laid.flatMap((each, i) => (each && each.free < 0.5 ? [i] : []))
  const taken = places.map((place, i) => {
    if (laid[i] && !laid[i].free) return laid[i].to
    const sum = [0, 0, 0]
    let [total, most] = [0, 0]
    for (const j of firm) {
      const share = fade(Math.hypot(...minus(places[j], place)) / TAKES)
      if (!share) continue
      const shift = minus(laid[j].to, plain[j])
      for (let k = 0; k < 3; k += 1) sum[k] += shift[k] * share
      total += share
      most = Math.max(most, share)
    }
    const soft = total ? add(plain[i], times(sum, most / total)) : plain[i]
    if (!laid[i]) return soft
    return add(times(laid[i].to, 1 - laid[i].free), times(soft, laid[i].free))
  })
  return {
    positions: Float32Array.from(of.flatMap((at) => taken[at])),
    upper: of.map((at) => upper[at]),
    normals: of.map((at) => laid[at]?.normal ?? null),
    bones: of.map((at) => laid[at]?.id ?? null),
    of,
  }
}

/** Least height of the middle of a triangle of the upper side. */
const CLEAR = 0.00006
const ROUNDS = 2

/** Bones this near to a patch in the man must not cover it in her either, in metres. */
const BESIDE = 0.002

/** The upper triangles through which a bone shows, and how much they lack. */
function sunken({ positions, upper }, indices, body, near) {
  const shape = { positions, indices }
  const list = new Map()
  for (let t = 0; t < indices.length / 3; t += 1) {
    const corners = indices.subarray(t * 3, t * 3 + 3)
    if (corners.some((v) => upper[v] < 0.7)) continue
    const there = body.toBone(middleOfTriangle(shape, t), 0.002, (id) => near.has(id))
    if (there && there.distance < CLEAR) list.set(t, CLEAR - there.distance)
  }
  return list
}

export function fitPatch(his, bodies) {
  const { body, ground } = bodies
  const near = new Set(
    placesOf(his.positions, 4).flatMap((place) => ground.feet(place, BESIDE).map(({ id }) => id)),
  )
  let shape = his
  let now = layPatch(shape, bodies)
  for (let round = 0; round < ROUNDS; round += 1) {
    const low = sunken(now, shape.indices, body, near)
    if (!low.size) break
    shape = refine(shape, (t) => low.has(t))
    now = layPatch(shape, bodies)
  }
  // The little that is left is lifted.
  for (let round = 0; round < 3; round += 1) {
    const low = sunken(now, shape.indices, body, near)
    if (!low.size) break
    const lifts = new Map()
    for (const [t, lack] of low) {
      for (let k = 0; k < 3; k += 1) {
        const at = now.of[shape.indices[t * 3 + k]]
        lifts.set(at, Math.min(0.0004, Math.max(lifts.get(at) ?? 0, lack)))
      }
    }
    now.of.forEach((at, i) => {
      if (!lifts.has(at) || !now.normals[i]) return
      for (let k = 0; k < 3; k += 1) now.positions[i * 3 + k] += now.normals[i][k] * lifts.get(at)
    })
  }
  const { positions, upper, bones } = now
  return { from: shape, shape: withPositions(shape, positions), upper, bones }
}

/** Fits the patches with the given ids. */
export async function fitAttachments(bodies, ids) {
  const his = await readMan(bodies.data, 'insertions')
  return ids.map((id) => ({ id, ...fitPatch(onNamedSide(id, his.get(id)), bodies) }))
}

/** Makes the membranes ground too, as they are in both bodies. */
export async function withMembranes(bodies) {
  const ids = lacking(bodies.data, 'joints').filter((id) => MEMBRANES.test(id))
  for (const { id, from, shape } of await fitLigaments(bodies, ids)) {
    bodies.ground.add(id, from, shape)
  }
  return bodies
}

export async function fit({ raw, data, log }) {
  const bodies = await withMembranes(await openBodies({ raw, data, log }))
  log('open')
  return fitAttachments(bodies, lacking(data, 'insertions'))
}
