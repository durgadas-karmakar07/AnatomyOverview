// Carries soft parts of the man into the woman's body.
//
// One smooth move of space for the whole body, tied to all her bones (scanned and fitted), her
// skin and her scanned lungs, heart, liver, spleen and larynx. It is the same for every part, so
// what touches in him still touches in her. Example, a whole system (fit/build.js calls it):
//
//   import { bodyWarp, readMan } from './body.js'
//   import { lacking } from './build.js'
//   export async function fit({ raw, data, log }) {
//     const [body, his] = [await bodyWarp({ raw, data, log }), await readMan(data, 'muscular')]
//     return lacking(data, 'muscular').map((id) => {
//       let shape = body.carry(his.get(id))
//       shape = body.outOfBones(shape, { allow: body.depthInHim(his.get(id)) })
//       return { id, shape: body.underSkin(shape, { gap: 0.002 }) }
//     })
//   }
//
// Shapes are in body space, metres, as readMan gives them. A new shape comes back with turned
// normals and the same indices, _DETAIL and _PATTERN; the old one is not changed.
//
// bodyWarp({ raw, data, layer, log }) -> body
//   layer 'flesh' (default): for muscles, tendons and all deep parts. Where her skin lies
//     farther from the bones than his, four fifths of the difference are taken as fat, left free.
//   layer 'cover': follows her skin itself. Only for what lies in the fat right under the skin
//     (great saphenous and cephalic vein, skin nerves, superficial nodes). The two layers part
//     by 1 to 5 mm on the limbs, up to 14 mm at the thigh and 20 mm under the breast, so do not
//     carry two parts that join in different layers; in hands, feet and head they are the same.
// body.carry(shape, { extra, reach, tube }) the shape in her body.
//   extra: [{ from: [x, y, z] on him, to: [x, y, z] on her }], at most 1,500 places that must be
//     met as well (the end of a vessel on her scanned aorta, a tendon on its bone); it fades out
//     over `reach` metres (default 0.04). Give parts that touch the same `extra`.
//   tube: true or { scale, widest } for vessels, nerves and thin tendons: moves the middle line and
//     keeps the round cross-section. `scale` of the thickness (default 1; about 0.9 suits her),
//     `widest` half width in metres above which a part is not a tube (default 0.006). Not for flat
//     sheets.
// body.at(x, y, z) where one place of his goes. body.swell(place) volume change there.
// body.toSkin(place), body.toHisSkin(place) metres to the skin: below 0 inside, above 0 outside.
// body.toBone(place, reach, wanted) nearest bone of hers: null, or { id, distance (below 0 inside
//   the bone), place, out }; `wanted(id)` can leave bones out.
// body.outOfBones(shape, { gap, allow, reach, rounds, wanted }) pushes what lies in a bone out of
//   it and takes the surroundings along, fading over `reach` (default 0.012). `gap`: distance to
//   keep. `allow`: depth in metres allowed per vertex; body.depthInHim(shape) gives how deep each
//   vertex lies in his bones, so that attachments stay in touch.
// body.underSkin(shape, { gap, reach, rounds }) the same for places outside her skin.
// pushSoftly(shape, pushAt, options) the same with any rule of your own.
// surfaces(Map id -> shape) -> { nearest(place, reach, wanted) }, for other obstacles, such as
//   her scanned organs.
// readWoman(data, system): her scanned parts by id. body.lying(system) or readHers(data, system):
//   everything already in her files: id -> { shape, origin }.
//
// Costs: opening about 2 s and 200 MB; carrying about 15 microseconds per vertex (a muscle 0.02 to
// 0.15 s, the muscular system 10 to 20 s), tubes ten times that. outOfBones with depthInHim
// 0.1 to 1 s per part, underSkin 0.1 to 0.4 s. The move itself is made once and kept in
// <raw>/build/fitted/body-<layer>.bin;
// after the skeleton or the skin was fitted again it is made anew by the first call, which takes
// about eight minutes. Better do that alone and in the background:
//   node pipeline/models/fit/body.js --raw <raw> --data <data repository> --layer <flesh | cover>
// (`--again` makes it anew even when nothing has changed).
//
// What it cannot do:
// - Her kidneys lie elsewhere than his and are not followed; liver, spleen and heart are only met
//   roughly. Whatever hangs on a scanned organ or vessel needs `extra` pairs.
// - His five lumbar vertebrae are spread over her six, so a nerve between two of them does not
//   leave exactly at her gap.
// - Around joints that are bent another way (shoulder, ankle, knee) space is squeezed or
//   stretched up to three times, in a few spots of the knee and under the collar bone a little
//   more (0.14 to 3.4 on 69 parts of each side, nowhere turned over). Look at parts there.
// - The inner edge of the knee is sharper than in him (sartorius, gracilis, adductor magnus).
// - Small steps are possible: up to 8 mm into a bone near hip, knee and calf; use outOfBones.
// - Nothing keeps two parts apart but that they were apart in him.
// - It knows nothing of the tongue, the palate and the inside of the mouth but teeth and bones.

