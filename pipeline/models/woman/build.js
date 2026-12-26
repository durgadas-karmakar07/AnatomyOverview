// Builds the woman's model files and her structures.json. Her scanned parts come from the Human
// Reference Atlas (parts.js, scan.js); what the atlas does not have comes from the man's parts
// fitted to her body, made by another script, when <raw>/build/fitted/ holds them.
//
// Usage, one system at a time and then the index:
//   node pipeline/models/woman/build.js --raw <raw folder> --data <data repository> --system <id>
//   node pipeline/models/woman/build.js --raw <raw folder> --data <data repository> --index
// Writes woman/models/<id>-desktop.glb, woman/models/<id>-phone.glb and woman/structures.json.
// In her files the node of a part is named by its id. `--draft` skips the crease light.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { colourKeyFor, partAlpha } from '../../../src/viewer/colours.js'
import { meshNodeNames, readGlbJson } from '../compress.js'
import { TA2_SOURCE, findTerm, parseTa2 } from '../latin.js'
import { pressRim } from '../eyes.js'
import { heartFat } from '../heart.js'
import { lighten } from '../man.js'
import { IDENTITY, bounds, joinShapes, moveShape, readModel, writeModel } from '../mesh.js'
import { bakeOcclusion, setOcclusion } from '../occlusion.js'
import { formatIndex } from '../structures.js'
import { SYSTEMS, modelPath } from '../systems.js'
import {
  FILES,
  FITTED_PARTS,
  GROUPS,
  MALE_ONLY,
  PARTS,
  REPLACED_GROUPS,
  REPLACED_PARTS,
} from './parts.js'
import { buildPart, readAtlas } from './scan.js'

const TA2_TABLE = 'z-anatomy/ta2/TA2.csv'
const TA2_REVISION = 'ba601dcd58059ae2d8502fc712e0743efaaf6c02'

/**
 * Per system: the largest change of form in metres when triangles are saved, and the other
 * system that also throws shade on it.
 */
const SETTINGS = {
  skeletal: { desktop: 0.00005, phone: 0.0002 },
  insertions: { desktop: 0.0001, phone: 0.0004, around: 'skeletal' },
  joints: { desktop: 0.0001, phone: 0.0004, around: 'skeletal' },
  muscular: { desktop: 0.0002, phone: 0.0007, around: 'skeletal' },
  cardiovascular: { desktop: 0.0001, phone: 0.0004 },
  lymphoid: { desktop: 0.0001, phone: 0.0004 },
  nervous: { desktop: 0.0001, phone: 0.0004 },
  visceral: { desktop: 0.0001, phone: 0.0006 },
}

/** Scanned arteries that end short of their branches; the rest is fitted (fit/vessels.js). */
const RUN_ON = new Set(['left-common-carotid-artery', 'left-subclavian-artery'])

/** Shade of neighbours never goes below this, or parts inside others would turn black. */
const DARKEST_CROWD = 60

/** Small parts look at a smaller surrounding, or they would be dark all over. */
const REACH = { big: 0.05, small: 0.02 }
const SMALL_PART = 0.03

const started = performance.now()
const say = (text) => console.log(`${((performance.now() - started) / 1000).toFixed(1)} s  ${text}`)

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const byId = (list) => new Map(list.map((each) => [each.id, each]))

const ENTRIES = byId(PARTS)
const NEW_FITTED = byId(FITTED_PARTS)
const NEW_GROUPS = byId(GROUPS)

/** What the man's index and the mapping table say about an id, whoever has it. */
function known(id, man) {
  const his = man.get(id)
  const hers = ENTRIES.get(id) ?? NEW_FITTED.get(id) ?? NEW_GROUPS.get(id)
  if (!his && !hers) throw new Error(`unknown structure "${id}"`)
  return {
    parent: his ? his.parent : (hers.parent ?? null),
    /** A group only holds others; everything else needs a mesh to be shown. */
    group: !ENTRIES.has(id) && !NEW_FITTED.has(id) && !his?.mesh,
    his,
    hers,
  }
}

/** The system of a structure: the man's, or that of the first group above it he has too. */
export function systemOf(id, man) {
  if (!id) return null
  const { his, parent } = known(id, man)
  return his ? his.system : systemOf(parent, man)
}

