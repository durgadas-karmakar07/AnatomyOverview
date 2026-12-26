// The way of his organs and vessels into the woman's trunk.
//
// The move of the whole body (body.js) follows her bones and skin. Inside the trunk her organs
// lie elsewhere: kidneys 5 cm lower, the colon arteries up to 9 cm. This move is tied to her
// scanned organs, bowel and great vessels as well, and to the move of the body at the ribs, the
// spine, the pelvis and the skin, into which it runs out at the neck, the shoulders and the hips.

import { join } from 'node:path'
import { isReplaced } from '../woman/build.js'
import { readMan, readSkin, readStructures, readWoman, together } from './bodies.js'
import { apart, matchSurfaces } from './match.js'
import { add, minus, placesOf, unit } from './moves.js'
import { readPairs } from './pairs.js'
import { endPairs, linePairs, middleLine, touching } from './tube-lines.js'
import { smoothWarp } from './warp.js'

/** Slack of the pairs in metres: what is met closely and what only roughly. */
const SLACK = { joint: 0.001, line: 0.015, organ: 0.03, bone: 0.03, skin: 0.04 }

/**
 * Her organs slide along each other, so no single move without folds follows them all. Each
 * group of parts gets a move of its own that is tied to its neighbours only.
 */
const TOPICS = {
  stomach:
    /^(pylorus|liver|spleen|heart|left-lung|right-lung|abdominal-aorta|thoracic-aorta|bone|skin)$/,
  upper:
    /^(liver|spleen|pancreas|heart|left-lung|right-lung|duodenum|abdominal-aorta|inferior-vena-cava-abdominal-part|thoracic-aorta)$|^(coeliac|splenic-artery|common-hepatic|proper-hepatic|superior-mesenteric)|^(bone|skin)$/,
  colon:
    /colon$|^(caecum|vermiform-appendix|duodenum|pancreas)$|^(superior-mesenteric|ileocolic|right-colic|middle-colic|inferior-mesenteric|left-colic)|^(bone|skin)$/,
  pelvis:
    /^(aortic-end|bone|skin|inferior-vena-cava-abdominal-part|abdominal-aorta)$|^internal-iliac-vein|^common-iliac-vein|^inferior-mesenteric-artery/,
  'kidney-left': /^kidney-left$/,
  'kidney-right': /^kidney-right$/,
}

/** Organs matched by body and organ matching (pairs.js), and the gap between kept pairs. */
const MATCHED = {
  liver: 0.022,
  spleen: 0.016,
  'kidney-left': 0.014,
  'kidney-right': 0.014,
  heart: 0.022,
  'left-lung': 0.03,
  'right-lung': 0.03,
  trachea: 0.015,
}

/** Long organs whose middle lines are laid on each other; `first` is smaller where they start. */
const LINES = [
  { ids: ['duodenum'], first: ([x]) => x, steps: 14 },
  { ids: ['ascending-colon'], first: ([, y]) => y, steps: 6 },
  { ids: ['transverse-colon'], first: ([x]) => x, steps: 12 },
  { ids: ['descending-colon'], first: ([, y]) => -y, steps: 8 },
  { ids: ['vermiform-appendix'], first: ([, y]) => -y, steps: 5, around: false },
]
const VESSEL_LINES = [
  { ids: ['abdominal-aorta'], first: ([, y]) => -y, steps: 9 },
  { ids: ['thoracic-aorta'], first: ([, y]) => -y, steps: 8 },
  { ids: ['inferior-vena-cava-abdominal-part'], first: ([, y]) => -y, steps: 8 },
  { ids: ['superior-vena-cava'], first: ([, y]) => -y, steps: 4 },
  { ids: ['aortic-arch'], first: ([, , z]) => -z, steps: 5 },
]

const both = (id) => ['left', 'right'].map((side) => id.replace('*', side))

