// Fits the vessels and lymph nodes of the man that the woman's scan does not have.
//
// Every vessel goes with the move of what it lies on: of her whole body (body.js), or in the
// belly and the pelvis of her organs (tube-inside.js). Then, from the trunk outwards, each branch
// is laid with its root on the vessel it leaves, scanned or fitted, so that the tree stays closed.
// The middle line is moved, never the wall: tubes keep their round section.

import { bodyWarp, carryTube, readMan, readWoman, surfaces, withExtra } from './body.js'
import { readHers } from './check.js'
import { readStructures } from './bodies.js'
import { apart } from './match.js'
import {
  add,
  bestMove,
  between,
  middleOf,
  minus,
  movePlace,
  placesOf,
  times,
  withPositions,
} from './moves.js'
import { insideMoves, wantedIds } from './tube-inside.js'
import {
  alongPath,
  calmed,
  evenWay,
  keepOut,
  middleLine,
  piecesOf,
  touching,
  tubeUnder,
} from './tube-lines.js'
import { join } from 'node:path'

/** Thickness of her vessels as a share of his, and the half width up to which one is a tube. */
const THICKNESS = 0.93
const WIDEST = 0.009

/** Distance kept to bones and to the skin, metres. */
const FROM_BONE = 0.0002
const UNDER_SKIN = 0.0012

/** Vessels of the wall of the trunk and the armpit run around these organs, never through them. */
const AROUND_ORGANS =
  /intercostal|musculophrenic|internal-thoracic|lateral-thoracic|thoraco-acromial|axillary|phrenic|lumbar-(arteries|veins)/
const ORGANS = /^(liver|spleen|(superior|middle|inferior)-lobe-of-(left|right)-lung)$/

/** Parts that her own scanned vessels already hold. */
const LEFT_OUT = new Set(['bifurcation-of-pulmonary-trunk'])

/** Which move of the trunk a vessel or node takes; everything else goes with the body. */
const TOPICS = [
  ['stomach', /gastro-omental|gastric|pyloric/],
  ['upper', /gastroduodenal|pancrea|coeliac-node|splenic-node|cystic-node|hepatic-node/],
  ['colon', /colic-|appendic|mesenteric|ileocolic|caecal|sigmoid-nodes|pararectal/],
  ['kidney-left', /suprarenal-artery-left/],
  ['kidney-right', /suprarenal-artery-right/],
  [
    'pelvis',
    /iliac|sacral|gluteal|obturator|pudendal|epigastric|femoral|lacunar|inguinal|vesical|subaortic|saphenous|aortic-nodes|caval-nodes|lumbar-nodes/,
  ],
]
const topicOf = (id) =>
  /sigmoid-sinus|(superior|inferior)-epigastric/.test(id)
    ? 'body'
    : (TOPICS.find(([, test]) => test.test(id))?.[0] ?? 'body')

/** Vessels in the fat right under the skin, and the places where they dive to the deep ones. */
const SUPERFICIAL =
  /(great|small)-saphenous|superficial-epigastric|external-pudendal|cephalic|basilic|median-(cubital|antebrachial)|dorsal-venous|external-jugular|anterior-jugular|superficial-(inguinal|popliteal)|cubital-nodes|supratrochlear-nodes/
const DIVES = [
  ['great-saphenous-vein', 'femoral-vein'],
  ['small-saphenous-vein', 'popliteal-vein'],
  ['cephalic-vein', 'axillary-vein'],
  ['basilic-vein', 'axillary-vein'],
  ['basilic-vein', 'brachial-veins'],
  ['superficial-epigastric-artery', 'femoral-artery'],
  ['superficial-external-pudendal-artery', 'femoral-artery'],
  ['deep-external-pudendal-artery', 'femoral-artery'],
]
/** Over this way a vessel changes from under the skin to the depth, metres. */
const DIVE = { from: 0.012, to: 0.08 }

/** Vessels that run on from another one that is not their parent in the index. */
const RUNS_ON = [
  ['right-common-carotid-artery', 'brachiocephalic-trunk'],
  ['right-subclavian-artery', 'brachiocephalic-trunk'],
  ...['left', 'right'].flatMap((side) => [
    // The end of the iliac artery is laid where this one begins.
    [`femoral-artery-${side}`, null],
    [`femoral-vein-${side}`, `external-iliac-vein-${side}`],
    [`${side}-subclavian-vein`, `${side}-brachiocephalic-vein`],
    [`axillary-vein-${side}`, `${side}-subclavian-vein`],
    [`internal-jugular-vein-${side}`, `${side}-brachiocephalic-vein`],
    [`iliolumbar-vein-${side}`, `internal-iliac-vein-${side}`],
    [`sigmoid-sinus-${side}`, `internal-jugular-vein-${side}`],
  ]),
]

