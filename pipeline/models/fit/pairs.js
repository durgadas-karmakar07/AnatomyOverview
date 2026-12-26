// Pairs of places that belong together in the two bodies, taken from every bone and organ that
// both have: the man's part is laid on the woman's scanned one (match.js) and some hundred
// places of it are kept with the place where each ended up.
//
// The pairs are kept as plain numbers in <raw>/build/fitted/scan-pairs.json, so that they stay
// right when a model file is written again with its vertices in another order.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readMan, readWoman, together } from './bodies.js'
import { matchSurfaces, sizeOf, surfaceOf } from './match.js'
import { VERTEBRAE } from './spine.js'

const both = (id) => [`${id}-left`, `${id}-right`]
const TOOTH = /(^|-)(incisor|canine|premolar|molar)(-|$)/

/**
 * What is matched: { name, system, ids, hers, kind, options }. `ids` are joined into one shape
 * on both sides (`hers` when her ids differ), so that inner borders, which run differently in
 * the two models, do not matter.
 */
export function matches(his, hers) {
  const list = []
  const one = (system, kind, ids, options = {}) => {
    for (const id of ids) list.push({ name: id, system, kind, ids: [id], hers: [id], options })
  }
  const group = (system, kind, name, ids, options = {}, others = ids) =>
    list.push({ name, system, kind, ids, hers: others, options })

  one('skeletal', 'bone', [
    ...['femur', 'tibia', 'fibula', 'patella', 'hip-bone'].flatMap(both),
    ...['sacrum', 'coccyx', 'manubrium-of-sternum', 'body-of-sternum'],
    ...['thyroid-cartilage', 'cricoid-cartilage'],
    ...['arytenoid-cartilage', 'corniculate-cartilage'].flatMap(both),
  ])
  one(
    'skeletal',
    'tooth',
    [...his.keys()].filter((id) => TOOTH.test(id) && hers.has(id)),
    { straightRounds: 0, slacks: [30, 10] },
  )

  // Discs are round: turning them about their own axis would fit just as well, so they are only
  // laid box on box and then bent.
  const discs = new Map()
  for (const { his: man, hers: woman } of VERTEBRAE) {
    for (const side of ['over', 'under']) {
      // His L5 stands for her L5 and L6; as a pair of places only the lowest gap counts.
      if (man[side] && woman[side] && sameLevel(man[side], woman[side])) {
        discs.set(woman[side], man[side])
      }
    }
  }
  for (const [woman, man] of discs) {
    group('joints', 'disc', woman, [man], { straightRounds: 0, slacks: [30, 10, 3] }, [woman])
  }
  one('joints', 'meniscus', ['medial-meniscus', 'lateral-meniscus'].flatMap(both))

  for (const side of ['left', 'right']) {
    const lobes = side === 'left' ? ['superior', 'inferior'] : ['superior', 'middle', 'inferior']
    const ids = lobes.map((lobe) => `${lobe}-lobe-of-${side}-lung`)
    group('visceral', 'organ', `${side}-lung`, ids)
  }
  one('visceral', 'organ', ['liver', ...both('kidney'), 'trachea', 'epiglottis'])
  one('lymphoid', 'organ', ['spleen'])
  group('cardiovascular', 'organ', 'heart', [
    'left-atrium',
    'right-atrium',
    'left-ventricle',
    'right-ventricle',
  ])
  one('nervous', 'eye', both('sclera'), { straightRounds: 0, slacks: [] })
  group('nervous', 'organ', 'medulla', both('medulla-oblongata'))
  group('nervous', 'organ', 'pons', both('pons'))
  return list
}

const sameLevel = (man, woman) =>
  man === woman || (man === 'intervertebral-disc-l5-s1' && woman === 'intervertebral-disc-l6-s1')

/** Distance between kept places in metres: a share of the size of the part, within limits. */
const spacing = (size) => Math.min(0.011, Math.max(0.0012, size * 0.055))
const MOST = 700
const FEWEST = 40

/** The number of places that covers a shape about evenly. */
export const placesFor = (shape) => {
  const gap = spacing(sizeOf(shape))
  const count = surfaceOf(shape) / (gap * gap)
  return Math.round(Math.min(MOST, Math.max(FEWEST, count)))
}

const FILE = 'build/fitted/scan-pairs.json'

/** Rounds to a hundredth of a millimetre: far below what the scans can tell. */
const short = (list) => list.map((value) => Math.round(value * 1e5) / 1e5)

/**
 * Matches the parts of one system and adds them to the file; the other systems stay.
 * @returns {Promise<{ name: string, pairs: number, left: number }[]>}
 */
export async function matchSystem({ raw, data, system, log = () => {} }) {
  const [his, hers] = [await readMan(data, system), await readWoman(data, system)]
  const file = join(raw, FILE)
  const known = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { parts: [] }
  const wanted = matches(his, hers).filter((each) => each.system === system)
  const done = wanted.map(({ name, kind, ids, hers: others, options }) => {
    const [from, to] = [together(his, ids), together(hers, others)]
    const { pairs, left } = matchSurfaces(from, to, { count: placesFor(from), ...options })
    log(`${name}: ${pairs.length} pairs, ${(left * 1000).toFixed(2)} mm left`)
    return {
      name,
      system,
      kind,
      ids,
      left: Number(left.toFixed(6)),
      from: short(pairs.flatMap((pair) => pair.from)),
      to: short(pairs.flatMap((pair) => pair.to)),
    }
  })
  const names = new Set(done.map(({ name }) => name))
  const parts = known.parts.filter((part) => part.system !== system && !names.has(part.name))
  writeFileSync(file, `${JSON.stringify({ parts: [...parts, ...done] })}\n`)
  return done
}

/** The kept pairs: part name -> { system, kind, ids, pairs: { from, to }[] }. */
export function readPairs(raw) {
  const { parts } = JSON.parse(readFileSync(join(raw, FILE), 'utf8'))
  return new Map(
    parts.map(({ name, system, kind, ids, from, to }) => {
      const pairs = []
      for (let i = 0; i < from.length; i += 3) {
        pairs.push({ from: from.slice(i, i + 3), to: to.slice(i, i + 3) })
      }
      return [name, { system, kind, ids, pairs }]
    }),
  )
}
