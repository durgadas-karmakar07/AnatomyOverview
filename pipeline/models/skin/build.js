// Builds the skin of both bodies: fits the clean mesh to each body, makes it finer, names its
// regions, cuts out the nails, paints it and writes the models the app loads.
//
// Usage: node pipeline/models/skin/build.js --raw <downloads> --data <data repository>
//        [--body man|woman] [--level 1|2]

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { DoubleSide, Ray } from 'three'
import { surfaceTree } from '../fit/joints.js'
import { bakeOcclusion, bakeSurface } from '../occlusion.js'
import {
  IDENTITY,
  append,
  bounds,
  moveShape,
  readModel,
  simplifyShape,
  smoothNormals,
  splitByOwner,
  writeModel,
} from '../mesh.js'
import { parseObjectName, slugify } from '../structures.js'
import { finerQuads } from './finer.js'
import { BODIES, fitSkin, trianglesOf } from './fit.js'
import { urogenitalPatch } from './genital.js'
import { earsOf, growHair, withoutSideburns } from './hair.js'
import { surfaceDistance, surfaceGraph } from './landmarks.js'
import { closeLids } from './lids.js'
import { readPicture } from './masks.js'
import { cutBorders, extend, narrowParts, regionFinder, settleNames } from './names.js'
import { diffuse, paintSkin, zoneAt } from './paint.js'
import { originalPatches } from './patches.js'
import { padMarks, padPattern } from './ridges.js'
import { groupCenter, SKIN_POINTS } from './template.js'

const SIDES = ['l', 'r']
const add = (a, b, factor = 1) => a.map((value, i) => value + b[i] * factor)
const sub = (a, b) => a.map((value, i) => value - b[i])
const distance = (a, b) => Math.hypot(...sub(a, b))
const unit = (a) => {
  const length = Math.hypot(...a) || 1
  return a.map((value) => value / length)
}

const ramp = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Points of the clean mesh that nobody can see: the pockets behind the eyes and the mouth. */
function hiddenPoints({ template, points, masks, open }) {
  const hidden = new Float32Array(SKIN_POINTS)
  const next = Array.from({ length: SKIN_POINTS }, () => [])
  const { quads } = template
  for (let q = 0; q < quads.length; q += 4) {
    for (let c = 0; c < 4; c += 1) next[quads[q + c]].push(quads[q + ((c + 1) % 4)])
  }
  const normals = smoothNormals(
    Float32Array.from(points.subarray(0, SKIN_POINTS * 3)),
    trianglesOf(quads),
  )
  for (const side of SIDES) {
    const [from, to] = template.groups[`helper-${side}-eye`][0]
    const center = [0, 0, 0]
    for (let v = from; v <= to; v += 1) {
      for (let axis = 0; axis < 3; axis += 1) center[axis] += points[v * 3 + axis] / (to - from + 1)
    }
    const far = (v) => distance(center, [...points.subarray(v * 3, v * 3 + 3)])
    let radius = 0
    for (let v = from; v <= to; v += 1) radius = Math.max(radius, far(v))
    // Spreads from the deepest point of the pocket up to the edges of the lids, where the skin
    // stops facing the middle of the eye.
    const inside = (v) => {
      let facing = 0
      for (let axis = 0; axis < 3; axis += 1) {
        facing += normals[v * 3 + axis] * (points[v * 3 + axis] - center[axis])
      }
      return facing / far(v) < -0.6 && far(v) < radius * 1.02
    }
    let deepest = 0
    for (let v = 0; v < SKIN_POINTS; v += 1) {
      if (far(v) < radius && points[v * 3 + 2] < points[deepest * 3 + 2]) deepest = v
      if (far(deepest) >= radius && far(v) < radius) deepest = v
    }
    const stack = [deepest]
    hidden[deepest] = 1
    while (stack.length) {
      for (const v of next[stack.pop()]) {
        if (hidden[v] || !inside(v)) continue
        hidden[v] = 1
        stack.push(v)
      }
    }
  }
  const mouth = masks('inside-mouth')
  for (let v = 0; v < SKIN_POINTS; v += 1) if (mouth[v] > 0.55 && open[v] < 20) hidden[v] = 1
  return hidden
}