import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { DoubleSide, Ray, Vector3 } from 'three'
import { bounds, joinShapes } from '../mesh.js'
import { readMan, readSkin } from './bodies.js'
import { readHers, signedDistance } from './check.js'
import { surfaceTree } from './joints.js'
import { apart } from './match.js'
import {
  add,
  bestMove,
  cross,
  dot,
  middleOf,
  minus,
  movePlace,
  placesOf,
  times,
  unit,
  withPositions,
} from './moves.js'
import { readPairs } from './pairs.js'
import { readBones } from './skeleton.js'
import { warpNumbers, warpOf } from './warp.js'

export { readMan, readWoman } from './bodies.js'
export { readHers } from './check.js'

// ---------------------------------------------------------------- pairs of both bodies

/** Raise this when the way the patches are made changes, so that kept ones are made again. */
const VERSION = 4
const LAYERS = ['flesh', 'cover']

/** Finest distance between two places that are kept, in metres. */
const FINEST = 0.0025
/** Which pair stays when two of different kinds stand in each other's way, first wins. */
const RANK = { bone: 0, organ: 1, skin: 2 }
/** Small bones on which soft parts depend; the surface of their larger neighbour gives way. */
const LEADERS = ['patella', 'thyroid-cartilage', 'cricoid-cartilage', 'arytenoid', 'corniculate']
const FOLLOWER = /meniscus/

/** How much a pair counts against another one: the lower, the more. */
function rankOf({ kind, part }) {
  const lead = LEADERS.findIndex((name) => part.startsWith(name))
  if (lead >= 0) return lead - LEADERS.length
  return FOLLOWER.test(part) ? RANK.bone + 0.5 : RANK[kind]
}
/** How roughly each kind is met, as a share of the distance between its places. */
const SLACK = { bone: 0.08, organ: 0.5, skin: 0.5 }

/**
 * How much deeper than her skin the flesh ends. Where her skin lies farther from the bones than
 * his, most of the difference is taken as fat, not as thicker muscles.
 * @param {number} his distance of a place of the skin to the nearest bone in him
 * @param {number} hers the same in her
 */
export function fatUnder(his, hers) {
  return Math.min(0.045, Math.max(0, hers - his * 0.95 - 0.001) * 0.8)
}

/** Evens out one number per point along the edges of a mesh. */
export function evenOut(values, indices, rounds) {
  let now = Float64Array.from(values)
  for (let round = 0; round < rounds; round += 1) {
    const sum = new Float64Array(now.length)
    const count = new Float64Array(now.length)
    for (let i = 0; i < indices.length; i += 3) {
      for (let k = 0; k < 3; k += 1) {
        const [a, b] = [indices[i + k], indices[i + ((k + 1) % 3)]]
        sum[a] += now[b]
        sum[b] += now[a]
        count[a] += 1
        count[b] += 1
      }
    }
    now = now.map((value, i) => (count[i] ? (value + sum[i] / count[i]) / 2 : value))
  }
  return now
}

/**
 * Leaves out pairs that a smooth move cannot follow together: near a joint that is bent another
 * way in her, two surfaces slide along each other or trade places. Of two kinds the lesser one
 * goes, of one kind both go, so that a joint keeps an even belt without pairs.
 * @param {{ from: number[], to: number[], kind: string, part: string }[]} pairs
 * @param {number} [reach] how far apart places are still compared
 */
export function withoutClashes(pairs, reach = 0.018) {
  const cells = new Map()
  const cellOf = ({ from }) => from.map((value) => Math.floor(value / reach))
  pairs.forEach((pair, i) => {
    const key = cellOf(pair).join()
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(i)
  })
  const gone = new Uint8Array(pairs.length)
  pairs.forEach((pair, i) => {
    const [x, y, z] = cellOf(pair)
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          for (const j of cells.get(`${x + dx},${y + dy},${z + dz}`) ?? []) {
            if (j <= i || !clash(pair, pairs[j], reach)) continue
            const lesser = rankOf(pair) - rankOf(pairs[j])
            if (lesser >= 0) gone[i] = 1
            if (lesser <= 0) gone[j] = 1
          }
        }
      }
    }
  })
  return pairs.filter((_, i) => !gone[i])
}

/** A small difference between two pairs that does no harm, in metres. */
const HARMLESS = 0.001

function clash(a, b, reach) {
  if (a.part === b.part && a.kind !== 'skin') return false
  const before = minus(b.from, a.from)
  const far = Math.hypot(...before)
  if (far >= reach || far === 0) return false
  const after = minus(b.to, a.to)
  const along = dot(before, after) / far
  if (along < far * 0.25 - HARMLESS) return true
  // Skin may move far away from skin: her arms stand away from the chest.
  if (a.kind === 'skin' && b.kind === 'skin') return false
  return Math.hypot(...minus(after, before)) > far * 0.95 + HARMLESS
}

/**
 * His five lumbar vertebrae spread over her six. A place on one of his goes between the places
 * it would have on two neighbours of hers.
 */
