// Places the man's skull, jaw, atlas and hyoid bone in the woman's head.
//
// The skull goes through one smooth warp, so its sutures stay closed. Hard facts hold it: her
// scanned teeth stand in the jaws, her eyeballs in the orbits, her brain stem in the opening of
// the base. The vault takes the room between her brain and her skin; where that is narrow, the
// scalp gives way first and then the bone. The face follows the skin of the face.

import { DoubleSide, Ray, Vector3 } from 'three'
import { joinShapes } from '../mesh.js'
import { skinPairs } from './bodies.js'
import { ballThrough, surfaceTree } from './joints.js'
import { skinWarp, straight } from './limb.js'
import { apart, spreadPlaces } from './match.js'
import { add, bestMove, mainAxes, middleOf, minus, placesOf, times, unit } from './moves.js'
import { smoothWarp } from './warp.js'

const both = (id) => [`${id}-left`, `${id}-right`]

/** Everything that goes through the warp of the skull. */
export const CRANIUM = [
  ...['frontal-bone', 'occipital-bone', 'sphenoid-bone', 'ethmoid-bone', 'vomer'],
  ...['parietal-bone', 'temporal-bone', 'maxilla', 'zygomatic-bone', 'nasal-bone'].flatMap(both),
  ...['lacrimal-bone', 'palatine-bone', 'inferior-nasal-concha-bone'].flatMap(both),
  ...['anterior', 'middle', 'posterior'].flatMap((name) => both(`${name}-cells-of-ethmoid-bone`)),
  ...['sinus-of-frontal-bone', 'sinus-of-sphenoid-bone', 'nasal-septal-cartilage'],
  ...['lateral-process-of-nasal-septal-cartilage', 'major-alar-cartilage'].flatMap(both),
]
const VAULT = [
  ...['frontal-bone', 'occipital-bone', 'sphenoid-bone'],
  ...['parietal-bone', 'temporal-bone'].flatMap(both),
]
const NOSE = CRANIUM.filter((id) => id.endsWith('cartilage') || /cartilage-(left|right)$/.test(id))

/** The middle of his brain case. */
const CASE = [0, 1.635, -0.012]

/**
 * The great opening of the base: its rim in the man, front, back and sides, and in her around
 * the place where her brain stem becomes the spinal cord.
 */
const OPENING = [
  { from: [0, 1.553, 0], to: [0.0005, 1.5085, 0.0115] },
  { from: [0, 1.553, -0.032], to: [0.0005, 1.5085, -0.0185] },
  { from: [0.0145, 1.553, -0.016], to: [0.0145, 1.5085, -0.0035] },
  { from: [-0.0145, 1.553, -0.016], to: [-0.0135, 1.5085, -0.0035] },
].map((pair) => ({ ...pair, slack: 0.001 }))

/** What the vault needs at least and at most, in metres. */
const SCALP = { least: 0.0022, most: 0.0065 }
const BONE = { least: 0.0028, most: 0.0085 }
/** Free room wanted between brain and bone. */
const LIQUOR = 0.0012

const joined = (shapes) =>
  joinShapes(shapes.map((shape) => ({ ...shape, detail: null, pattern: null })))
const skinShape = (skin, positions) => ({ positions, indices: skin.indices })

/** Directions spread evenly over a ball. */
export function directions(count) {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * i + 1) / count
    const r = Math.sqrt(1 - y * y)
    const turn = i * Math.PI * (3 - Math.sqrt(5))
    return [Math.cos(turn) * r, y, Math.sin(turn) * r]
  })
}

/** Distances at which a ray crosses a surface, nearest first; a wall met twice counts twice. */
const crossings = (tree, from, way) =>
  tree
    .raycast(new Ray(new Vector3(...from), new Vector3(...way)), DoubleSide)
    .map(({ distance }) => distance)
    .sort((a, b) => a - b)

/**
 * How scalp and bone share the room between brain and skin.
 * @param {number} room from the brain to the skin
 * @param {{ scalp: number, bone: number }} his
 * @returns {{ scalp: number, bone: number }} thickness of each in her
 */
export function shareRoom(room, his) {
  const within = (value, { least, most }) => Math.min(most, Math.max(least, value))
  let scalp = within(his.scalp * 0.9, SCALP)
  let bone = within(his.bone * 0.95, BONE)
  const over = scalp + bone + LIQUOR - room
  if (over > 0) {
    const fromScalp = Math.min(over, scalp - SCALP.least)
    scalp -= fromScalp
    bone = Math.max(BONE.least, bone - (over - fromScalp))
  }
  return { scalp, bone }
}

