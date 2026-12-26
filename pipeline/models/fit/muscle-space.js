// The move of space for the muscles: the shared one of fit/body.js, evened out in the flesh,
// with her chest wall and her eyeballs met as well.
//
// The shared move follows bones and skin exactly. Between them it can bend sharply, for example
// at the inner edge of the knee, it slides the flesh of the thigh down, and it lifts the chest
// muscles into the breast. All this is put right here, in space and not muscle by muscle, so that
// neighbours keep lying side by side.

import { DoubleSide, Ray, Vector3 } from 'three'
import { bounds } from '../mesh.js'
import { readSkin, together } from './bodies.js'
import { readHers, readMan, surfaces, withExtra } from './body.js'
import { CAGE } from './chest.js'
import { surfaceTree } from './joints.js'
import { apart } from './match.js'
import { readPairs } from './pairs.js'
import { add, bestMove, between, dot, minus, movePlace, placesOf, times } from './moves.js'

/** The corners of an icosahedron, one of every opposite pair. */
const GOLD = (1 + Math.sqrt(5)) / 2
const WAYS = [
  [0, 1, GOLD],
  [0, 1, -GOLD],
  [1, GOLD, 0],
  [1, -GOLD, 0],
  [GOLD, 0, 1],
  [GOLD, 0, -1],
].map((way) => times(way, 1 / Math.hypot(...way)))

/** No evening out this near to a bone, and the largest ball over which it goes, metres. */
const HELD = 0.0015
const WIDEST = 0.024
/** Size of the ball against the distance to the bone: more beside the knees, where the bones
 *  of the two bodies stand at another angle. */
const GROWS = { body: 2, knee: 6 }
const KNEE = { middle: [0.077, 0.4316, -0.026], full: 0.08, none: 0.13 }
/** From here on the ball is as large as it gets. */
const FAR = HELD + WIDEST / GROWS.body
/** Far from all bones, in the wall of the belly, the ball grows on. */
const BELLY = { from: 0.03, grows: 0.7, widest: 0.05, low: 0.9, high: 1.2, side: 0.17 }
const inBelly = ([x, y]) => Math.abs(x) < BELLY.side && y > BELLY.low && y < BELLY.high

/** 1 below `full`, 0 above `none`, evenly between. */
const within = (value, full, none) => {
  const t = Math.min(1, Math.max(0, (none - value) / (none - full)))
  return t * t * (3 - 2 * t)
}

/** Radius over which the move is evened out at a place, by its distance from his bones. */
export function ballFor(distance, [x, y, z]) {
  const [kx, ky, kz] = KNEE.middle
  const knee = within(Math.hypot(Math.abs(x) - kx, y - ky, z - kz), KNEE.full, KNEE.none)
  const grows = GROWS.body + (GROWS.knee - GROWS.body) * knee
  const near = Math.min(WIDEST, Math.max(0, distance - HELD) * grows)
  return Math.min(BELLY.widest, near + Math.max(0, distance - BELLY.from) * BELLY.grows)
}

/**
 * The move at a place as the mean over a ball around it. A straight move stays as it is. What
 * goes quite another way, such as the arm beside the trunk, does not count.
 * @param {Function} warp
 * @param {number[]} place
 * @param {number} radius
 */
export function evenMove(warp, place, radius) {
  const to = warp(...place)
  if (radius < 0.0005) return to
  const change = [0, 0, 0]
  let total = 1
  for (const way of WAYS) {
    const step = times(way, radius)
    const [a, b] = [1, -1].map((side) => {
      const at = add(place, times(step, side))
      return minus(minus(warp(...at), to), times(step, side))
    })
    const strain = Math.max(Math.hypot(...a), Math.hypot(...b)) / radius
    const share = 1 / (1 + (strain / 0.8) ** 8)
    total += share
    for (let k = 0; k < 3; k += 1) change[k] += ((a[k] + b[k]) / 2) * share
  }
  return add(to, times(change, 1 / total))
}