function lumbarPairs(his, kept) {
  const name = (k) => `vertebra-l${k}`
  const middles = new Map(
    [1, 2, 3, 4, 5].map((k) => [k, middleOf(placesOf(his.get(name(k)).positions))]),
  )
  const moves = [1, 2, 3, 4, 5, 6].map((k) => {
    const { form, positions } = kept.get(name(k))
    const from = placesOf(his.get(form).positions, 5)
    const to = placesOf(positions, 5)
    const { matrix } = bestMove(from.map((place, i) => ({ from: place, to: to[i] })))
    const middle = middles.get(Number(form.at(-1)))
    return (offset) => movePlace(matrix, add(middle, offset))
  })
  return [1, 2, 3, 4, 5].flatMap((k) => {
    const at = ((k - 1) * 5) / 4
    const low = Math.min(4, Math.floor(at))
    return placesOf(his.get(name(k)).positions).map((from) => {
      const offset = minus(from, middles.get(k))
      const [a, b] = [moves[low](offset), moves[low + 1](offset)]
      return {
        from,
        to: add(times(a, 1 - at + low), times(b, at - low)),
        kind: 'bone',
        part: name(k),
      }
    })
  })
}

/** Rounds of evening the depth of the fat: enough that no edge shows where a bone comes near. */
const EVEN_FAT = 40

/** Everything that ties his body to hers, thinned out, most important first. */
export async function gatherPairs({ raw, data, layer = 'flesh' }) {
  const his = await readMan(data, 'skeletal')
  const kept = readBones(raw, his)
  const pairs = []
  for (const [id, { form, positions }] of kept) {
    if (/^vertebra-l\d$/.test(id)) continue
    const from = placesOf(his.get(form).positions)
    from.forEach((place, i) => {
      const to = [...positions.subarray(i * 3, i * 3 + 3)]
      pairs.push({ from: place, to, kind: 'bone', part: id })
    })
  }
  pairs.push(...lumbarPairs(his, kept))
  for (const [part, { kind, pairs: list }] of readPairs(raw)) {
    // The discs between the lumbar vertebrae follow those.
    if (/^intervertebral-disc-l[1-4]/.test(part)) continue
    // Her kidneys lie so much deeper against the ribs that following them would fold space.
    if (/^kidney/.test(part)) continue
    const soft = kind === 'organ' || kind === 'eye'
    for (const { from, to } of list) pairs.push({ from, to, kind: soft ? 'organ' : 'bone', part })
  }

  const skin = readSkin(raw)
  const [mouth, sex] = [skin.mask('inside-mouth'), skin.mask('genitals')]
  const hers = await readHers(data, 'skeletal')
  const bare = (shape) => ({ ...shape, detail: null, pattern: null })
  const depths = [
    [his.values(), skin.from],
    [[...hers.values()].map(({ shape }) => shape), skin.to],
  ].map(([shapes, points]) => {
    const tree = surfaceTree(joinShapes([...shapes].map(bare)))
    const probe = new Vector3()
    return placesOf(points).map((p) => tree.closestPointToPoint(probe.fromArray(p)).distance)
  })
  const fat = evenOut(
    depths[0].map((depth, i) => (layer === 'flesh' ? fatUnder(depth, depths[1][i]) : 0)),
    skin.indices,
    EVEN_FAT,
  )
  const inwards = placeNormals(skin.to, skin.indices)
  placesOf(skin.from).forEach((from, i) => {
    if (mouth[i] > 0.3 || sex[i] > 0.5) return
    const at = [...skin.to.subarray(i * 3, i * 3 + 3)]
    const to = minus(at, times([...inwards.subarray(i * 3, i * 3 + 3)], fat[i]))
    pairs.push({ from, to, kind: 'skin', part: 'skin' })
  })
  return withoutClashes(apart(pairs, FINEST))
}

/** The outward direction at every point of a mesh. */
function placeNormals(positions, indices) {
  const normals = new Float64Array(positions.length)
  const at = (v) => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]]
    const [a, b, c] = corners.map(at)
    const face = cross(minus(b, a), minus(c, a))
    for (const v of corners) for (let k = 0; k < 3; k += 1) normals[v * 3 + k] += face[k]
  }
  for (let i = 0; i < normals.length; i += 3) {
    normals.set(unit([normals[i], normals[i + 1], normals[i + 2]]), i)
  }
  return normals
}

// ---------------------------------------------------------------- one warp out of many patches

/** Side of the largest patch, in metres. */
const LARGEST = 0.12
const SMALLEST = 0.03
/** How far a patch reaches over its own box, as a share of half its side. */
const OVERLAP = 1.4
/** Distances between places from which a patch picks the finest it can afford. */
const GAPS = [FINEST, 0.0036, 0.005, 0.007, 0.01, 0.014, 0.02, 0.028, 0.04, 0.057, 0.08]
/** Most pairs inside a patch, and the distance between them at which it need not be split. */
const MOST = 450
const GOOD = 0.0055
/** Places farther from any pair than this are not looked after. */
const MARGIN = 0.035
const FAR = 0.45

/** How far a place lies outside a box. */
function beyond(place, middle, half) {
  const x = Math.max(0, Math.abs(place[0] - middle[0]) - half)
  const y = Math.max(0, Math.abs(place[1] - middle[1]) - half)
  const z = Math.max(0, Math.abs(place[2] - middle[2]) - half)
  return Math.sqrt(x * x + y * y + z * z)
}

/** Up to which distance from a patch its places stand as close as each of the GAPS. */
const RINGS = GAPS.map((_, l) => (l === GAPS.length - 1 ? FAR : GAPS[l + 1] * 1.7))

