// Fits the organs of the man that the woman's scan does not have: stomach, oesophagus, bile and
// pancreatic ducts, throat, small glands, pleura and the folds of the peritoneum. Each part goes
// with the move of its neighbours (tube-inside.js), its ends are laid on her scanned organs, and
// what then lies in a neighbour is pushed out of it as far as it was out of it in the man.

import {
  bodyWarp,
  carryShape,
  carryTube,
  pushSoftly,
  readHers,
  readMan,
  surfaces,
  withExtra,
} from './body.js'
import { apart } from './match.js'
import { add, bestMove, middleOf, movePlace, placesOf, times } from './moves.js'
import { readPairs } from './pairs.js'
import { insideMoves, wantedIds } from './tube-inside.js'
import { alongPath, calmed, keepOut, middleLine, touching } from './tube-lines.js'
import { smoothWarp } from './warp.js'

/** Thickness of her ducts as a share of his. */
const THICKNESS = 0.95

const both = (id) => ['left', 'right'].map((side) => `${id}-${side}`)
const LUNGS = {
  left: ['superior-lobe-of-left-lung', 'inferior-lobe-of-left-lung'],
  right: ['superior', 'middle', 'inferior'].map((lobe) => `${lobe}-lobe-of-right-lung`),
}

/** What parts are kept out of. All of these are scanned on her; the ids are the same on him. */
const OBSTACLES = {
  belly: [
    ...['liver', 'spleen', 'pancreas', 'left-atrium', 'left-ventricle', 'transverse-colon'],
    ...['abdominal-aorta', 'thoracic-aorta', 'inferior-vena-cava-abdominal-part', 'trachea'],
    ...['descending-colon', ...both('kidney'), ...LUNGS.left, ...LUNGS.right],
  ],
  kidneys: [
    ...['liver', 'spleen', 'pancreas', 'abdominal-aorta', 'inferior-vena-cava-abdominal-part'],
    ...both('kidney'),
  ],
  bile: ['liver', 'duodenum', 'inferior-vena-cava-abdominal-part'],
  mouth: ['tongue'],
  neck: ['trachea', 'thyroid-cartilage', 'cricoid-cartilage', 'epiglottis'],
}

/**
 * Topic of the move (see tube-inside.js; `body`: that of the whole body), the obstacles, and
 * `stiff`: small firm organs that are only turned and scaled, not bent.
 */
const PARTS = {
  oesophagus: { move: 'stomach', out: 'belly', bones: true },
  stomach: { move: 'stomach', out: 'belly', reach: 0.045 },
  'mucosa-of-stomach': { move: 'stomach', follows: 'stomach' },
  'lesser-omentum': { move: 'stomach', follows: 'stomach', out: 'belly' },
  gallbladder: { out: 'bile', stiff: true },
  'bile-duct': { out: 'bile' },
  'pancreatic-duct': { move: 'upper' },
  'accessory-pancreatic-duct': { move: 'upper' },
  mesocolon: { move: 'colon' },
  'meso-appendix': { move: 'colon' },
  'suprarenal-gland-left': { move: 'kidney-left', out: 'kidneys', stiff: true },
  'suprarenal-gland-right': { move: 'kidney-right', out: 'kidneys', stiff: true },
  'thyroid-gland': { move: 'body', out: 'neck' },
  oropharynx: { move: 'body', out: 'mouth' },
  laryngopharynx: { move: 'body', out: 'mouth' },
  pleura: { move: 'lungs', bones: true },
}
for (const id of ['superior', 'inferior'].flatMap((n) => both(`${n}-parathyroid-gland`))) {
  PARTS[id] = { move: 'body', out: 'neck', stiff: true }
}
const OTHERS = { move: 'body' }

/** Places of a part that lie on a scanned one: where they are on her. */
const ONTO = [
  ['mesocolon', 'transverse-colon', 0.004],
  ['meso-appendix', 'vermiform-appendix', 0.003],
  ...both('parotid-duct').map((id) => [id, id.replace('duct', 'gland'), 0.0015]),
  ...both('submandibular-duct').map((id) => [id, id.replace('duct', 'gland'), 0.0015]),
]
/** How far the pairs at the ends of a part act, metres, where it is not 0.03. */
const REACH = { mesocolon: 0.06 }
const DUCT = /-duct(-|$)/