/** Pairs for the inner and outer face of the vault, in columns through both. */
function vaultPairs({ bones, skin, brain, over, ears }) {
  const trees = {
    skull: surfaceTree(joined(VAULT.map((id) => bones.get(id)))),
    his: surfaceTree(skinShape(skin, skin.from)),
    hers: surfaceTree(skinShape(skin, skin.to)),
    brain: surfaceTree(brain),
  }
  const middle = over(...CASE)
  const pairs = []
  for (const way of directions(420)) {
    if (way[1] < -0.35 || (way[2] > 0.3 && way[1] < 0.28)) continue
    const walls = crossings(trees.skull, CASE, way)
    if (walls.length < 2) continue
    const [inner, outer] = [walls[0], walls.at(-1)]
    const covers = crossings(trees.his, CASE, way).filter((distance) => distance > outer - 0.002)
    // Behind an ear the ray leaves the skin more than once.
    if (covers.length !== 1 || outer - inner > 0.013) continue
    const place = add(CASE, times(way, covers[0]))
    if (ears(place)) continue
    const herWay = unit(minus(over(...place), middle))
    const cover = crossings(trees.hers, middle, herWay).at(-1)
    const core = crossings(trees.brain, middle, herWay).at(-1) ?? 0
    const { scalp, bone } = shareRoom(cover - core, {
      scalp: covers[0] - outer,
      bone: outer - inner,
    })
    const column = (from, to) =>
      pairs.push({
        from: add(CASE, times(way, from)),
        to: add(middle, times(herWay, to)),
        slack: 0.0015,
      })
    column(outer, cover - scalp)
    column(inner, cover - scalp - bone)
  }
  return pairs
}

/** Pairs that carry one eyeball to the other: its middle and places around it. */
function eyePairs(pairs) {
  const [a, b] = ['from', 'to'].map((side) => ballThrough(pairs.map((pair) => pair[side])))
  return [
    { from: a.center, to: b.center, slack: 0.0003 },
    ...directions(26).map((way) => ({
      from: add(a.center, times(way, a.radius)),
      to: add(b.center, times(way, b.radius)),
      slack: 0.0003,
    })),
  ]
}

const nearTo = (shapes) => {
  const tree = surfaceTree(joined(shapes))
  const probe = new Vector3()
  const hit = {}
  return (place) => tree.closestPointToPoint(probe.fromArray(place), hit).distance
}

/**
 * @param {object} body `bones`: his bones; `skin`: from readSkin; `pairs`: from readPairs;
 *   `brain`: her brain as one shape; `axis`: the move of the second vertebra
 * @returns {{ cranium: Function, jaw: Function, atlas: object, hyoid: object }}
 */