/** The thigh, as shares of the way from hip to knee, and its largest half width, metres. */
const THIGH = { above: [0.45, 0.18], below: [0.96, 1.08], wide: [0.115, 0.15] }

/**
 * Her skin tells how thick the thigh is, but hardly where along it a place lies: the shared move
 * slides the flesh up to 5 cm towards the knee and presses it together there. Here every place
 * keeps its share of the way from hip to knee, as the femur does.
 * @param {Function} warp
 * @param {{ his: object, hers: object }} joints for `l` and `r` the places `hip` and `knee`
 */
export function alongThigh(warp, { his, hers }) {
  const boneOf = ({ hip, knee }) => {
    const way = minus(knee, hip)
    return { hip, way, square: dot(way, way) }
  }
  const [from, to] = [his, hers].map(({ l, r }) => ({ l: boneOf(l), r: boneOf(r) }))
  const shareOf = (place, { hip, way, square }) => dot(minus(place, hip), way) / square
  return (x, y, z) => {
    const now = warp(x, y, z)
    const side = x > 0 ? 'l' : 'r'
    const place = [x, y, z]
    const along = shareOf(place, from[side])
    const off = Math.hypot(...minus(place, add(from[side].hip, times(from[side].way, along))))
    const share =
      within(-along, ...THIGH.above.map((v) => -v)) *
      within(along, ...THIGH.below) *
      within(off, ...THIGH.wide)
    if (!share) return now
    const slip = shareOf(now, to[side]) - along
    return add(now, times(to[side].way, -slip * share))
  }
}

/** What lies on the front of the chest, and how thick it is there at most, metres. */
const ON_CHEST =
  /^(sternocostal-head-of-pectoralis|abdominal-part-of-pectoralis|clavicular-head-of-pectoralis|pectoralis-minor|serratus-anterior)|^(rectus-abdominis|external-abdominal-oblique)/
const THICK = 0.035
/** Her chest muscles are this much of his thickness. */
const SLIMMER = 0.9
const CHEST_REACH = 0.045

const cage = new Set([...CAGE, 'body-of-sternum', 'manubrium-of-sternum'])
const inCage = (id) => cage.has(id)

/** Her muscles are not pressed below this share of his thickness, and end this far from the fat. */
const PRESSED = 0.4
const FROM_FAT = 0.0008
const PECTORAL = /head-of-pectoralis-major|abdominal-part-of-pectoralis-major/

/** Every place where a ray from `place` along `way` meets a surface, nearest first. */
const hitsAlong = (tree, place, way) =>
  tree
    .raycast(new Ray(new Vector3(...place), new Vector3(...way)), DoubleSide)
    .map(({ distance }) => distance)
    .sort((a, b) => a - b)

/**
 * Places of the chest wall, at his distance from the cage. The skin of the breast is far away
 * there and would take the muscles along; they stay behind her scanned fat of the breast.
 */
function chestPairs({ at, body, hisBones, muscles, organs, low }) {
  const front = surfaceTree(
    together(
      muscles,
      [...muscles.keys()].filter((id) => PECTORAL.test(id)),
    ),
  )
  const fat = surfaceTree(together(organs, ['fat-of-breast-left', 'fat-of-breast-right']))
  const places = [...muscles]
    .filter(([id]) => ON_CHEST.test(id))
    .flatMap(([, { positions }]) => placesOf(positions, 4))
    .filter(([, y]) => y > low)
  const pairs = []
  for (const { from } of apart(
    places.map((from) => ({ from })),
    0.014,
  )) {
    const his = hisBones.nearest(from, THICK, inCage)
    if (!his) continue
    const to = at(...from)
    const hers = body.toBone(to, 0.08, inCage)
    if (!hers) {
      pairs.push({ from, to })
      continue
    }
    const [thick] = hitsAlong(front, his.place, his.out)
      .filter((far) => far < 0.05)
      .slice(-1)
    const [room = Infinity] = hitsAlong(fat, hers.place, hers.out)
    const slim = thick ? Math.min(SLIMMER, Math.max(PRESSED, (room - FROM_FAT) / thick)) : SLIMMER
    const wanted = Math.max(0, his.distance) * slim
    // Where he has much between bone and muscle the pull fades out.
    const share = Math.min(1, (THICK - his.distance) / (THICK * 0.4))
    const lift = hers.distance - wanted
    const pull = lift > 0.0005 ? times(hers.out, -lift * share) : [0, 0, 0]
    pairs.push({ from, to: add(to, pull) })
  }
  return pairs
}