/** A joint marker of the clean mesh after wrapping: it moves along with the skin around it. */
function carriedJoint({ template, points, skin }, name) {
  const place = groupCenter(template, points, `joint-${name}`)
  const near = []
  for (let v = 0; v < SKIN_POINTS; v += 1) {
    near.push([distance(place, [...points.subarray(v * 3, v * 3 + 3)]), v])
  }
  near.sort((a, b) => a[0] - b[0])
  const moved = [0, 0, 0]
  for (const [, v] of near.slice(0, 24)) {
    for (let axis = 0; axis < 3; axis += 1) {
      moved[axis] += (skin[v * 3 + axis] - points[v * 3 + axis]) / 24
    }
  }
  return add(place, moved)
}

/** Fingers and toes: joints, the points that belong to them, and which way their pads face. */
function digitsOf(fit, fine, normals, nails) {
  const weightOf = (test) => {
    const weight = new Float32Array(SKIN_POINTS)
    for (const [bone, list] of Object.entries(fit.rig.weights)) {
      if (!test.test(bone)) continue
      for (const [point, share] of list) if (point < SKIN_POINTS) weight[point] += share
    }
    return fine.spread(weight)
  }
  // Whorls and loops as they are most often found from thumb to little finger.
  const patterns = ['whorl', 'loop', 'loop', 'whorl', 'loop']
  const out = []
  for (const side of SIDES) {
    for (let k = 0; k < 5; k += 1) {
      const S = side.toUpperCase()
      const toes = Array.from({ length: k === 0 ? 3 : 4 }, (_, i) =>
        carriedJoint(fit, `${side}-toe-${k + 1}-${i + 1}`),
      )
      out.push(
        {
          joints: fit.goal[side].fingers[k],
          weight: weightOf(new RegExp(`^finger${k + 1}-.\\.${S}$`)),
          pattern: patterns[k],
          opens: side === 'l',
          side,
          toe: false,
        },
        {
          joints: toes,
          weight: weightOf(new RegExp(`^toe${k + 1}-.\\.${S}$`)),
          pattern: k === 0 ? 'loop' : 'arch',
          opens: side === 'l',
          side,
          toe: true,
        },
      )
    }
  }
  for (const digit of out) {
    const back = [0, 0, 0]
    for (let v = 0; v < fine.count; v += 1) {
      if (nails[v] < 0.5 || digit.weight[v] < 0.5) continue
      for (let axis = 0; axis < 3; axis += 1) back[axis] += normals[v * 3 + axis]
    }
    digit.palmar = unit(back.map((value) => -value))
  }
  return out
}

/** Presses lids that dip into the eyeball out to its surface. */
function clearEyes(places, eyes) {
  for (const { center, radius } of Object.values(eyes)) {
    const skin = radius + 0.0001
    for (let v = 0; v < places.length / 3; v += 1) {
      const from = [0, 1, 2].map((axis) => places[v * 3 + axis] - center[axis])
      const far = Math.hypot(...from)
      if (far >= skin || from[2] < 0) continue
      for (let axis = 0; axis < 3; axis += 1) {
        places[v * 3 + axis] = center[axis] + (from[axis] / far) * skin
      }
    }
  }
}

