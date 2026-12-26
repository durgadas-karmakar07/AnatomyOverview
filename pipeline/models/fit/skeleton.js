// Fits every bone the woman's scan does not have, region by region, and lets the bones meet at
// their joints. Region files: spine.js, chest.js, skull.js, arm.js (with the shoulder), foot.js.
//
// The result is kept in <raw>/build/fitted/ as well: `bones.json` lists the fitted bones and
// `bones.bin` holds their vertices in the order of the man's file, so that whatever lies on a
// bone of his can be found again on hers, triangle by triangle.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { lighten } from '../man.js'
import { joinShapes } from '../mesh.js'
import { fitArm, fitShoulder } from './arm.js'
import { SIDES, readMan, readSkin, readWoman } from './bodies.js'
import { CAGE, fitChest } from './chest.js'
import { fitFoot } from './foot.js'
import { apart, spreadPlaces } from './match.js'
import { warpShape } from './moves.js'
import { readPairs } from './pairs.js'
import { jointPlaces, settle } from './settle.js'
import { CRANIUM, fitSkull } from './skull.js'
import { fitSpine, layOnDiscs } from './spine.js'
import { smoothWarp } from './warp.js'

const TOOTH = /(^|-)(incisor|canine|premolar|molar)(-|$)/
const EYE = /sclera|cornea|iris|lens|vitreous|retina|choroid|conjunct|optic|cili|zonular|macula/

/** A warp that carries the surface of a scanned part, from its kept pairs. */
export function scanCarry({ pairs }, most = 420) {
  let gap = 0.0004
  let some = apart(pairs, gap)
  while (some.length > most) {
    gap *= 1.2
    some = apart(pairs, gap)
  }
  return smoothWarp(some, gap * 0.1)
}

/** Which bones can have a joint: not two parts of one group, not the teeth. */
function haveJoint(a, b) {
  if (TOOTH.test(a) || TOOTH.test(b)) return false
  const inOne = (group) => group.has(a) && group.has(b)
  return !inOne(SKULL) && !inOne(CHEST)
}
const SKULL = new Set(CRANIUM)
const CHEST = new Set(CAGE)

/**
 * @param {{ raw: string, data: string, log?: Function }} options
 * @returns {Promise<Map<string, { form: string, shape: object, carry: Function }>>} per fitted
 *   bone: the man's bone it comes from, the shape in her body, and its move
 */