/** Vessels of both bodies: where the first leaves the second is one place in both. */
const JOINTS = [
  ['superior-mesenteric-artery', 'abdominal-aorta'],
  ['coeliac-trunk', 'abdominal-aorta'],
  ['splenic-artery', 'coeliac-trunk'],
  ['common-hepatic-artery', 'coeliac-trunk'],
  ['proper-hepatic-artery', 'common-hepatic-artery'],
  ['ileocolic-artery', 'superior-mesenteric-artery'],
  ['right-colic-artery', 'superior-mesenteric-artery'],
  ['middle-colic-artery', 'superior-mesenteric-artery'],
  ['inferior-mesenteric-artery', 'abdominal-aorta'],
  ['left-colic-artery', 'inferior-mesenteric-artery'],
  ['superior-anorectal-artery', 'inferior-mesenteric-artery'],
  ...both('*-renal-artery').map((id) => [id, 'abdominal-aorta']),
  ...both('*-renal-vein').map((id) => [id, 'inferior-vena-cava-abdominal-part']),
  ['splenic-vein', 'hepatic-portal-vein'],
  ...both('internal-iliac-vein-*').map((id) => [id, id.replace('internal', 'common')]),
  ['common-iliac-vein-left', 'inferior-vena-cava-abdominal-part'],
]

const TRUNK_BONE =
  /(^|-)(rib|vertebra|sternum|sacrum|coccyx|clavicle|scapula|hip-bone|femur|atlas|axis)(-|$)/

/**
 * What her scan lacks in a system. The same as `lacking` in build.js, which cannot be asked from
 * here: build.js waits for this file while it runs.
 */
export function wantedIds(data, system) {
  const man = readStructures(join(data, 'structures.json'))
  return [...man.values()]
    .filter((each) => each.mesh && each.system === system && !isReplaced(each.id, man))
    .map(({ id }) => id)
}

/** 1 inside the trunk of the man, 0 in his neck, arms and legs. */
export function inTrunk([x, y]) {
  const soft = (value) => {
    const t = Math.min(1, Math.max(0, value))
    return t * t * (3 - 2 * t)
  }
  const wide = 0.165 - Math.max(0, 1 - Math.abs(y - 0.95) / 0.12) * 0.02
  return soft((1.42 - y) / 0.05) * soft((y - 0.74) / 0.06) * soft((wide - Math.abs(x)) / 0.03)
}

/**
 * The way to her pylorus. Her duodenum opens downwards, his to the left, so the last part of the
 * stomach has to come from below. Per ring of the middle line of his stomach, from the pylorus
 * on: how far her place lies from the opening, metres, and the share of the thickness.
 */
const ANTRUM = [
  { away: [0.001, -0.007, 0.005], wide: 0.75 },
  { away: [0.012, -0.02, 0.012], wide: 0.65 },
  { away: [0.034, -0.02, 0.01], wide: 0.68 },
  { away: [0.054, -0.008, 0.004], wide: 0.75 },
]

function antrumPairs(his, hers) {
  const stomach = middleLine(his.get('stomach'), { steps: 10, first: ([x]) => x })
  const [opening] = middleLine(hers.get('duodenum'), { steps: 20, first: ([x]) => x })
  const middles = ANTRUM.map(({ away }) => add(opening.place, away))
  return ANTRUM.flatMap(({ wide }, i) => {
    const before = middles[i - 1] ?? opening.place
    const after = middles[i + 1] ?? add(middles[i], minus(middles[i], before))
    const place = { place: middles[i], along: unit(minus(after, before)) }
    return endPairs(stomach[i], { ...place, half: stomach[i].half * wide }).slice(0, 5)
  })
}

