// Builds the man's model files from the uncompressed exports: tissue masks from the original
// .blend file, muscle fibres, crease light and two levels of detail, all in Node.
// Usage: node pipeline/models/man.js --raw <raw folder> --data <data repository> --system <id>
// Writes models/<id>-desktop.glb and models/<id>-phone.glb (see mesh.js for what they carry).
// Parts in <raw>/build/extras/<id>.glb, if there is one, are added to the system.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MeshoptSimplifier } from 'meshoptimizer'
import { colourKeyFor, partAlpha } from '../../src/viewer/colours.js'
import { openBlend, trianglesByMaterial } from './blend.js'
import { irisPattern, widenIris } from './eyes.js'
import { muscleFibres } from './fibres.js'
import { CHAMBER, heartFat } from './heart.js'
import { bounds, compact, readModel, writeModel } from './mesh.js'
import { bakeOcclusion, setOcclusion } from './occlusion.js'
import { SHORTENED } from './organs-parts.js'
import { REPAIRS } from './repair.js'
import {
  faceOutwards,
  joinCorners,
  joinSharp,
  masksFor,
  roundOff,
  setMasks,
  usualEdge,
} from './tissues.js'

const BLEND = 'z-anatomy/extracted/Z-Anatomy/Startup.blend'

/** Systems whose original materials say something about the tissue. */
const WITH_MATERIALS = new Set(['skeletal', 'muscular', 'visceral'])

/**
 * Per system: the largest change of form in metres allowed when a version is made lighter, and
 * the other system that also throws shade on it. `reach` is how far shade falls.
 */
const SETTINGS = {
  skeletal: { desktop: 0.00009, phone: 0.0003, reach: 0.08 },
  insertions: { desktop: 0.00005, phone: 0.0002, around: 'skeletal' },
  joints: { desktop: 0.0001, phone: 0.0004, around: 'skeletal' },
  muscular: { desktop: 0.00015, phone: 0.0004, rays: 32, around: 'skeletal' },
  cardiovascular: { desktop: 0.0001, phone: 0.0004 },
  lymphoid: { desktop: 0.0001, phone: 0.0002 },
  nervous: { desktop: 0.00005, phone: 0.0002 },
  visceral: { desktop: 0.0001, phone: 0.0004 },
}

/** Bones with fewer triangles than this get a rounder, finer surface. */
const FEW_TRIANGLES = 9000
/** So do organs and tubes whose triangles are coarser than this, in metres. */
const COARSE = { visceral: 0.0025, cardiovascular: 0.002, nervous: 0.002, lymphoid: 0.002 }
/** Tubes of the largest vessels are so coarse that they need it twice. */
const VERY_COARSE = 0.006
const MOST_TRIANGLES = 20000
/** The pleura lies on the lungs without a gap: a rounder lung would show through it. */
const AS_DRAWN = /(^|-)(lung|pleura)(-|$)/

/** Parts drawn in the place of a whole organ or a hollow: they throw no shade on others. */
const INSIDE_OF = new Set(['liver', 'stomach'])
const HOLLOW = /^(sinus-of|(anterior|middle|posterior)-cells-of)-/

/** Shade of neighbours never goes below this, or parts inside others would turn black. */
const DARKEST_CROWD = 60

/** Small parts look at a smaller surrounding, or they would be dark all over. */
const REACH = { big: 0.05, small: 0.02 }
const SMALL_PART = 0.03

const started = performance.now()
const say = (text) => console.log(`${((performance.now() - started) / 1000).toFixed(1)} s  ${text}`)

/** Pieces of the source that the extras bring again in a new form. */
const REPLACED = new Set(SHORTENED.map(({ before }) => before))

/** The parts of a system with their entry in structures.json. */
async function readSystem(raw, index, system) {
  let { parts } = await readModel(join(raw, 'export', `${system}.glb`))
  const extras = join(raw, 'build/extras', `${system}.glb`)
  if (existsSync(extras)) {
    const added = (await readModel(extras)).parts
    parts = [...parts.filter(({ name }) => !REPLACED.has(name)), ...added]
  }
  for (const part of parts) {
    part.structure = index.byNode.get(`${system}|${part.name}`) ?? null
    part.id = part.structure?.id ?? ''
  }
  return parts
}

export function readIndex(file) {
  const { structures } = JSON.parse(readFileSync(file, 'utf8'))
  return {
    byId: new Map(structures.map((s) => [s.id, s])),
    byNode: new Map(structures.filter((s) => s.mesh).map((s) => [`${s.system}|${s.mesh.node}`, s])),
  }
}

/**
 * Left and right parts that were exported as two equal meshes share one from here on. Only a
 * mirrored pair does: equal shapes in other places lie in other surroundings.
 */
