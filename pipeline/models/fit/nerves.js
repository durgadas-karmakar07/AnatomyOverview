// Fits the nerves, the sympathetic trunk, the membranes around brain and cord and the small
// parts of the eye and the ear her scan lacks.
//
// They all follow one move, so that a branch stays on its nerve: the move of the body for deep
// flesh, passing over into the one that follows her skin for what lies just under the skin, and
// tied to her own parts where nerves begin or end: the gaps between her vertebrae
// (nerve-roots.js), her eyeballs, the crossing of the optic nerves and the brainstem. Nerves
// are carried as tubes and keep their thickness.

import { join } from 'node:path'
import { joinShapes, simplifyShape } from '../mesh.js'
import { isReplaced } from '../woman/build.js'
import { readMan, readSkin, readStructures, readWoman } from './bodies.js'
import { bodyWarp, carryShape, surfaces, withExtra } from './body.js'
import { add, middleOf, minus, placesOf, times, withPositions } from './moves.js'
import { surfaceTree } from './joints.js'
import { alongThigh } from './muscle-space.js'
import { cranialPairs, nearest, opticMove } from './nerve-ends.js'
import {
  drawRoots,
  gapPairs,
  hisRoots,
  piecesOf,
  sacralPlaces,
  shiftedMove,
} from './nerve-roots.js'
import { readPairs } from './pairs.js'
import { readBones } from './skeleton.js'
import { carryNerveTube, nerveMiddles, pushNerve } from './nerve-tubes.js'

/** Under his skin by less than the first, in metres, a nerve follows her skin, not the flesh. */
const SKIN_DEEP = [0.004, 0.012]
/** How far the pairs at the head and the pulls at the sacrum act, in metres. */
const REACH = { head: 0.014, sacrum: 0.03 }
/** The nerves of the lower trunk, which keep their place in the pelvis. */
const PLEXUS = /femoral|obturator|sciatic|gluteal|pudendal|inguinal|hypogastric|piriformis|dura/
/** Parts that are not tubes. */
const FLAT =
  /falx|tentorium|dura|tympanic|auditory-tube|lacrimal|suspensory|ganglia-of|spinal-ganglion/
const DRAWN = /root-of-spinal-nerve|cauda-equina/

/** Everything the nerves need, opened once. */
export async function openNerves({ raw, data, log = () => {} }) {
  const flesh = await bodyWarp({ raw, data, log })
  const cover = await bodyWarp({ raw, data, log, layer: 'cover' })
  const his = await readMan(data, 'nervous')
  const nerves = await readWoman(data, 'nervous')
  const hisBones = await readMan(data, 'skeletal')
  const roots = hisRoots(his)
  const deepOrOuter = (x, y, z) => {
    const deep = -flesh.toHisSkin([x, y, z])
    const share = Math.min(1, Math.max(0, (deep - SKIN_DEEP[0]) / (SKIN_DEEP[1] - SKIN_DEEP[0])))
    if (share === 1) return flesh.at(x, y, z)
    const top = cover.at(x, y, z)
    return share ? add(times(flesh.at(x, y, z), share), times(top, 1 - share)) : top
  }
  // Along the thigh they keep their place beside the muscles, which are carried the same way.
  const at = alongThigh(deepOrOuter, readSkin(raw))
  const { pairs, under } = gapPairs({
    his: roots,
    bones: hisBones,
    kept: readBones(raw, hisBones),
  })
  const plexus = [...his].filter(([id]) => PLEXUS.test(id))
  const still = plexus.flatMap(([, shape]) => placesOf(shape.positions, 6))
  const down = shiftedMove(at, pairs, still)
  const both = (name) => ({ left: his.get(`${name}-left`), right: his.get(`${name}-right`) })
  const places = sacralPlaces(roots, both('pudendal-nerve'))
  const known = readPairs(raw)
  const eyes = new Map(['left', 'right'].map((side) => [side, known.get(`sclera-${side}`).pairs]))
  const head = cranialPairs({ his, hers: nerves, eyes, at: down })
  const move = withExtra(down, head, REACH.head)
  return {
    data,
    log,
    body: flesh,
    his,
    nerves,
    roots,
    at,
    move,
    under,
    places,
    hisBones: surfaces(hisBones),
    eyeballs: ['left', 'right'].map((side) =>
      middleOf(placesOf(nerves.get(`sclera-${side}`).positions)),
    ),
  }
}