/** The inner layers of the wall of the belly and what lies behind them in her. */
const WALL = /^(transversus-abdominis|transversalis-fascia|rectus-abdominis|pyramidalis)/
const BEHIND =
  /^(liver|spleen|jejunum|ileum|terminal-ileum|(a|de)scending-colon|transverse-colon|sigmoid-colon|hepatic-flexure-of-colon|splenic-flexure-of-colon|caecum|urinary-bladder)$/
/** Distance kept to an organ, metres. */
const FROM_ORGAN = 0.001
const WALL_REACH = 0.05
/** Next to ribs, spine and hip bones the wall stays with them. */
const AT_BONES = [0.028, 0.003]

/** The wall is pushed at most this far, and a push fades out over this width, metres. */
const MOST = 0.02
const FADES = 0.09
/** The middle of the trunk: the wall moves straight away from it, never up or down. */
const TRUNK = [0, -0.03]

/**
 * A smooth cover over single pushes: about as much as asked everywhere, but without steps, so that
 * the wall bulges gently and does not fold around the bowel.
 * @param {{ from: number[], push: number }[]} places
 * @param {number} width how far one push is felt, metres
 * @returns {number[]} the push at each place
 */
export function gentleCover(places, width) {
  const far = (a, b) => Math.hypot(...minus(a.from, b.from))
  const wide = places.map((one) =>
    Math.max(...places.map((other) => other.push * within(far(one, other), 0, width))),
  )
  return places.map((one) => {
    let [sum, total] = [0, 0]
    places.forEach((other, i) => {
      const share = Math.exp(-((far(one, other) / (width / 3)) ** 2))
      sum += wide[i] * share
      total += share
    })
    return sum / total
  })
}

/** Places of the wall of the belly, moved to the front of her scanned organs. */
function wallPairs({ at, body, muscles, organs }) {
  const behind = surfaceTree(
    together(
      organs,
      [...organs.keys()].filter((id) => BEHIND.test(id)),
    ),
  )
  const places = [...muscles]
    .filter(([id]) => WALL.test(id))
    .flatMap(([, { positions }]) => placesOf(positions, 3))
  const asked = apart(
    places.map((from) => ({ from })),
    0.016,
  ).map(({ from }) => {
    const to = at(...from)
    const [x, z] = [to[0] - TRUNK[0], to[2] - TRUNK[1]]
    const way = times([x, 0, z], 1 / Math.hypot(x, z))
    const hit = behind.raycastFirst(new Ray(new Vector3(...to), new Vector3(...way)), DoubleSide)
    // Seen from inside an organ its surface faces along the ray.
    const inside = hit && hit.face.normal.dot(new Vector3(...way)) > 0
    const push = inside ? Math.min(MOST, hit.distance + FROM_ORGAN) : 0
    return { from, to, way, push }
  })
  const pushes = gentleCover(asked, FADES)
  return asked.map(({ from, to, way }, i) => {
    const bone = body.toBone(to, AT_BONES[0])?.distance ?? AT_BONES[0]
    return { from, to: add(to, times(way, pushes[i] * within(bone, ...AT_BONES))) }
  })
}

/** The middle and the mean half width of an eyeball. */
function ballOf(shape) {
  const { min, max } = bounds(shape.positions)
  return {
    middle: min.map((v, k) => (v + max[k]) / 2),
    radius: (max[0] - min[0] + max[1] - min[1]) / 4,
  }
}