export function shareMirrored(parts) {
  const known = new Map()
  for (const part of parts) {
    const { shape, matrix: m } = part
    const place = [0, 1, 2].map((axis) => Math.round(Math.abs(m[12 + axis]) * 1e4))
    const { min, max } = bounds(shape.positions)
    const key = [
      ...place,
      shape.indices.length,
      ...[...min, ...max].map((v) => Math.round(v * 1e5)),
    ].join()
    const twin = known.get(key)
    if (!twin) known.set(key, shape)
    else if (twin !== shape && sameForm(twin, shape)) part.shape = twin
  }
  return parts
}

function sameForm(a, b) {
  return (
    a.positions.length === b.positions.length &&
    a.positions.every((value, i) => Math.abs(value - b.positions[i]) < 1e-6) &&
    a.indices.every((value, i) => value === b.indices[i])
  )
}

/** The attachment areas lie on the bones; this keeps them above a bone that was rounded. */
const LIFT = 0.00012

function lifted(shape, scale) {
  const positions = shape.positions.map((value, i) => value + (shape.normals[i] * LIFT) / scale)
  return { ...shape, positions }
}

/** Runs a step once per shape and puts the results in the place of the old shapes. */
function forEachShape(parts, step) {
  const done = new Map()
  for (const part of parts) {
    if (!done.has(part.shape)) done.set(part.shape, step(part.shape, part))
    part.shape = done.get(part.shape)
  }
}

/** The largest stretch of a matrix: how many metres one unit of the shape is. */
const scaleOf = (m) => Math.max(...[0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2])))

/** The parts of the eye are looked at from very close; hardly anything is taken from them. */
const EYE = /eyeball|^(sclera|iris|retina|cornea|lens|vitreous|zonular)-/
const EYE_SHARE = 0.1
/** The chambers of the heart stay finer, or the fat on them would get ragged edges. */
const HEART_SHARE = 0.25
const SHARP = /^(sclera|cornea)-/
/** The iris of the source ends this far before the white of the eye begins, in metres. */
const IRIS_GAP = 0.0012

/** A part may lose this share of its thickness, or thin vessels would break up. */
const THIN_SHARE = { desktop: 0.15, phone: 0.28 }
/** The box of a part never changes more than this, in metres. */
const SAME_BOX = 0.0003

/**
 * A lighter copy of a shape that stays within `error` metres of it. A change of the normal,
 * the crease light or a mask counts as a change of form too.
 */
export function lighten(shape, error, scale = 1, version = 'desktop') {
  let allowed = Math.min(error / scale, thickness(shape) * THIN_SHARE[version])
  const box = bounds(shape.positions)
  for (let tries = 0; tries < 8; tries += 1) {
    const lighter = simplified(shape, allowed)
    const { min, max } = bounds(lighter.positions)
    const moved = [0, 1, 2].map((k) =>
      Math.max(Math.abs(min[k] - box.min[k]), Math.abs(max[k] - box.max[k])),
    )
    if (Math.max(...moved) * scale < SAME_BOX) return lighter
    allowed /= 2
  }
  return shape
}

/** Mean radius of a tube or thickness of a plate: twice the volume by the surface. */
function thickness({ positions: p, indices }) {
  const { min } = bounds(p)
  let [volume, area] = [0, 0]
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => min.map((m, axis) => p[indices[i + k] * 3 + axis] - m))
    const [u, v] = [b, c].map((corner) => corner.map((value, axis) => value - a[axis]))
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6
    area += Math.hypot(...n) / 2
  }
  return area ? (2 * Math.abs(volume)) / area : 0
}

function simplified(shape, allowed) {
  const count = shape.positions.length / 3
  const values = new Float32Array(count * 6)
  for (let v = 0; v < count; v += 1) {
    values.set(shape.normals.subarray(v * 3, v * 3 + 3), v * 6)
    values[v * 6 + 3] = (shape.detail?.[v * 4] ?? 255) / 255
    values[v * 6 + 4] = (shape.detail?.[v * 4 + 2] ?? 0) / 255
    values[v * 6 + 5] = (shape.detail?.[v * 4 + 3] ?? 0) / 255
  }
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    shape.indices,
    shape.positions,
    3,
    values,
    6,
    [3, 3, 3, 2, 3, 3].map((weight) => weight * allowed),
    null,
    0,
    allowed,
    ['ErrorAbsolute'],
  )
  return indices.length ? compact({ ...shape, indices }) : shape
}

const OPAQUE_WRAPPERS = /(^|-)(sheaths?|bursae?)(-|$)/

/**
 * How a part takes part in the shading: "solid" parts shade everything, "wrapper" parts
 * (tendon sheaths, bursae, inner details) are shaded but shade no others, and see-through
 * "sheet" parts stay fully lit: they have two walls, and the shade between those would show
 * as dirt on whatever lies behind them.
 */
function roleOf({ id, structure }, index) {
  if (structure && partAlpha(colourKeyFor(structure, index.byId)) < 1) return 'sheet'
  if (!structure || HOLLOW.test(id) || INSIDE_OF.has(structure.parent)) return 'wrapper'
  return OPAQUE_WRAPPERS.test(id) ? 'wrapper' : 'solid'
}

