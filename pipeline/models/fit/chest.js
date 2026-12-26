// Places the man's ribs, costal cartilages and xiphoid process around the woman's lungs.
//
// The whole cage goes through one smooth warp, so ribs, cartilages and sternum stay joined. It
// is held by the vertebrae the ribs hang on, by her scanned sternum and by her lungs: his ribs
// lie on his lungs, so a warp that takes his lungs to hers takes the ribs along. The lungs only
// say how wide and deep the chest is: each side counts for both, and loosely, because a dent in
// a scanned lung is not a dent in a rib.

import { Vector3 } from 'three'
import { surfaceTree } from './joints.js'
import { apart, spreadPlaces } from './match.js'
import { smoothWarp } from './warp.js'

const ORDER = [
  ...['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'],
  ...['ninth', 'tenth', 'eleventh', 'twelfth'],
]

/** The ids of everything in the cage that she lacks. */
export const CAGE = [
  ...['left', 'right'].flatMap((side) => [
    ...ORDER.map((name) => `${name}-rib-${side}`),
    ...ORDER.slice(0, 10).map((name) => `costal-cartilage-of-${name}-rib-${side}`),
  ]),
  'xiphoid-process',
]

/** What holds the warp besides the spine: pairs near the cage, how near, how firmly. */
const HOLDS = [
  { name: 'manubrium-of-sternum', reach: Infinity, gap: 0.006, slack: 0.0004 },
  { name: 'body-of-sternum', reach: Infinity, gap: 0.008, slack: 0.0004 },
  { name: 'left-lung', reach: 0.014, gap: 0.024, slack: 0.09, mirrored: true },
  { name: 'right-lung', reach: 0.014, gap: 0.024, slack: 0.09, mirrored: true },
  { name: 'liver', reach: 0.016, gap: 0.03, slack: 0.3, mirrored: true },
  { name: 'spleen', reach: 0.016, gap: 0.03, slack: 0.3, mirrored: true },
]

/**
 * @param {{ bones: Map, spine: object[], pairs: Map }} body his bones, the fitted vertebrae
 *   (spine.js) and the pairs of scanned parts (pairs.js)
 * @returns {(x: number, y: number, z: number) => number[]} the warp of the whole cage
 */
export function fitChest({ bones, spine, pairs }) {
  const probe = new Vector3()
  const hit = {}
  const trees = CAGE.map((id) => surfaceTree(bones.get(id)))
  const near = (place, reach) =>
    reach === Infinity ||
    trees.some(
      (tree) => tree.closestPointToPoint(probe.fromArray(place), hit, 0, reach)?.distance < reach,
    )
  const list = []
  for (const fit of spine) {
    if (!/^vertebra-t/.test(fit.id)) continue
    const held = spreadPlaces(bones.get(fit.form), 500)
      .map(({ place }) => place)
      .filter((place) => near(place, 0.005))
      .map((from) => ({ from, to: fit.carry(...from), slack: 0.001 }))
    list.push(...apart(held, 0.004))
  }
  // The middle of her chest, for turning one side into the other; his is x = 0.
  const front = pairs.get('body-of-sternum').pairs.map(({ to }) => to[0])
  const back = list.map(({ to }) => to[0])
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
  const middle = (mean(front) + mean(back)) / 2
  for (const { name, reach, gap, slack, mirrored } of HOLDS) {
    for (const { from, to } of apart(pairs.get(name).pairs, gap)) {
      if (near(from, reach)) list.push({ from, to, slack })
      const other = [-from[0], from[1], from[2]]
      if (!mirrored || !near(other, reach)) continue
      list.push({ from: other, to: [2 * middle - to[0], to[1], to[2]], slack })
    }
  }
  return smoothWarp(apart(list, 0.0015), 0.001)
}