/** White parts of a nail: the half moon at its root and the free edge at its tip. */
function paintNails(digits, places, nails, count) {
  const white = new Float32Array(count)
  digits.forEach(({ joints, weight, toe }, i) => {
    const axis = unit(sub(joints.at(-1), joints.at(-2)))
    const own = []
    for (let v = 0; v < count; v += 1) if (nails[v] > 0.5 && weight[v] > 0.5) own.push(v)
    const way = (v) => axis.reduce((sum, value, k) => sum + value * places[v * 3 + k], 0)
    const ways = own.map(way)
    const [low, high] = [Math.min(...ways), Math.max(...ways)]
    const moon = toe ? 0.1 : [0.3, 0.3, 0.22, 0.22, 0.18, 0.18, 0.15, 0.15, 0.1, 0.1][i % 10]
    own.forEach((v, j) => {
      const t = (ways[j] - low) / (high - low)
      const edge = Math.min(1, Math.max(0, (t - 0.88) / 0.05))
      const root = Math.min(1, Math.max(0, (moon - t) / 0.06)) * 0.6
      white[v] = Math.max(edge, root)
    })
  })
  return white
}

/**
 * Makes one body's skin from its fit.
 * @param {object} fit from fitSkin
 * @param {number} level how many times finer than the clean mesh
 * @param {object | null} names from an earlier call for the man; made when null
 */