/**
 * Cuts the space around the pairs into boxes and chooses the pairs of each: close together in
 * and around the box, wider apart the farther away.
 * @returns {{ middle: number[], half: number, pairs: { pair: object, slack: number }[] }[]}
 */
export function planPatches(
  pairs,
  { largest = LARGEST, smallest = SMALLEST, most = MOST, good = GOOD } = {},
) {
  // Each list is taken from the one before, so places of two lists never come too close.
  const lists = [pairs]
  for (const gap of GAPS.slice(1)) lists.push(apart(lists.at(-1), gap))
  const patches = []
  const visit = (middle, half, near) => {
    const wide = half * OVERLAP
    const reach = near.map((list, level) => {
      const limit = Math.max(MARGIN, RINGS[level] + wide - half)
      return list.filter(({ from }) => beyond(from, middle, half) < limit)
    })
    if (!reach[0].some(({ from }) => beyond(from, middle, half) < MARGIN)) return
    const inside = (list) => list.filter(({ from }) => beyond(from, middle, wide) === 0).length
    let level = reach.findIndex((list) => inside(list) <= most)
    if (level < 0) level = GAPS.length - 1
    if (GAPS[level] > good && half * 2 > smallest * 1.01) {
      for (let k = 0; k < 8; k += 1) {
        const next = middle.map((value, axis) => value + ((k >> axis) & 1 ? half : -half) / 2)
        visit(next, half / 2, reach)
      }
      return
    }
    const chosen = []
    for (let l = level; l < GAPS.length; l += 1) {
      // The ring in which places may stand this far apart.
      const from = l === level ? -1 : RINGS[l - 1]
      for (const pair of reach[l]) {
        const far = beyond(pair.from, middle, wide)
        if (far > from && far <= RINGS[l])
          chosen.push({ pair, slack: GAPS[level] * SLACK[pair.kind] })
      }
    }
    patches.push({ middle, half, pairs: chosen })
  }
  const { min, max } = bounds(pairs.flatMap(({ from }) => from))
  const steps = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k] + 2 * MARGIN) / largest))
  const start = [0, 1, 2].map((k) => (min[k] + max[k] - steps[k] * largest) / 2)
  for (let x = 0; x < steps[0]; x += 1) {
    for (let y = 0; y < steps[1]; y += 1) {
      for (let z = 0; z < steps[2]; z += 1) {
        const middle = [x, y, z].map((n, k) => start[k] + (n + 0.5) * largest)
        visit(middle, largest / 2, lists)
      }
    }
  }
  return patches
}

/**
 * The warp that patches make together. Where they overlap one fades into the next, so the
 * whole is one smooth move of space, the same for every part that is carried.
 * @param {{ middle: number[], half: number, warp: Function }[]} patches
 */
export function joinPatches(patches) {
  const side = 0.04
  const cells = new Map()
  const all = patches.map(({ middle, half, warp }) => ({ middle, wide: half * OVERLAP, warp }))
  for (const patch of all) {
    const [low, high] = [-1, 1].map((s) =>
      patch.middle.map((value) => Math.floor((value + s * patch.wide) / side)),
    )
    for (let x = low[0]; x <= high[0]; x += 1) {
      for (let y = low[1]; y <= high[1]; y += 1) {
        for (let z = low[2]; z <= high[2]; z += 1) {
          const key = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512
          if (!cells.has(key)) cells.set(key, [])
          cells.get(key).push(patch)
        }
      }
    }
  }
  return (x, y, z) => {
    const key =
      (Math.floor(x / side) + 512) * 1048576 +
      (Math.floor(y / side) + 512) * 1024 +
      Math.floor(z / side) +
      512
    const out = [0, 0, 0]
    let total = 0
    for (const { middle, wide, warp } of cells.get(key) ?? []) {
      const a = 1 - ((x - middle[0]) / wide) ** 2
      const b = 1 - ((y - middle[1]) / wide) ** 2
      const c = 1 - ((z - middle[2]) / wide) ** 2
      if (a <= 0 || b <= 0 || c <= 0) continue
      const share = (a * b * c) ** 2
      const to = warp(x, y, z)
      total += share
      for (let k = 0; k < 3; k += 1) out[k] += to[k] * share
    }
    if (total) return out.map((value) => value / total)
    // Away from everything: the patch that is nearest.
    let best = null
    let least = Infinity
    for (const patch of all) {
      const far = beyond([x, y, z], patch.middle, patch.wide)
      if (far < least) [best, least] = [patch, far]
    }
    return best.warp(x, y, z)
  }
}

// ---------------------------------------------------------------- the kept patches

const fileOf = (raw, layer) => join(raw, `build/fitted/body-${layer}.bin`)

/** A mark of all files the patches come from: when one is written again, it changes. */
function markOf(raw) {
  const mark = createHash('sha1').update(String(VERSION))
  const files = [
    'fitted/bones.bin',
    'fitted/scan-pairs.json',
    'skin/fit-man.json',
    'skin/fit-woman.json',
  ]
  for (const file of files) {
    const { size, mtimeMs } = statSync(join(raw, 'build', file))
    mark.update(`${file} ${size} ${Math.round(mtimeMs)};`)
  }
  return mark.digest('hex')
}

