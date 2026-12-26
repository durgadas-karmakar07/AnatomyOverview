// Lets fitted bones meet at their joints as they do in the man.
//
// Every bone was placed on its own, so at a joint two neighbours are off by a few millimetres
// against each other. Places on a bone that lie close to a neighbour in the man go halfway
// between where the one bone and where the other would carry them; the rest of the bone holds
// its form. Both sides of a joint do the same, so the gap between them stays the gap he has.

import { Vector3 } from 'three'
import { bounds } from '../mesh.js'
import { surfaceTree } from './joints.js'
import { apart, spreadPlaces, surfaceOf } from './match.js'
import { minus, placesOf } from './moves.js'
import { smoothWarp } from './warp.js'

/** Bones closer than this in the man (metres) share a joint. */
export const NEAR = 0.004
/** Most places kept per joint and bone. */
const MOST = 48

const apartAtMost = (places, count) => {
  let gap = 0.0022
  let kept = apart(places, gap)
  while (kept.length > count) {
    gap *= 1.25
    kept = apart(places, gap)
  }
  return kept
}

/**
 * Where bones of the man come close to each other.
 * @param {Map<string, object>} shapes his bones by id
 * @param {(a: string, b: string) => boolean} [counts] which pairs of bones to look at
 * @returns {Map<string, { other: string, places: number[][] }[]>} per bone its neighbours and
 *   the places on it that lie near each
 */
export function jointPlaces(shapes, counts = () => true, reach = NEAR) {
  const known = new Map()
  const about = (id) => {
    if (!known.has(id)) {
      const shape = shapes.get(id)
      known.set(id, { box: bounds(shape.positions), tree: null, places: null })
    }
    return known.get(id)
  }
  const probe = new Vector3()
  const hit = {}
  const joints = new Map()
  for (const id of shapes.keys()) {
    const mine = about(id)
    const list = []
    for (const other of shapes.keys()) {
      if (other === id || !counts(id, other)) continue
      const { box } = about(other)
      const far = [0, 1, 2].some(
        (k) => mine.box.min[k] > box.max[k] + reach || mine.box.max[k] < box.min[k] - reach,
      )
      if (far) continue
      const theirs = about(other)
      theirs.tree ??= surfaceTree(shapes.get(other))
      mine.places ??= placesOf(shapes.get(id).positions)
      const near = []
      for (const place of mine.places) {
        if (place.some((v, k) => v < box.min[k] - reach || v > box.max[k] + reach)) continue
        const { distance } = theirs.tree.closestPointToPoint(probe.fromArray(place), hit)
        if (distance < reach) near.push({ from: place, distance })
      }
      if (!near.length) continue
      near.sort((a, b) => a.distance - b.distance)
      list.push({ other, places: apartAtMost(near, MOST).map(({ from }) => from) })
    }
    if (list.length) joints.set(id, list)
  }
  return joints
}

/**
 * @param {Map<string, { shape: object, carry: Function, firm?: number, extra?: object[],
 *   free?: number }>} bones per id the man's shape and the move it has so far; `firm`: how
 *   little it gives way (1 as usual, Infinity: not at all); `extra`: pairs { from, to, slack }
 *   it must also meet; `free`: slack of the places away from the joints
 * @param {Map<string, { other: string, places: number[][] }[]>} joints from jointPlaces
 * @param {number} [rounds] how often the neighbours give way to each other
 * @returns {Map<string, { carry: Function, shift: number }>} the new moves of all bones that
 *   have a neighbour, and the farthest any place went
 */
export function settle(bones, joints, rounds = 2) {
  const moves = new Map([...bones].map(([id, { carry }]) => [id, carry]))
  const plans = new Map()
  for (const [id, bone] of bones) {
    const { firm = 1, extra = [], free = 0.004 } = bone
    if (firm === Infinity) continue
    const near = (joints.get(id) ?? []).filter(({ other }) => bones.has(other))
    if (!near.length && !extra.length) continue
    const held = [...near.flatMap(({ places }) => places), ...extra.map(({ from }) => from)]
    const area = surfaceOf(bone.shape)
    const count = Math.round(Math.min(220, Math.max(50, area / 0.007 ** 2)))
    const rest = spreadPlaces(bone.shape, count)
      .map(({ place }) => place)
      .filter((place) => held.every((other) => Math.hypot(...minus(place, other)) > 0.005))
      .map((from) => ({ from, to: bone.carry(...from), slack: free }))
    plans.set(id, { near, extra, rest })
  }
  for (let round = 0; round < rounds; round += 1) {
    const next = new Map()
    for (const [id, { near, extra, rest }] of plans) {
      const mine = moves.get(id)
      const { firm = 1 } = bones.get(id)
      const pairs = [...extra]
      for (const { other, places } of near) {
        const theirs = moves.get(other)
        const hold = bones.get(other).firm ?? 1
        const share = hold === Infinity ? 1 : hold / (firm + hold)
        for (const from of places) {
          const [a, b] = [mine(...from), theirs(...from)]
          pairs.push({ from, to: a.map((v, k) => v + (b[k] - v) * share), slack: 0.0004 })
        }
      }
      next.set(id, smoothWarp(apart([...pairs, ...rest], 0.0009), 0.0004))
    }
    for (const [id, carry] of next) moves.set(id, carry)
  }
  return new Map(
    [...plans].map(([id, { near, extra }]) => {
      const { carry } = bones.get(id)
      const now = moves.get(id)
      const places = [...near.flatMap((each) => each.places), ...extra.map(({ from }) => from)]
      const shift = Math.max(
        0,
        ...places.map((place) => Math.hypot(...minus(now(...place), carry(...place)))),
      )
      return [id, { carry: now, shift }]
    }),
  )
}