async function makeSkin(name, fit, level, names, { raw, log }) {
  const body = BODIES[name]
  const { template } = fit
  const fine = finerQuads(template.quads, fit.skin, level)
  const places = fine.places
  clearEyes(places, body.eyes)
  const corners = fine.corners(template.uvs, template.quadUvs)
  const zone = (key) => zoneAt(readPicture(join(raw, 'build/skin/masks'), key), fine, corners)
  const indices = trianglesOf(fine.quads)
  const positions = Float32Array.from(places)
  const normals = smoothNormals(positions, indices)
  const hands = zone('fingernails')
  const feet = zone('toenails')
  const nails = hands.map((value, v) => Math.max(value, feet[v]))
  log(`${name}: ${fine.count} points`)

  const digits = digitsOf(fit, fine, normals, nails)

  // Names. The woman's points have the names of the man's, as both have the same mesh.
  const label =
    names ?? (await nameSkin({ fine, positions, normals, indices, digits, hands, feet, raw }))
  const seen = fine.spread(hiddenPoints(fit))
  const kept = []
  for (let i = 0; i < indices.length; i += 3) {
    const corner = indices.subarray(i, i + 3)
    if (!corner.every((v) => seen[v] > 0.999)) kept.push(...corner)
  }
  const regionOf = Array.from(label.points, (region) => label.titles[region])

  // Paint.
  const spots = []
  for (const side of SIDES) {
    const out = side === 'l' ? 1 : -1
    const goal = fit.goal[side]
    const eye = body.eyes[side].center
    spots.push(
      { place: add(goal.elbow, [0, 0, -0.04]), size: 0.03, blood: 0.1, pigment: 0.08 },
      { place: add(goal.knee, [0, 0.01, 0.055]), size: 0.036, blood: 0.1, pigment: 0.05 },
      { place: add(eye, [out * 0.012, -0.034, 0.012]), size: 0.021, blood: 0.2 },
      { place: add(eye, [0, -0.012, 0.008]), size: 0.009, blood: 0.12, pigment: 0.07 },
    )
  }
  spots.push({ place: body.face[2][1], size: 0.012, blood: 0.2 })
  for (const { joints, palmar, toe } of digits) {
    const thick = toe ? 0.007 : 0.008
    for (const joint of joints.slice(toe ? 1 : 0, -1)) {
      spots.push({ place: add(joint, palmar, -thick), size: 0.0075, blood: 0.17, pigment: 0.09 })
    }
    spots.push({ place: joints.at(-1), size: 0.011, blood: 0.2 })
  }
  const zones = { lips: zone('lips'), aureolae: zone('aureolae'), eyelids: zone('eyelids') }
  const { blood, pigment } = paintSkin({ places, indices, regionOf, zones, spots })
  label.hair ??= await hairZones(raw, { positions, normals, indices }, level)
  const hair = { ...label.hair }
  if (name === 'woman') {
    const place = (v) => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
    hair.head = withoutSideburns(hair.head, place, earsOf(regionOf, place))
  }
  // Under dark hair the skin is dark: roots and shade. Both masks together mark it. From far
  // away, where fine hairs are not drawn, this is all that is seen of them.
  const brows = diffuse(
    Float32Array.from(regionOf, (title) => (/^Eyebrow/.test(title) ? 1 : 0)),
    indices,
    level > 1 ? 4 : 2,
  )
  const scalp = hair.head.map((share, v) =>
    Math.max(
      ramp(share, 0.3, 0.9),
      0.72 * ramp(hair.pubic[v], 0.25, 0.95),
      0.72 * ramp(brows[v], 0.3, 0.9),
    ),
  )
  const open = await bakeSurface(
    { positions, normals, indices },
    { rays: level > 1 ? 40 : 32, reach: 0.04, lift: 0.0003 },
  )
  log(`${name}: painted`)
  const white = paintNails(digits, places, nails, fine.count)
  const detail = new Uint8Array(fine.count * 4)
  for (let v = 0; v < fine.count; v += 1) {
    const isNail = nails[v] > 0.5
    detail[v * 4] = Math.round(open[v] * (1 - 0.35 * scalp[v]))
    detail[v * 4 + 1] = 255
    detail[v * 4 + 2] = isNail ? 0 : Math.round(Math.max(blood[v], scalp[v]) * 255)
    detail[v * 4 + 3] = Math.round((isNail ? white[v] : Math.max(pigment[v], scalp[v])) * 255)
  }

  // Ridges.
  const fields = SIDES.flatMap((side) => {
    const goal = fit.goal[side]
    const [index, , , little] = goal.fingers.slice(1).map((finger) => finger[0])
    const ahead = sub(goal.fingers[2][0], goal.wrist)
    const flat = [sub(index, goal.wrist), sub(little, goal.wrist)]
    const facing = unit([
      flat[0][1] * flat[1][2] - flat[0][2] * flat[1][1],
      flat[0][2] * flat[1][0] - flat[0][0] * flat[1][2],
      flat[0][0] * flat[1][1] - flat[0][1] * flat[1][0],
    ])
    const { heel, toe } = goal.foot
    return [
      {
        origin: goal.wrist,
        ahead,
        palmar: facing.map((value) => (side === 'l' ? value : -value)),
        region: /^Palm\./,
        sole: false,
        mirrored: side === 'r',
      },
      {
        origin: heel,
        ahead: sub(toe, heel),
        palmar: [0, -1, 0],
        region: /^(Sole|Heel region|Hallucial eminence|.* arch of foot)/,
        sole: true,
        mirrored: side === 'r',
      },
    ].map((field) => ({ ...field, side }))
  })
  const soften = (values) => diffuse(values, indices, level > 1 ? 4 : 2)
  const marks = padMarks({ regionOf, soften, digits, fields })

  // Cutting along the borders, with the same cuts for both bodies.
  const cut = label.cut ?? cutBorders(Uint32Array.from(kept), label.points, label.border)
  label.cut = cut
  const skin = {
    positions: extend(positions, 3, cut.extra),
    normals: extend(normals, 3, cut.extra),
    indices: cut.indices,
    triangleOwner: cut.owner,
    detail: extend(detail, 4, cut.extra),
    pattern: extend(marks, 4, cut.extra),
  }
  // A finger has no number between two others: added points take that of the nearer end.
  cut.extra.forEach(({ from, to, t }, i) => {
    skin.pattern[(fine.count + i) * 4] = skin.pattern[(t < 0.5 ? from : to) * 4]
  })
  const shape = closeLids(skin, body.eyes)
  // Hair grows on the skin that is seen.
  const ground = { positions, normals, indices: Uint32Array.from(kept) }
  const grow = (amount) =>
    growHair(
      name,
      {
        skin: ground,
        regionOf,
        open,
        zones: hair,
        eyes: body.eyes,
        shoulders: { l: fit.goal.l.shoulder, r: fit.goal.r.shoulder },
      },
      amount,
    )

  if (name === 'man') await addUrogenital(shape, label, raw, level)
  const parts = splitByOwner(shape, label.titles.length)
    .map((piece, i) => {
      const title = label.titles[i]
      const pattern = piece.indices.length ? padPattern(title, piece, { digits, fields }) : null
      return { name: title, shape: { ...piece, pattern }, matrix: IDENTITY }
    })
    .filter((part) => part.shape.indices.length)
  return { parts, label, grow }
}