const WORKERS = 4

/** Solves the patches of a plan that are named by number, in some threads side by side. */
async function solvePatches(plan, which) {
  const done = new Map()
  let next = 0
  const one = () =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { bodyPatches: true } })
      const give = () => {
        if (next >= which.length) {
          worker.terminate()
          resolve()
          return
        }
        const at = which[next]
        next += 1
        const pairs = plan[at].pairs.map(({ pair: { from, to, loose = 1 }, slack }) => ({
          from,
          to,
          slack: slack * loose,
        }))
        worker.postMessage({ at, pairs })
      }
      worker.on('error', reject)
      worker.on('message', ({ at, numbers }) => {
        done.set(at, numbers)
        give()
      })
      give()
    })
  await Promise.all(Array.from({ length: Math.min(WORKERS, which.length) }, one))
  return done
}

if (!isMainThread && workerData?.bodyPatches) {
  parentPort.on('message', ({ at, pairs }) => {
    const { middle, plain, flat } = warpNumbers(pairs)
    parentPort.postMessage({ at, numbers: { middle, plain, flat: Float32Array.from(flat) } })
  })
}

/** Swelling of space that is taken as harmless, and how often folds are looked for. */
const CALM = [0.33, 3]
const EASINGS = 7
/** How much more loosely the pairs near a fold are met after each look. */
const LOOSER = { bone: 2.7, organ: 6, skin: 6 }
/** Pairs this near to a fold are met more loosely, metres. */
const AROUND = 0.018

/** Places all over the inside of a closed surface. */
function placesInside(shape, gap) {
  const { min, max } = bounds(shape.positions)
  const side = signedDistance(shape)
  const places = []
  for (let x = min[0]; x < max[0]; x += gap) {
    for (let y = min[1]; y < max[1]; y += gap) {
      for (let z = min[2]; z < max[2]; z += gap) {
        if (side([x, y, z]) < 0) places.push([x, y, z])
      }
    }
  }
  return places
}

/** Lets go a little of the pairs around folds, then solves the patches that hold them again. */
async function easeFolds({ raw, plan, solved, log }) {
  const { from: positions, indices } = readSkin(raw)
  let places = placesInside({ positions, indices }, 0.01)
  log(`${places.length} places inside him to look at`)
  for (let round = 0; ; round += 1) {
    const warp = joinPatches(
      plan.map(({ middle, half }, i) => ({ middle, half, warp: warpOf(solved.get(i)) })),
    )
    const folds = places.filter((place) => {
      const swell = swellAt(warp, place)
      return swell < CALM[0] || swell > CALM[1]
    })
    log(`${folds.length} places squeezed, folded or blown up`)
    if (round === EASINGS || !folds.length) return
    const near = gridOf(folds, AROUND)
    const touched = new Set()
    for (const { pairs } of plan) {
      for (const { pair } of pairs) {
        if (touched.has(pair)) continue
        near(pair.from, () => touched.add(pair))
      }
    }
    for (const pair of touched) pair.loose = Math.min(2000, (pair.loose ?? 1) * LOOSER[pair.kind])
    const again = plan.flatMap(({ pairs }, i) =>
      pairs.some(({ pair }) => touched.has(pair)) ? [i] : [],
    )
    // Far patches hold a few of these pairs too, but those hardly matter there.
    const mine = again.filter((i) =>
      folds.some((place) => beyond(place, plan[i].middle, plan[i].half * OVERLAP) < AROUND),
    )
    for (const [i, numbers] of await solvePatches(plan, mine)) solved.set(i, numbers)
    log(`${touched.size} pairs loosened, ${mine.length} patches solved again`)
    places = places.filter((place) =>
      mine.some((i) => beyond(place, plan[i].middle, plan[i].half * OVERLAP) === 0),
    )
  }
}

async function makePatches({ raw, data, layer, log }) {
  const pairs = await gatherPairs({ raw, data, layer })
  const plan = planPatches(pairs)
  const sizes = plan.map((patch) => patch.pairs.length)
  log(
    `${layer}: ${pairs.length} pairs, ${plan.length} patches of up to ${Math.max(...sizes)} pairs`,
  )
  const solved = await solvePatches(
    plan,
    plan.map((_, i) => i),
  )
  log('solved')
  await easeFolds({ raw, plan, solved, log })
  const list = plan.map(({ middle, half }, i) => ({
    middle,
    half,
    centre: solved.get(i).middle,
    plain: solved.get(i).plain,
    count: solved.get(i).flat.length,
  }))
  const head = Buffer.from(JSON.stringify({ mark: markOf(raw), patches: list }))
  const size = Buffer.alloc(8)
  const room = Math.ceil((head.length + 8) / 8) * 8 - 8
  size.writeUInt32LE(room)
  const parts = [size, Buffer.concat([head, Buffer.alloc(room - head.length, ' ')])]
  for (const { flat } of plan.map((_, i) => solved.get(i)))
    parts.push(Buffer.from(flat.buffer, flat.byteOffset, flat.byteLength))
  // Written next to it first: others may be reading.
  const fresh = `${fileOf(raw, layer)}.${process.pid}`
  writeFileSync(fresh, Buffer.concat(parts))
  renameSync(fresh, fileOf(raw, layer))
}