/** Vessels that also meet another one at their far end. */
const MEETS = [
  ['left-ascending-lumbar-vein', 'internal-iliac-vein-left'],
  ['right-ascending-lumbar-vein', 'common-iliac-vein-right'],
  ...['left', 'right'].flatMap((side) => [
    [`inferior-epigastric-artery-${side}`, `superior-epigastric-artery-${side}`],
    [`inferior-epigastric-vein-${side}`, `superior-epigastric-veins-${side}`],
    [`basilic-vein-${side}`, `dorsal-venous-network-of-hand-${side}`],
    [`superficial-palmar-arch-${side}`, `ulnar-artery-${side}`],
    [`deep-palmar-arch-${side}`, `ulnar-artery-${side}`],
  ]),
]

const upwards = ([, y]) => y
const downwards = ([, y]) => -y
const sideways =
  (sign) =>
  ([x]) =>
    x * sign

/**
 * Vessels that run straight on from the end of another, mostly where her scan stops: they are
 * laid from that end into their own way. `first` is smaller at the end where the blood comes from.
 */
const FROM_HERS = {
  'right-common-carotid-artery': { on: 'brachiocephalic-trunk', end: downwards, first: upwards },
  'left-common-carotid-artery': {
    on: 'left-common-carotid-artery',
    end: downwards,
    first: upwards,
  },
  'left-subclavian-artery': { on: 'left-subclavian-artery', end: downwards, first: sideways(1) },
  ...Object.fromEntries(
    ['left', 'right'].flatMap((side) => [
      [
        `common-iliac-artery-${side}`,
        { on: 'abdominal-aorta', end: upwards, first: downwards, steps: 5 },
      ],
      [
        `external-iliac-artery-${side}`,
        { on: `common-iliac-artery-${side}`, end: upwards, first: downwards, steps: 6 },
      ],
      [
        `internal-iliac-artery-${side}`,
        { on: `common-iliac-artery-${side}`, end: upwards, first: downwards, steps: 4 },
      ],
    ]),
  ),
  'external-iliac-vein-left': { on: 'common-iliac-vein-left', end: upwards, first: downwards },
  'external-iliac-vein-right': { on: 'common-iliac-vein-right', end: upwards, first: downwards },
}
/** Pieces of the two arteries her scan cuts short. woman/build.js decides whether to use them. */
const RESTS = ['left-common-carotid-artery', 'left-subclavian-artery']

const soft = (t) => {
  const s = Math.min(1, Math.max(0, t))
  return s * s * (3 - 2 * s)
}

/** The move under the skin: her skin's own far from the dives, that of the flesh at them. */
function superficialMove(his, flesh, cover) {
  const dives = ['left', 'right'].flatMap((side) =>
    DIVES.map(([branch, stem]) => {
      const [a, b] = [his.get(`${branch}-${side}`), his.get(`${stem}-${side}`)]
      return (a && b && touching(a, b)?.middle) ?? null
    }).filter(Boolean),
  )
  return (x, y, z) => {
    const near = Math.min(...dives.map((d) => Math.hypot(x - d[0], y - d[1], z - d[2])))
    const share = soft((near - DIVE.from) / (DIVE.to - DIVE.from))
    const deep = flesh(x, y, z)
    return share ? between(deep, cover(x, y, z), share) : deep
  }
}

/** The path of a vessel from the end of her scanned piece on, along its way in the flesh. */
export function pathFrom(end, places) {
  const last = places.length - 1
  const gaps = places.map((place) => Math.hypot(...minus(place, end)))
  const nearest = gaps.indexOf(Math.min(...gaps))
  // A short stretch is left free, or the vessel would kink where it meets its old way.
  const from = Math.min(last, nearest + Math.max(1, Math.round((last - nearest) * 0.25)))
  return [end, ...places.slice(from)]
}

