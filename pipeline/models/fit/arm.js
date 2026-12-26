// Places the man's shoulder blades, collar bones, arm and hand bones in the woman's arms.
//
// Her scan has no arm bones, so her skin has to show where they lie. The middles of her
// shoulder, elbow and wrist are known from the form of the skin; between them the bones are
// moved as in limb.js. The shoulder blade lies between her ribs and the skin of her back with
// its socket at the middle of the shoulder; the collar bone runs from the sternum to it.

import { Vector3 } from 'three'
import { SIDES, skinPairs } from './bodies.js'
import { distanceOf, surfaceTree } from './joints.js'
import {
  blendMoves,
  boneEnds,
  carried,
  jointMove,
  rayPlaces,
  segmentMove,
  skinWarp,
  straight,
} from './limb.js'
import { spreadPlaces } from './match.js'
import {
  add,
  between,
  bestMove,
  dot,
  mainAxes,
  minus,
  movePlace,
  placesOf,
  times,
  unit,
} from './moves.js'

export const FINGERS = ['first', 'second', 'third', 'fourth', 'fifth']
const CARPALS = [
  ...['scaphoid', 'lunate', 'triquetrum', 'pisiform'],
  ...['trapezium', 'trapezoid', 'capitate', 'hamate'],
].map((name) => `${name}-bone`)

/** The middle of her left elbow, from the bump that the olecranon makes in her skin. */
const ELBOW = [0.2529, 1.0897, -0.0074]
/** Her arm bones are this much narrower than his. */
const SLIM = 0.88

const nearest = (tree) => {
  const probe = new Vector3()
  const hit = {}
  return (place) => tree.closestPointToPoint(probe.fromArray(place), hit).distance
}

/** Skin points of an arm that belong to some bones of the skin rig. */
const zonePairs = (skin, test, least) => {
  const weight = skin.zone(test)
  return skinPairs(skin, (point) => weight[point] > least)
}

const limits = (value, low, high) => Math.min(high, Math.max(low, value))

/**
 * The shoulder blade and collar bone of one side.
 * @param {{ side: string, bones: Map, skin: object, chest: Function }} body `chest`: where the
 *   warp of the rib cage takes a place
 * @returns {Map<string, { carry: Function, scales: number[] }>}
 */
export function fitShoulder({ side, bones, skin, chest }) {
  const { letter } = SIDES.find((each) => each.side === side)
  const [scapula, clavicle] = [`scapula-${side}`, `clavicle-${side}`].map((id) => bones.get(id))
  const breast = skin.zone(/^breast/)
  const around = (shape, reach) => {
    const near = nearest(surfaceTree(shape))
    return skinPairs(skin, (point, place) => breast[point] < 0.05 && near(place) < reach)
  }
  const ribs = nearest(
    surfaceTree(joined(bones, (id) => /(^|-)rib-/.test(id) && id.endsWith(side))),
  )
  const [socket, herSocket] = [skin.his, skin.hers].map((body) => body[letter].shoulder)

  // Places near the ribs follow the ribs, places under the skin follow the skin.
  const fit = (shape, held, limitsOf) => {
    const cover = around(shape, 0.06)
    const over = skinWarp(cover, 0.014, 0.004)
    const skinNear = nearest(
      surfaceTree({ positions: skin.from, indices: skin.indices, normals: null }),
    )
    const pairs = spreadPlaces(shape, 160).map(({ place }) => {
      const [out, inside] = [skinNear, ribs].map((far) => 1 / (far(place) + 0.006))
      const goal = between(over(...place), chest(...place), inside / (out + inside))
      return { from: place, to: goal, weight: 1 }
    })
    const { axes } = mainAxes(placesOf(shape.positions))
    return bestMove([...pairs, ...held], { frame: axes, ...limitsOf })
  }

  const blade = fit(scapula, [{ from: socket, to: herSocket, weight: 1500 }], {
    low: 0.84,
    high: 0.95,
  })
  const near = (shape, other, reach) => {
    const far = nearest(surfaceTree(other))
    return spreadPlaces(shape, 500)
      .map(({ place }) => place)
      .filter((place) => far(place) < reach)
  }
  const breastbone = bones.get('manubrium-of-sternum')
  const collar = fit(
    clavicle,
    [
      ...near(clavicle, breastbone, 0.009).map((from) => ({ from, to: chest(...from) })),
      ...near(clavicle, scapula, 0.009).map((from) => ({
        from,
        to: movePlace(blade.matrix, from),
      })),
    ].map((pair) => ({ ...pair, weight: 25 })),
    { low: [0.8, 0.84, 0.84], high: [1.1, 0.92, 0.92] },
  )
  return new Map([
    [`scapula-${side}`, { carry: straight(blade.matrix), scales: blade.scales }],
    [`clavicle-${side}`, { carry: straight(collar.matrix), scales: collar.scales }],
  ])
}