/** His eyeball becomes hers, with the lids and muscles that lie on it. */
function eyePairs(his, hers) {
  return ['left', 'right'].flatMap((side) => {
    const [from, to] = [his, hers].map((parts) => ballOf(parts.get(`sclera-${side}`)))
    const ways = [...WAYS, ...WAYS.map((way) => times(way, -1))]
    return [
      { from: from.middle, to: to.middle },
      ...ways.map((way) => ({
        from: add(from.middle, times(way, from.radius)),
        to: add(to.middle, times(way, to.radius)),
      })),
    ]
  })
}
const EYE_REACH = 0.014

const VAULT = /^(frontal|occipital|(left|right)-?parietal|parietal|temporal)-bone/
/** The middle of his head, from which the layers on the skull are measured. */
const HEAD = [0, 1.62, -0.02]
/** The scalp begins above the brow, the ears and the neck: heights in him, metres. */
const SCALP = { front: [1.607, 1.622], back: [1.552, 1.567], change: [-0.075, -0.055] }
/** What stays free under her skin there: a share of the scalp, which is only 2 to 4 mm thick. */
const UNDER_SCALP = { share: 0.35, most: 0.0014 }

/** Skull and skin of both, asked by rays from the middle of the head. */
function scalps({ raw, his, hers }) {
  const skin = readSkin(raw)
  const vault = (parts, shapeOf) =>
    surfaceTree(
      together(
        new Map([...parts].map(([id, part]) => [id, shapeOf(part)])),
        [...parts.keys()].filter((id) => VAULT.test(id)),
      ),
    )
  const cover = (positions) => surfaceTree({ positions, indices: skin.indices })
  return {
    his: { skull: vault(his, (shape) => shape), skin: cover(skin.from) },
    hers: { skull: vault(hers, ({ shape }) => shape), skin: cover(skin.to) },
  }
}

const farthest = (tree, ray) =>
  Math.max(0, ...tree.raycast(ray, DoubleSide).map(({ distance }) => distance))

/** Share of the scalp's own rule at a place of his. */
export function scalpShare([, y, z]) {
  const back = within(z, ...SCALP.change)
  const [low, high] = [0, 1].map((k) => SCALP.front[k] + (SCALP.back[k] - SCALP.front[k]) * back)
  return within(-y, -high, -low)
}

/**
 * On the skull the muscles are sheets of a millimetre, lying on each other. There every place
 * keeps its height above the bone, or its share of the room under her skin where that is less.
 */
function onSkull({ at, his, hers }) {
  const herHead = at(...HEAD)
  const rayFrom = (middle, way) => new Ray(new Vector3(...middle), way)
  return (x, y, z) => {
    const place = [x, y, z]
    const share = scalpShare(place)
    const to = at(x, y, z)
    if (!share) return to
    const way = new Vector3(...minus(place, HEAD))
    const far = way.length()
    const ray = rayFrom(HEAD, way.normalize())
    const bone = farthest(his.skull, ray)
    if (!bone || far < bone - 0.004) return to
    const herWay = new Vector3(...minus(to, herHead)).normalize()
    const herRay = rayFrom(herHead, herWay)
    const [herBone, herSkin] = [farthest(hers.skull, herRay), farthest(hers.skin, herRay)]
    const room = farthest(his.skin, ray) - bone
    const thick = herSkin - herBone
    const herRoom = thick - Math.min(UNDER_SCALP.most, thick * UNDER_SCALP.share)
    if (!herBone || !(room > 0.001) || !(thick > 0.0005)) return to
    const high = far - bone
    const now = herBone + (high > 0 ? high * Math.min(1, herRoom / room) : high)
    return between(to, add(herHead, times(herWay.toArray(), now)), share)
  }
}

/** Scanned parts that the shared move misses by some millimetres, met here with a short reach. */
const MET = [
  {
    ids: ['cricoid-cartilage', 'arytenoid-cartilage-left', 'arytenoid-cartilage-right'],
    gap: 0.003,
    reach: 0.016,
  },
  // A smooth bone tells little of where along it a place lies: it is moved as a whole.
  { ids: ['patella-left', 'patella-right'], gap: 0.007, reach: 0.05, whole: true },
]