/**
 * Where hair of the man's source model covers the skin, 0 to 1 per point. The woman's hair
 * grows on the same points of the mesh.
 */
async function hairZones(raw, { positions, normals, indices }, level) {
  const { parts } = await readModel(join(raw, 'export/regions.glb'))
  const zones = {}
  for (const [zone, title] of [
    ['head', 'Hairs of head'],
    ['pubic', 'Pubic hairs'],
  ]) {
    const { shape, matrix } = parts.find((part) => part.name === title)
    const hair = moveShape(shape, matrix)
    const tree = surfaceTree(hair)
    const { min, max } = bounds(hair.positions)
    const ray = new Ray()
    const covered = new Float32Array(positions.length / 3)
    for (let v = 0; v < covered.length; v += 1) {
      const place = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]
      if (place.some((x, axis) => x < min[axis] - 0.01 || x > max[axis] + 0.01)) continue
      ray.origin.set(...place)
      ray.direction.set(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2])
      // A little below the skin, as the hair of the source dips into it here and there.
      ray.origin.addScaledVector(ray.direction, -0.004)
      const hit = tree.raycastFirst(ray, DoubleSide)
      if (hit && hit.distance < 0.05) covered[v] = 1
    }
    zones[zone] = diffuse(covered, indices, level > 1 ? 14 : 6)
  }
  return zones
}

/** Puts the original form of the man's urogenital region in place of the plain surface. */
async function addUrogenital(shape, label, raw, level) {
  const region = /^Urogenital region/
  const inside = (t) => region.test(label.titles[shape.triangleOwner[t]])
  const patch = urogenitalPatch(await originalPatches(raw), shape, level)

  // Of the plain surface only a narrow seam stays, a little below the border of the patch.
  const total = shape.positions.length / 3
  const outside = new Uint8Array(total)
  const within = new Uint8Array(total)
  for (let t = 0; t < shape.triangleOwner.length; t += 1) {
    const mark = inside(t) ? within : outside
    for (let c = 0; c < 3; c += 1) mark[shape.indices[t * 3 + c]] = 1
  }
  const border = []
  for (let v = 0; v < total; v += 1) if (outside[v] && within[v]) border.push(v)
  const seam = 0.004
  const way = surfaceDistance(surfaceGraph(shape.positions, shape.indices), border, seam * 1.5)
  const indices = []
  const owner = []
  for (let t = 0; t < shape.triangleOwner.length; t += 1) {
    const corner = shape.indices.subarray(t * 3, t * 3 + 3)
    if (inside(t) && corner.some((v) => way[v] > seam)) continue
    indices.push(...corner)
    owner.push(shape.triangleOwner[t])
  }
  for (let v = 0; v < total; v += 1) {
    if (!within[v] || outside[v]) continue
    const below = Math.min(1, way[v] / 0.002) * 0.0003
    for (let axis = 0; axis < 3; axis += 1) {
      shape.positions[v * 3 + axis] -= shape.normals[v * 3 + axis] * below
    }
  }

  const { positions, normals, depth } = patch
  const count = depth.length
  const target = { positions, normals, indices: patch.indices }
  const light = await bakeOcclusion(
    [{ shape: target, matrix: IDENTITY }],
    [
      { shape: target, matrix: IDENTITY },
      { shape: { ...shape, indices: Uint32Array.from(indices) }, matrix: IDENTITY },
    ],
    { rays: 40, reach: 0.04, lift: 0.0003, together: true },
  )
  const open = light.get(target).own
  const detail = new Uint8Array(count * 4)
  for (let v = 0; v < count; v += 1) {
    detail.set([open[v], 255, 50 + 16 * depth[v], 60 + 34 * depth[v]], v * 4)
  }
  const [left, right] = ['.l', '.r'].map((side) => label.titles.indexOf(`Urogenital region${side}`))
  for (let i = 0; i < patch.indices.length; i += 3) {
    const corner = patch.indices.subarray(i, i + 3)
    const x = corner.reduce((sum, v) => sum + positions[v * 3], 0)
    indices.push(...corner.map((v) => v + total))
    owner.push(x < 0 ? right : left)
  }
  shape.positions = append(shape.positions, positions)
  shape.normals = append(shape.normals, normals)
  shape.detail = append(shape.detail, detail)
  shape.pattern = append(shape.pattern, new Uint16Array(count * 4))
  shape.indices = Uint32Array.from(indices)
  shape.triangleOwner = Uint16Array.from(owner)
}