export function fitSkull({ bones, skin, pairs, brain, axis }) {
  const [head, breast, tongue] = [/^(head|jaw|neck|or|lev|oc|ris|spec)/, /^breast/, /^tongue/].map(
    (test) => skin.zone(test),
  )
  const mouth = skin.mask('inside-mouth')
  const ear = skin.mask('ears')
  const cover = skinPairs(
    skin,
    (point) =>
      head[point] > 0.5 && breast[point] < 0.05 && tongue[point] < 0.05 && mouth[point] < 0.3,
  )
  const smooth = cover.filter(({ point }) => ear[point] < 0.2)
  const over = skinWarp(
    smooth.filter(({ from }) => from[1] > 1.5),
    0.011,
    0.003,
  )
  const earPlaces = cover.filter(({ point }) => ear[point] > 0.5).map(({ from }) => from)
  const ears = (place) => earPlaces.some((other) => Math.hypot(...minus(place, other)) < 0.008)

  const vault = vaultPairs({ bones, skin, brain, over, ears })
  const skullNear = nearTo(CRANIUM.map((id) => bones.get(id)))
  const noseNear = nearTo(NOSE.map((id) => bones.get(id)))
  const teeth = (test) =>
    [...pairs]
      .filter(([name, { kind }]) => kind === 'tooth' && name.startsWith(test))
      .flatMap(([, { pairs: list }]) => apart(list, 0.0045))
      .map(({ from, to }) => ({ from, to, slack: 0.0002 }))
  // The face: skin in front of the bones, not over the vault and not below the upper jaw.
  const inFace = ([, y, z]) => z > 0.03 && y > 1.545 && y < 1.64
  const face = [
    ...apart(
      smooth.filter(({ from }) => noseNear(from) < 0.006),
      0.0045,
    ).map(({ from, to }) => ({ from, to, slack: 0.0012 })),
    ...apart(
      smooth.filter(({ from }) => inFace(from) && noseNear(from) >= 0.006),
      0.009,
    ).map(({ from, to }) => ({ from, to, slack: 0.006 })),
  ]
  const stem = ['medulla', 'pons'].flatMap((name) =>
    apart(pairs.get(name).pairs, 0.007)
      .filter(({ from }) => skullNear(from) < 0.012 && from[1] > 1.562)
      .map(({ from, to }) => ({ from, to, slack: 0.01 })),
  )
  const earHoles = apart(
    cover.filter(({ point, from }) => ear[point] > 0.5 && skullNear(from) < 0.012),
    0.006,
  ).map(({ from, to }) => ({ from, to, slack: 0.006 }))
  const cranium = smoothWarp(
    apart(
      [
        ...teeth('upper'),
        ...both('sclera').flatMap((id) => eyePairs(pairs.get(id).pairs)),
        ...vault,
        ...face,
        ...stem,
        ...OPENING,
        ...earHoles,
      ],
      0.0015,
    ),
    0.002,
  )

  const temporal = nearTo(both('temporal-bone').map((id) => bones.get(id)))
  const mandible = bones.get('mandible')
  const jawNear = nearTo([mandible])
  const condyles = apart(
    placesOf(mandible.positions)
      .filter((place) => temporal(place) < 0.006)
      .map((from) => ({ from, to: cranium(...from), slack: 0.0004 })),
    0.003,
  )
  const chin = apart(
    smooth.filter(({ from }) => jawNear(from) < 0.02 && from[1] < 1.552),
    0.009,
  ).map(({ from, to }) => ({ from, to, slack: 0.006 }))
  const jaw = smoothWarp(apart([...teeth('lower'), ...condyles, ...chin], 0.0015), 0.001)

  return {
    cranium,
    jaw,
    atlas: fitAtlas({ bones, cranium, axis }),
    hyoid: fitHyoid({ bones, skin: smooth, pairs, jaw }),
    counts: {
      vault: vault.length,
      face: face.length,
      stem: stem.length,
      ears: earHoles.length,
      condyles: condyles.length,
      chin: chin.length,
    },
  }
}

/** The atlas keeps its form; it stands between the skull and the second vertebra. */
function fitAtlas({ bones, cranium, axis }) {
  const shape = bones.get('atlas-c1')
  const [toSkull, toAxis] = ['occipital-bone', 'axis-c2'].map((id) => nearTo([bones.get(id)]))
  const list = spreadPlaces(shape, 300).map(({ place }) => {
    const [up, down] = [toSkull(place), toAxis(place)].map((far) => 1 / (far + 0.002))
    const share = down / (up + down)
    const [a, b] = [cranium(...place), axis(...place)]
    return { from: place, to: a.map((v, k) => v + (b[k] - v) * share), weight: Math.max(up, down) }
  })
  // Across, up and ahead: it may grow taller, like the vertebra under it.
  const frame = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  const move = bestMove(list, { frame, low: [0.84, 0.9, 0.84], high: [0.98, 1.28, 1] })
  return { ...move, carry: straight(move.matrix) }
}

/** The hyoid bone lies above her larynx, under the jaw, in front of the neck. */
function fitHyoid({ bones, skin, pairs, jaw }) {
  const shape = bones.get('hyoid-bone')
  const near = nearTo([shape])
  const larynx = apart(pairs.get('thyroid-cartilage').pairs, 0.007)
  const throat = apart(
    skin.filter(({ from }) => near(from) < 0.05 && from[1] < 1.54),
    0.01,
  ).map(({ from, to }) => ({ from, to, slack: 0.008 }))
  const chin = spreadPlaces(bones.get('mandible'), 60)
    .filter(({ place }) => near(place) < 0.045)
    .map(({ place }) => ({ from: place, to: jaw(...place), slack: 0.01 }))
  const around = smoothWarp(apart([...larynx, ...throat, ...chin], 0.002), 0.001)
  const list = spreadPlaces(shape, 80).map(({ place }) => ({ from: place, to: around(...place) }))
  const { axes } = mainAxes(placesOf(shape.positions))
  const move = bestMove(list, { frame: axes, low: 0.84, high: 1 })
  return { ...move, carry: straight(move.matrix), middle: middleOf(list.map(({ to }) => to)) }
}