export async function fitSkeleton({ raw, data, log = () => {} }) {
  const bones = await readMan(data, 'skeletal')
  const discs = await readMan(data, 'joints')
  const herDiscs = await readWoman(data, 'joints')
  const nerves = await readWoman(data, 'nervous')
  const cord = new Map([...nerves].filter(([id]) => /segment-of-spinal-cord/.test(id)))
  const brain = joinShapes(
    [...nerves]
      .filter(([id]) => !cord.has(id) && !EYE.test(id))
      .map(([, shape]) => ({ ...shape, detail: null, pattern: null })),
  )
  const skin = readSkin(raw)
  const pairs = readPairs(raw)
  log('read')

  const joints = jointPlaces(bones, haveJoint)
  // His L5 stands on the sacrum; of hers that is the sixth, and the fifth stands on the sixth.
  const fifth = joints.get('vertebra-l5')
  joints.set(
    'vertebra-l6',
    fifth.filter(({ other }) => other === 'sacrum'),
  )
  joints.set(
    'vertebra-l5',
    fifth.filter(({ other }) => other !== 'sacrum'),
  )
  log(`${joints.size} bones with neighbours`)
  const scans = new Map()
  const carryOf = (id) => {
    if (!scans.has(id)) scans.set(id, scanCarry(pairs.get(id)))
    return scans.get(id)
  }

  const moves = new Map()
  const place = (id, carry, more = {}) =>
    moves.set(id, { form: more.form ?? id, shape: bones.get(more.form ?? id), carry, ...more })

  const spine = fitSpine({ bones, discs, herDiscs, cord })
  for (const fit of spine) {
    const extra = apart(
      layOnDiscs(fit, spreadPlaces(bones.get(fit.form), 700)).map((pair) => ({
        ...pair,
        slack: 0.0008,
      })),
      0.003,
    )
    place(fit.id, fit.carry, { form: fit.form, extra })
  }
  log('spine')
  const chest = fitChest({ bones, spine, pairs })
  for (const id of CAGE) place(id, chest)
  log('chest')
  const skull = fitSkull({ bones, skin, pairs, brain, axis: spine[0].carry })
  for (const id of CRANIUM) place(id, skull.cranium, { firm: Infinity })
  place('mandible', skull.jaw, { firm: Infinity })
  place('atlas-c1', skull.atlas.carry)
  place('hyoid-bone', skull.hyoid.carry, { firm: Infinity })
  log(
    `skull: ${JSON.stringify(skull.counts)}, atlas ${round(skull.atlas.scales)}, hyoid ${round(skull.hyoid.scales)}`,
  )
  for (const { side } of SIDES) {
    for (const [id, { carry, scales }] of fitShoulder({ side, bones, skin, chest })) {
      place(id, carry)
      log(`${id}: ${round(scales)}`)
    }
    const arm = fitArm({ side, bones, skin })
    for (const [id, { carry }] of arm.moves) place(id, carry)
    const foot = fitFoot({ side, bones, skin, joints, carryOf })
    for (const [id, { carry }] of foot.moves) place(id, carry)
    log(
      `arm and foot ${side}: foot ${round(foot.block.scales)}, ` +
        `ankle turned ${foot.turn.toFixed(0)} degrees outwards against it`,
    )
  }
  for (const [id, { kind }] of pairs) {
    if (kind !== 'bone' || !joints.has(id)) continue
    moves.set(id, { shape: bones.get(id), carry: carryOf(id), firm: Infinity, scanned: true })
  }

  const settled = settle(moves, joints)
  log(
    `settled; farthest: ${[...settled]
      .sort((a, b) => b[1].shift - a[1].shift)
      .slice(0, 16)
      .map(([id, { shift }]) => `${id} ${(shift * 1000).toFixed(1)}`)
      .join(', ')}`,
  )
  const result = new Map()
  for (const [id, { form, shape, carry, scanned }] of moves) {
    if (scanned) continue
    const last = settled.get(id)?.carry ?? carry
    result.set(id, { form, carry: last, shape: warpShape(shape, last) })
  }
  log(`${result.size} bones`)
  return result
}

const round = (list) => list.map((value) => value.toFixed(2)).join('/')

/**
 * The largest change of form in metres when triangles are saved. His left and right bones share
 * one mesh in the file and hers cannot, so hers have to be lighter to stay within the same size.
 */
const LIGHTER = 0.00017

/** Fits, keeps and lightens all bones, for build.js. */
export async function fit({ raw, data, log }) {
  const fitted = await fitSkeleton({ raw, data, log })
  keepBones(raw, fitted)
  return [...fitted].map(([id, { shape }]) => ({ id, shape: lighten(shape, LIGHTER) }))
}

const LIST = 'build/fitted/bones.json'
const PLACES = 'build/fitted/bones.bin'

/** Keeps the fitted bones: their vertices in the order of the man's file. */
export function keepBones(raw, fitted) {
  let at = 0
  const list = [...fitted].map(([id, { form, shape }]) => {
    const vertices = shape.positions.length / 3
    const entry = { id, form, first: at, vertices }
    at += vertices
    return entry
  })
  const all = new Float32Array(at * 3)
  for (const { id, first } of list) all.set(fitted.get(id).shape.positions, first * 3)
  writeFileSync(join(raw, PLACES), Buffer.from(all.buffer))
  writeFileSync(join(raw, LIST), `${JSON.stringify({ bones: list })}\n`)
}

/**
 * The fitted bones as they were kept.
 * @param {string} raw
 * @param {Map<string, object>} bones the man's bones; a bone whose number of vertices has
 *   changed since is an error: fit the skeleton again
 * @returns {Map<string, { form: string, positions: Float32Array }>}
 */
export function readBones(raw, bones) {
  if (!existsSync(join(raw, LIST))) throw new Error('fit the skeletal system first')
  const { bones: list } = JSON.parse(readFileSync(join(raw, LIST), 'utf8'))
  const bytes = readFileSync(join(raw, PLACES))
  const all = new Float32Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  )
  return new Map(
    list.map(({ id, form, first, vertices }) => {
      if (bones.get(form).positions.length !== vertices * 3) {
        throw new Error(`${form} has changed: fit the skeletal system again`)
      }
      return [id, { form, positions: all.slice(first * 3, (first + vertices) * 3) }]
    }),
  )
}