/** Pairs that keep a part on its neighbour: its touching places, laid on hers. */
function ontoPairs(part, his, hers, move, gap) {
  const touch = touching(part, his, gap)
  if (!touch) return []
  const surface = surfaces(new Map([['neighbour', hers]]))
  return apart(
    touch.places.map((from) => ({ from, to: move(...from) })),
    0.01,
  ).map(({ from, to }) => ({ from, to: surface.nearest(to, 0.1).place }))
}

/** Parts that need another one come after it. */
const turnOf = (id) => (PARTS[id]?.follows || id === 'bile-duct' ? 1 : 0)

const downwards = ([, y]) => -y

/**
 * Her scan shows the cystic artery, which runs from the neck of the gallbladder to its bottom:
 * the gallbladder is laid along it.
 */
function gallbladderMove(his, hers) {
  const line = middleLine(his.get('gallbladder'), { steps: 6, first: downwards })
  const artery = middleLine(hers.get('cystic-artery'), { steps: 8, first: downwards })
  return alongPath(
    line,
    [artery[1], artery.at(-1)].map(({ place }) => place),
  )
}

/** From the neck of the gallbladder along the right side of the portal vein to the ampulla. */
function bileMove(his, hers, done) {
  const line = middleLine(his.get('bile-duct'), { steps: 12, first: downwards })
  const [neck] = middleLine(done.get('gallbladder'), { steps: 6, first: downwards })
  const [top] = middleLine(hers.get('cystic-artery'), { steps: 8, first: downwards })
  const vein = middleLine(hers.get('hepatic-portal-vein'), { steps: 6, first: downwards })
  const beside = ({ place: [x, y, z], half }) => [x - half - 0.002, y, z + half * 0.7]
  const end = middleOf(placesOf(hers.get('sphincter-of-hepatopancreatic-ampulla').positions))
  return alongPath(line, [
    neck.place,
    add(top.place, [0, 0, 0.003]),
    ...vein.slice(1, 4).map(beside),
    end,
  ])
}

/** The move of the lungs, for the skin around them. */
function lungMove(raw) {
  const pairs = readPairs(raw)
  const some = ['left-lung', 'right-lung'].flatMap((name) => apart(pairs.get(name).pairs, 0.013))
  return smoothWarp(some, 0.004)
}

/** The turn, shift and scale that come nearest to a move at the places of a part. */
function stiffened(shape, at) {
  const pairs = placesOf(shape.positions, 3).map((from) => ({ from, to: at(...from) }))
  const { matrix } = bestMove(pairs, { low: 0.88, high: 1 })
  return (x, y, z) => movePlace(matrix, [x, y, z])
}

/** Shifts a firm organ out of its neighbours in one piece, step by step at its deepest place. */
function slideOut(shape, { before, his, hers }) {
  const places = placesOf(shape.positions, 2)
  const allowed = placesOf(before.positions, 2).map((place) =>
    Math.max(0, -(his.nearest(place, 0.03, undefined, 0)?.distance ?? 0)),
  )
  let shift = [0, 0, 0]
  for (let round = 0; round < 40; round += 1) {
    let worst = null
    places.forEach((place, i) => {
      const hit = hers.nearest(add(place, shift), 0.03, undefined, 0)
      const deep = hit ? -hit.distance - allowed[i] : 0
      if (deep > (worst?.deep ?? 0.0002)) worst = { deep, out: hit.out }
    })
    if (!worst) break
    shift = add(shift, times(worst.out, worst.deep * 0.6))
  }
  return carryShape(shape, (x, y, z) => add([x, y, z], shift))
}

/** A lining stays inside the organ it belongs to. */
function within(shape, organ) {
  const wall = surfaces(new Map([['wall', organ]]))
  const gap = 0.001
  const push = (place) => {
    const hit = wall.nearest(place, 0.02)
    return hit && hit.distance > -gap ? times(hit.out, -gap - hit.distance) : null
  }
  return pushSoftly(shape, push, { reach: 0.006, rounds: 8 })
}

