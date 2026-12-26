// Builds structures.json, the index of every part, from the Blender inventory report and the
// exported models.
// Usage:
//   node pipeline/models/structures.js --inventory <inventory-evaluated.json> \
//     --data <data repository> [--review <review.json>]
// Reads models/<system>-desktop.glb and -phone.glb in the data repository, writes
// structures.json there, and lists names that need a person's review in the review file.
//
// One entry per exported part (a node that can be picked) plus one per group label of the
// source file (names ending in .g), which gives the parent / children tree. "kind" is a first
// guess from the system and the name; it will be checked against Wikidata in step 2.1.
// Latin names, synonyms and FMA ids are added later from sourced data.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { meshNodeNames, readGlbJson } from './compress.js'
import { SYSTEMS, modelPath } from './systems.js'

const SIDES = { l: 'left', r: 'right' }
const LABEL_SUFFIX = /\.(t|s|st)$/
const SYSTEM_COLLECTION = new Map(SYSTEMS.map((s) => [s.collection, s.id]))
const REGION_ORDER = ['head', 'neck', 'trunk', 'upper-limb', 'lower-limb']
const DIVISIONS = 'Bonus collection/Regions of human body/Main divisions/'

/** Lowercase slug: letters and digits joined by single hyphens. */
export function slugify(text) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’*]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Splits a Blender object name into display name and side.
 * "Femur.l" -> Femur, left. In the insertions system ".ol" / ".e2r" mark origin and
 * insertion areas: "Biceps brachii.o1l" -> "Biceps brachii (origin 1)", left.
 */
export function parseObjectName(objectName, system) {
  const clean = (text) => text.replace(/\s+/g, ' ').trim()
  if (system === 'insertions') {
    const area = objectName.match(/^(.*)\.(o|e)(\d*)(l|r)?$/)
    if (area) {
      const kind = area[2] === 'o' ? 'origin' : 'insertion'
      const number = area[3] ? ` ${area[3]}` : ''
      return { name: `${clean(area[1])} (${kind}${number})`, side: SIDES[area[4]] ?? null }
    }
  }
  const sided = objectName.match(/^(.*)\.(l|r)$/)
  if (sided) return { name: clean(sided[1]), side: SIDES[sided[2]] }
  return { name: clean(objectName), side: null }
}

/** Names of the source model that are short forms or notes to its editors, spelt out. */
const SPELT_OUT = new Map([
  ["Inferior vein of left ventricle (//Posterior '')", 'Inferior vein of left ventricle'],
  [
    'Tendon sheath - abd. pollicis longus - ext. pollicis brevis',
    'Tendon sheath of abductor pollicis longus and extensor pollicis brevis',
  ],
  ['Nervous system & Sense organs', 'Nervous system and sense organs'],
  ['Middle cerebral artery (M3 segment)', 'Middle cerebral artery (M3-segment)'],
  [
    'Insular branches of middle cerebral artery (M2-segment)',
    'Insular branches of middle cerebral artery (M2)',
  ],
])

/**
 * The name to show: without brackets around all of it, which mark what not every body has, and
 * without a full stop or the mark of a second piece ("Central canal'"). Ids are made from the
 * names of the source model and stay as they are.
 */