/** The pairs of these parts, thinned out; of two near ones the first stays. */
function metPairs(raw, { ids, gap, whole = false }) {
  const known = readPairs(raw)
  return apart(
    ids.flatMap((id) => {
      const { pairs } = known.get(id)
      if (!whole) return pairs
      const { matrix } = bestMove(pairs)
      return pairs.map(({ from }) => ({ from, to: movePlace(matrix, from) }))
    }),
    gap,
  )
}

/** Her scanned organs that muscles must not enter. */
const ORGANS =
  /^(liver|spleen|heart|(left|right)-(atrium|ventricle)|tongue|trachea|rectum|jejunum|(terminal-)?ileum|(superior|middle|inferior)-lobe-of-(left|right)-lung|(a|de)scending-colon|(transverse|sigmoid)-colon|(hepatic|splenic)-flexure-of-colon|caecum|urinary-bladder|(body|cervix)-of-uterus|sclera-(left|right)|fat-of-breast-(left|right))$/

async function herOrgans(data) {
  const organs = new Map()
  for (const system of ['visceral', 'lymphoid', 'cardiovascular', 'nervous']) {
    for (const [id, { shape, origin }] of await readHers(data, system)) {
      if (origin === 'scan' && ORGANS.test(id)) organs.set(id, shape)
    }
  }
  return organs
}

/**
 * What the move for the muscles meets besides the shared one, step after step. It takes some
 * seconds; the threads of muscles.js get it from the first one.
 * @returns {{ pairs: { from: number[], to: number[] }[], reach: number }[]}
 */
async function extraSteps({ raw, data, body, muscles, even, hisBones, organs }) {
  const steps = []
  let at = even
  const step = (pairs, reach) => {
    steps.push({ pairs, reach })
    at = withExtra(at, pairs, reach)
  }
  step(eyePairs(await readMan(data, 'nervous'), organs), EYE_REACH)
  step(chestPairs({ at, body, hisBones, muscles, organs, low: 1.08 }), CHEST_REACH)
  step(wallPairs({ at, body, muscles, organs }), WALL_REACH)
  for (const met of MET) step(metPairs(raw, met), met.reach)
  return steps
}

/**
 * The move for the muscles.
 * @param {{ raw: string, data: string, body: object, muscles: Map<string, object>, steps: object[] }}
 *   options `body` from bodyWarp, `muscles` all of his, `steps` from an earlier call
 * @returns {Promise<{ at: Function, hisBones: object, organs: Map<string, object>, steps: object[] }>}
 *   `at(x, y, z)`, his bones to ask, her scanned organs
 */
export async function muscleSpace({ raw, data, body, muscles, steps = null }) {
  const his = await readMan(data, 'skeletal')
  const hisBones = surfaces(his)
  const allBones = surfaceTree(together(his, [...his.keys()]))
  const probe = new Vector3()
  const hit = {}
  const flesh = alongThigh(body.at, readSkin(raw))
  const even = (x, y, z) => {
    const place = [x, y, z]
    const reach = inBelly(place) ? BELLY.from + (BELLY.widest - WIDEST) / BELLY.grows : FAR
    const near = allBones.closestPointToPoint(probe.set(x, y, z), hit, 0, reach)
    return evenMove(flesh, place, ballFor(near?.distance ?? reach, place))
  }
  const organs = await herOrgans(data)
  const extra = steps ?? (await extraSteps({ raw, data, body, muscles, even, hisBones, organs }))
  const trunk = extra.reduce((move, { pairs, reach }) => withExtra(move, pairs, reach), even)
  const heads = scalps({ raw, his, hers: await readHers(data, 'skeletal') })
  return { at: onSkull({ at: trunk, ...heads }), hisBones, organs, steps: extra }
}