/** Takes a part along where another one, on which it lies, was pushed after its move. */
function follow(shape, leader, at, moved) {
  const pairs = placesOf(leader.positions).map((place, i) => {
    const from = at(...place)
    return { from, to: moved.positions.slice(i * 3, i * 3 + 3) }
  })
  const still = (x, y, z) => [x, y, z]
  return carryShape(shape, withExtra(still, apart(pairs, 0.006), 0.015))
}

/** The pleura lies on the lungs; what sank into them comes out again. */
function aroundLungs(shape, hers) {
  const lungs = surfaces(new Map([...LUNGS.left, ...LUNGS.right].map((id) => [id, hers.get(id)])))
  const gap = 0.0008
  return pushSoftly(
    shape,
    (place) => {
      const hit = lungs.nearest(place, 0.03, undefined, gap)
      return hit && hit.distance < gap ? times(hit.out, gap - hit.distance) : null
    },
    { reach: 0.02, rounds: 6 },
  )
}

export async function fit({ raw, data, log }) {
  const body = await bodyWarp({ raw, data, log })
  const { move, his, hers } = await insideMoves({ raw, data, body, log })
  for (const system of ['lymphoid', 'skeletal']) {
    for (const [id, shape] of await readMan(data, system)) his.set(id, shape)
    for (const [id, { shape }] of await readHers(data, system)) hers.set(id, shape)
  }
  log('both bodies read')

  const obstacles = Object.fromEntries(
    Object.entries(OBSTACLES).map(([name, ids]) => [
      name,
      [his, hers].map((shapes) => surfaces(new Map(ids.map((id) => [id, shapes.get(id)])))),
    ]),
  )
  const lungs = lungMove(raw)
  const moves = (topic) => (topic === 'body' ? body.at : topic === 'lungs' ? lungs : move(topic))

  const ampulla = [his, hers].map((shapes) =>
    middleOf(placesOf(shapes.get('sphincter-of-hepatopancreatic-ampulla').positions)),
  )
  const joints = [{ from: ampulla[0], to: ampulla[1] }]
  const own = { gallbladder: gallbladderMove, 'bile-duct': bileMove }

  const done = new Map()
  const wanted = wantedIds(data, 'visceral')
  for (const id of wanted.sort((a, b) => turnOf(a) - turnOf(b))) {
    const before = his.get(id)
    const { move: topic, out, reach, follows, stiff, bones } = PARTS[id] ?? OTHERS
    const way = own[id]?.(his, hers, done) ?? moves(topic)
    const extra = topic === 'upper' ? [...joints] : []
    for (const [part, neighbour, gap] of ONTO) {
      if (part === id) {
        extra.push(...ontoPairs(before, his.get(neighbour), hers.get(neighbour), way, gap))
      }
    }
    let at = withExtra(way, extra, REACH[id] ?? 0.03)
    if (stiff) at = stiffened(before, at)
    let shape = DUCT.test(id) ? carryTube(before, at, { scale: THICKNESS }) : carryShape(before, at)
    if (follows) shape = follow(shape, his.get(follows), at, done.get(follows))
    if (bones) shape = body.outOfBones(shape, { allow: body.depthInHim(before) })
    if (out) {
      const [mine, others] = obstacles[out]
      const tube = DUCT.test(id)
      if (stiff) shape = slideOut(shape, { before, his: mine, hers: others })
      const free = () => keepOut(shape, { before, his: mine, hers: others, reach, tube })
      const carried = shape
      shape = free()
      if (id === 'stomach' || id === 'oesophagus') {
        shape = calmed(shape, carried, 40)
        shape = calmed(free(), carried, 10)
      }
    }
    if (id === 'mucosa-of-stomach') shape = within(shape, done.get('stomach'))
    if (id === 'pleura') shape = aroundLungs(shape, hers)
    done.set(id, body.underSkin(shape, { gap: 0.002 }))
  }
  log(`${done.size} organs`)
  return [...done].map(([id, shape]) => ({ id, shape }))
}