/** Space a nerve keeps to a bone unless it was nearer in the man, and to her skin, in metres. */
const CLEAR = 0.0003
const UNDER_SKIN = 0.0008

/** Nerves this near to the middle of an eyeball lie in the orbit; beyond the second they do not. */
const ORBIT = [0.028, 0.036]

/** A nerve nearer than this touches a spinal root; it is pulled there from at most this far. */
const TOUCHING = 0.0005
const MOST_PULL = 0.012
/** Touches nearer to each other than the first are one; a pull fades out over the second. */
const ONE_TOUCH = 0.004
const PULL_REACH = 0.03

/** Change of form allowed when triangles are saved, in metres. */
const LIGHTER = { ratio: 0.2, error: 0.0002, metres: true }

/** This near to where a sacral nerve leaves the canal in the man, a nerve begins there. */
const BEGINS = 0.003

/**
 * Nerves that begin inside the sacral canal in the man begin in front of the sacrum in her, where
 * the drawn part of S2, S3 and S4 ends.
 */
function frontOfSacrum(shape, middles, carried, { move, places }) {
  let now = carried
  for (const side of Object.values(places)) {
    for (const { inside, front } of [side.s2, side.s3, side.s4]) {
      const begins = (i) => Math.hypot(...minus(middles[i], inside)) < BEGINS
      if (!middles.some((_, i) => begins(i))) continue
      const pull = withExtra(move, [{ from: inside, to: move(...front) }], REACH.sacrum)
      const pulled = carryNerveTube(shape, pull)
      const positions = Float32Array.from(now.positions)
      for (const piece of piecesOf(shape)) {
        if (!piece.some(begins)) continue
        for (const v of piece) positions.set(pulled.positions.subarray(v * 3, v * 3 + 3), v * 3)
      }
      now = withPositions(shape, positions)
    }
  }
  return now
}

/**
 * Her skin is folded in around the eyeballs, so nerves behind them count as outside the skin.
 * There the place before the push under the skin is kept.
 */
export function besidesEyes(before, after, eyeballs) {
  if (before === after) return before
  const from = placesOf(before.positions)
  const pushed = placesOf(after.positions).map((place, i) => {
    const shares = eyeballs.map((eye) => {
      const beside = (Math.hypot(...minus(from[i], eye)) - ORBIT[0]) / (ORBIT[1] - ORBIT[0])
      return Math.min(1, Math.max(0, beside, (from[i][2] - eye[2]) / 0.008))
    })
    const share = Math.min(...shares)
    return add(times(place, share), times(from[i], 1 - share))
  })
  return withPositions(before, Float32Array.from(pushed.flat()))
}

/**
 * Brings a nerve that touches a spinal root in the man to that root in her. Each place of touch
 * takes the nerve around it along, fading out evenly, so that the tube stays round.
 */