/** The nearest structure above a part that she has: a part of hers, or a group. */
function parentOf(id, man, present) {
  let next = known(id, man).parent
  while (next && !present.has(next) && !known(next, man).group) next = known(next, man).parent
  return next ?? null
}

const COPIED = ['latin', 'ta2', 'wikidata', 'fma', 'synonyms', 'about']

/** The Latin name and number of a structure the man does not have, when TA2 has a term. */
function latinOf(entry, terms) {
  if (entry.term === null || !terms) return {}
  const term = findTerm(entry.term ?? entry.name, terms)
  return term ? { latin: term.latin, ta2: term.id } : {}
}

/**
 * All structures of the woman.
 * @param {Map<string, object>} man the man's structures by id
 * @param {{ id: string, system: string, origin: string }[]} parts what her model files hold
 * @param {{ terms?: Map, before?: Map<string, object> }} [more] the TA2 terms, and her
 *   structures from an earlier index: names from Wikidata and text marks of those only she has
 */
export function describe(man, parts, { terms, before = new Map() } = {}) {
  const present = new Map(parts.map((part) => [part.id, part]))
  const all = new Map()
  const add = (id) => {
    if (all.has(id)) return
    const { his, hers } = known(id, man)
    const part = present.get(id)
    const parent = parentOf(id, man, present)
    if (parent) add(parent)
    const earlier = his ? {} : (before.get(id) ?? {})
    const entry = {
      id,
      name: his?.name ?? hers.name,
      ...(part && { kind: hers?.kind ?? his?.kind }),
      system: part?.system ?? systemOf(id, man),
      ...(part && {
        regions: hers?.regions ?? his?.regions ?? [],
        side: his ? (his.side ?? null) : (hers.side ?? null),
      }),
      parent,
      children: [],
      ...(part && { mesh: { file: `woman/${modelPath(part.system, 'desktop')}`, node: id } }),
      ...(part && { origin: part.origin }),
      ...(hers?.inner && { inner: true }),
      hasContent: (his ?? earlier).hasContent ?? false,
      ...(his ? {} : latinOf(hers, terms)),
    }
    for (const field of COPIED) {
      const value = (his ?? earlier)[field]
      if (value !== undefined && entry[field] === undefined) entry[field] = value
    }
    all.set(id, entry)
  }
  parts.forEach(({ id }) => add(id))
  for (const entry of all.values()) if (entry.parent) all.get(entry.parent).children.push(entry.id)
  for (const entry of all.values()) entry.children.sort()

  // The man's order first, so that both indexes read alike; then what only she has.
  const order = new Map([...man.keys()].map((id, i) => [id, i]))
  const place = (id) => order.get(id) ?? order.size
  return [...all.values()].sort((a, b) => place(a.id) - place(b.id))
}

/**
 * Whether a part of the man fitted to her body is left out: she has the scanned part itself or
 * one that shows the same in another division, or it is his alone.
 */
export function isReplaced(id, man) {
  if (ENTRIES.has(id) || MALE_ONLY.test(id) || REPLACED_PARTS.includes(id)) return true
  for (let next = man.get(id)?.parent; next; next = man.get(next)?.parent) {
    if (REPLACED_GROUPS.includes(next)) return true
  }
  return false
}

/** The fitted parts of a system, or none when they are not made yet. */
async function readFitted(raw, system, man) {
  const folder = join(raw, 'build/fitted')
  const [file, list] = [join(folder, `${system}.glb`), join(folder, 'fitted.json')]
  if (!existsSync(file) || !existsSync(list)) return []
  const idOf = new Map(readJson(list).parts.map(({ id, node }) => [node, id]))
  const { parts } = await readModel(file)
  return parts
    .map((part) => ({ ...part, name: idOf.get(part.name) ?? part.name }))
    .filter(
      ({ name }) =>
        RUN_ON.has(name) || ((man.has(name) || NEW_FITTED.has(name)) && !isReplaced(name, man)),
    )
}

/** Joins the fitted rest of an artery to its scanned piece and gives the other fitted parts. */
export function joinRests(scanned, fitted) {
  const pieces = byId(scanned.map((part) => ({ id: part.name, part })))
  return fitted.filter(({ name, shape, matrix }) => {
    if (!RUN_ON.has(name)) return true
    const part = pieces.get(name)?.part
    if (part) {
      const whole = joinShapes([part.shape, moveShape(shape, matrix)])
      part.shape = { ...whole, triangleOwner: undefined }
    }
    return false
  })
}