/** Names every point after the nearest patch of the man's original skin. */
async function nameSkin({ fine, positions, normals, indices, digits, hands, feet, raw }) {
  const patches = (await originalPatches(raw)).filter((part) => !/nail|perionyx/i.test(part.name))
  const titles = patches.map((part) => part.name)
  const find = regionFinder(patches, { positions, normals, indices })
  const at = (array, v) => [array[v * 3], array[v * 3 + 1], array[v * 3 + 2]]
  const points = new Uint16Array(fine.count)
  for (let v = 0; v < fine.count; v += 1) points[v] = find(at(positions, v), at(normals, v))
  const settled = settleNames(points, indices, 2, narrowParts(patches))

  // In the source the back of a finger wraps around its tip; the pad belongs to the front.
  const facings = new Float32Array(fine.count)
  for (const { joints, weight, palmar, toe } of digits) {
    const base = joints.at(-2)
    const axis = unit(sub(joints.at(-1), base))
    for (let v = 0; v < fine.count; v += 1) {
      if (weight[v] < 0.5) continue
      const from = sub(at(positions, v), base)
      if (from.reduce((sum, value, k) => sum + value * axis[k], 0) < 0) continue
      const right = positions[v * 3] < 0 ? '.r' : '.l'
      const facing = at(normals, v).reduce((sum, value, k) => sum + value * palmar[k], 0)
      facings[v] = facing - 0.1
      const front = toe ? 'Plantar surfaces of digits of foot' : 'Palmar surfaces of digits of hand'
      const back = `Dorsal surfaces of digits of ${toe ? 'foot' : 'hand'}`
      settled[v] = titles.indexOf((facing > 0.1 ? front : back) + right)
    }
  }

  // The nails and the skin fold around each.
  const graph = surfaceGraph(positions, indices)
  const zones = [
    { zone: hands, plate: 'Nail plate', fold: 'Perionyx', width: 0.0017 },
    { zone: feet, plate: 'Nail plate (foot)', fold: 'Perionyx (foot)', width: 0.0017 },
  ]
  const nail = new Float32Array(fine.count)
  for (const { zone, plate, fold, width } of zones) {
    const base = titles.length
    titles.push(`${plate}.l`, `${plate}.r`, `${fold}.l`, `${fold}.r`)
    const own = []
    for (let v = 0; v < fine.count; v += 1) if (zone[v] > 0.5) own.push(v)
    const way = surfaceDistance(graph, own, width)
    for (let v = 0; v < fine.count; v += 1) {
      const right = positions[v * 3] < 0 ? 1 : 0
      if (zone[v] > 0.5) settled[v] = base + right
      else if (way[v] < width) settled[v] = base + 2 + right
      nail[v] = Math.max(nail[v], zone[v])
    }
  }
  const isNail = (region) => /^Nail plate/.test(titles[region])
  const border = (a, b) => {
    if (isNail(settled[a]) !== isNail(settled[b])) return (0.5 - nail[a]) / (nail[b] - nail[a])
    if (facings[a] * facings[b] < 0) return facings[a] / (facings[a] - facings[b])
    let [low, high] = [0, 1]
    for (let round = 0; round < 5; round += 1) {
      const t = (low + high) / 2
      const mixed = (array) => at(array, a).map((value, k) => value + (at(array, b)[k] - value) * t)
      if (find(mixed(positions), unit(mixed(normals))) === settled[a]) low = t
      else high = t
    }
    return (low + high) / 2
  }
  return { titles, points: settled, border }
}

