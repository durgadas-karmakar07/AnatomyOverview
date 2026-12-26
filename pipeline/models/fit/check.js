// Measures how well fitted parts sit in the woman's body, always against the same measure in
// the man: what lies outside her skin, where neighbouring bones run into each other, how wide
// the joints are.
//
// Usage: node pipeline/models/fit/check.js --raw <raw> --data <data repository> [--system <id>]
// Reads her finished model files, so run woman/build.js first. Prints numbers, writes nothing.

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DoubleSide, Ray, Vector3 } from 'three'
import { moveShape, readModel } from '../mesh.js'
import { modelPath } from '../systems.js'
import { readMan, readSkin, readStructures } from './bodies.js'
import { surfaceTree } from './joints.js'
import { placesOf } from './moves.js'
import { jointPlaces } from './settle.js'

/** Slanted directions that meet no edge of a model by accident. */
const WAYS = [
  [0.5773, 0.6123, 0.5401],
  [-0.7311, 0.2217, 0.6452],
  [0.1313, -0.8842, 0.4483],
  [0.3719, 0.2923, -0.8811],
  [-0.4127, -0.3391, -0.8454],
].map((way) => new Vector3(...way).normalize())

/**
 * How far a place lies outside a closed surface: negative inside. A place is inside when most
 * rays from it cross the surface an odd number of times, which also holds for a surface with a
 * small hole.
 * @returns {(place: number[]) => number}
 */
export function signedDistance(shape) {
  const tree = surfaceTree(shape)
  const probe = new Vector3()
  const hit = {}
  const odd = (way) => tree.raycast(new Ray(probe, way), DoubleSide).length % 2
  return (place, reach = Infinity) => {
    const found = tree.closestPointToPoint(probe.fromArray(place), hit, 0, reach)
    if (!found) return Infinity
    const { distance } = found
    let votes = odd(WAYS[0]) + odd(WAYS[1]) + odd(WAYS[2])
    if (votes === 1 || votes === 2) votes += odd(WAYS[3]) + odd(WAYS[4])
    return votes >= 3 ? -distance : distance
  }
}

/** Share and depth of the vertices of a shape that lie outside a closed surface. */
export function outside(shape, distance) {
  const far = placesOf(shape.positions).map((place) => distance(place))
  const out = far.filter((value) => value > 0)
  return { count: out.length, of: far.length, deepest: Math.max(...far) }
}

/** Mean gap and greatest depth of the places of one bone that lie at or in another. */
function meeting(far) {
  return {
    gap: far.reduce((sum, value) => sum + Math.max(0, value), 0) / far.length,
    deepest: Math.max(0, -Math.min(...far)),
  }
}

/** The bones of the woman by id, scanned and fitted. */
export async function readHers(data, system) {
  const structures = readStructures(join(data, 'woman/structures.json'))
  const { parts } = await readModel(join(data, 'woman', modelPath(system, 'desktop')))
  return new Map(
    parts.map(({ name, shape, matrix }) => [
      name,
      { shape: moveShape(shape, matrix), origin: structures.get(name)?.origin },
    ]),
  )
}

const mm = (value) => (value * 1000).toFixed(1)

/**
 * Every joint of the man that she has too: gap and overlap in both bodies.
 * @returns {{ a: string, b: string, his: object, hers: object }[]}
 */
export function compareJoints(his, hers) {
  const shared = new Map([...his].filter(([id]) => hers.has(id)))
  const joints = jointPlaces(shared, () => true, 0.003)
  const list = []
  const known = [new Map(), new Map()]
  const distanceTo = (body, id, shapes) => {
    if (!known[body].has(id)) known[body].set(id, signedDistance(shapes.get(id)))
    return known[body].get(id)
  }
  for (const [a, near] of joints) {
    for (const { other: b } of near) {
      // The places near the joint are taken anew in each body, because the vertices of the
      // files do not match: those within three millimetres of the neighbour.
      const [mine, yours] = [
        [0, his],
        [1, hers],
      ].map(([body, shapes]) => {
        const distance = distanceTo(body, b, shapes)
        const far = placesOf(shapes.get(a).positions)
          .map((place) => distance(place, 0.012))
          .filter((value) => value < 0.003)
        return far.length ? meeting(far) : { gap: Infinity, deepest: 0 }
      })
      list.push({ a, b, his: mine, hers: yours })
    }
  }
  return list
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [raw, data] = ['raw', 'data'].map(option)
  const system = option('system') ?? 'skeletal'
  if (!raw || !data) {
    console.error(
      'Usage: node pipeline/models/fit/check.js --raw <folder> --data <folder> [--system <id>]',
    )
    process.exit(2)
  }
  const skin = readSkin(raw)
  const [his, hers] = [await readMan(data, system), await readHers(data, system)]
  // The mesh of the skin goes on into the mouth and the nostrils; only its outside counts.
  const inner = skin.mask('inside-mouth')
  const indices = skin.indices.filter((_, i) => {
    const first = i - (i % 3)
    return [0, 1, 2].every((k) => inner[skin.indices[first + k]] < 0.5)
  })
  const cover = (positions) => signedDistance({ positions, indices })
  const [hisSkin, herSkin] = [cover(skin.from), cover(skin.to)]
  let total = 0
  const out = []
  for (const [id, { shape, origin }] of hers) {
    if (origin !== 'fitted') continue
    const now = outside(shape, herSkin)
    total += now.count
    if (now.deepest > -0.001) {
      const before = his.has(id) ? outside(his.get(id), hisSkin).deepest : NaN
      out.push({ id, ...now, before })
    }
  }
  console.log(
    `${total} fitted points outside her skin; parts nearer than 1 mm to it: ${out.length}`,
  )
  for (const { id, count, of, deepest, before } of out.sort((a, b) => b.deepest - a.deepest)) {
    console.log(`  ${id}: ${count} of ${of}, ${mm(deepest)} mm out (his ${mm(before)})`)
  }
  if (system === 'skeletal') {
    const shapes = new Map([...hers].map(([id, { shape }]) => [id, shape]))
    const joints = compareJoints(his, shapes)
    const deeper = joints
      .map((each) => ({ ...each, worse: each.hers.deepest - each.his.deepest }))
      .sort((a, b) => b.worse - a.worse)
    console.log(`${joints.length} joints looked at from both sides`)
    console.log('bones that run deeper into each other than in the man (mm, hers / his):')
    for (const { a, b, his: one, hers: two } of deeper.slice(0, 30)) {
      console.log(`  ${a} in ${b}: ${mm(two.deepest)} / ${mm(one.deepest)}`)
    }
    const wider = joints
      .map((each) => ({ ...each, worse: each.hers.gap - each.his.gap }))
      .sort((a, b) => b.worse - a.worse)
    console.log('joints that are wider than in the man (mean gap in mm, hers / his):')
    for (const { a, b, his: one, hers: two } of wider.slice(0, 20)) {
      console.log(`  ${a} to ${b}: ${mm(two.gap)} / ${mm(one.gap)}`)
    }
    const mean = (pick) => mm(joints.reduce((sum, each) => sum + pick(each), 0) / joints.length)
    const finite = joints.filter((each) => each.hers.gap < 1)
    console.log(
      `mean depth hers ${mean((j) => j.hers.deepest)}, his ${mean((j) => j.his.deepest)}; ` +
        `joints that no longer touch: ${joints.length - finite.length}`,
    )
  }
}
