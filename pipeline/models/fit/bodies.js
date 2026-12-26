// Reads both bodies as plain shapes in body space, by structure id: the man's finished parts,
// the woman's scanned ones, and the points of the skin mesh that both share.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { joinShapes, moveShape, readModel } from '../mesh.js'
import { readMasks } from '../skin/masks.js'
import { readRig } from '../skin/pose.js'
import { SKIN_POINTS, readTemplate } from '../skin/template.js'
import { modelPath } from '../systems.js'

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** Left and right word at the end of an id, and the letter the skin files use for a side. */
export const SIDES = [
  { side: 'left', letter: 'l', sign: 1 },
  { side: 'right', letter: 'r', sign: -1 },
]

/** The structures of an index by id. */
export const readStructures = (file) => new Map(readJson(file).structures.map((s) => [s.id, s]))

/**
 * The parts of one system of the man, moved into body space.
 * @returns {Promise<Map<string, object>>} structure id -> shape
 */
export async function readMan(data, system) {
  const structures = readJson(join(data, 'structures.json')).structures
  const idOf = new Map(
    structures.filter((s) => s.mesh && s.system === system).map((s) => [s.mesh.node, s.id]),
  )
  const { parts } = await readModel(join(data, modelPath(system, 'desktop')))
  return new Map(
    parts
      .filter(({ name }) => idOf.has(name))
      .map(({ name, shape, matrix }) => [idOf.get(name), moveShape(shape, matrix)]),
  )
}

/** The parts of one system of the woman that come from her scan, by id. */
export async function readWoman(data, system) {
  const file = join(data, 'woman', modelPath(system, 'desktop'))
  if (!existsSync(file)) return new Map()
  const structures = readStructures(join(data, 'woman/structures.json'))
  const { parts } = await readModel(file)
  return new Map(
    parts
      .filter(({ name }) => structures.get(name)?.origin === 'scan')
      .map(({ name, shape, matrix }) => [name, moveShape(shape, matrix)]),
  )
}

/**
 * The skin mesh that both bodies share, point by point, and their joint places.
 * @returns {{ from: Float64Array, to: Float64Array, his: object, hers: object,
 *   indices: Uint32Array, zone: (test: RegExp) => Float32Array }} `from` and `to`: the same
 *   points on him and on her; `his` and `hers`: joint places; `zone`: how much each point
 *   belongs to the bones of the skin rig whose names match (finger2-1.L, toe1-1.R, breast.L...);
 *   `mask`: the same for the zones drawn on the skin ('ears', 'inside-mouth'...)
 */
export function readSkin(raw) {
  const [man, woman] = ['man', 'woman'].map((body) =>
    readJson(join(raw, `build/skin/fit-${body}.json`)),
  )
  const template = readTemplate(join(raw, 'makehuman/mpfb2/src/mpfb/data'))
  const { quads } = template
  const { weights } = readRig(join(raw, 'makehuman/makehuman/makehuman/data/rigs'))
  const indices = []
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = quads.subarray(q, q + 4)
    indices.push(a, b, c)
    if (d !== c) indices.push(a, c, d)
  }
  const zone = (test) => {
    const sum = new Float32Array(SKIN_POINTS)
    for (const [bone, list] of Object.entries(weights)) {
      if (!test.test(bone)) continue
      for (const [point, weight] of list) if (point < SKIN_POINTS) sum[point] += weight
    }
    return sum
  }
  return {
    from: Float64Array.from(man.skin),
    to: Float64Array.from(woman.skin),
    his: man.goal,
    hers: woman.goal,
    indices: Uint32Array.from(indices),
    zone,
    mask: readMasks(template, join(raw, 'build/skin/masks')),
  }
}

/** The pairs of skin points for which `test(point, place on his skin)` holds. */
export function skinPairs(skin, test) {
  const pairs = []
  for (let point = 0; point < skin.from.length / 3; point += 1) {
    const from = [...skin.from.subarray(point * 3, point * 3 + 3)]
    if (!test(point, from)) continue
    pairs.push({ from, to: [...skin.to.subarray(point * 3, point * 3 + 3)], point })
  }
  return pairs
}

/** One shape from several parts of a body; parts that are missing are an error. */
export function together(shapes, ids) {
  const list = ids.map((id) => {
    const shape = shapes.get(id)
    if (!shape) throw new Error(`no part "${id}"`)
    return { ...shape, detail: null, pattern: null }
  })
  return joinShapes(list)
}