/** Extra pairs that set the root of a branch on the wall of its stem. */
function rootPairs(before, stemBefore, stems, at) {
  const touch = touching(before, stemBefore, 0.0015) ?? touching(before, stemBefore, 0.004)
  if (!touch) return null
  const now = at(...touch.middle)
  const hit = surfaces(stems).nearest(now, 0.2)
  if (!hit) return null
  // In him the root also lies a little inside or outside the wall of the stem.
  const was = surfaces(new Map([['stem', stemBefore]])).nearest(touch.middle, 0.02)
  const depth = was ? was.distance : 0
  const target = hit.place.map((value, k) => value + hit.out[k] * depth)
  const shift = minus(target, now)
  const some = apart(
    [touch.middle, ...touch.places].map((from) => ({ from })),
    0.002,
  ).slice(0, 12)
  const pairs = some.map(({ from }) => ({ from, to: add(at(...from), shift) }))
  const far = Math.hypot(...shift)
  return { pairs, far, reach: Math.min(0.12, Math.max(0.012, far * 2.4)) }
}

/**
 * Sets a branch back on its stem where pushes out of bones or organs took it off, or where its
 * far end missed the vessel it meets; what lies further along the branch follows less and less.
 * @param {object} shape the branch in her
 * @param {object} before the same branch in him
 * @param {object} stemBefore the stem in him
 * @param {Map<string, object>} stems the stem in her, scanned and fitted
 */
export function rejoin(shape, before, stemBefore, stems, reach = 0.02) {
  const touch = touching(before, stemBefore, 0.0015) ?? touching(before, stemBefore, 0.004)
  if (!touch || !stems.size) return shape
  const keys = new Set(touch.places.map(String))
  const places = placesOf(shape.positions)
  const root = middleOf(places.filter((_, i) => keys.has(String(placeAt(before.positions, i)))))
  const hit = surfaces(stems).nearest(root, 0.08)
  const was = surfaces(new Map([['stem', stemBefore]])).nearest(touch.middle, 0.02)
  if (!hit) return shape
  const depth = was ? was.distance : 0
  const shift = minus(add(hit.place, times(hit.out, depth)), root)
  const far = Math.hypot(...shift)
  if (far < 0.0005) return shape
  const upTo = touch.spread + Math.max(reach, far * 4)
  const positions = places.flatMap((place) => {
    const share = soft(1 - Math.hypot(...minus(place, root)) / upTo)
    return add(place, times(shift, share))
  })
  return withPositions(shape, Float32Array.from(positions))
}
const placeAt = (list, i) => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]]