/** How her body is laid out inside the trunk, as pairs of places with their slack. */
export async function insidePairs({ raw, data, body, log = () => {} }) {
  const his = new Map()
  const hers = new Map()
  for (const system of ['visceral', 'cardiovascular']) {
    for (const [id, shape] of await readMan(data, system)) his.set(id, shape)
    for (const [id, shape] of await readWoman(data, system)) hers.set(id, shape)
  }
  const pairs = []
  const take = (list, slack, gap, name) => {
    const some = gap ? apart(list, gap) : list
    pairs.push(...some.map(({ from, to }) => ({ from, to, slack, name })))
  }

  const matched = readPairs(raw)
  for (const [name, gap] of Object.entries(MATCHED)) {
    take(matched.get(name).pairs, SLACK.organ, gap, name)
  }
  for (const id of ['pancreas', 'caecum']) {
    const { pairs: found, left } = matchSurfaces(his.get(id), hers.get(id), { count: 90 })
    log(`${id}: ${(left * 1000).toFixed(1)} mm left`)
    take(found, SLACK.organ, 0.012, id)
  }
  for (const { ids, ...options } of [...LINES, ...VESSEL_LINES]) {
    const [from, to] = [together(his, ids), together(hers, ids)]
    take(linePairs(from, to, options), SLACK.line, 0, ids[0])
  }
  for (const [branch, stem] of JOINTS) {
    const from = touching(his.get(branch), his.get(stem))
    const to = touching(hers.get(branch), hers.get(stem), 0.0025)
    if (!from || !to) throw new Error(`${branch} does not touch ${stem}`)
    take([{ from: from.middle, to: to.middle }], SLACK.joint, 0, `${branch} on ${stem}`)
  }

  take(antrumPairs(his, hers), SLACK.joint, 0, 'pylorus')
  // His common iliac arteries begin where her scanned aorta ends.
  const aorta = [his, hers].map(
    (shapes) => middleLine(shapes.get('abdominal-aorta'), { steps: 30, first: ([, y]) => y })[0],
  )
  take(endPairs(...aorta), SLACK.joint, 0, 'aortic-end')

  const near = (place) => {
    const [x, y] = place
    return y > 0.66 && y < 1.5 && Math.abs(x) < 0.24
  }
  const carried = (places) => places.filter(near).map((from) => ({ from, to: body.at(...from) }))
  for (const [id, shape] of await readMan(data, 'skeletal')) {
    if (TRUNK_BONE.test(id)) take(carried(placesOf(shape.positions, 3)), SLACK.bone, 0.028, 'bone')
  }
  take(carried(placesOf(readSkin(raw).from)), SLACK.skin, 0.045, 'skin')
  return { pairs, his, hers }
}

/**
 * The moves for organs and vessels of the trunk, one per topic.
 * @returns {Promise<{ move: (topic: string) => Function, his: Map, hers: Map }>} each move is that
 *   of the body outside the trunk
 */
export async function insideMoves(options) {
  const { body, log = () => {} } = options
  const { pairs, his, hers } = await insidePairs(options)
  const made = new Map()
  const make = (topic) => {
    const some = thinned(pairs.filter(({ name }) => TOPICS[topic].test(name.split(' ')[0])))
    log(`${topic}: ${some.length} pairs`)
    const inner = smoothWarp(some)
    if (topic.startsWith('kidney')) return inner
    return (x, y, z) => {
      const share = inTrunk([x, y, z])
      if (share <= 0) return body.at(x, y, z)
      const inside = inner(x, y, z)
      if (share >= 1) return inside
      const outside = body.at(x, y, z)
      return outside.map((value, k) => value + (inside[k] - value) * share)
    }
  }
  const move = (topic) => {
    if (!made.has(topic)) made.set(topic, make(topic))
    return made.get(topic)
  }
  return { move, his, hers, pairs }
}

/** Pairs without doubles and without those that pull a neighbour the other way. */
function thinned(pairs) {
  const kept = []
  // The firmest pairs first: what lies in the trunk goes before the bones around it.
  for (const pair of [...pairs].sort((a, b) => a.slack - b.slack)) {
    const clash = kept.some(({ from, to, name }) => {
      const far = Math.hypot(...minus(from, pair.from))
      if (far < 0.003) return true
      if (/pylorus|aortic-end/.test(name) && pair.name === name) return false
      const pull = Math.hypot(...minus(minus(pair.to, pair.from), minus(to, from)))
      return far < 0.035 && pull > far * 0.9
    })
    if (!clash) kept.push(pair)
  }
  return kept
}