/** The scanned parts of a system, cleaned; one atlas file in memory at a time. */
async function readScanned(raw, system, man, error) {
  const entries = PARTS.filter(({ id }) => systemOf(id, man) === system)
  const parts = []
  for (const key of Object.keys(FILES)) {
    const wanted = entries.filter(({ file }) => file === key)
    if (!wanted.length) continue
    const meshes = await readAtlas(raw, key)
    for (const entry of wanted) {
      const shape = buildPart(entry, meshes, error)
      parts.push({ name: entry.id, shape, matrix: IDENTITY, entry })
    }
    say(`${key}: ${wanted.length} parts`)
  }
  for (const side of ['left', 'right']) {
    const [ring, ball] = ['corneoscleral-junction', 'sclera'].map((id) =>
      parts.find(({ name }) => name === `${id}-${side}`),
    )
    if (ring && ball) ring.shape = pressRim(ring.shape, ball.shape)
  }
  return parts
}

const sizeOf = ({ shape }) => {
  const { min, max } = bounds(shape.positions)
  return Math.max(...max.map((v, axis) => v - min[axis]))
}

/** The crease light of the scanned parts, from the solid parts drawn with them. */
async function shade(scanned, others, structures) {
  const solid = scanned.filter(({ name, entry }) => {
    if (entry.inner) return false
    return partAlpha(colourKeyFor(structures.get(name), structures)) === 1
  })
  const bake = async (targets, blockers) => {
    for (const small of [false, true]) {
      const some = targets.filter((part) => sizeOf(part) < SMALL_PART === small)
      if (!some.length) continue
      const reach = small ? REACH.small : REACH.big
      const baked = await bakeOcclusion(some, blockers, { rays: 40, reach })
      for (const [shape, { own, crowd }] of baked) {
        setOcclusion(shape, { own, crowd: crowd.map((v) => Math.max(DARKEST_CROWD, v)) })
      }
    }
  }
  await bake(
    scanned.filter(({ entry }) => !entry.inner),
    [...solid, ...others],
  )
  // Parts inside a whole organ are seen without it: only the others in there darken them.
  const inside = Map.groupBy(
    scanned.filter(({ entry }) => entry.inner),
    ({ entry }) => entry.parent ?? structures.get(entry.id).parent,
  )
  for (const siblings of inside.values()) await bake(siblings, siblings)
}

export async function build({ raw, data, system, draft = false }) {
  const settings = SETTINGS[system]
  if (!settings) throw new Error(`no settings for system "${system}"`)
  const man = byId(readJson(join(data, 'structures.json')).structures)
  const scanned = await readScanned(raw, system, man, settings.desktop)
  const fitted = joinRests(scanned, await readFitted(raw, system, man))
  say(`${scanned.length} scanned and ${fitted.length} fitted parts`)
  if (!scanned.length && !fitted.length) return

  if (!draft) {
    const list = [...scanned, ...fitted].map(({ name }) => ({ id: name, system, origin: 'scan' }))
    const around = settings.around ? await readFinished(data, settings.around) : []
    await shade(scanned, [...fitted, ...around], byId(describe(man, list)))
    say('shaded')
  }

  const parts = [...scanned, ...fitted]
  if (system === 'cardiovascular' && !draft) {
    const count = heartFat(parts.map(({ name, shape, matrix }) => ({ id: name, shape, matrix })))
    say(`fat laid on ${count} chambers of the heart`)
  }
  const written = async (version) => {
    const file = join(data, 'woman', modelPath(system, version))
    const { bytes, triangles } = await writeModel(file, parts)
    say(`${file}: ${(bytes / 1e6).toFixed(2)} MB, ${Math.round(triangles)} triangles`)
  }
  await written('desktop')
  const lighter = new Map()
  for (const part of parts) {
    if (!lighter.has(part.shape)) {
      const m = part.matrix
      const scale = Math.max(...[0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2])))
      const change = settings.phone * (part.entry?.fine ? 0.25 : 1)
      lighter.set(part.shape, lighten(part.shape, change, scale))
    }
    part.shape = lighter.get(part.shape)
  }
  await written('phone')
}

/** Parts of another system from its finished file, to throw shade. */
async function readFinished(data, system) {
  const file = join(data, 'woman', modelPath(system, 'desktop'))
  return existsSync(file) ? (await readModel(file)).parts : []
}