function readPatches(raw, layer) {
  const file = fileOf(raw, layer)
  if (!existsSync(file)) return null
  const bytes = readFileSync(file)
  const room = bytes.readUInt32LE(0)
  const { mark, patches } = JSON.parse(bytes.toString('utf8', 8, 8 + room))
  if (mark !== markOf(raw)) return null
  const first = bytes.byteOffset + 8 + room
  const all = new Float32Array(bytes.buffer.slice(first, bytes.byteOffset + bytes.length))
  let at = 0
  return patches.map(({ middle, half, centre, plain, count }) => {
    const flat = all.subarray(at, at + count)
    at += count
    return { middle, half, warp: warpOf({ middle: centre, plain, flat }) }
  })
}

// ---------------------------------------------------------------- moving shapes

/** The local change of a warp at a place: three rows, d(new place) / d(old place). */
export function changeAt(warp, [x, y, z], step = 0.0005) {
  const columns = [
    [step, 0, 0],
    [0, step, 0],
    [0, 0, step],
  ].map(([dx, dy, dz]) =>
    times(minus(warp(x + dx, y + dy, z + dz), warp(x - dx, y - dy, z - dz)), 0.5 / step),
  )
  return [0, 1, 2].map((row) => columns.map((column) => column[row]))
}

/** How much space swells at a place: 1 keeps its volume, below 0 it is turned inside out. */
export const swellAt = (warp, place, step) => {
  const [a, b, c] = changeAt(warp, place, step)
  return dot(a, cross(b, c))
}

/** The turn in a local change, without its stretch. */
export function turnOf(change) {
  let now = change
  for (let round = 0; round < 12; round += 1) {
    const [a, b, c] = now
    const volume = dot(a, cross(b, c))
    if (!(volume > 1e-6)) break
    // The mean of a matrix and its turned inverse comes closer to a pure turn each time.
    const other = [cross(b, c), cross(c, a), cross(a, b)].map((row) => times(row, 1 / volume))
    now = now.map((row, i) => times(add(row, other[i]), 0.5))
  }
  return now
}

const turned = (rows, v) => rows.map((row) => dot(row, v))

/** 1 at the middle, 0 from the edge on, without a kink. */
const fade = (t) => (t >= 1 ? 0 : (1 - t) ** 3 * (3 * t + 1))

/**
 * A correction that meets some more pairs and fades out around them.
 * @param {Function} warp
 * @param {{ from: number[], to: number[] }[]} extra places on him and where they must be on her
 * @param {number} reach how far from a pair it still acts, metres
 */
export function withExtra(warp, extra, reach = 0.04) {
  if (!extra?.length) return warp
  const pairs = apart(extra, Math.max(0.0005, reach / 25))
  if (pairs.length > 1500) throw new Error('at most 1,500 extra pairs')
  const wanted = pairs.map(({ from, to }) => minus(to, warp(...from)))
  const pulls = wanted.map((each) => [...each])
  const near = pairs.map(({ from }) =>
    pairs.map(({ from: other }) => fade(Math.hypot(...minus(from, other)) / reach)),
  )
  // Gauss-Seidel: the pulls next to a pair already do a part of its work.
  for (let round = 0; round < 60; round += 1) {
    for (let i = 0; i < pairs.length; i += 1) {
      const rest = [...wanted[i]]
      for (let j = 0; j < pairs.length; j += 1) {
        if (j === i || !near[i][j]) continue
        for (let k = 0; k < 3; k += 1) rest[k] -= near[i][j] * pulls[j][k]
      }
      pulls[i] = times(rest, 1 / 1.02)
    }
  }
  return (x, y, z) => {
    const to = warp(x, y, z)
    pairs.forEach(({ from }, i) => {
      const share = fade(Math.hypot(x - from[0], y - from[1], z - from[2]) / reach)
      if (share) for (let k = 0; k < 3; k += 1) to[k] += pulls[i][k] * share
    })
    return to
  }
}

/** Looks up the places of a list that lie within `reach` of a place. */
function gridOf(places, reach) {
  const cells = new Map()
  const keyOf = (x, y, z) => (x + 4096) * 67108864 + (y + 4096) * 8192 + z + 4096
  places.forEach((place, i) => {
    const key = keyOf(...place.map((value) => Math.floor(value / reach)))
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(i)
  })
  return (place, use) => {
    const [x, y, z] = place.map((value) => Math.floor(value / reach))
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          for (const i of cells.get(keyOf(x + dx, y + dy, z + dz)) ?? []) {
            const far = Math.hypot(...minus(places[i], place))
            if (far < reach) use(i, far)
          }
        }
      }
    }
  }
}

/**
 * Pushes the vertices of a shape where `pushAt` wants them and takes what lies around along,
 * less and less up to `reach`. Both faces of a thin sheet move together.
 * @param {object} shape
 * @param {(place: number[], vertex: number) => number[] | null} pushAt the way a vertex must go
 * @param {{ reach?: number, rounds?: number }} [options]
 */