function joined(bones, test) {
  const list = [...bones].filter(([id]) => test(id)).map(([, shape]) => shape)
  const positions = []
  const indices = []
  for (const shape of list) {
    const first = positions.length / 3
    for (const value of shape.positions) positions.push(value)
    for (const index of shape.indices) indices.push(index + first)
  }
  return { positions, indices }
}

/** Half the thickness of the far end of a bone: how far its middle lies behind the surface. */
function headRadius(places, along, across) {
  const reach = places.map((place) => dot(place, along))
  const [low, high] = [Math.min(...reach), Math.max(...reach)]
  const wide = places
    .filter((_, i) => reach[i] > high - (high - low) * 0.16)
    .map((place) => dot(place, across))
  return (Math.max(...wide) - Math.min(...wide)) / 2
}

/**
 * The bones of one arm and hand.
 * @param {{ side: string, bones: Map, skin: object }} body
 * @returns {{ moves: Map<string, { carry: Function }>, joints: object }} `joints`: his and her
 *   joint places, for checks
 */
export function fitArm({ side, bones, skin }) {
  const { letter, sign } = SIDES.find((each) => each.side === side)
  const L = letter.toUpperCase()
  const his = skin.his[letter]
  const hers = { ...skin.hers[letter], elbow: [ELBOW[0] * sign, ELBOW[1], ELBOW[2]] }
  const lateral = [sign, 0, 0]
  const moves = new Map()

  const arm = skinWarp(
    zonePairs(skin, new RegExp(`^(upper|lower)arm.*\\.${L}$`), 0.5),
    0.013,
    0.004,
  )
  const ways = (body) => {
    const middle = body.fingers[2][0]
    return [
      unit(minus(body.elbow, body.shoulder)),
      unit(minus(body.wrist, body.elbow)),
      unit(minus(middle, body.wrist)),
    ]
  }
  const [hisWays, herWays] = [ways(his), ways(hers)]
  const at = (a, b, share) => between(his[a], his[b], share)
  const upperSide = carried(arm, at('shoulder', 'elbow', 0.75), lateral, 0.03)
  const lowerSide = carried(arm, at('elbow', 'wrist', 0.25), lateral, 0.03)
  const wristSide = carried(arm, at('elbow', 'wrist', 0.92), lateral, 0.02)

  // The elbow and the wrist move in one piece; the shafts pass from joint to joint.
  const elbow = jointMove({
    his: his.elbow,
    hers: hers.elbow,
    along: unit(add(hisWays[0], hisWays[1])),
    herAlong: unit(add(herWays[0], herWays[1])),
    side: lateral,
    herSide: unit(add(upperSide, lowerSide)),
    scale: SLIM,
  })
  const palm = zonePairs(skin, new RegExp(`^(wrist|metacarpal|finger).*\\.${L}$`), 0.4)
  const hand = skinWarp(palm, 0.0045, 0.0015)
  const handSide = carried(hand, between(his.wrist, his.fingers[2][0], 0.6), lateral, 0.02)
  const wrist = jointMove({
    his: his.wrist,
    hers: hers.wrist,
    along: unit(add(hisWays[1], hisWays[2])),
    herAlong: unit(add(herWays[1], herWays[2])),
    side: lateral,
    herSide: unit(add(wristSide, handSide)),
    scale: SLIM,
  })
  const upper = segmentMove({
    his: [his.shoulder, his.elbow],
    hers: [hers.shoulder, hers.elbow],
    side: lateral,
    herSide: upperSide,
    across: [SLIM, SLIM],
  })
  moves.set(`humerus-${side}`, {
    carry: blendMoves(upper, elbow, [his.shoulder, his.elbow], 0.45, 0.88),
  })
  for (const id of ['radius', 'ulna']) {
    moves.set(`${id}-${side}`, {
      carry: blendMoves(elbow, wrist, [his.elbow, his.wrist], 0.12, 0.88),
    })
  }
  for (const id of CARPALS) moves.set(`${id}-${side}`, { carry: straight(wrist) })

  const rays = FINGERS.map((finger, k) => {
    const part = (name) => `${name}-phalanx-of-${finger}-finger-of-hand-${side}`
    const ids = [
      `${finger}-metacarpal-bone-${side}`,
      part('proximal'),
      ...(k ? [part('middle')] : []),
      part('distal'),
    ]
    const contacts = k ? his.fingers[k].slice(0, 3) : his.fingers[k].slice(1, 3)
    contacts.palm = k > 0
    return moveRay({ ids, contacts, bones, warp: hand, base: wrist, side: lateral, moves })
  })
  return { moves, joints: { his, hers, rays } }
}