const ATLAS_SOURCE = {
  name: 'Human Reference Atlas, 3D reference objects of the female body (Visible Human Female; brain: Allen Human Reference Atlas), HuBMAP Consortium',
  url: 'https://humanatlas.io/3d-reference-library',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
}
const FITTED_SOURCE = {
  name: "Z-Anatomy, based on BodyParts3D: the man's parts, fitted to the woman's body",
  url: 'https://www.z-anatomy.com/',
  licence: 'CC BY-SA 4.0 (Z-Anatomy), CC BY-SA 2.1 Japan (BodyParts3D)',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
}

/** Parts of her nerves that fit/nerve-roots.js draws along her scanned spinal cord. */
const DRAWN_NERVES = /-root-of-spinal-nerve-|^cauda-equina$/

/** Where the form of a part comes from: her scan, the man's part, or drawn for this atlas. */
function originOf(id, system) {
  if (ENTRIES.has(id)) return 'scan'
  // Her skin is the scanned one; the hairs on it are not.
  if (system === 'regions') return /(^|-)(hairs|eyelashes)(-|$)/.test(id) ? 'drawn' : 'scan'
  return DRAWN_NERVES.test(id) ? 'drawn' : 'fitted'
}

/** Writes woman/structures.json from the parts in her model files. */
export function writeIndex({ raw, data }) {
  const his = readJson(join(data, 'structures.json'))
  const man = byId(his.structures)
  const file = join(data, 'woman/structures.json')
  const before = existsSync(file) ? readJson(file) : null
  const terms = parseTa2(readFileSync(join(raw, TA2_TABLE), 'utf8'))
  const systems = SYSTEMS.filter(({ id }) =>
    ['desktop', 'phone'].every((version) =>
      existsSync(join(data, 'woman', modelPath(id, version))),
    ),
  )
  const parts = systems.flatMap(({ id: system }) =>
    meshNodeNames(readGlbJson(readFileSync(join(data, 'woman', modelPath(system, 'desktop'))))).map(
      (id) => ({ id, system, origin: originOf(id, system) }),
    ),
  )
  const structures = describe(man, parts, {
    terms,
    before: byId(before?.structures ?? []),
  })
  const { latin, wikidata, content } = his.sources
  const fitted = parts.some(({ origin }) => origin === 'fitted')
  const index = {
    version: 1,
    body: 'woman',
    source: `Human Reference Atlas (CC BY 4.0)${
      fitted ? '; other parts: Z-Anatomy (CC BY-SA 4.0), fitted to her body' : ''
    }`,
    systems: systems.map(({ id, name }) => ({
      id,
      name,
      models: {
        desktop: `woman/${modelPath(id, 'desktop')}`,
        phone: `woman/${modelPath(id, 'phone')}`,
      },
    })),
    firstView: ['woman/structures.json', `woman/${modelPath('skeletal', 'desktop')}`],
    sources: {
      scan: ATLAS_SOURCE,
      ...(fitted && { fitted: FITTED_SOURCE }),
      latin: { ...TA2_SOURCE, ...latin, revision: TA2_REVISION },
      ...(wikidata && { wikidata }),
      ...(content && { content }),
      ...(before?.sources?.content && { content: before.sources.content }),
    },
    structures,
  }
  writeFileSync(file, formatIndex(index))
  const count = (test) => structures.filter(test).length
  say(
    `${structures.length} entries: ${count((s) => s.origin === 'scan')} scanned, ` +
      `${count((s) => s.origin === 'fitted')} fitted, ${count((s) => !s.mesh)} groups`,
  )
  const unnamed = PARTS.filter((p) => !man.has(p.id) && p.term !== null)
    .filter((p) => !findTerm(p.term ?? p.name, terms))
    .map((p) => p.name)
  if (unnamed.length) say(`no TA2 term: ${[...new Set(unnamed)].join(', ')}`)
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [raw, data, system] = ['raw', 'data', 'system'].map(option)
  const index = process.argv.includes('--index')
  if (!raw || !data || (!system && !index)) {
    console.error(
      'Usage: node pipeline/models/woman/build.js --raw <folder> --data <folder> (--system <id> [--draft] | --index)',
    )
    process.exit(2)
  }
  if (system) await build({ raw, data, system, draft: process.argv.includes('--draft') })
  if (index) writeIndex({ raw, data })
}