export function pushSoftly(shape, pushAt, { reach = 0.012, rounds = 4 } = {}) {
  const positions = Float32Array.from(shape.positions)
  let moved = false
  // Only what moved in one round can need a push in the next.
  let open = new Uint8Array(positions.length / 3).fill(1)
  for (let round = 0; round < rounds; round += 1) {
    const places = placesOf(positions)
    const pushes = []
    places.forEach((place, i) => {
      const push = open[i] && pushAt(place, i)
      if (push) pushes.push({ from: place, push, size: Math.hypot(...push) })
    })
    if (!pushes.length) break
    moved = true
    open = new Uint8Array(open.length)
    // The strongest pushes stand for those next to them.
    pushes.sort((a, b) => b.size - a.size)
    const some = apart(pushes, reach / 8)
    const near = gridOf(
      some.map(({ from }) => from),
      reach,
    )
    places.forEach((place, i) => {
      const sum = [0, 0, 0]
      let total = 0
      let most = 0
      near(place, (j, far) => {
        const share = fade(far / reach)
        // Near pushes speak louder, or a deep one would be lost among many small ones.
        const weight = share * share
        for (let k = 0; k < 3; k += 1) sum[k] += some[j].push[k] * weight
        total += weight
        most = Math.max(most, share)
      })
      if (!total) return
      open[i] = 1
      positions.set(add(place, times(sum, most / total)), i * 3)
    })
  }
  return moved ? withPositions(shape, positions) : shape
}

/**
 * The middle line of thin tubes, found for every vertex: the middle of the tube beside it and
 * the tube's half width there.
 * @returns {{ middles: number[][], widths: Float64Array }}
 */
export function tubeMiddles(shape, widest = 0.006) {
  const tree = surfaceTree(shape)
  const places = placesOf(shape.positions)
  const normals = placesOf(shape.normals)
  const probe = new Vector3()
  const way = new Vector3()
  const widths = new Float64Array(places.length)
  const middles = places.map((place, i) => {
    const inwards = times(normals[i], -1)
    probe.fromArray(add(place, times(inwards, 0.00002)))
    way.fromArray(inwards)
    const hit = tree.raycastFirst(new Ray(probe, way), DoubleSide)
    const half = hit && Number.isFinite(hit.distance) ? hit.distance / 2 : widest
    widths[i] = Math.min(half, widest)
    return add(place, times(inwards, widths[i]))
  })
  // A single ray misses the middle; the mean over the ring of vertices around the tube is it.
  const evenWidths = evenOut(widths, shape.indices, 6)
  const ring = Float64Array.from({ length: places.length * 3 })
  const near = gridOf(middles, widest * 1.5)
  middles.forEach((middle, i) => {
    const reach = Math.max(0.0004, evenWidths[i] * 1.5)
    const sum = [0, 0, 0]
    let total = 0
    near(middle, (j, far) => {
      const share = fade(far / reach)
      for (let k = 0; k < 3; k += 1) sum[k] += middles[j][k] * share
      total += share
    })
    ring.set(total ? times(sum, 1 / total) : middle, i * 3)
  })
  const even = [0, 1, 2].map((k) =>
    evenOut(
      places.map((_, i) => ring[i * 3 + k]),
      shape.indices,
      3,
    ),
  )
  return { middles: places.map((_, i) => even.map((list) => list[i])), widths: evenWidths }
}

/**
 * Carries thin tubes (vessels, nerves, tendons) without squeezing them: the middle line follows
 * the warp, the cross-section only turns with it and gets one scale.
 * @param {object} shape
 * @param {Function} warp
 * @param {{ scale?: number, widest?: number }} [options] `scale` of the thickness; `widest` half
 *   width in metres from which a part is no longer thin and simply follows the warp (it starts
 *   to fade in at two thirds of that)
 */
export function carryTube(shape, warp, { scale = 1, widest = 0.006 } = {}) {
  const { middles, widths } = tubeMiddles(shape, widest)
  const positions = new Float32Array(shape.positions.length)
  placesOf(shape.positions).forEach((place, i) => {
    const thin = Math.min(1, Math.max(0, (widest - widths[i]) / (widest / 3)))
    const plain = thin < 1 ? warp(...place) : null
    if (!thin) {
      positions.set(plain, i * 3)
      return
    }
    const middle = middles[i]
    const turn = turnOf(changeAt(warp, middle, Math.max(0.0005, widths[i])))
    const to = add(warp(...middle), times(turned(turn, minus(place, middle)), scale))
    positions.set(plain ? add(times(plain, 1 - thin), times(to, thin)) : to, i * 3)
  })
  return withPositions(shape, positions)
}

/** A shape carried through a warp, with its shading, painted detail and pattern. */
export function carryShape(shape, warp) {
  const positions = new Float32Array(shape.positions.length)
  placesOf(shape.positions).forEach((place, i) => positions.set(warp(...place), i * 3))
  return withPositions(shape, positions)
}

// ---------------------------------------------------------------- what lies in a body

/**
 * Distance and side to many closed surfaces.
 * @param {Map<string, object>} shapes by id
 * @returns {{ nearest: Function, ids: string[] }} `nearest(place, reach, wanted, around)` → null when
 *   nothing lies within `reach`, else { id, distance, place, out }: distance below 0 inside,
 *   the nearest place on the surface and the way out of it. `around`: only surfaces whose box is
 *   this near are looked at (0: those that can hold the place inside), which is much faster
 */