function toRoots(shape, middles, carried, { rootTrees }) {
  const [places, moved] = [shape, carried].map(({ positions }) => placesOf(positions))
  const groups = []
  places.forEach((place, i) => {
    const root = rootTrees.find(({ his }) => nearest(his, place).distance < TOUCHING)
    if (!root) return
    const close = (group) =>
      group.root === root && Math.hypot(...minus(middles[group.of[0]], middles[i])) < ONE_TOUCH
    const group = groups.find(close)
    if (group) group.of.push(i)
    else groups.push({ root, of: [i] })
  })
  const pulls = groups.flatMap(({ root, of }) => {
    const now = middleOf(of.map((i) => moved[i]))
    const hit = nearest(root.hers, now)
    if (hit.distance < TOUCHING || hit.distance > MOST_PULL) return []
    return [{ at: middleOf(of.map((i) => middles[i])), shift: minus(hit.place, now) }]
  })
  if (!pulls.length) return carried
  const positions = moved.flatMap((place, i) => {
    const shares = pulls.map(({ at }) => {
      const left = Math.max(0, 1 - Math.hypot(...minus(middles[i], at)) / PULL_REACH)
      return left * left * (3 - 2 * left)
    })
    const total = Math.max(
      1,
      shares.reduce((sum, share) => sum + share, 0),
    )
    return pulls.reduce((sum, { shift }, k) => add(sum, times(shift, shares[k] / total)), place)
  })
  return withPositions(carried, Float32Array.from(positions))
}

/** Carries a tube and keeps it out of her bones and inside her skin. */
function carryNerve(shape, all) {
  const { body, hisBones } = all
  const { middles } = nerveMiddles(shape)
  const tube = frontOfSacrum(shape, middles, carryNerveTube(shape, all.move), all)
  const carried = toRoots(shape, middles, tube, all)
  const near = middles.map((place) => hisBones.nearest(place, 0.006)?.distance ?? Infinity)
  const push = (place, half, i) => {
    const least = Math.min(half + CLEAR, near[i])
    const hit = body.toBone(place, Math.max(0.012, least))
    return hit && hit.distance < least - 0.0001 ? times(hit.out, least - hit.distance) : null
  }
  const free = pushNerve(carried, push, { reach: 0.01, rounds: 5 })
  // Twice: over the toes the first, wide push takes neighbours along that lie on the other side.
  const under = body.underSkin(free, { gap: UNDER_SKIN })
  const inside = body.underSkin(under, { gap: UNDER_SKIN, reach: 0.004 })
  return besidesEyes(free, inside, all.eyeballs)
}

/** The parts of his nervous system she lacks (`lacking` of build.js, which imports this file). */
export function wantedNerves(data, his) {
  const structures = readStructures(join(data, 'structures.json'))
  return [...his.keys()].filter((id) => !isReplaced(id, structures))
}

/** The spinal roots and the cauda equina, drawn anew for her; made once. */
function drawnRoots(all) {
  if (!all.drawn) {
    const { body, his, nerves, roots, at, move, under, places } = all
    const detail = [255, 255, 0, 0]
    const { toBone } = body
    const made = drawRoots({ his: roots, nerves, at, move, under, places, toBone, detail })
    all.drawn = new Map(made.map(({ id, shapes }) => [id, joinShapes(shapes)]))
    all.rootTrees = [...all.drawn].map(([id, shape]) => ({
      hers: surfaceTree(shape),
      his: surfaceTree(his.get(id)),
    }))
  }
  return all.drawn
}

/** Fits parts by id. */
export function fitNerves(all, ids) {
  const { his, nerves, move } = all
  const drawn = drawnRoots(all)
  return ids.map((id) => {
    if (drawn.has(id)) return { id, shape: drawn.get(id) }
    const from = his.get(id)
    const side = /^optic-nerve-ii-(left|right)$/.exec(id)?.[1]
    if (side) {
      const toEye = opticMove({ his, hers: nerves, side, move })
      return { id, from, shape: carryNerve(from, { ...all, move: toEye }) }
    }
    return { id, from, shape: FLAT.test(id) ? carryShape(from, move) : carryNerve(from, all) }
  })
}

export async function fit({ raw, data, log }) {
  const all = await openNerves({ raw, data, log })
  log('open')
  return fitNerves(all, wantedNerves(data, all.his)).map(({ id, shape }) => ({
    id,
    shape: simplifyShape(shape, LIGHTER),
  }))
}