/**
 * The bones of one finger or toe, from the bone in the palm or sole to the tip.
 * @param {object} ray `ids`: its bones in order; `contacts`: his places where they meet;
 *   `warp`: the skin around; `base`: the move of the block the first bone stands on; `side`:
 *   the way across his hand or foot; `stiff`: the first bone goes with the block as it is;
 *   `moves`: gets the result
 */
export function moveRay({ ids, contacts, bones, warp, base, side, moves, stiff, slim = SLIM }) {
  const clouds = ids.map((id) => placesOf(bones.get(id).positions))
  const stops = [boneEnds(clouds[0], unit(minus(contacts[0], mean(clouds[0]))))[0], ...contacts]
  const tipWay = unit(minus(mean(clouds.at(-1)), contacts.at(-1)))
  stops.push(boneEnds(clouds.at(-1), tipWay)[1])
  // A finger bends about the middle of the round end of a bone, not about the gap after it.
  const his = stops.map((stop, j) => {
    if (!j || j === stops.length - 1) return stop
    const along = unit(minus(stop, stops[j - 1]))
    const ahead = unit(crossOf(along, side))
    const radius = limits(headRadius(clouds[j - 1], along, ahead), 0.002, 0.01)
    return add(stop, times(along, -radius))
  })
  const from = stiff ? 1 : 0
  const hers = his.map((place) => movePlace(base, place))
  hers.splice(from, his.length, ...rayPlaces(his.slice(from), warp, hers[from]))
  ids.forEach((id, j) => {
    const middle = between(his[j], his[j + 1])
    const own = segmentMove({
      his: [his[j], his[j + 1]],
      hers: [hers[j], hers[j + 1]],
      side,
      herSide: carried(warp, middle, side, 0.005),
      across: [slim, slim],
    })
    // The thumb turns freely on its saddle joint; the other bones of the palm stand firm.
    const free = j || !contacts.palm
    const carry = free ? straight(own) : blendMoves(base, own, [his[0], his[1]], 0.08, 0.6)
    moves.set(id, {
      carry,
      length: distanceOf(hers[j], hers[j + 1]) / distanceOf(his[j], his[j + 1]),
    })
  })
  return { his, hers }
}

const mean = (places) =>
  places.reduce((sum, place) => add(sum, place), [0, 0, 0]).map((value) => value / places.length)

const crossOf = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