export function surfaces(shapes) {
  const list = [...shapes].map(([id, shape]) => ({ id, shape, ...bounds(shape.positions) }))
  const probe = new Vector3()
  return {
    ids: list.map(({ id }) => id),
    nearest(place, reach = 0.03, wanted = () => true, around = reach) {
      let best = null
      for (const each of list) {
        const limit = Math.min(around, best ? Math.max(best.distance, 0) : reach)
        const apartBy = place.map((v, k) => Math.max(0, each.min[k] - v, v - each.max[k]))
        const inBox = !apartBy.some(Boolean)
        if (Math.hypot(...apartBy) > limit || !wanted(each.id)) continue
        each.tree ??= surfaceTree(each.shape)
        each.side ??= signedDistance(each.shape)
        const hit = each.tree.closestPointToPoint(probe.fromArray(place), {}, 0, reach)
        if (!hit) continue
        const inside = inBox && each.side(place) < 0
        const distance = inside ? -hit.distance : hit.distance
        if (best && distance >= best.distance) continue
        const at = hit.point.toArray()
        const way = inside ? minus(at, place) : minus(place, at)
        best = { id: each.id, distance, place: at, out: unit(way) }
      }
      return best
    },
  }
}

/** How deep inside a bone a place can lie and still be found, metres. */
const DEEPEST = 0.03

/**
 * The warp and all helpers; see the top of the file.
 * @param {{ raw: string, data: string, layer?: 'flesh' | 'cover', again?: boolean, log?: Function }}
 *   options `again` makes the kept patches anew even when nothing has changed
 */
export async function bodyWarp({ raw, data, layer = 'flesh', again = false, log = () => {} }) {
  if (!LAYERS.includes(layer)) throw new Error(`layer must be one of ${LAYERS.join(', ')}`)
  let patches = again ? null : readPatches(raw, layer)
  if (!patches) {
    log(`${layer}: the patches are made anew, this takes about eight minutes`)
    await makePatches({ raw, data, layer, log })
    patches = readPatches(raw, layer)
  }
  const at = joinPatches(patches)

  // Skin and bones are only read when somebody asks for them.
  const skin = readSkin(raw)
  const mouth = skin.mask('inside-mouth')
  const indices = skin.indices.filter((_, i) => {
    const first = i - (i % 3)
    return [0, 1, 2].every((k) => mouth[skin.indices[first + k]] < 0.5)
  })
  const cover = (positions) => {
    let known = null
    return () => (known ??= surfaces(new Map([['skin', { positions, indices }]])))
  }
  const [hisSkin, herSkin] = [cover(skin.from), cover(skin.to)]
  const [his, hers] = [await readMan(data, 'skeletal'), await readHers(data, 'skeletal')]
  const hisBones = surfaces(his)
  const bones = surfaces(new Map([...hers].map(([id, { shape }]) => [id, shape])))
  const distance =
    (surface) =>
    (place, reach = Infinity) =>
      surface().nearest(place, reach)?.distance ?? Infinity

  return {
    at,
    swell: (place) => swellAt(at, place),
    carry(shape, { extra = null, reach = 0.04, tube = false } = {}) {
      const warp = withExtra(at, extra, reach)
      return tube ? carryTube(shape, warp, tube === true ? {} : tube) : carryShape(shape, warp)
    },
    toSkin: distance(herSkin),
    toHisSkin: distance(hisSkin),
    toBone: (place, reach, wanted) => bones.nearest(place, reach, wanted),
    depthInHim: (shape) =>
      Float32Array.from(placesOf(shape.positions), (place) =>
        Math.max(0, -(hisBones.nearest(place, DEEPEST, undefined, 0)?.distance ?? 0)),
      ),
    outOfBones(shape, { gap = 0, allow = null, reach, rounds, wanted } = {}) {
      const push = (place, i) => {
        const hit = bones.nearest(place, Math.max(gap, DEEPEST), wanted, Math.max(gap, 0))
        const least = gap - (allow ? allow[i] : 0)
        return hit && hit.distance < least - 0.0001 ? times(hit.out, least - hit.distance) : null
      }
      return pushSoftly(shape, push, { reach, rounds })
    },
    underSkin(shape, { gap = 0.001, reach, rounds } = {}) {
      const push = (place) => {
        const { distance: far, out } = herSkin().nearest(place, Infinity)
        return far > 0.0001 - gap ? times(out, -gap - far) : null
      }
      return pushSoftly(shape, push, { reach, rounds })
    },
    lying: (system) => readHers(data, system),
  }
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [raw, data, layer] = ['raw', 'data', 'layer'].map(option)
  if (!raw || !data || !LAYERS.includes(layer)) {
    console.error(
      `Usage: node pipeline/models/fit/body.js --raw <folder> --data <folder> --layer <${LAYERS.join(' | ')}>`,
    )
    process.exit(2)
  }
  const started = performance.now()
  const log = (text) =>
    console.log(`${((performance.now() - started) / 1000).toFixed(1)} s  ${text}`)
  await bodyWarp({ raw, data, layer, again: process.argv.includes('--again'), log })
  log('ready')
}