export async function fit({ raw, data, system = 'cardiovascular', log, only = null }) {
  const body = await bodyWarp({ raw, data, log })
  const cover = await bodyWarp({ raw, data, layer: 'cover', log })
  const inside = await insideMoves({ raw, data, body, log })
  const his = await readMan(data, system)
  const hers = await readWoman(data, system)
  const bones = await readMan(data, 'skeletal')
  const herBones = new Map([...(await readHers(data, 'skeletal'))].map(([id, s]) => [id, s.shape]))
  const organs = { his: new Map(), hers: new Map() }
  for (const each of ['visceral', 'lymphoid']) {
    for (const [id, shape] of await readMan(data, each))
      if (ORGANS.test(id)) organs.his.set(id, shape)
    for (const [id, shape] of await readWoman(data, each))
      if (ORGANS.test(id)) organs.hers.set(id, shape)
  }
  const obstacles = { his: surfaces(bones), hers: surfaces(herBones) }
  const withOrgans = {
    his: surfaces(new Map([...organs.his, ...bones])),
    hers: surfaces(new Map([...organs.hers, ...herBones])),
  }
  const structures = readStructures(join(data, 'structures.json'))
  const fleshOf = (topic) => (topic === 'body' ? body.at : inside.move(topic))
  const vessels = system === 'cardiovascular' ? his : await readMan(data, 'cardiovascular')
  const nearSkin = superficialMove(vessels, fleshOf('pelvis'), cover.at)
  const moveOf = (id) => (SUPERFICIAL.test(id) ? nearSkin : fleshOf(topicOf(id)))
  log('opened')

  const under = (shape) => tubeUnder(shape, body.toSkin, { gap: UNDER_SKIN, widest: WIDEST })
  // Two pushes from opposite sides would tear a thin end open, so each round is evened out.
  const free = (carried, before, around) => {
    let shape = carried
    for (let round = 0; round < 2; round += 1) {
      shape = keepOut(shape, {
        before,
        ...around,
        gap: FROM_BONE,
        tube: true,
        widest: WIDEST,
      })
      shape = under(shape)
      shape = calmed(shape, carried)
    }
    return shape
  }
  const wanted = new Set(wantedIds(data, system).filter((id) => !LEFT_OUT.has(id)))
  if (system === 'lymphoid') {
    return [...wanted].map((id) => {
      const shape = nodes(his.get(id), moveOf(id))
      const out = keepOut(shape, { before: his.get(id), ...obstacles, gap: FROM_BONE, tube: true })
      return { id, shape: body.underSkin(out, { gap: UNDER_SKIN }) }
    })
  }

  for (const id of RESTS) wanted.add(id)
  const stems = new Map(RUNS_ON)
  const stemOf = (id) => {
    if (stems.has(id)) return stems.get(id)
    for (let next = structures.get(id)?.parent; next; next = structures.get(next)?.parent) {
      if (his.has(next)) return next
    }
    return null
  }
  const done = new Map()
  const roots = []
  const inHer = (id) =>
    new Map(
      [
        ['scanned', hers.get(id)],
        ['fitted', done.get(id)],
      ].filter(([, shape]) => shape),
    )
  const make = (id) => {
    if (done.has(id) || !wanted.has(id)) return
    done.set(id, null)
    const before = his.get(id)
    const stem = stemOf(id)
    if (stem && stem !== id) make(stem)
    let at = moveOf(id)
    const rest = FROM_HERS[id]
    if (rest) {
      make(rest.on === id ? null : rest.on)
      const [end] = middleLine(hers.get(rest.on) ?? done.get(rest.on), {
        steps: 24,
        first: rest.end,
      })
      const line = middleLine(before, { steps: rest.steps ?? 16, first: rest.first })
      at = alongPath(
        line,
        pathFrom(
          end.place,
          line.map(({ place }) => at(...place)),
        ),
      )
    } else if (stem) {
      const target = inHer(stem)
      const root = target.size && rootPairs(before, his.get(stem), target, at)
      if (root) {
        at = withExtra(at, root.pairs, root.reach)
        roots.push({ id, stem, far: root.far })
      }
    }
    const carried = carryTube(before, at, { scale: THICKNESS, widest: WIDEST })
    const around = AROUND_ORGANS.test(id) ? withOrgans : obstacles
    let shape = free(evenWay(carried, before, at, { widest: WIDEST }), before, around)
    const others = MEETS.filter(([from]) => from === id).map(([, to]) => to)
    others.forEach(make)
    for (const other of [rest ? null : stem, ...others].filter(Boolean)) {
      shape = rejoin(shape, before, his.get(other), inHer(other))
    }
    // Between two toes the skin pushes from both sides: there the vessel is evened out more.
    for (const rounds of /digital/.test(id) ? [16, 16, 12] : [6, 4, 3]) {
      const moved = under(shape)
      if (moved !== shape) shape = calmed(moved, shape, rounds)
    }
    done.set(id, shape)
    if (done.size % 80 === 0) log(`${done.size} vessels`)
  }
  for (const id of wanted) if (!only || only.test(id)) make(id)

  const far = roots.filter((root) => root.far > 0.012).sort((a, b) => b.far - a.far)
  log(`${roots.length} branches set on their stems, ${far.length} moved more than 12 mm`)
  for (const root of far.slice(0, 25)) {
    log(`  ${root.id} on ${root.stem}: ${(root.far * 1000).toFixed(0)} mm`)
  }
  return [...done].filter(([, shape]) => shape).map(([id, shape]) => ({ id, shape }))
}

/** Lymph nodes: each one is shifted and turned in one piece, never bent. */
export function nodes(shape, at) {
  const positions = Float32Array.from(shape.positions)
  const normals = Float32Array.from(shape.normals)
  for (const piece of piecesOf(shape)) {
    const places = piece.map((v) => [...shape.positions.slice(v * 3, v * 3 + 3)])
    const pairs = places.map((from) => ({ from, to: at(...from) }))
    const { matrix } = bestMove(pairs, { low: 0.9, high: 1 })
    const middle = middleOf(places)
    const still = movePlace(matrix, [0, 0, 0])
    const size = Math.hypot(...minus(movePlace(matrix, [1, 0, 0]), still))
    piece.forEach((v, i) => {
      positions.set(movePlace(matrix, places[i]), v * 3)
      const way = [...shape.normals.slice(v * 3, v * 3 + 3)]
      normals.set(
        minus(movePlace(matrix, add(middle, way)), movePlace(matrix, middle)).map((k) => k / size),
        v * 3,
      )
    })
  }
  return { ...shape, positions, normals }
}
