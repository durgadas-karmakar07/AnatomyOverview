// The inside of the man's kidneys: cortex, columns, pyramids and papillae from the kidneys of the
// Visible Human Male, bent until their outline is that of his own kidneys. The renal pelvis is
// the funnel at the upper end of his own ureter, so both meet without a gap. The scan has no
// calices, so he has none either.

import { join } from 'node:path'
import { IDENTITY, compact, moveShape, readModel } from './mesh.js'
import { carried, cleaned, intoOrgan, nearestOn } from './organs-fit.js'
import { KIDNEY, nodeName } from './organs-parts.js'
import { cutAfter, radiusAt, stretch, tubeOf } from './organs-tube.js'
import { faceOutwards, joinCorners, roundOff } from './tissues.js'

const LETTER = { left: 'l', right: 'r' }
const scanFile = (letter) => `hra-male/3d-vh-m-kidney-${letter}/3d-vh-m-kidney-${letter}.glb`

/** The meshes of the scan that make up a part. */
const MESHES = {
  'renal-cortex': /^VH_M_outer_cortex_of_kidney_/,
  'renal-columns': /^VH_M_renal_column_/,
  'renal-pyramids': /^VH_M_renal_pyramid_/,
  'renal-papillae': /^VH_M_renal_papilla_/,
}

/** The cortex lies this close under the capsule on the outside of the kidney, in metres. */
const UNDER_CAPSULE = 0.0012
/** Inner parts stay at least this far inside his kidney, in metres. */
const INSIDE = 0.0004

/** The upper ends of his ureters. */
const MOUTH = { left: [0.04, 1.105, -0.018], right: [-0.036, 1.088, -0.012] }
/** The funnel ends where the ureter is hardly wider than further down. */
const FUNNEL_END = 1.25
/** Where the ureter has its usual width, in metres from its upper end. */
const USUAL = 0.07

/** The triangles of a surface whose corners all lie close to another surface. */
export function closeTo(shape, other, reach) {
  const nearest = nearestOn(other)
  const { positions: p, indices } = shape
  const near = Array.from(
    { length: p.length / 3 },
    (_, v) => nearest([p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]).distance <= reach,
  )
  const kept = []
  for (let i = 0; i < indices.length; i += 3) {
    const corners = indices.subarray(i, i + 3)
    if (corners.every((v) => near[v])) kept.push(...corners)
  }
  return compact({ ...shape, indices: Uint32Array.from(kept) })
}

/** Puts places that lie outside a closed surface, or just under it, back inside. */
export function keptWithin(organ, depth) {
  const nearest = nearestOn(organ)
  return (...at) => {
    const { place, normal } = nearest(at)
    const above = at.reduce((sum, value, k) => sum + (value - place[k]) * normal[k], 0)
    return above <= -depth ? at : place.map((value, k) => value - normal[k] * depth)
  }
}

/** The length of the funnel at the upper end of a ureter, in metres. */
export function funnelLength(tube) {
  const usual = radiusAt(tube, cutAfter(tube, USUAL))
  const step = 0.001
  let length = USUAL
  while (length > step && radiusAt(tube, cutAfter(tube, length - step)) < usual * FUNNEL_END) {
    length -= step
  }
  return length
}

/** Inner parts of both kidneys, as parts for a model file. */
export async function buildKidneys({ raw, log = () => {} }) {
  const exported = await readModel(join(raw, 'export/visceral.glb'))
  const his = (name) => {
    const { shape, matrix } = exported.parts.find((part) => part.name === name)
    return faceOutwards(joinCorners(moveShape(shape, matrix)))
  }
  const parts = []
  for (const [side, letter] of Object.entries(LETTER)) {
    const { parts: scan } = await readModel(join(raw, scanFile(letter)))
    const meshes = (wanted) =>
      scan
        .filter(({ name }) => wanted.test(name))
        .map(({ shape, matrix }) => faceOutwards(joinCorners(moveShape(shape, matrix))))
    const kidney = his(`Kidney.${letter}`)
    const [capsule] = meshes(/^VH_M_kidney_capsule_/)
    const cortex = meshes(MESHES['renal-cortex'])
    const outline = cortex.map((shape) => closeTo(shape, capsule, UNDER_CAPSULE))
    const body = Object.values(MESHES).flatMap(meshes)
    const way = intoOrgan(outline, kidney, { body })
    const within = keptWithin(kidney, INSIDE)

    const ureter = tubeOf(roundOff(his(`Ureter.${letter}`)), MOUTH[side], 0.01)
    const funnel = funnelLength(ureter)
    log(`${side}: renal pelvis ${(funnel * 1000).toFixed(0)} mm long`)
    for (const entry of KIDNEY.filter((each) => each.side === side)) {
      const wanted = MESHES[entry.id.slice(0, -side.length - 1)]
      const shape = wanted
        ? carried(cleaned(meshes(wanted).map((mesh) => carried(mesh, way))), within)
        : stretch(ureter, null, cutAfter(ureter, funnel))
      parts.push({ name: nodeName(entry), shape, matrix: IDENTITY })
    }
  }
  return parts
}