export const shownName = (name) =>
  (SPELT_OUT.get(name) ?? name).replace(/^\(([^()]+)\)/, '$1').replace(/['.]$/, '')

/** Name of a group label object: "Urinary system.g" -> "Urinary system". */
export function groupName(objectName) {
  return objectName.replace(/\.g$/, '').replace(/\.$/, '').replace(/\s+/g, ' ').trim()
}

const KIND_RULES = {
  skeletal: [
    [/cartilage|\bdiscs?\b|meniscus/i, 'part'],
    [/./, 'bone'],
  ],
  insertions: [[/./, 'part']],
  joints: [
    [/ligament|membrane|retinacul/i, 'ligament'],
    [/./, 'joint'],
  ],
  muscular: [
    [
      /\b(fascia|septum|retinacul\w*|aponeurosis|bursae?|tendons?|tendinous|sheaths?|ligament|linea|arch|tract|tarsus)\b/i,
      'part',
    ],
    [/./, 'muscle'],
  ],
  cardiovascular: [
    [/\b(veins?|venous|vena|venae|sinus|plexus)\b/i, 'vein'],
    [/\b(atrium|ventricle|leaflet|valve|papillary)\b/i, 'part'],
    [/\b(arter(y|ies|ial)|aorta|aortic|trunk|arch|anastomosis|branch(es)?)\b/i, 'artery'],
    [/./, 'part'],
  ],
  lymphoid: [
    [/\b(nodes?|lymph\w*|duct|trunks?|cistern\w*)\b/i, 'lymph'],
    [/./, 'organ'],
  ],
  nervous: [
    [/\bnucle(us|i)\b/i, 'part'],
    [/\b(nerves?|plexus|ganglion|ganglia|ramus|rami)\b/i, 'nerve'],
    [/./, 'part'],
  ],
  visceral: [[/./, 'organ']],
  regions: [[/./, 'part']],
}

/** First guess of the kind of a part from its system, name and Blender type. */
export function guessKind(system, name, type) {
  if (system === 'nervous' && type === 'CURVE' && !/\bcanal\b/i.test(name)) return 'nerve'
  const rules = KIND_RULES[system] ?? [[/./, 'part']]
  return rules.find(([pattern]) => pattern.test(name))[1]
}

/** Coarse body regions from the source file's "Main divisions" collections. */
export function regionsOf(collections) {
  const found = new Set()
  for (const path of collections) {
    if (!path.startsWith(DIVISIONS)) continue
    const division = path.slice(DIVISIONS.length).split('/')[0].toLowerCase()
    if (division === 'head' || division === 'neck' || division === 'trunk') found.add(division)
    else if (/upper limb|hand/.test(division)) found.add('upper-limb')
    else if (/lower limb|foot/.test(division)) found.add('lower-limb')
  }
  return REGION_ORDER.filter((r) => found.has(r))
}

function systemOf(object) {
  for (const path of object.collections) {
    if (SYSTEM_COLLECTION.has(path)) return SYSTEM_COLLECTION.get(path)
  }
  return null
}

// Group labels end in .g (most are text objects; the system roots are empty meshes).
const isGroup = (o) => o.name.endsWith('.g') || (o.type === 'FONT' && !LABEL_SUFFIX.test(o.name))
const hasUnreadableName = (name) => name.includes('?')
const isUnusualName = (name) => /[^A-Za-z0-9 .,()-]|^\(.*\)$/.test(name)

/**
 * @param {object[]} objects inventory objects (name, type, parent, collections)
 * @param {Map<string, string[]>} exported system id -> node names in its model files
 * @returns {{ structures: object[], review: object }}
 */
export function buildStructures(objects, exported) {
  const byName = new Map(objects.map((o) => [o.name, o]))
  const parts = new Map() // object name -> entry
  const ids = new Set()
  const review = { unreadableNames: [], unusualNames: [], renamedIds: [], notInInventory: [] }

  const uniqueId = (base) => {
    let id = base || 'part'
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`
    if (id !== base) review.renamedIds.push(id)
    ids.add(id)
    return id
  }

  for (const system of SYSTEMS) {
    for (const node of exported.get(system.id) ?? []) {
      const object = byName.get(node)
      if (!object) {
        review.notInInventory.push(node)
        continue
      }
      if (hasUnreadableName(node)) {
        review.unreadableNames.push(`${system.id}: ${node}`)
        continue
      }
      const { name, side } = parseObjectName(node, system.id)
      if (isUnusualName(node)) review.unusualNames.push(node)
      const id = uniqueId(slugify(side ? `${name} ${side}` : name))
      parts.set(node, {
        id,
        name: shownName(name),
        kind: guessKind(system.id, name, object.type),
        system: system.id,
        regions: regionsOf(object.collections),
        side,
        parent: null,
        children: [],
        mesh: { file: modelPath(system.id, 'desktop'), node },
        hasContent: false,
      })
    }
  }

  const groups = new Map() // group object name -> entry
  const sideCounterpart = (name, side) => {
    const counterpart = name.replace(/\.(l|r)$/, side === 'left' ? '.l' : '.r')
    return parts.has(counterpart) ? counterpart : name
  }

  // Nearest ancestor that is an exported part or a group label; labels and helpers are skipped.
  const parentOf = (object, side) => {
    for (let name = object.parent; name; name = byName.get(name)?.parent) {
      const ancestor = byName.get(name)
      if (!ancestor) return null
      if (parts.has(name)) {
        // Some labels are shared by both sides: keep the parent on the part's own side.
        const sided = side && parts.get(name).side && parts.get(name).side !== side
        return parts.get(sided ? sideCounterpart(name, side) : name).id
      }
      if (isGroup(ancestor)) return groupEntry(ancestor).id
      // Otherwise a label, a helper or a part that was not exported (left out): go further up.
    }
    return null
  }

  const groupEntry = (object) => {
    if (groups.has(object.name)) return groups.get(object.name)
    const name = groupName(object.name)
    const entry = {
      id: uniqueId(slugify(name)),
      name: shownName(name),
      system: systemOf(object),
      parent: null,
      children: [],
      hasContent: false,
    }
    groups.set(object.name, entry)
    entry.parent = parentOf(object, null)
    return entry
  }

  for (const [node, entry] of parts) entry.parent = parentOf(byName.get(node), entry.side)

  const all = [...parts.values(), ...groups.values()]
  const byId = new Map(all.map((e) => [e.id, e]))
  for (const entry of all) {
    if (entry.parent) byId.get(entry.parent).children.push(entry.id)
  }
  // A group takes the system of its first part when its label sits outside the nine systems.
  const firstSystem = (entry) =>
    entry.system ?? entry.children.map((id) => firstSystem(byId.get(id))).find((s) => s) ?? null
  for (const group of groups.values()) group.system = firstSystem(group)
  // Parts without regions (such as muscle insertion areas) take those of their nearest parent.
  const inherited = (entry) =>
    entry.regions?.length ? entry.regions : entry.parent ? inherited(byId.get(entry.parent)) : []
  for (const part of parts.values()) part.regions = inherited(part)

  for (const entry of all) entry.children.sort()
  return { structures: all, review }
}

/** Writes the index with one structure per line: small, and easy to compare between versions. */
export function formatIndex(index) {
  const { structures, ...head } = index
  const top = JSON.stringify(head, null, 2).replace(/\n}$/, '')
  const lines = structures.map((s) => `    ${JSON.stringify(s)}`)
  return `${top},\n  "structures": [\n${lines.join(',\n')}\n  ]\n}\n`
}

function option(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

function main() {
  const inventoryPath = option('inventory')
  const data = option('data')
  if (!inventoryPath || !data) {
    console.error(
      'Usage: node pipeline/models/structures.js --inventory <file> --data <folder> [--review <file>]',
    )
    process.exit(2)
  }
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'))
  const exported = new Map()
  for (const system of SYSTEMS) {
    const names = (version) =>
      meshNodeNames(readGlbJson(readFileSync(join(data, modelPath(system.id, version)))))
    const desktop = names('desktop')
    const phone = new Set(names('phone'))
    const missing = desktop.filter((n) => !phone.has(n))
    if (missing.length) {
      console.error(`${system.id}: parts missing from the phone version: ${missing.join(', ')}`)
      process.exit(1)
    }
    exported.set(system.id, desktop)
  }

  const { structures, review } = buildStructures(inventory.objects, exported)
  const index = {
    version: 1,
    source: 'Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D (CC BY-SA 2.1 Japan)',
    systems: SYSTEMS.map((s) => ({
      id: s.id,
      name: s.name,
      models: { desktop: modelPath(s.id, 'desktop'), phone: modelPath(s.id, 'phone') },
    })),
    firstView: ['structures.json', modelPath('skeletal', 'desktop')],
    structures,
  }
  writeFileSync(join(data, 'structures.json'), formatIndex(index))
  const partCount = structures.filter((s) => s.mesh).length
  console.log(
    `structures.json: ${structures.length} entries (${partCount} parts, ${structures.length - partCount} groups)`,
  )
  for (const [key, list] of Object.entries(review)) console.log(`  review ${key}: ${list.length}`)
  const reviewPath = option('review')
  if (reviewPath) writeFileSync(reviewPath, `${JSON.stringify(review, null, 2)}\n`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