/** The crease light of all parts, from the solid parts drawn with them. */
async function shade(parts, around, index, { reach = REACH.big, rays = 40 }) {
  const roles = { solid: [], wrapper: [] }
  for (const part of parts) roles[roleOf(part, index)]?.push(part)
  const solid = [...roles.solid, ...around]
  const blockers = { solid, wrapper: [...roles.wrapper, ...solid] }
  for (const [role, targets] of Object.entries(roles)) {
    for (const small of [false, true]) {
      const chosen = targets.filter((part) => isSmall(part) === small)
      if (!chosen.length) continue
      const baked = await bakeOcclusion(chosen, blockers[role], {
        rays,
        reach: small ? REACH.small : reach,
      })
      for (const [shape, { own, crowd }] of baked) {
        setOcclusion(shape, { own, crowd: crowd.map((value) => Math.max(DARKEST_CROWD, value)) })
      }
    }
  }
}

/** Small parts and those of the eye look at a smaller surrounding. */
function isSmall({ id, shape, matrix }) {
  const { min, max } = bounds(shape.positions)
  const size = Math.max(...max.map((v, axis) => v - min[axis])) * scaleOf(matrix)
  return EYE.test(id) || size < SMALL_PART
}

/** A finer copy of a shape that has too few triangles to look round. */
function rounded(shape, system, { id, matrix }) {
  const triangles = shape.indices.length / 3
  if (system === 'skeletal') return triangles < FEW_TRIANGLES ? roundOff(shape) : shape
  if (AS_DRAWN.test(id)) return shape
  const edge = usualEdge(shape) * scaleOf(matrix)
  if (!(edge > COARSE[system]) || triangles > MOST_TRIANGLES) return shape
  return edge > VERY_COARSE ? roundOff(roundOff(shape)) : roundOff(shape)
}

export async function build({ raw, data, system }) {
  const settings = SETTINGS[system]
  if (!settings) throw new Error(`no settings for system "${system}"`)
  const index = readIndex(join(data, 'structures.json'))
  const parts = shareMirrored(await readSystem(raw, index, system))
  say(`read ${parts.length} parts, ${new Set(parts.map((part) => part.shape)).size} shapes`)

  const blend = WITH_MATERIALS.has(system) ? openBlend(join(raw, BLEND)) : null
  forEachShape(parts, (shape, part) => {
    const join = SHARP.test(part.id) ? joinSharp : joinCorners
    let joined = faceOutwards(join(shape, 1e-5 / Math.max(1, scaleOf(part.matrix))))
    const repair = REPAIRS[part.id]
    if (repair) {
      joined = repair(joined, part.matrix)
      say(`repaired ${part.name}`)
    }
    const masks = masksFor(system, part.id)
    const original = (masks.z ?? masks.w) && blend?.mesh(part.name)
    setMasks(joined, masks, original ? trianglesByMaterial(joined, original) : null)
    if (system === 'insertions') return lifted(joined, scaleOf(part.matrix))
    return rounded(joined, system, part)
  })
  say('tissues marked')

  if (system === 'muscular') {
    const attachments = await readSystem(raw, index, 'insertions')
    muscleFibres(parts, attachments, index.byId)
    say('fibres laid')
  }
  if (system === 'cardiovascular') say(`fat laid on ${heartFat(parts)} chambers of the heart`)
  forEachShape(parts, (shape, { id, matrix }) =>
    id.startsWith('iris-') ? irisPattern(widenIris(shape, matrix, IRIS_GAP), matrix) : shape,
  )

  const lighter = (version) =>
    forEachShape(parts, (shape, { id, matrix }) => {
      const error =
        settings[version] * (EYE.test(id) ? EYE_SHARE : CHAMBER.test(id) ? HEART_SHARE : 1)
      return lighten(shape, error, scaleOf(matrix), version)
    })
  lighter('desktop')
  const around = settings.around ? await readSystem(raw, index, settings.around) : []
  await shade(
    parts,
    around.filter(({ id }) => !HOLLOW.test(id)),
    index,
    settings,
  )
  say('shaded')

  const written = async (version) => {
    const file = join(data, `models/${system}-${version}.glb`)
    const { bytes, triangles } = await writeModel(file, parts)
    say(
      `${new Set(parts.map((p) => p.shape)).size} shapes, ${file}: ${(bytes / 1e6).toFixed(2)} MB, ${triangles} triangles`,
    )
  }
  await written('desktop')
  lighter('phone')
  await written('phone')
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [raw, data, system] = ['raw', 'data', 'system'].map(option)
  if (!raw || !data || !system) {
    console.error('Usage: node pipeline/models/man.js --raw <folder> --data <folder> --system <id>')
    process.exit(2)
  }
  await build({ raw, data, system })
}