/** Both bodies at one level of detail. */
export async function buildSkins({ raw, level, bodies = ['man', 'woman'], log = () => {} }) {
  const out = {}
  // The man always comes first, as his patches give the names.
  const man = await fitSkin('man', { raw })
  log('man fitted')
  out.man = await makeSkin('man', man, level, null, { raw, log })
  if (bodies.includes('woman')) {
    const woman = await fitSkin('woman', { raw })
    log('woman fitted')
    out.woman = await makeSkin('woman', woman, level, out.man.label, { raw, log })
  }
  return out
}

/**
 * Thins out what is flat. The borders between regions stay as they are, so no gaps open.
 * @param {object[]} parts
 * @param {number} error largest change of form in metres
 */
export function thin(parts, error) {
  return parts.map((part) => {
    const { shape } = part
    const { indices, pattern } = shape
    const count = shape.positions.length / 3
    const locked = new Uint8Array(count)
    // Where two pads meet, no triangle may reach from one into the other.
    for (let i = 0; pattern && i < indices.length; i += 3) {
      const corner = indices.subarray(i, i + 3)
      const kind = pattern[corner[0] * 4 + 3]
      if (corner.some((v) => pattern[v * 4 + 3] !== kind)) corner.forEach((v) => (locked[v] = 1))
    }
    const lighter = simplifyShape(shape, { ratio: 0, error, locked, metres: true })
    return { ...part, shape: lighter }
  })
}

/** The woman's files name every node by the id of its structure. */
function idOfNode(node) {
  const { name, side } = parseObjectName(node, 'regions')
  return slugify(side ? `${name} ${side}` : name)
}

/** Largest change of form in metres and the amount of hair, for the two versions of the models. */
const VERSIONS = {
  desktop: { error: 0.00006, hair: { many: 1, wide: 1 } },
  phone: { error: 0.0003, hair: { many: 0.4, wide: 1.7 } },
}

async function main() {
  const { values } = parseArgs({
    options: {
      raw: { type: 'string' },
      data: { type: 'string' },
      body: { type: 'string' },
      level: { type: 'string', default: '2' },
    },
  })
  const start = performance.now()
  const log = (text) => console.log(`${((performance.now() - start) / 1000).toFixed(1)} s  ${text}`)
  const made = await buildSkins({
    raw: values.raw,
    level: Number(values.level),
    bodies: values.body ? [values.body] : undefined,
    log,
  })
  for (const [name, { parts, grow }] of Object.entries(made)) {
    const folder = join(values.data, name === 'man' ? 'models' : `${name}/models`)
    for (const [version, { error, hair }] of Object.entries(VERSIONS)) {
      const file = join(folder, `regions-${version}.glb`)
      const hairs = grow(hair).map((part) => ({ ...part, matrix: IDENTITY }))
      const all = [...thin(parts, error), ...hairs].map((part) =>
        name === 'man' ? part : { ...part, name: idOfNode(part.name) },
      )
      const { bytes, triangles } = await writeModel(file, all, { oneGrid: true })
      log(
        `${file}: ${parts.length} regions, ${triangles} triangles, ${(bytes / 1e6).toFixed(2)} MB`,
      )
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
